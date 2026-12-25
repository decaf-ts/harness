import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      ".vscode/*",
      "tests/**",
      "**/*.spec.*",
      "**/cli-module.*",
      "src/tests/**",
      "src/stories/**/*.ts",
      "src/polyfills.ts",
      "src/zone-flags.ts",
      ".angular/**",
      "dist/**",
      "coverage/**",
    ],
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        // tsconfig.json is solution-style (project references), so let the
        // project service resolve tsconfig.lib/app/spec per file.
        // root config files belong to no tsconfig: lint them with the default project
        projectService: { allowDefaultProject: ["*.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },

    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
    ],
    rules: {
      "preserve-caught-error": "warn",
      "prefer-const": "warn",
      "@typescript-eslint/no-explicit-any": "warn",
      "no-useless-constructor": "off",
      "@typescript-eslint/no-useless-constructor": "warn",
      "@typescript-eslint/no-inferrable-types": "off",
      "@typescript-eslint/no-empty-function": "warn",

      "@typescript-eslint/no-unused-vars": "warn",

      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@decaf-ts/integrations/graph",
              message:
                "Use @decaf-ts/integrations/graph/shared instead. The bare export pulls in the execution engine (backend-only).",
            },
          ],
          patterns: [
            {
              regex: "^(?:\\.\\./)+(?:src/)?backend(?:/|$)",
              caseSensitive: true,
              message:
                "the frontend may import only @decaf-ts/harness/shared, plugin shared/ui entries and @decaf-ts/harness-plugin-sdk",
            },
            {
              group: ["@decaf-ts/harness-*/backend"],
              caseSensitive: true,
              message:
                "the frontend may import only @decaf-ts/harness/shared, plugin shared/ui entries and @decaf-ts/harness-plugin-sdk",
            },
          ],
        },
      ],
    },
  },

  // rules for types
  {
    files: ["**/*.ts", "**/*.spec.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
    },
    // Only applies this override to files in the same folder as types.ts
    // or whose path contains "types"
    ignores: ["!**/types.ts", "!**/types/*"],
  }
);
