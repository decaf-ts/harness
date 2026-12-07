import {
  COMMON_NS,
  FALLBACK_LOCALE,
  LocaleRuntime,
  detectBrowserLocale,
} from "../../../../../src/client/app/core/locale";
import { HarnessError } from "../../../../../src/core/errors";

function runtime(): LocaleRuntime {
  return new LocaleRuntime({ languages: [] });
}

describe("LocaleRuntime fallback chain", () => {
  it("resolves the active dictionary, then the declared fallback, then English", () => {
    const locales = runtime();
    locales.register("app", {
      en: { greeting: "Hello", englishOnly: "English only" },
      pt: { greeting: "Olá", portugueseOnly: "Somente português" },
    });
    locales.setLocale("pt");

    const translate = locales.bind("app");
    expect(translate("greeting")).toBe("Olá");
    expect(translate("portugueseOnly")).toBe("Somente português");
    expect(translate("englishOnly")).toBe("English only");
    expect(translate("missing.key")).toBe("missing.key");
  });

  it("falls back to the common namespace after the application namespace", () => {
    const locales = runtime();
    locales.register("app", "en", { onlyApp: "app value" });
    locales.register(COMMON_NS, "en", { shared: "common value" });
    locales.setLocale("en");

    const translate = locales.bind("app");
    expect(translate("onlyApp")).toBe("app value");
    expect(translate("shared")).toBe("common value");
    expect(translate("everywhere.missing")).toBe("everywhere.missing");
  });

  it("interpolates params and leaves unknown placeholders intact", () => {
    const locales = runtime();
    locales.register("app", "en", { welcome: "Welcome {name}, {count} new" });
    locales.setLocale("en");

    const translate = locales.bind("app");
    expect(translate("welcome", { name: "Ada", count: 3 })).toBe(
      "Welcome Ada, 3 new",
    );
    expect(translate("welcome", { name: "Ada" })).toBe(
      "Welcome Ada, {count} new",
    );
  });
});

describe("LocaleRuntime registration and notification", () => {
  it("bumps the revision and notifies subscribers on setLocale", () => {
    const locales = runtime();
    const listener = jest.fn();
    const changes: number[] = [];
    locales.subscribe(listener);
    locales.onChange((snapshot) => changes.push(snapshot.revision));

    const before = locales.getSnapshot().revision;
    locales.setLocale("pt");

    expect(listener).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([before + 1]);
    expect(locales.getSnapshot().active).toBe("pt");
    expect(locales.getSnapshot().revision).toBe(before + 1);
  });

  it("does not notify for a no-op locale switch", () => {
    const locales = runtime();
    const listener = jest.fn();
    locales.subscribe(listener);

    locales.setLocale(FALLBACK_LOCALE);
    expect(listener).not.toHaveBeenCalled();
  });

  it("bumps the revision and notifies when dictionaries are registered and removed", () => {
    const locales = runtime();
    const listener = jest.fn();
    locales.subscribe(listener);
    const before = locales.getSnapshot().revision;

    const dispose = locales.register("plugin", "en", { title: "Title" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(locales.getSnapshot().revision).toBe(before + 1);
    expect(locales.has("plugin", "en")).toBe(true);

    dispose();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(locales.has("plugin", "en")).toBe(false);
  });

  it("rejects a duplicate namespace dictionary atomically", () => {
    const locales = runtime();
    locales.register("plugin", "en", { title: "Title" });

    expect(() => locales.register("plugin", "en", { other: "Other" })).toThrow(
      HarnessError,
    );
    const translate = locales.bind("plugin");
    expect(translate("title")).toBe("Title");
    expect(translate("other")).toBe("other");
  });

  it("rejects an unregistered locale", () => {
    expect(() => runtime().setLocale("fr")).toThrow(HarnessError);
  });
});

describe("LocaleRuntime addLanguage", () => {
  it("registers a language whose fallback reaches English and notifies", () => {
    const locales = runtime();
    const listener = jest.fn();
    locales.subscribe(listener);
    const before = locales.getSnapshot().revision;

    const dispose = locales.addLanguage({
      id: "fr",
      label: "Français",
      fallback: "en",
    });
    expect(locales.getSnapshot().revision).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(locales.getSnapshot().locales.map((l) => l.id)).toContain("fr");

    locales.register("app", { en: { greeting: "Hello" }, fr: { greeting: "Bonjour" } });
    locales.setLocale("fr");
    expect(locales.bind("app")("greeting")).toBe("Bonjour");

    dispose();
    expect(locales.getSnapshot().locales.map((l) => l.id)).not.toContain("fr");
    expect(locales.getSnapshot().active).toBe("fr");
  });

  it("rejects duplicate languages and missing fallbacks", () => {
    const locales = runtime();
    expect(() =>
      locales.addLanguage({ id: "en", label: "English", fallback: "en" }),
    ).toThrow(HarnessError);
    expect(() =>
      locales.addLanguage({ id: "de", label: "Deutsch", fallback: "missing" }),
    ).toThrow(HarnessError);
  });
});

describe("LocaleRuntime document language", () => {
  it("syncs the document element language on construction and locale change", () => {
    const documentRef = { documentElement: { lang: "" } } as unknown as Document;
    const locales = new LocaleRuntime({ languages: [], document: documentRef });

    expect(documentRef.documentElement.lang).toBe("en");
    locales.setLocale("pt");
    expect(documentRef.documentElement.lang).toBe("pt");
  });
});

describe("detectBrowserLocale", () => {
  const locales = runtime().getSnapshot().locales;

  it("matches an exact browser tag before its primary language", () => {
    expect(detectBrowserLocale(locales, ["pt-BR"])).toBe("pt");
    expect(detectBrowserLocale(locales, ["fr", "en-US"])).toBe("en");
    expect(detectBrowserLocale(locales, ["de", "it"])).toBeUndefined();
  });
});
