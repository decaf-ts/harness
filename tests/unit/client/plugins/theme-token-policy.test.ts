import {
  ACTIVE_THEME_ATTRIBUTE,
  HOST_THEME_TOKEN_ALLOWLIST,
  HOST_THEME_TOKEN_FAMILIES,
  PLUGIN_PRIVATE_TOKEN_PREFIX,
  activeThemeRootSelector,
  isActiveThemeRootSelector,
  isAllowlistedHostToken,
  isPluginPrivateToken,
  validateThemeCss,
} from "../../../../src/client/app/plugins/theme-token-policy";

const THEME_ID = "creator";

describe("theme token policy", () => {
  it("publishes the documented allowlist and private namespace", () => {
    expect(HOST_THEME_TOKEN_FAMILIES).toEqual(["--dsw-alias-", "--dsh-"]);
    expect(HOST_THEME_TOKEN_ALLOWLIST).toEqual([
      "--dsw-alias-",
      "--dsh-",
    ]);
    expect(PLUGIN_PRIVATE_TOKEN_PREFIX).toBe("--ds-plugin-");
    expect(ACTIVE_THEME_ATTRIBUTE).toBe("data-harness-plugin-theme");
    expect(isAllowlistedHostToken("--dsw-alias-label-primary")).toBe(true);
    expect(isAllowlistedHostToken("--dsh-accent")).toBe(true);
    expect(isAllowlistedHostToken("--dsw-radius-md")).toBe(false);
    expect(isPluginPrivateToken("--ds-plugin-creator-accent")).toBe(true);
    expect(isPluginPrivateToken("--dsw-alias-label-primary")).toBe(false);
  });

  it("builds and recognizes the activation selector", () => {
    const selector = activeThemeRootSelector(THEME_ID);
    expect(selector).toBe(
      ':root[data-harness-plugin-theme="creator"]',
    );
    expect(isActiveThemeRootSelector(selector, THEME_ID)).toBe(true);
    expect(
      isActiveThemeRootSelector(
        `${selector} .creator-card`,
        THEME_ID,
      ),
    ).toBe(true);
    expect(
      isActiveThemeRootSelector(
        ':root[data-harness-plugin-theme="other"]',
        THEME_ID,
      ),
    ).toBe(false);
    expect(isActiveThemeRootSelector(":root", THEME_ID)).toBe(false);
  });

  it("accepts allowlisted host tokens scoped to the active theme root", () => {
    const css = `
      /* theme tokens */
      :root[data-harness-plugin-theme="creator"] {
        --dsw-alias-bg-base: #0f1115;
        --dsw-alias-label-primary: #f4f6fb;
        --dsh-shell-accent: #7c5cff;
      }
      @media (prefers-color-scheme: dark) {
        :root[data-harness-plugin-theme="creator"] {
          --dsw-alias-bg-base: #050608;
        }
      }
    `;

    const result = validateThemeCss(css, { themeId: THEME_ID });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.issues).toEqual([]);
  });

  it("rejects an unscoped :root override", () => {
    const css = `
      :root {
        --dsw-alias-bg-base: #0f1115;
      }
    `;

    const result = validateThemeCss(css, { themeId: THEME_ID });

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].code).toBe("unscoped-root");
    expect(result.errors[0].selector).toBe(":root");
  });

  it("rejects a :root selector scoped to a different theme", () => {
    const result = validateThemeCss(
      ':root[data-harness-plugin-theme="other"] { --dsh-accent: #fff; }',
      { themeId: THEME_ID },
    );

    expect(result.valid).toBe(false);
    expect(result.errors.map((issue) => issue.code)).toContain(
      "unscoped-root",
    );
  });

  it("rejects non-allowlisted host tokens", () => {
    const css = `
      :root[data-harness-plugin-theme="creator"] {
        --dsw-radius-md: 99px;
        --color-accent: red;
      }
    `;

    const result = validateThemeCss(css, { themeId: THEME_ID });

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((issue) => issue.code)).toEqual([
      "non-allowlisted-token",
      "non-allowlisted-token",
    ]);
    expect(result.errors.map((issue) => issue.token)).toEqual([
      "--dsw-radius-md",
      "--color-accent",
    ]);
  });

  it("accepts plugin-private tokens scoped to the plugin DOM selector", () => {
    const css = `
      [data-plugin-id="harness-samples"] {
        --ds-plugin-harness-samples-accent: #7c5cff;
        color: var(--ds-plugin-harness-samples-accent);
      }
      [data-plugin-id="harness-samples"] .card {
        border-color: var(--ds-plugin-harness-samples-accent);
      }
    `;

    const result = validateThemeCss(css, {
      themeId: THEME_ID,
      pluginId: "harness-samples",
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("warns on allowlisted host tokens declared outside the active root", () => {
    const result = validateThemeCss(
      '[data-plugin-id="creator"] { --dsw-alias-label-primary: red; }',
      { themeId: THEME_ID },
    );

    expect(result.valid).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].code).toBe(
      "host-token-outside-active-selector",
    );
  });

  it("flags the unscoped selector in a mixed selector list", () => {
    const result = validateThemeCss(
      ':root, :root[data-harness-plugin-theme="creator"] { --dsh-accent: #fff; }',
      { themeId: THEME_ID },
    );

    expect(result.valid).toBe(false);
    expect(result.errors.map((issue) => issue.selector)).toContain(":root");
    expect(result.errors.map((issue) => issue.selector)).not.toContain(
      ':root[data-harness-plugin-theme="creator"]',
    );
  });

  it("reports @import as an untrusted-import error", () => {
    const result = validateThemeCss(
      '@import url("https://evil.example/host.css");',
      { themeId: THEME_ID },
    );

    expect(result.valid).toBe(false);
    expect(result.errors.map((issue) => issue.code)).toContain(
      "untrusted-import",
    );
  });

  it("recurses into @scope and @starting-style bodies", () => {
    const scoped = validateThemeCss(
      "@scope (.card) { :root { --not-allowed: red } }",
      { themeId: THEME_ID },
    );
    expect(scoped.valid).toBe(false);
    expect(scoped.errors.map((issue) => issue.code)).toContain(
      "non-allowlisted-token",
    );

    const starting = validateThemeCss(
      "@starting-style { :root { --dsw-alias-bg-base: #000 } }",
      { themeId: THEME_ID },
    );
    expect(starting.valid).toBe(false);
    expect(starting.errors.map((issue) => issue.code)).toContain(
      "unscoped-root",
    );
  });

  it("treats empty css as valid", () => {
    expect(validateThemeCss("", { themeId: THEME_ID })).toEqual({
      valid: true,
      issues: [],
      errors: [],
      warnings: [],
    });
  });
});
