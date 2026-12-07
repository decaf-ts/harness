import {
  LocaleLoader,
  LocaleRuntime,
} from "../../../../../src/client/app/core/locale";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("LocaleLoader", () => {
  it("loads the requested language without falling back when it succeeds", async () => {
    const runtime = new LocaleRuntime({ languages: [] });
    const fetchImpl = jest.fn(async (url: string) =>
      jsonResponse(url.includes("pt") ? { greeting: "Olá" } : { greeting: "Hello" }),
    );
    const loader = new LocaleLoader(runtime, fetchImpl as unknown as typeof fetch);

    const result = await loader.load("app", "pt", (language) => `/i18n/${language}.json`);

    expect(result).toEqual({
      namespace: "app",
      requested: "pt",
      language: "pt",
      fallbackUsed: false,
      loaded: true,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(runtime.has("app", "pt")).toBe(true);
  });

  it("falls back to English when the requested language returns 404", async () => {
    const runtime = new LocaleRuntime({ languages: [] });
    const calls: string[] = [];
    const fetchImpl = jest.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("pt")) return new Response("missing", { status: 404 });
      return jsonResponse({ greeting: "Hello", englishOnly: "yes" });
    });
    const loader = new LocaleLoader(runtime, fetchImpl as unknown as typeof fetch);

    const result = await loader.load("app", "pt", "/i18n/{lang}.json");

    expect(result).toEqual({
      namespace: "app",
      requested: "pt",
      language: "en",
      fallbackUsed: true,
      loaded: true,
    });
    expect(calls).toEqual(["/i18n/pt.json", "/i18n/en.json"]);
    expect(runtime.has("app", "pt")).toBe(false);
    expect(runtime.has("app", "en")).toBe(true);
    runtime.setLocale("en");
    expect(runtime.bind("app")("greeting")).toBe("Hello");
  });

  it("falls back to English when the requested language is not valid JSON", async () => {
    const runtime = new LocaleRuntime({ languages: [] });
    const fetchImpl = jest.fn(async (url: string) =>
      url.includes("pt")
        ? new Response("{not-json", {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        : jsonResponse({ greeting: "Hello" }),
    );
    const loader = new LocaleLoader(runtime, fetchImpl as unknown as typeof fetch);

    const result = await loader.load("app", "pt", (language) => `/i18n/${language}.json`);

    expect(result.fallbackUsed).toBe(true);
    expect(result.language).toBe("en");
    expect(runtime.has("app", "en")).toBe(true);
  });

  it("reports an unloaded result when the English fallback also fails", async () => {
    const runtime = new LocaleRuntime({ languages: [] });
    const fetchImpl = jest.fn(async () => new Response("nope", { status: 500 }));
    const loader = new LocaleLoader(runtime, fetchImpl as unknown as typeof fetch);

    const result = await loader.load("app", "pt", (language) => `/i18n/${language}.json`);

    expect(result).toEqual({
      namespace: "app",
      requested: "pt",
      language: "en",
      fallbackUsed: true,
      loaded: false,
    });
  });

  it("reuses an already-registered dictionary without a network request", async () => {
    const runtime = new LocaleRuntime({ languages: [] });
    runtime.register("app", "en", { greeting: "Cached" });
    const fetchImpl = jest.fn(async () => jsonResponse({ greeting: "Network" }));
    const loader = new LocaleLoader(runtime, fetchImpl as unknown as typeof fetch);

    const result = await loader.load("app", "en", "/i18n/en.json");

    expect(result.loaded).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("loads every requested language sequentially", async () => {
    const runtime = new LocaleRuntime({ languages: [] });
    const fetchImpl = jest.fn(async (url: string) =>
      jsonResponse({ greeting: url.includes("pt") ? "Olá" : "Hello" }),
    );
    const loader = new LocaleLoader(runtime, fetchImpl as unknown as typeof fetch);

    const results = await loader.loadAll("app", ["en", "pt"], (language) => `/${language}.json`);

    expect(results.map((result) => result.language)).toEqual(["en", "pt"]);
    expect(runtime.has("app", "en")).toBe(true);
    expect(runtime.has("app", "pt")).toBe(true);
  });
});
