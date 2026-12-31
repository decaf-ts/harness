import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
/** Worker count for Node test runs: half of the machine cores, at least one. */
const maxWorkers = Math.max(1, Math.floor(availableParallelism() / 2));

export default defineConfig({
  plugins: [
    {
      // Vitest's inlined module runner passes a CJS `module` shim into every
      // ESM module, so `PluginLoaderService.isCommonJsHost()` would see a CJS
      // host and import each plugin's CJS build while the harness runs the
      // ESM build; the two Decaf metadata stores then differ. Native ESM hosts
      // import the ESM build, so report an ESM host.
      name: "decaf-esm-plugin-host",
      enforce: "pre",
      transform(code: string, id: string) {
        const clean = id.split("?")[0].replace(/\\/g, "/");
        if (
          !clean.endsWith("/backend/plugins/PluginLoaderService.ts") &&
          !clean.endsWith("/backend/plugins/PluginLoaderService.js")
        ) {
          return null;
        }
        const pattern = /function isCommonJsHost\(\)(?:: boolean)? \{[\s\S]*?\n\}/;
        const match = code.match(pattern);
        if (!match) {
          throw new Error(
            `decaf-esm-plugin-host: ${clean} matched, but the isCommonJsHost replacement found nothing; update the transform in vitest.config.ts`
          );
        }
        // Keep the matched line count so every line after it keeps its number
        // (coverage and source maps stay aligned from line 1703 onward).
        const lineCount = match[0].split("\n").length;
        const body = ["function isCommonJsHost() {", "    return false;"];
        for (let line = 3; line < lineCount; line++) body.push("    //");
        body.push("}");
        const replaced = code.replace(match[0], body.join("\n"));
        return { code: replaced, map: null };
      },
    },
  ],
  // Decaf models, `@service` and Nest injection depend on legacy decorators and
  // the `design:type` / `design:paramtypes` metadata; Vite 8 compiles TypeScript
  // with Oxc, which emits both when asked.
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  resolve: {
    // Same relative `.js` -> `.ts` mapping the previous runner mapped.
    extensions: [".ts", ".tsx", ".mjs", ".js", ".mts", ".jsx", ".json"],
    alias: [
      { find: /^(\.{1,2}\/.*)\.js$/, replacement: "$1" },
      // Shared-package aliases to the source tree.
      { find: /^@decaf-ts\/harness\/shared$/, replacement: root("./src/shared/index.ts") },
      { find: /^@decaf-ts\/harness\/llm$/, replacement: root("./src/backend/core/llm/public.ts") },
      { find: /^@decaf-ts\/harness-core\/ui\/slots$/, replacement: root("./plugins/core/src/ui/slots/public-api.ts") },
      { find: /^@decaf-ts\/harness-core\/ui\/markdown$/, replacement: root("./plugins/core/src/ui/components/markdown/public-api.ts") },
      { find: /^@decaf-ts\/harness-core\/ui\/menu$/, replacement: root("./plugins/core/src/ui/components/menu/public-api.ts") },
      { find: /^@decaf-ts\/harness-core\/ui\/shell$/, replacement: root("./plugins/core/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-workspaces\/ui\/menu$/, replacement: root("./plugins/workspaces/src/ui/menu.ts") },
      { find: /^@decaf-ts\/harness-workspaces\/ui\/shell$/, replacement: root("./plugins/workspaces/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-open-in-app\/ui$/, replacement: root("./plugins/open-in-app/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-open-in-app\/ui\/shell$/, replacement: root("./plugins/open-in-app/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-core\/ui\/common$/, replacement: root("./plugins/core/src/ui/common.ts") },
      { find: /^@decaf-ts\/harness-agents\/ui$/, replacement: root("./plugins/agents/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-agents\/ui\/shell$/, replacement: root("./plugins/agents/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-board\/ui$/, replacement: root("./plugins/board/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-board\/ui\/shell$/, replacement: root("./plugins/board/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-evals\/ui$/, replacement: root("./plugins/evals/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-evals\/ui\/shell$/, replacement: root("./plugins/evals/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-runners\/ui$/, replacement: root("./plugins/runners/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-runners\/ui\/shell$/, replacement: root("./plugins/runners/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-projects\/ui$/, replacement: root("./plugins/projects/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-projects\/ui\/shell$/, replacement: root("./plugins/projects/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-memory\/ui$/, replacement: root("./plugins/memory/src/ui/index.ts") },
      { find: /^@decaf-ts\/harness-memory\/ui\/shell$/, replacement: root("./plugins/memory/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-studio-workflows\/ui$/, replacement: root("./plugins/studio-workflows/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-studio-workflows\/ui\/shell$/, replacement: root("./plugins/studio-workflows/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-session-auto-resume\/ui$/, replacement: root("./plugins/session-auto-resume/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-session-auto-resume\/ui\/shell$/, replacement: root("./plugins/session-auto-resume/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-chat\/shared$/, replacement: root("./plugins/chat/src/shared/index.ts") },
      { find: /^@decaf-ts\/harness-chat\/ui$/, replacement: root("./plugins/chat/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-chat\/ui\/shell$/, replacement: root("./plugins/chat/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-side-panel\/ui$/, replacement: root("./plugins/side-panel/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-side-panel\/ui\/shell$/, replacement: root("./plugins/side-panel/src/ui/shell.ts") },
      { find: /^@decaf-ts\/harness-side-panel\/ui\/registry$/, replacement: root("./plugins/side-panel/src/ui/registry.ts") },
    ],
  },
  test: {
    environment: "node",
    // Vitest appends `test.include` to its hard-coded coverage excludes; an
    // empty root include keeps the default `*.spec.ts` glob out of that list
    // (the project includes below select the tests) so `src/ui/**/*.spec.ts`
    // stays measured when coverage runs.
    include: [],
    // `@decaf-ts/for-testing`'s Vitest adapter resolves `it`/`expect` from
    // the globals (its CJS require fallback cannot load ESM-only Vitest).
    globals: true,
    // The providers plugin is on by default: no booted test server may download the price catalog.
    env: { HARNESS__PROVIDERS__PRICE_CATALOG: "false" },
    server: {
      deps: {
        // Built outputs under `lib/esm` load natively, as the plugin entries
        // that import them do; one module instance keeps their class
        // identity and Decaf metadata shared with the plugin loader.
        // @ionic/angular ships extensionless relative ESM imports that Node 24
        // rejects when externalized, so let Vite resolve it.
        external: [/[\\/]lib[\\/]esm[\\/]/],
        inline: [/@ionic\/angular/, /@decaf-ts\/for-angular/],
      },
    },
    setupFiles: ["tests/support/vitest.setup.ts"],
    globalSetup: ["tests/support/vitest.global-setup.ts"],
    // One place for the worker count; `--maxWorkers` on the command line still wins.
    maxWorkers,
    // Vitest `testTimeout` runs separately from `hookTimeout`; both match the old runner's 30 s.
    testTimeout: 30000,
    hookTimeout: 30000,
    // The two-writer tests need a fresh copy of the external @decaf-ts
    // packages on every `vi.resetModules()` (Adapter/Repository/Service caches
    // live there), so they run in their own project with those packages
    // inlined into the Vite module graph; every other suite keeps them
    // external so plugin entries and the harness share one instance.
    projects: [
      {
        extends: true,
        test: {
          name: "main",
          include: [
            "tests/unit/**/*.test.ts",
            "tests/integration/**/*.test.ts",
            "tests/parity/**/*.test.ts",
            "plugins/*/tests/**/*.test.ts",
            "harness-plugin-sdk/tests/**/*.test.ts",
          ],
          exclude: [
            "**/node_modules/**",
            "**/.claude/**",
            "**/upstream/**",
            "tests/integration/core/session/two-writers.test.ts",
            "tests/integration/core/schedule/one-scheduler.test.ts",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "isolated-decaf",
          include: [
            "tests/integration/core/session/two-writers.test.ts",
            "tests/integration/core/schedule/one-scheduler.test.ts",
          ],
          exclude: ["**/node_modules/**", "**/.claude/**", "**/upstream/**"],
          server: {
            deps: {
              inline: [
                /\/node_modules\/@decaf-ts\/(core|decoration|db-decorators|decorator-validation|injectable-decorators)\//,
              ],
            },
          },
        },
      },
    ],
  },
});
