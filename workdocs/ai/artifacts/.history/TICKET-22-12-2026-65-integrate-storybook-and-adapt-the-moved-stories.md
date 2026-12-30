---
author: claude/sonnet-5.5
session: for-angular-storybook-handover
date: 2026-12-22
resolved_by: "claude/claude-opus-5-6"
resolved_session: "cb063c12-582b-4d62-ae5f-020f42692857"
resolved_at: "2026-12-24"
resolution: "fixed"
---

# Integrate Storybook in the harness and adapt the stories moved from for-angular

## Context

The owner is deleting these entry points from `for-angular` (`/home/demerson/development/pdm/decaf/decaf-ts/for-angular`):
`src/files`, `src/gen-ui`, `src/primitives`, `src/slots`, `src/harness-ui`. Their components already live in
the harness (`src/ui/{files,gen-ui,slots,harness,agent}`, exposed through the `@harness/*` aliases in
`src/frontend/tsconfig.json`). The owner moves the stories of those entry points (except `primitives`) to
`src/stories` in this repository **himself**: this ticket does not move, copy or delete any story. It covers
making Storybook run here and fixing the imports so the moved stories work.

## Scope

Moves (counts checked in `for-angular/src/stories` on 2026-12-22; each `*.stories.ts` has a `*.stories.spec.ts`
unless noted):

| Entry point | Stories | Specs | Folder in for-angular |
| ----------- | ------- | ----- | --------------------- |
| `files` | 4 (`at-file-composer`, `at-file-dock`, `at-file-picker`, `at-file-settings`) | 4 | `src/stories/files/` |
| `gen-ui` | 17 (`genui-*`; `genui-renderers.stories.ts` has no spec) | 16 | `src/stories/gen-ui/` |
| `slots` | 1 (`slot-outlet`) | 1 | `src/stories/slots/` |
| `harness-ui` | 41 (`harness-*`) | 41 | `src/stories/harness-ui/` |
| Total | 63 | 62 | |

Stays out: `primitives` (`src/stories/primitives/primitives.stories.ts`, 1 story, no spec). No loose story in
`src/stories/` imports these entry points.

Shared helpers the stories import (all stay in for-angular; the harness needs its own copy or equivalent):

- `src/stories/utils/story-meta.ts` (`getStoryMeta`, imported by 63 stories; pulls `DcfCardComponent`, `DcfContainerComponent`, `IonApp`/`IonContent`), `contants.ts`, `types.ts`
- `src/stories/utils/dark-mode.ts` (`darkModeTemplate`)
- `src/stories/utils/harness-story-data.ts` (+ spec, imported by 26 stories)
- `src/stories/utils/graph-backend-mock.ts` (check whether the moved stories use it)
- `src/harness-ui/testing/harness-fixtures.ts` (5 stories import it through `../../harness-ui/testing/harness-fixtures`)
- `DcfThemeToggleButtonComponent` from `src/lib/components/utils/theme-toggle/` (61 stories import it by relative path)

Third-party imports seen in the moved stories: `storybook/test`, `@storybook/angular-vite`, `rxjs`,
`@angular/common/http`, `@angular/forms`, `echarts`, `node:fs`, `node:path` (in specs), and the entry points
`@decaf-ts/for-angular/{harness-ui,gen-ui,files,slots,terminal}`.

## Pattern: how for-angular integrates Storybook

- `.storybook/main.ts`: `@storybook/angular-vite` framework; `stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)']`;
  addons `@storybook/addon-docs`, `@storybook/addon-a11y`; `staticDirs` for `src/assets` (`/assets`) and
  `node_modules/flatpickr/dist` (`/flatpickr`); `viteFinal` with a zone.js async/await downlevel plugin
  (`dcf:zone-async-await`, also in `optimizeDeps.rolldownOptions`), `shimMissingExports`, `external: ['pdf-parse']`,
  `output.keepNames`, and `resolve.alias` replicating the tsconfig `paths` (Vite does not read them).
- `.storybook/preview.ts`: `tags: ['autodocs']`; toolbar `colorScheme` global toggling `dcf-palette-dark` on `<html>`;
  decorators providing zone change detection, `provideHttpClient`, the i18n loader and `TranslateModule`,
  `provideDecafEnvironment`, `provideDecafDynamicComponents`, `provideRouter([], withDisabledInitialNavigation())`,
  `provideIonicAngular`, `provideDecafDarkMode`; `moduleMetadata({ imports: [IonApp] })`; a wrapper decorator adding
  `<ion-app>` unless the story template already has one; side-effect import of the components barrel so `@Dynamic`
  components register.
- `.storybook/preview-head.html` (`window.ENV` stub, UA button reset in `@layer base`, flatpickr CSS link),
  `.storybook/tsconfig.json` (extends `tsconfig.app.json`), `.storybook/typings.d.ts`.
- `package.json` scripts: `storybook` = `ng run for-angular:storybook`, `storybook:build` = `ng run for-angular:build-storybook`.
  `angular.json` targets use `configDir: ".storybook"` and a `styles` list (`src/assets/main.scss`, `src/tailwind.css`,
  gridstack and flatpickr CSS, `src/app.scss`, `src/assets/theme/variables.scss`, the graph theme and
  `src/assets/theme/overrides/ionic.scss`).
