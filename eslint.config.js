import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";

/**
 * Build the native `no-restricted-imports` block for one source folder.
 *
 * @param {string} files - the folder glob the block applies to.
 * @param {Array} patterns - rule patterns: `{ group }` for package globs and
 * `{ regex }` for import-specifier regular expressions.
 * @param {string} message - the boundary explanation shown on a violation.
 * @returns {object} an ESLint flat-config block.
 */
function boundaryBlock(files, patterns, message) {
  return {
    files: [files],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: patterns.map((pattern) => ({
            ...pattern,
            caseSensitive: true,
            message,
          })),
        },
      ],
    },
  };
}

/**
 * `no-restricted-imports` does not see `import()`: the same specifier rule for it.
 *
 * @param {string} regex - import-specifier regular expression, as in `boundaryBlock`.
 * @param {string} message - the boundary explanation shown on a violation.
 * @returns {Array} the `no-restricted-syntax` rule entry.
 */
function dynamicImportRule(regex, message) {
  return ["error", { selector: `ImportExpression[source.value=/${regex.replaceAll("/", "\\u002F")}/]`, message }];
}

// The contracts are the only path of the chat that `src/ui` takes, by package name or by relative path.
const chatBeyondShared = "^@decaf-ts/harness-chat(?!/shared$)(?:/|$)|(?:^|/)plugins/chat/src/(?:ui|backend)(?:/|$)";
const chatBeyondSharedMessage = "src/ui may import only @decaf-ts/harness-chat/shared";
// `src/ui` is browser code: never a back-end folder, by relative path or package entry.
// The story mock app and its test catalog helpers mirror the frontend shell on purpose.
// It reads the chat engine token from the light entry of the chat plugin, as the application does.
const chatStories =
  "^@decaf-ts/harness-chat(?!/shared$)(?!/ui/shell$)(?:/|$)|(?:^|/)plugins/chat/src/(?:ui|backend)(?:/|$)";
const chatStoriesMessage =
  "the story mock app and its test support may import only @decaf-ts/harness-chat/shared and @decaf-ts/harness-chat/ui/shell";
const uiBackendBoundary = [
  { regex: "^(?:\\.\\./)+(?:src/)?backend(?:/|$)" },
  { group: ["@decaf-ts/harness-*/backend"] },
];
const uiFrontendBoundary = [{ regex: "^(?:\\.\\./)+(?:src/)?frontend(?:/|$)" }];
const uiBoundaryMessage =
  "src/ui may import only plugin shared/ui entries, @decaf-ts/harness/shared, @harness/* and external packages";

/**
 * The `no-restricted-imports` rule of `src/ui`: its boundary patterns plus the chat contracts rule.
 *
 * @param {Array} patterns - boundary patterns for this folder kind.
 * @param {boolean} includeChat - whether the chat contracts rule is added.
 * @param {string} chatRegex - the chat imports this block refuses.
 * @param {string} chatMessage - the explanation shown for those imports.
 * @returns {Array} the `no-restricted-imports` rule entry.
 */
function uiBoundaryRule(patterns, includeChat = true, chatRegex = chatBeyondShared, chatMessage = chatBeyondSharedMessage) {
  return [
    "error",
    {
      patterns: [
        ...patterns.map((pattern) => ({
          ...pattern,
          caseSensitive: true,
          message: uiBoundaryMessage,
        })),
        ...(includeChat
          ? [
              {
                regex: chatRegex,
                caseSensitive: true,
                message: chatMessage,
              },
            ]
          : []),
      ],
    },
  ];
}

