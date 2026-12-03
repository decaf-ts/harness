import type { LocaleNamespaceContribution } from "@decaf-ts/ui-decorators/plugin";
import type { PluginI18nService } from "../../../../src/client/app/plugins/plugin-i18n.service";
import {
  FakeRegistry,
  FakeTranslateService,
  createI18nService,
  flushAsync,
  rawJsonResponse,
  scope,
} from "./pipeline-support";

const API_BASE = "http://harness.test";
const originalFetch = globalThis.fetch;

function locale(
  files: string[] = ["/assets/locales/{lang}.json"],
  namespace = "sampleNs",
): LocaleNamespaceContribution {
  return {
    kind: "locale",
    id: "sample.locale",
    namespace,
    pluginId: "p1",
    order: 10,
    files,
  };
}

function installLocaleFetch(routes: Record<string, string | number>): jest.Mock {
  const fetchMock = jest.fn((input: unknown) => {
    const url = String(input);
    const path = url.split(/[?#]/)[0];
    const route = routes[path];
    if (route === undefined) {
      return Promise.resolve(new Response("not found", { status: 404 }));
    }
    if (typeof route === "number") {
      return Promise.resolve(new Response("error", { status: route }));
    }
    return Promise.resolve(rawJsonResponse(route));
  });
  scope["fetch"] = fetchMock;
  return fetchMock;
}

describe("PluginI18nService", () => {
  let registry: FakeRegistry;
  let translate: FakeTranslateService;
  let service: PluginI18nService | undefined;

  beforeEach(() => {
    scope["HARNESS_API_BASE_URL"] = API_BASE;
    registry = new FakeRegistry();
    translate = new FakeTranslateService();
  });

  afterEach(() => {
    service?.dispose();
    service = undefined;
    (globalThis as unknown as { fetch: typeof fetch }).fetch = originalFetch;
    delete scope["HARNESS_API_BASE_URL"];
  });

  it("loads the active and fallback languages and merges each under its namespace", async () => {
    registry.setLocales([locale(undefined, "sampleNs")], 3);
    const fetchMock = installLocaleFetch({
      "/assets/locales/en.json": JSON.stringify({
        demo: { title: "EN", active: "active" },
      }),
      "/assets/locales/pt.json": JSON.stringify({
        demo: { title: "PT", active: "ativo" },
      }),
    });

    service = createI18nService(registry, translate);
    await service.sync();

    const fetched = fetchMock.mock.calls.map(([url]) =>
      String(url).split(/[?#]/)[0],
    );
    expect(fetched).toEqual(
      expect.arrayContaining([
        "/assets/locales/en.json",
        "/assets/locales/pt.json",
      ]),
    );
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(
      expect.arrayContaining([
        "/assets/locales/en.json?rev=3",
        "/assets/locales/pt.json?rev=3",
      ]),
    );

    expect(translate.setTranslation).toHaveBeenCalledWith(
      "en",
      { sampleNs: { demo: { title: "EN", active: "active" } } },
      true,
    );
    expect(translate.setTranslation).toHaveBeenCalledWith(
      "pt",
      { sampleNs: { demo: { title: "PT", active: "ativo" } } },
      true,
    );
    expect(service.appliedNamespaces()).toEqual(["sampleNs"]);
    expect(service.lastError()).toBeUndefined();
  });

  it("loads the current and fallback languages when getLangs is empty", async () => {
    translate.currentLang = "pt";
    translate.fallbackLang = "en";
    translate.langs = [];
    registry.setLocales([locale()], 0);
    const fetchMock = installLocaleFetch({
      "/assets/locales/en.json": JSON.stringify({ greeting: "hello" }),
      "/assets/locales/pt.json": JSON.stringify({ greeting: "ola" }),
    });

    service = createI18nService(registry, translate);
    await service.sync();

    const fetched = fetchMock.mock.calls.map(([url]) =>
      String(url).split(/[?#]/)[0],
    );
    expect(fetched).toEqual(
      expect.arrayContaining([
        "/assets/locales/en.json",
        "/assets/locales/pt.json",
      ]),
    );
  });

  it("resolves a language-suffixed <lang>.json file for that language only", async () => {
    translate.currentLang = "pt";
    translate.fallbackLang = "pt";
    translate.langs = ["pt"];
    registry.setLocales([locale(["./locale/pt.json"], "sampleNs")], 0);
    const fetchMock = installLocaleFetch({
      [`${API_BASE}/plugins/p1/locale/pt.json`]: JSON.stringify({
        demo: { title: "PT" },
      }),
    });

    service = createI18nService(registry, translate);
    await service.sync();

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE}/plugins/p1/locale/pt.json`,
      expect.anything(),
    );
    expect(translate.setTranslation).toHaveBeenCalledWith(
      "pt",
      { sampleNs: { demo: { title: "PT" } } },
      true,
    );
  });

  it("does not load a language-suffixed file for a different language", async () => {
    translate.currentLang = "en";
    translate.fallbackLang = "en";
    translate.langs = ["en"];
    registry.setLocales([locale(["./locale/pt.json"], "sampleNs")], 0);
    const fetchMock = installLocaleFetch({});

    service = createI18nService(registry, translate);
    await service.sync();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(translate.setTranslation).not.toHaveBeenCalled();
  });

  it("drops prototype-pollution keys at every tree level", async () => {
    registry.setLocales([locale(undefined, "sampleNs")], 0);
    installLocaleFetch({
      // Raw JSON so `__proto__` is an own data key, as it is on the wire.
      "/assets/locales/en.json":
        '{"__proto__":{"polluted":true},"constructor":{"bad":true},"prototype":{"bad":true},"demo":{"title":"ok","__proto__":{"nested":true},"constructor":{"bad":true}},"safe":{"ok":true}}',
      "/assets/locales/pt.json": JSON.stringify({ ok: true }),
    });

    service = createI18nService(registry, translate);
    await service.sync();

    const enCall = translate.setTranslation.mock.calls.find(
      ([language]) => language === "en",
    );
    expect(enCall).toBeDefined();
    const tree = enCall![1] as Record<string, unknown>;
    const namespace = tree["sampleNs"] as Record<string, unknown>;

    expect(Object.keys(namespace).sort()).toEqual(["demo", "safe"]);
    expect(namespace["demo"]).toEqual({ title: "ok" });
    expect(namespace["safe"]).toEqual({ ok: true });
    expect(Object.prototype.hasOwnProperty.call(namespace, "__proto__")).toBe(
      false,
    );
    expect(Object.prototype.hasOwnProperty.call(namespace, "constructor")).toBe(
      false,
    );
    expect(Object.prototype.hasOwnProperty.call(namespace, "prototype")).toBe(
      false,
    );
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("skips missing or malformed locale files without rejecting", async () => {
    registry.setLocales([locale(undefined, "sampleNs")], 0);
    installLocaleFetch({
      "/assets/locales/en.json": JSON.stringify({ ok: "yes" }),
      "/assets/locales/pt.json": 404,
    });

    service = createI18nService(registry, translate);
    await expect(service.sync()).resolves.toBeUndefined();

    expect(translate.setTranslation).toHaveBeenCalledTimes(1);
    expect(translate.setTranslation).toHaveBeenCalledWith(
      "en",
      { sampleNs: { ok: "yes" } },
      true,
    );
    expect(service.lastError()).toBeUndefined();
  });

  it("dispose unsubscribes every listener and stops further merges", async () => {
    registry.setLocales([locale(undefined, "sampleNs")], 0);
    const fetchMock = installLocaleFetch({
      "/assets/locales/en.json": JSON.stringify({ ok: "yes" }),
      "/assets/locales/pt.json": JSON.stringify({ ok: "sim" }),
    });

    service = createI18nService(registry, translate);
    service.start();
    await service.sync();
    await flushAsync();

    expect(registry.listenerCount()).toBe(1);
    expect(translate.onLangChange.observers.length).toBe(1);
    expect(translate.onFallbackLangChange.observers.length).toBe(1);

    const callsBeforeDispose = fetchMock.mock.calls.length;
    service.dispose();

    expect(registry.listenerCount()).toBe(0);
    expect(translate.onLangChange.observers.length).toBe(0);
    expect(translate.onFallbackLangChange.observers.length).toBe(0);
    expect(service.appliedNamespaces()).toEqual([]);

    await service.sync();
    translate.use("pt");
    await flushAsync();

    expect(fetchMock.mock.calls.length).toBe(callsBeforeDispose);
    expect(service.appliedNamespaces()).toEqual([]);
  });
});
