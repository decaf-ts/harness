import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const CHART_PACKAGES = ["apexcharts", "@cortex-js/compute-engine"];

/**
 * Read a repository-relative file as UTF-8.
 *
 * @param {string} rel - repository-relative path.
 * @returns {string} the file contents.
 */
function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

describe("frontend tooling configuration", () => {
  it("C4 angular test target uses an @angular/build application build target and vitest resolves chart packages", () => {
    const angular = JSON.parse(read("src/frontend/angular.json"));
    const project = angular.projects["harness-client"];
    const testTarget = project.architect.test;
    expect(testTarget.builder).toBe("@angular/build:unit-test");
    expect(typeof testTarget.options.buildTarget).toBe("string");
    const [projectName, targetName] = testTarget.options.buildTarget.split(":");
    expect(projectName).toBe("harness-client");
    const buildTarget = project.architect[targetName];
    expect(buildTarget).toBeDefined();
    expect(buildTarget.builder).toBe("@angular/build:application");
    expect(buildTarget.options.browser).toBe("src/main.ts");
    expect(buildTarget.options.index).toBe("src/index.html");
    expect(buildTarget.options.polyfills).toContain("src/polyfills.ts");

    const vitest = read("src/frontend/src/vitest.config.ts");
    expect(vitest).toContain("../../../node_modules/");
    for (const pkg of CHART_PACKAGES) {
      expect(vitest).toContain(`rootModule('${pkg}')`);
      expect(
        existsSync(resolve(ROOT, "src/frontend/src", "../../../node_modules", pkg, "package.json"))
      ).toBe(true);
    }
  });

  it("C6 frontend eslint config imports no angular-eslint and keeps the typescript rules", () => {
    const config = read("src/frontend/eslint.config.mjs");
    expect(config).not.toMatch(/\bangular-eslint\b/);
    expect(config).not.toContain("@angular-eslint/");
    expect(config).toContain("@eslint/js");
    expect(config).toContain("typescript-eslint");
    expect(config).toContain("tseslint.configs.recommended");
    expect(config).toContain('"no-restricted-imports"');
    expect(config).toContain("@decaf-ts/integrations/graph");
  });

  it("C9 token tests read the live TOKEN-MAP.md and styles README links it", () => {
    expect(existsSync(join(ROOT, "plugins/core/src/ui/styles/TOKEN-MAP.md"))).toBe(true);
    const tokensTest = read("tests/unit/frontend/harness-ui/tokens-css.test.ts");
    expect(tokensTest).toContain(
      'const TOKEN_MAP_REL = "plugins/core/src/ui/styles/TOKEN-MAP.md";'
    );
    expect(tokensTest).not.toContain(".history/");
    expect(tokensTest).not.toContain("specs/features/harness-ui-tokens-and-elements");
    expect(tokensTest).toContain('@import "./tokens.css";');
    const stylesReadme = read("plugins/core/src/ui/styles/README.md");
    expect(stylesReadme).toContain("TOKEN-MAP.md");
    expect(stylesReadme).not.toContain("specs/features/harness-ui-tokens-and-elements");
  });
});
