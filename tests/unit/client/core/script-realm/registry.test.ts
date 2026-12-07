import {
  ScriptRealmError,
  ScriptRealmRegistry,
  type ScriptRealmFactory,
} from "../../../../../src/client/app/core/script-realm";
import { HarnessError } from "../../../../../src/core/errors";

function factory(): ScriptRealmFactory {
  return {
    create: jest.fn(async (options) => ({
      id: options.id,
      expose: jest.fn(async () => undefined),
      execute: jest.fn(async () => undefined),
      dispose: jest.fn(async () => undefined),
    })),
  };
}

describe("ScriptRealmRegistry", () => {
  it("registers a factory and delegates creation to it", async () => {
    const registry = new ScriptRealmRegistry();
    const realmFactory = factory();
    const unregister = registry.register("test", realmFactory);
    const signal = new AbortController().signal;

    const realm = await registry.create("test", { id: "realm-1", signal });

    expect(realm.id).toBe("realm-1");
    expect(realmFactory.create).toHaveBeenCalledWith({ id: "realm-1", signal });

    await realm.dispose();
    await unregister();
  });

  it("rejects a duplicate provider registration", () => {
    const registry = new ScriptRealmRegistry();
    registry.register("test", factory());

    expect(() => registry.register("test", factory())).toThrow(HarnessError);
  });

  it("rejects creation when the provider is unknown", async () => {
    const registry = new ScriptRealmRegistry();

    await expect(
      registry.create("missing", {
        id: "realm-1",
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({
      name: "ScriptRealmError",
      stage: "create",
      realmId: "realm-1",
    });
  });

  it("rejects a cancelled creation before reaching the factory", async () => {
    const registry = new ScriptRealmRegistry();
    const realmFactory = factory();
    registry.register("test", realmFactory);
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));

    await expect(
      registry.create("test", { id: "realm-1", signal: controller.signal }),
    ).rejects.toThrow("cancelled");
    expect(realmFactory.create).not.toHaveBeenCalled();
  });

  it("removes the factory on unregister and rejects later creations", async () => {
    const registry = new ScriptRealmRegistry();
    const realmFactory = factory();
    const unregister = registry.register("test", realmFactory);

    await unregister();
    await unregister();

    await expect(
      registry.create("test", {
        id: "realm-1",
        signal: new AbortController().signal,
      }),
    ).rejects.toBeInstanceOf(ScriptRealmError);
  });
});
