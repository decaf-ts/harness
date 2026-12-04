import "@angular/compiler";
import "reflect-metadata";
import { PluginAssetResolver } from "../../../../src/client/app/plugins/plugin-asset-resolver";
import { scope } from "./pipeline-support";

const API_BASE = "http://api.test";

describe("PluginAssetResolver", () => {
  let resolver: PluginAssetResolver;

  beforeEach(() => {
    scope["HARNESS_API_BASE_URL"] = API_BASE;
    resolver = new PluginAssetResolver();
  });

  afterEach(() => {
    delete scope["HARNESS_API_BASE_URL"];
    delete scope["HARNESS_PLUGIN_ASSET_BASE"];
    delete scope["HARNESS_PLUGIN_UI_BASE"];
    delete scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"];
  });

  describe("resolveStylesheet", () => {
    it("accepts plugin-relative, root-relative, and same-origin http(s) references", () => {
      expect(
        resolver.resolveStylesheet("./theme/dark.css", "p1", 3),
      ).toBe(`${API_BASE}/plugins/p1/theme/dark.css?rev=3`);
      expect(resolver.resolveStylesheet("/assets/theme.css", "p1", 0)).toBe(
        "/assets/theme.css",
      );
      expect(
        resolver.resolveStylesheet(`${API_BASE}/plugins/p1/theme.css`, "p1", 0),
      ).toBe(`${API_BASE}/plugins/p1/theme.css`);
    });

    it("rejects data:, javascript:, and cross-origin protocol-relative references", () => {
      expect(
        resolver.resolveStylesheet("data:text/css,:root{}", "p1", 0),
      ).toBe("");
      expect(
        resolver.resolveStylesheet("javascript:alert(1)", "p1", 0),
      ).toBe("");
      expect(
        resolver.resolveStylesheet("//evil.test/theme.css", "p1", 0),
      ).toBe("");
    });

    it("rejects root-relative backslash bypass attempts", () => {
      // SAA-2337 L2: a root-relative value must not skip parsing on the
      // assumption that "/" makes it same-origin, so backslashes (which some
      // URL parsers normalize to "/") must be rejected.
      expect(resolver.resolveStylesheet("/\\evil.example/theme.css", "p1", 0)).toBe(
        "",
      );
      expect(
        resolver.resolveStylesheet("/\\\\evil.example/theme.css", "p1", 0),
      ).toBe("");
      expect(
        resolver.resolveStylesheet("/\\/evil.example/theme.css", "p1", 0),
      ).toBe("");
    });

    it("rejects resolved values containing ASCII control characters", () => {
      expect(
        resolver.resolveStylesheet("/assets/theme\u0001.css", "p1", 0),
      ).toBe("");
    });

    it("allows an explicitly configured cross-origin stylesheet origin", () => {
      scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"] =
        "https://cdn.test, https://two.test";

      expect(
        resolver.resolveStylesheet("https://cdn.test/theme.css", "p1", 0),
      ).toBe("https://cdn.test/theme.css");
      expect(
        resolver.resolveStylesheet("https://two.test/theme.css", "p1", 0),
      ).toBe("https://two.test/theme.css");
      expect(
        resolver.resolveStylesheet("https://unlisted.test/theme.css", "p1", 0),
      ).toBe("");
    });
  });

  describe("root prefixes", () => {
    const roots: Array<[string, string]> = [
      ["shared", "shared"],
      ["ui", "ui"],
      ["backend", "backend"],
      ["server", "backend"],
      ["client", "ui"],
      ["assets", "assets"],
      ["asset", "assets"],
      ["theme", "theme"],
      ["locale", "locale"],
      ["locales", "locale"],
    ];

    it.each(roots)(
      "resolves the %s: root under the API base as /%s/",
      (root, folder) => {
        expect(resolver.resolve(`${root}:models/view.json`, "p1", 3)).toBe(
          `${API_BASE}/plugins/p1/${folder}/models/view.json?rev=3`,
        );
      },
    );

    it("lowercases the root prefix without touching the path casing", () => {
      expect(resolver.resolve("Shared:Models/View.json", "p1", 0)).toBe(
        `${API_BASE}/plugins/p1/shared/Models/View.json`,
      );
    });
  });

  describe("plugin-relative paths", () => {
    it("resolves ./ references against the plugin package base", () => {
      expect(resolver.resolve("./theme/dark.css", "p1", 0)).toBe(
        `${API_BASE}/plugins/p1/theme/dark.css`,
      );
    });

    it("treats a path without a known root prefix as plugin-relative", () => {
      expect(resolver.resolve("theme/dark.css", "p1", 0)).toBe(
        `${API_BASE}/plugins/p1/theme/dark.css`,
      );
    });

    it("appends a revision once and never duplicates an existing rev", () => {
      expect(resolver.resolve("./theme/dark.css", "p1", 7)).toBe(
        `${API_BASE}/plugins/p1/theme/dark.css?rev=7`,
      );
      expect(resolver.resolve("./theme/dark.css?rev=9", "p1", 7)).toBe(
        `${API_BASE}/plugins/p1/theme/dark.css?rev=9`,
      );
      expect(resolver.resolve("./theme/dark.css?v=1", "p1", 7)).toBe(
        `${API_BASE}/plugins/p1/theme/dark.css?v=1&rev=7`,
      );
    });

    it("encodes the plugin id in the base path", () => {
      expect(resolver.resolve("shared:a.json", "plug in/one", 0)).toBe(
        `${API_BASE}/plugins/plug%20in%2Fone/shared/a.json`,
      );
    });

    it("returns a bare relative path when no plugin id is supplied", () => {
      expect(resolver.resolve("shared:a.json", undefined, 2)).toBe(
        "shared/a.json?rev=2",
      );
    });

    it("returns an empty or whitespace-only reference unchanged", () => {
      expect(resolver.resolve("", "p1", 2)).toBe("");
      expect(resolver.resolve("   ", "p1", 2)).toBe("");
    });
  });

  describe("configured plugin bases", () => {
    it("prefers HARNESS_PLUGIN_ASSET_BASE over the API base", () => {
      scope["HARNESS_PLUGIN_ASSET_BASE"] = "https://assets.test/base/";
      expect(resolver.configuredBase()).toBe("https://assets.test/base");
      expect(resolver.resolve("theme:dark.css", "p1", 2)).toBe(
        "https://assets.test/base/plugins/p1/theme/dark.css?rev=2",
      );
    });

    it("falls back to HARNESS_PLUGIN_UI_BASE when no asset base is set", () => {
      scope["HARNESS_PLUGIN_UI_BASE"] = "https://ui.test/plugins/";
      expect(resolver.configuredBase()).toBe("https://ui.test/plugins");
      expect(resolver.resolve("./dark.css", "p1", 0)).toBe(
        "https://ui.test/plugins/plugins/p1/dark.css",
      );
    });

    it("lets the asset base win when both bases are configured", () => {
      scope["HARNESS_PLUGIN_ASSET_BASE"] = "https://assets.test";
      scope["HARNESS_PLUGIN_UI_BASE"] = "https://ui.test";
      expect(resolver.configuredBase()).toBe("https://assets.test");
    });

    it("ignores empty configured bases", () => {
      scope["HARNESS_PLUGIN_ASSET_BASE"] = "";
      scope["HARNESS_PLUGIN_UI_BASE"] = "";
      expect(resolver.configuredBase()).toBe(API_BASE);
    });
  });

  describe("absolute and root-relative references", () => {
    it("passes absolute URLs through untouched", () => {
      expect(
        resolver.resolve("https://cdn.test/theme/dark.css", "p1", 5),
      ).toBe("https://cdn.test/theme/dark.css");
      expect(resolver.resolve("//cdn.test/theme/dark.css", "p1", 5)).toBe(
        "//cdn.test/theme/dark.css",
      );
      expect(resolver.resolve("data:text/css,a{}", "p1", 5)).toBe(
        "data:text/css,a{}",
      );
    });

    it("passes root-relative references through with only a revision", () => {
      expect(resolver.resolve("/assets/plugin-samples/mark.svg", "p1", 0)).toBe(
        "/assets/plugin-samples/mark.svg",
      );
      expect(resolver.resolve("/assets/plugin-samples/mark.svg", "p1", 4)).toBe(
        "/assets/plugin-samples/mark.svg?rev=4",
      );
    });
  });

  describe("resolveLocaleFile", () => {
    it("substitutes {lang} and :lang placeholders", () => {
      expect(
        resolver.resolveLocaleFile(
          "/assets/locale/{lang}.json",
          "pt",
          "p1",
          0,
        ),
      ).toEqual({ url: "/assets/locale/pt.json", mode: "single" });
      expect(
        resolver.resolveLocaleFile(
          "./locale/:lang.json",
          "en",
          "p1",
          0,
        ),
      ).toEqual({
        url: `${API_BASE}/plugins/p1/locale/en.json`,
        mode: "single",
      });
    });

    it("matches language-suffixed files for the active language only", () => {
      expect(
        resolver.resolveLocaleFile("./locale/pt.json", "pt", "p1", 0),
      ).toEqual({
        url: `${API_BASE}/plugins/p1/locale/pt.json`,
        mode: "single",
      });
      expect(
        resolver.resolveLocaleFile("./locale/pt.json", "en", "p1", 0),
      ).toBeUndefined();
    });

    it("matches regional variants by primary language", () => {
      expect(
        resolver.resolveLocaleFile("./locale/en-US.json", "en-GB", "p1", 0),
      ).toEqual({
        url: `${API_BASE}/plugins/p1/locale/en-US.json`,
        mode: "single",
      });
    });

    it("ignores query and hash when detecting the language suffix", () => {
      expect(
        resolver.resolveLocaleFile(
          "/assets/locale/pt.json?build=1",
          "pt",
          "p1",
          0,
        ),
      ).toEqual({
        url: "/assets/locale/pt.json?build=1",
        mode: "single",
      });
    });

    it("classifies language-neutral files as map documents", () => {
      expect(
        resolver.resolveLocaleFile("/assets/locale/messages.json", "en", "p1", 0),
      ).toEqual({ url: "/assets/locale/messages.json", mode: "map" });
    });

    it("returns undefined for an empty reference", () => {
      expect(resolver.resolveLocaleFile("  ", "en", "p1", 0)).toBeUndefined();
    });
  });
});
