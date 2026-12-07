/**
 * @jest-environment ./tests/unit/client/core/script-realm/jsdom.environment.cjs
 */
import {
  ScriptRealmError,
  createIFrameScriptRealmFactory,
  type IFrameScriptRealm,
} from "../../../../../src/client/app/core/script-realm";

function newFactory(): ReturnType<typeof createIFrameScriptRealmFactory> {
  return createIFrameScriptRealmFactory({ document });
}

async function createRealm(
  factory: ReturnType<typeof createIFrameScriptRealmFactory>,
  id: string,
  controller = new AbortController(),
): Promise<IFrameScriptRealm> {
  return factory.create({ id, signal: controller.signal });
}

async function waitForScript(
  realm: IFrameScriptRealm,
  contains: string,
  timeoutMs = 1000,
): Promise<HTMLScriptElement> {
  const start = Date.now();
  while (true) {
    const script = realm.document.querySelector<HTMLScriptElement>(
      `script[src*="${contains}"]`,
    );
    if (script) return script;
    if (Date.now() - start > timeoutMs) {
      throw new Error(`script containing "${contains}" was not appended`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

describe("IFrameScriptRealm creation", () => {
  it("creates an isolated hidden iframe that is removed on dispose", async () => {
    const factory = newFactory();
    const realm = await createRealm(factory, "realm-a");

    expect(realm.id).toBe("realm-a");
    expect(realm.window).not.toBe(window);
    expect(realm.document).not.toBe(document);

    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[data-realm="realm-a"]',
    );
    expect(frame).not.toBeNull();
    expect(frame?.hidden).toBe(true);
    expect(frame?.getAttribute("aria-hidden")).toBe("true");

    await realm.dispose();
    expect(
      document.querySelector('iframe[data-realm="realm-a"]'),
    ).toBeNull();
  });

  it("rejects creation on an already-aborted signal and removes the frame", async () => {
    const factory = newFactory();
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));

    await expect(
      factory.create({ id: "realm-aborted", signal: controller.signal }),
    ).rejects.toBeInstanceOf(ScriptRealmError);
    expect(
      document.querySelector('iframe[data-realm="realm-aborted"]'),
    ).toBeNull();
  });

  it("keeps separate realms isolated from each other and from the page", async () => {
    const factory = newFactory();
    const a = await createRealm(factory, "realm-a");
    const b = await createRealm(factory, "realm-b");
    const shared = { marker: true };

    await a.expose({ sharedValue: shared });

    expect((a.window as unknown as Record<string, unknown>)["sharedValue"]).toBe(
      shared,
    );
    expect(
      (b.window as unknown as Record<string, unknown>)["sharedValue"],
    ).toBeUndefined();
    expect(
      (window as unknown as Record<string, unknown>)["sharedValue"],
    ).toBeUndefined();

    await Promise.all([a.dispose(), b.dispose()]);
  });
});

describe("IFrameScriptRealm.expose", () => {
  it("exposes the exact shared reference without cloning", async () => {
    const realm = await createRealm(newFactory(), "realm-expose");
    const shared = { counter: 0 };

    await realm.expose({ shared });

    expect((realm.window as unknown as Record<string, unknown>)["shared"]).toBe(
      shared,
    );
    (shared as { counter: number }).counter += 1;
    expect(
      ((realm.window as unknown as Record<string, unknown>)["shared"] as {
        counter: number;
      }).counter,
    ).toBe(1);

    const descriptor = Object.getOwnPropertyDescriptor(realm.window, "shared");
    expect(descriptor).toMatchObject({
      enumerable: true,
      writable: false,
      configurable: false,
    });

    await realm.dispose();
  });

  it("rejects reserved, existing, and already-exposed bindings", async () => {
    const realm = await createRealm(newFactory(), "realm-reserved");

    await expect(realm.expose({ window: 1 })).rejects.toBeInstanceOf(
      ScriptRealmError,
    );
    await expect(realm.expose({ document: 1 })).rejects.toBeInstanceOf(
      ScriptRealmError,
    );
    await expect(realm.expose({ Array: 1 })).rejects.toBeInstanceOf(
      ScriptRealmError,
    );

    await realm.expose({ onlyOnce: "value" });
    await expect(
      realm.expose({ onlyOnce: "again" }),
    ).rejects.toBeInstanceOf(ScriptRealmError);

    await realm.dispose();
  });
});

describe("IFrameScriptRealm.execute", () => {
  it("resolves when the appended script loads and removes the element", async () => {
    const realm = await createRealm(newFactory(), "realm-load");
    const pending = realm.execute({ url: "https://cdn.example/widget.js" });
    const script = await waitForScript(realm, "widget.js");

    script.dispatchEvent(new Event("load"));

    await expect(pending).resolves.toBeUndefined();
    expect(script.isConnected).toBe(false);
    await realm.dispose();
  });

  it("rejects when the appended script fails to load", async () => {
    const realm = await createRealm(newFactory(), "realm-error");
    const pending = realm.execute({ url: "https://cdn.example/broken.js" });
    const script = await waitForScript(realm, "broken.js");

    script.dispatchEvent(new Event("error"));

    await expect(pending).rejects.toMatchObject({
      name: "ScriptRealmError",
      stage: "execute",
      realmId: "realm-error",
      url: "https://cdn.example/broken.js",
    });
    expect(script.isConnected).toBe(false);
    await realm.dispose();
  });

  it("rejects a pending execution when the realm is disposed", async () => {
    const realm = await createRealm(newFactory(), "realm-dispose");
    const pending = realm.execute({ url: "https://cdn.example/slow.js" });
    await waitForScript(realm, "slow.js");

    await realm.dispose();

    await expect(pending).rejects.toBeInstanceOf(ScriptRealmError);
    expect(document.querySelector('iframe[data-realm="realm-dispose"]')).toBeNull();
  });
});

describe("IFrameScriptRealm disposal and abort", () => {
  it("rejects expose and execute after dispose", async () => {
    const realm = await createRealm(newFactory(), "realm-closed");
    await realm.dispose();

    await expect(realm.expose({ value: 1 })).rejects.toMatchObject({
      name: "ScriptRealmError",
      stage: "expose",
    });
    await expect(realm.execute({ url: "https://cdn.example/x.js" })).rejects.toMatchObject(
      { name: "ScriptRealmError", stage: "execute" },
    );
  });

  it("closes the realm when its creation signal aborts", async () => {
    const factory = newFactory();
    const controller = new AbortController();
    const realm = await createRealm(factory, "realm-abort", controller);

    controller.abort(new Error("cancelled"));

    expect(document.querySelector('iframe[data-realm="realm-abort"]')).toBeNull();
    await expect(realm.expose({ value: 1 })).rejects.toBeInstanceOf(
      ScriptRealmError,
    );
    await expect(realm.dispose()).resolves.toBeUndefined();
  });
});
