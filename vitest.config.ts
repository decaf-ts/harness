import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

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
        const replaced = code.replace(
          /function isCommonJsHost\(\)(?:: boolean)? \{[\s\S]*?\n\}/,
          "function isCommonJsHost() {\n    return false;\n}"
        );
        if (replaced === code) {
          throw new Error(
            `decaf-esm-plugin-host: ${clean} matched, but the isCommonJsHost replacement found nothing; update the transform in vitest.config.ts`
          );
        }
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
      { find: /^@harness\/ui$/, replacement: root("./src/ui/harness/public-api.ts") },
      { find: /^@harness\/files$/, replacement: root("./src/ui/files/public-api.ts") },
      { find: /^@decaf-ts\/harness-core\/ui\/slots$/, replacement: root("./plugins/core/src/ui/slots/public-api.ts") },
      { find: /^@harness\/agent$/, replacement: root("./src/ui/agent/public-api.ts") },
      { find: /^@decaf-ts\/harness-chat\/shared$/, replacement: root("./plugins/chat/src/shared/index.ts") },
      { find: /^@decaf-ts\/harness-chat\/ui$/, replacement: root("./plugins/chat/src/ui/public-api.ts") },
      { find: /^@decaf-ts\/harness-chat\/ui\/shell$/, replacement: root("./plugins/chat/src/ui/shell.ts") },
    ],
  },
  test: {
    environment: "node",
    // `@decaf-ts/for-testing`'s Vitest adapter resolves `it`/`expect` from
    // the globals (its CJS require fallback cannot load ESM-only Vitest).
    globals: true,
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
    ],
    server: {
      deps: {
        // Built outputs under `lib/esm` load natively, as the plugin entries
        // that import them do; one module instance keeps their class
        // identity and Decaf metadata shared with the plugin loader.
        external: [/[\\/]lib[\\/]esm[\\/]/],
      },
    },
    setupFiles: ["tests/support/vitest.setup.ts"],
    globalSetup: ["tests/support/vitest.global-setup.ts"],
    // Vitest `testTimeout` runs separately from `hookTimeout`; both match the old runner's 30 s.
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