- devDependencies (names and versions): `storybook` ^10.6.0, `@storybook/angular-vite` ^10.6.9,
  `@storybook/addon-docs` ^10.6.0, `@storybook/addon-a11y` ^10.6.0, `eslint-plugin-storybook` ^10.6.0
  (ESLint extends `plugin:storybook/recommended`).
- Conventions (skill `workdocs/ai/skills/decaf-angular-storybook/SKILL.md` in for-angular): story titles
  `Libraries/<Group>/<Name>` (here `Libraries/Files`, `Libraries/Gen UI`, `Libraries/Harness`, `Libraries/Slots`;
  keep them unchanged); every story file has a `*.stories.spec.ts` asserting the meta title, the component and
  every exported story, run by the Vitest suite; stories build their meta with `getStoryMeta` and end with a
  `Dark mode` story.
- Stories reach the library through `@decaf-ts/for-angular` / `@decaf-ts/for-angular/<entry>` (aliased in
  `main.ts` to `src/lib/public-apis.ts` and `src/<entry>/public-api.ts`).

## Current state of the harness (read-only check, 2026-12-22)

- No `.storybook/`, no `src/stories/`, no Storybook script or devDependency in the root `package.json`.
- Angular 21 (`@angular/core` ^21.2.17), `@ionic/angular` ^9.1.1 and Tailwind ^4.3.5 are present. The Angular app is
  `src/frontend` (own `angular.json`, `tsconfig.json`, `src/tailwind.css`, `src/global.scss`, `src/theme/variables.scss`,
  `../ui/harness/styles/variables.css`) and uses the Vitest runner in `src/frontend/src/vitest.config.ts`.
- `@decaf-ts/for-angular` ^1.7.2 is a regular dependency. `src/frontend/tsconfig.json` maps `@harness/ui`,
  `@harness/files`, `@harness/slots`, `@harness/gen-ui` and `@harness/agent` to `src/ui/*/public-api.ts`.

## Steps

1. Add `.storybook/` (`main.ts`, `preview.ts`, `preview-head.html`, `tsconfig.json`, `typings.d.ts`) modelled on
   for-angular, plus the five devDependencies above (versions as listed; if the harness cannot resolve `^10.6.x`,
   report instead of downgrading silently).
2. Wire the Angular target: either `storybook`/`build-storybook` targets in `src/frontend/angular.json` or
   Vite-only scripts, with the same `styles` order as the frontend app (Tailwind, harness variables, global, theme)
   and the ionic overrides; add `storybook` and `storybook:build` scripts to `package.json`.
3. Rebuild `preview.ts` for the harness providers (translation loader, environment, dynamic components registry,
   Ionic, dark mode) using what `src/frontend/src/app` provides, not for-angular's `src/lib/...` paths.
4. Port the helpers listed in Scope into `src/stories/utils/` (or reuse harness equivalents) and the
   `harness-fixtures` module next to `src/ui/harness`.
5. Adjust the imports of the moved stories and specs (below).
6. Add the story specs to the harness test run and a CI/script check as in for-angular (the spec suite must
   cover `src/stories/**`; if a separate script is needed, add it to `package.json`).

## Import adjustments

- `@decaf-ts/for-angular/harness-ui` (78 imports) -> `@harness/ui`.
- `@decaf-ts/for-angular/gen-ui` (22) -> `@harness/gen-ui`; `@decaf-ts/for-angular/files` (8) -> `@harness/files`;
  `@decaf-ts/for-angular/slots` (2) -> `@harness/slots`.
- `@decaf-ts/for-angular/terminal` (1 story): terminal lives in `plugins/terminal` here
  (`@decaf-ts/harness-terminal/ui`); decide per story.
- `../../lib/components/utils/theme-toggle/theme-toggle-button.component` (61): relative into for-angular `src/lib`; switch
  to the `@decaf-ts/for-angular` public export if `DcfThemeToggleButtonComponent` is exported there, else the harness copy.
- `../../harness-ui/testing/harness-fixtures` (5): relative into the removed entry point; replace with the harness location.
- `../utils/story-meta`, `../utils/dark-mode`, `../utils/harness-story-data`: keep relative only after step 4 puts them
  in `src/stories/utils/`. `story-meta.ts` itself imports `src/lib/components` (alias `src/`) and a relative
  `../../lib/components/container/container.component`; both must point to `@decaf-ts/for-angular`.
- Storybook `main.ts` aliases must cover `@harness/*` (mirror the `paths` of `src/frontend/tsconfig.json`).
- Sibling imports (`./slot-outlet.stories`, `./at-file-dock.stories`, ...) stay as they are if the owner keeps the
  per-entry subfolders.

## Acceptance criteria

- `npm run storybook` starts in the harness and lists every moved story under the same titles.
- All 63 moved stories render without console errors (a smoke run through the Storybook build is enough).
- The 62 story specs pass under the harness test command; the Storybook build passes.
- No path pointing at for-angular remains in `src/stories` (`grep -rn "for-angular/src\|\.\./\.\./lib\|\.\./\.\./harness-ui"`
  returns nothing); only the published `@decaf-ts/for-angular` entry points and `@harness/*` aliases are used.
- Lint passes with `plugin:storybook/recommended`.

## Notes

- The owner moves the story files himself; this ticket starts when they are in `src/stories`.
- Not verified here: whether `@decaf-ts/for-angular` ^1.7.2 exports `DcfThemeToggleButtonComponent`, the contents of
  `graph-backend-mock.ts` usage by the moved stories, and whether Storybook 10.6 resolves with the harness lockfile.
