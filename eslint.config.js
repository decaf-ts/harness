import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";

export default [
  { files: ["**/*.{js,mjs,cjs,ts}"] },
  {
    ignores: [
      "lib",
      "bin",
      "dist",
      "**/dist",
      "docs",
      "upstream",
      "gulpfile.js",
      "workdocs",
      "**/workdocs/**",
      "**/workdocs",
      "tools/vendor",
      "!src/**/*",
      "!tests/**/*",
      "tests/bundling/**/*",
      "tests/web/**/*",
      "src/**/*.js",
    ],
  },
  { languageOptions: { globals: globals.browser, parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  { files: ["bench/**/*.mjs"], languageOptions: { globals: { ...globals.node } } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,
  {
    rules: {
      // '@typescript-eslint/interface-name-prefix': 'off',
      // '@typescript-eslint/explicit-function-return-type': 'off',
      // '@typescript-eslint/explicit-module-boundary-types': 'off',
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["**/workdocs/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
];
