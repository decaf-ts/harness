import type { HarnessUiEnv } from "../../environments/types";
import { applyEnvironmentToGlobals } from "./browser-environment";

function environmentWith(overrides: Partial<HarnessUiEnv> = {}): HarnessUiEnv {
  return {
    app: "Harness",
    env: "test",
    api: { host: "api.test:9000", protocol: "https", baseUrl: "" },
    client: {
      apiToken: "client-token",
      pluginUiBase: "https://ui.test/plugins",
      pluginAssetBase: "https://assets.test",
      pluginStylesheetOrigins: "https://cdn.test",
      pluginUiDynamic: true,
      i18nEnabled: false,
    },
    ...overrides,
  };
}

describe("applyEnvironmentToGlobals", () => {
  it("publishes every non-empty configured value", () => {
    const scope: Record<string, unknown> = {};

    applyEnvironmentToGlobals(environmentWith(), scope);

    expect(scope).toEqual({
      HARNESS_API_BASE_URL: "https://api.test:9000",
      HARNESS_API_TOKEN: "client-token",
      HARNESS_PLUGIN_UI_BASE: "https://ui.test/plugins",
      HARNESS_PLUGIN_ASSET_BASE: "https://assets.test",
      HARNESS_PLUGIN_STYLESHEET_ORIGINS: "https://cdn.test",
      HARNESS_PLUGIN_UI_DYNAMIC: true,
      DECAF__I18N__ENABLED: false,
    });
  });

  it("does not overwrite a global already set by the embedding page", () => {
    const scope: Record<string, unknown> = {
      HARNESS_API_BASE_URL: "https://page.test",
      HARNESS_API_TOKEN: "page-token",
    };

    applyEnvironmentToGlobals(environmentWith(), scope);

    expect(scope["HARNESS_API_BASE_URL"]).toBe("https://page.test");
    expect(scope["HARNESS_API_TOKEN"]).toBe("page-token");
    expect(scope["HARNESS_PLUGIN_UI_BASE"]).toBe("https://ui.test/plugins");
  });

  it("derives the API base from protocol and host when baseUrl is empty", () => {
    const scope: Record<string, unknown> = {};

    applyEnvironmentToGlobals(environmentWith(), scope);

    expect(scope["HARNESS_API_BASE_URL"]).toBe("https://api.test:9000");
  });

  it("prefers an explicit api baseUrl over protocol and host", () => {
    const scope: Record<string, unknown> = {};

    applyEnvironmentToGlobals(
      environmentWith({
        api: {
          host: "ignored.test:1",
          protocol: "http",
          baseUrl: "https://api.test/",
        },
      }),
      scope,
    );

    expect(scope["HARNESS_API_BASE_URL"]).toBe("https://api.test/");
  });

  it("ignores empty configured values", () => {
    const scope: Record<string, unknown> = {};

    applyEnvironmentToGlobals(
      environmentWith({
        api: { host: "", protocol: "", baseUrl: "" },
        client: {
          apiToken: "",
          pluginUiBase: "",
          pluginAssetBase: "",
          pluginStylesheetOrigins: "",
          pluginUiDynamic: undefined,
          i18nEnabled: undefined,
        },
      }),
      scope,
    );

    expect(scope).toEqual({});
  });
});
