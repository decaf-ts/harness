import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "vitest/config";

const nodeRequire = createRequire(new URL("./package.json", import.meta.url));

const root = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [
    {
      // A CommonJS plugin entry requires the CJS build of `@decaf-ts/ui-decorators/plugin`,
      // so the tests and sources must load that same build to share one
      // metadata store (as the CommonJS Jest runner did).
      name: "decaf-cjs-entry",
      enforce: "pre",
      resolveId(source: string) {
        if (source !== "@decaf-ts/ui-decorators/plugin") return null;
        try {
          const resolved = nodeRequire.resolve(source);
          const normalized = resolved.replace(/\\/g, "/");
          if (normalized.includes("/lib/cjs/") && normalized.endsWith(".cjs")) {
            return { id: pathToFileURL(resolved).href, external: true };
          }
        } catch {
          return null;
        }
        return null;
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
    // Same relative `.js` -> `.ts` mapping as the Jest `moduleNameMapper`.
    extensions: [".ts", ".tsx", ".mjs", ".js", ".mts", ".jsx", ".json"],
    alias: [
      { find: /^(\.{1,2}\/.*)\.js$/, replacement: "$1" },
      // Mirrors `jest.config.cjs` `moduleNameMapper`.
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
    include: ["tests/unit/**/*.test.ts"],
    exclude: [
      "**/node_modules/**",
      "**/.claude/**",
      "**/upstream/**",
      // Only `gen-ui` stays on Jest for the next step; the backend, structure
      // and frontend unit folders run here.
      "tests/unit/plugins/gen-ui/**",
    ],
    setupFiles: ["tests/vitest.setup.ts"],
    globalSetup: ["tests/vitest.global-setup.ts"],
    // Jest defaults: `testTimeout` also bounds hooks there.
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
