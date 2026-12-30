import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";

// The browser side takes no server code, of this plugin or of another, and nothing of the application.
const outsideUi = "^(?:\\.\\./)+(?:src/)?(?:backend|frontend)(?:/|$)|^\\.\\.?/(?:.*/)?src/backend(?:/|$)|^@decaf-ts/harness[^/]*/backend(?:/|$)";
const outsideUiMessage = "the chat ui imports no backend folder and nothing of src/frontend";

export default [
  { files: ["**/*.{js,mjs,cjs,ts}"] },
  {
    ignores: ["dist", "coverage", "node_modules", "docs"],
  },
  { languageOptions: { globals: globals.node, parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,
  {
    files: ["src/ui/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: outsideUi, message: outsideUiMessage }] }],
      // `no-restricted-imports` does not see `import()`.
      "no-restricted-syntax": [
        "error",
        { selector: `ImportExpression[source.value=/${outsideUi.replaceAll("/", "\\u002F")}/]`, message: outsideUiMessage },
      ],
    },
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
    },
  },
];