export default [
  { files: ["**/*.{js,mjs,cjs,ts}"] },
  {
    ignores: [
      "lib",
      "bin",
      "build",
      "**/build",
      "**/build/**",
      "dist",
      "**/dist",
      "**/angular-lib",
      "**/angular-lib/**",
      "**/.dsh-screens",
      "**/.dsh-screens/**",
      "docs",
      "**/.angular",
      "**/.angular/**",
      "upstream",
      "gulpfile.js",
      "workdocs",
      "**/workdocs/**",
      "**/workdocs",
      "tools/vendor",
      "**/.vendor/**",
      "**/vendor/**",
      "!src/**/*",
      "!tests/**/*",
      "tests/bundling/**/*",
      "tests/web/**/*",
      "src/**/*.js",
    ],
  },
  { languageOptions: { globals: globals.browser, parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  { files: ["bench/**/*.mjs"], languageOptions: { globals: { ...globals.node } } },
  {
    // Node-executed CommonJS fixtures and bins: `require`, `process`,
    // `__dirname`, `Buffer`, etc. are language-level globals here.
    files: ["**/*.cjs"],
    languageOptions: { globals: { ...globals.node } },
  },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,
  {
    rules: {
      // '@typescript-eslint/interface-name-prefix': 'off',
      // '@typescript-eslint/explicit-function-return-type': 'off',
      // '@typescript-eslint/explicit-module-boundary-types': 'off',
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["**/workdocs/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // `require` is the only import form a `.cjs` file can use; the
    // typescript-eslint recommended ruleset above bans it, so re-disable it
    // after that ruleset for CommonJS fixtures, bins and config files.
    files: ["**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // One boundary block per source folder. `src/shared` is the leaf and stays
  // free of Node, Nest, Angular and any relative path that leaves it; each
  // other folder may import only the layers below it. A forbidden folder name
  // matches at a path boundary (a following `/` or the end of the specifier),
  // so both `../server/env` and `../server` are rejected; `src/` may sit
  // between the `../` run and the folder name (`../../src/server`).
  boundaryBlock(
    "src/shared/*.ts",
    [
      { regex: "^(node:|@nestjs/|@angular/)" },
      { regex: "^\\.\\.(?:/|$)" },
    ],
    "src/shared must stay pure: no node:*, @nestjs/*, @angular/*, and no relative import outside src/shared"
  ),
  {
    ...boundaryBlock(
      "src/shared/**/*.ts",
      [
        { regex: "^(node:|@nestjs/|@angular/)" },
        { regex: "^\\.\\./\\.\\.(?:/|$)" },
      ],
      "src/shared must stay pure: no node:*, @nestjs/*, @angular/*, and no relative import outside src/shared"
    ),
    // The top-level block above is stricter; keep it from being overridden.
    ignores: ["src/shared/*.ts"],
  },
  boundaryBlock(
    "src/backend/core/**/*.ts",
    [
      {
        regex:
          "^(?:\\.\\./)+(?:src/)?(?:backend/)?(?:server|plugins|sdk|acp|cli|bin)(?:/|$)",
      },
      { group: ["@decaf-ts/harness-*"] },
    ],
    "src/backend/core may import only src/shared and external packages"
  ),
  boundaryBlock(
    "src/backend/plugins/**/*.ts",
    [{ regex: "^(?:\\.\\./)+(?:src/)?(?:backend/)?(?:server|sdk|acp|cli)(?:/|$)" }],
    "src/backend/plugins may import src/backend/core and src/shared, not src/backend/server, src/backend/sdk, src/backend/acp or src/backend/cli"
  ),
  boundaryBlock(
    "src/backend/server/**/*.ts",
    [{ regex: "^(?:\\.\\./)+(?:src/)?(?:backend/)?(?:sdk|acp|cli)(?:/|$)" }],
    "src/backend/server may import src/backend/plugins, src/backend/core and src/shared, not src/backend/sdk, src/backend/acp or src/backend/cli"
  ),
  boundaryBlock(
    "src/backend/sdk/**/*.ts",
    [{ regex: "^(?:\\.\\./)+(?:src/)?(?:backend/)?(?:acp|cli)(?:/|$)" }],
    "src/backend/sdk may import src/backend/server, src/backend/plugins, src/backend/core and src/shared, not src/backend/acp or src/backend/cli"
  ),
  boundaryBlock(
    "src/backend/acp/**/*.ts",
    [{ regex: "^(?:\\.\\./)+(?:src/)?(?:backend/)?(?:core|server|plugins)(?:/|$)" }],
    "src/backend/acp may import only src/backend/sdk and src/shared"
  ),
  boundaryBlock(
    "src/backend/cli/**/*.ts",
    [{ regex: "^(?:\\.\\./)+(?:src/)?(?:backend/)?(?:core|plugins)(?:/|$)" }],
    "src/backend/cli may import src/backend/server, src/backend/sdk, src/backend/acp and src/shared, not src/backend/core or src/backend/plugins"
  ),
  // The Angular app lives at `src/frontend/src/app`, so a three-level climb
  // from the app root (`../../../backend`) already lands in the repository
  // `src/`; the literal `src/` segment is therefore optional after the climb.
  // Every back-end folder sits under `backend`, so that one name covers them
  // all; `../../plugins/...` stays app-local (`src/frontend/src/app/plugins`)
  // and the approved `plugins/creator/src/shared` import stays allowed.
  boundaryBlock(
    "src/frontend/src/**/*.ts",
    [
      { regex: "^(?:\\.\\./)+(?:src/)?backend(?:/|$)" },
      { group: ["@decaf-ts/harness-*/backend"] },
    ],
    "the frontend may import only @decaf-ts/harness/shared, plugin shared/ui entries and @decaf-ts/harness-plugin-sdk"
  ),
  // The chat is a plugin: `src/ui` takes only its contracts. The frozen `src/ui/agent` and the at-file
  // composer use its components until they are deleted; the story mock app and its test catalog
  // helpers mirror the frontend shell on purpose.
  {
    files: ["src/ui/**/*.ts"],
    rules: {
      "no-restricted-imports": uiBoundaryRule([
        ...uiBackendBoundary,
        ...uiFrontendBoundary,
      ]),
      "no-restricted-syntax": dynamicImportRule(chatBeyondShared, chatBeyondSharedMessage),
    },
    ignores: [
      "src/ui/agent/**",
      "plugins/files/src/ui/undrawn/at-file-composer/**",
      "src/ui/stories/**",
      "src/ui/testing/**",
    ],
  },
  {
    files: [
      "src/ui/agent/**/*.ts",
      "plugins/files/src/ui/undrawn/at-file-composer/**/*.ts",
    ],
    rules: {
      "no-restricted-imports": uiBoundaryRule(uiBackendBoundary, false),
    },
  },
  {
    files: ["src/ui/stories/**/*.ts", "src/ui/testing/**/*.ts"],
    rules: {
      "no-restricted-imports": uiBoundaryRule(uiBackendBoundary, true, chatStories, chatStoriesMessage),
      "no-restricted-syntax": dynamicImportRule(chatStories, chatStoriesMessage),
    },
  },
];
