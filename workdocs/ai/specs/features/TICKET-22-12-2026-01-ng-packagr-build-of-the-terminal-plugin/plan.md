# The terminal ui entry is an Angular package

**Approved**: pending - no owner words approve this plan yet

## Problem

`@decaf-ts/harness-terminal/ui` promises a terminal and does not deliver it. An application outside this
repository that installs the plugin gets the settings models from that subpath, not `TerminalComponent`,
`TERMINAL_PTY_TRANSPORT`, `provideTerminalPtyTransport` or `TerminalPtyClient`. Only the app of this
repository has them, because it compiles the source. Evidence: `TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin` and `evidence/SPIKE.md`.

When this ships, an Angular application with no harness installs the plugin, provides its own transport and
shows a working terminal. The app of this repository does not change.

## Skills

- `harness-plugin`, `harness-ui-components` (`workdocs/ai/skills`): plugin manifest, build and ui layout rules.
- `decaf-angular-consumer` (`workdocs/ai/skills`): what an app that uses `@decaf-ts/for-angular` must wire.
- `decaf-angular-testing` (`workdocs/ai/skills`): the moved assertion in the client spec.
- `skt-code-documenter` (global): comments of the build script and the changed classes.

## Shape

This reuses the sources, `src/ui/ng-package.json` and the `shared` build as they are, and adds one build step
written once for every plugin. No rule that changes an outcome for a user is added; the package rules run in
`tests/unit/structure`.

1. `plugins/terminal` `build` (exists) runs `build-scripts` for `shared` and `backend`, then `bin/build-plugin-ui.mjs`
2. `bin/build-plugin-ui.mjs` (new) copies `src/ui` to a stage folder and rewrites `../shared/...` to `<package>/shared`
3. `ng-packagr` (door 2) compiles the stage in partial mode with `plugins/tsconfig.ui.json` (new)
4. out: `dist/ui/fesm2022/<package>-ui.mjs` and `.d.mts`, served by `exports["./ui"]` (door 1)
5. `tests/fixtures/plugin-ui-consumer` (new) imports the built entry with its own transport

```mermaid
flowchart LR
    B["1. plugin build"] --> S["2. bin/build-plugin-ui.mjs"]
    S --> P["3. ng-packagr with plugins/tsconfig.ui.json"]
    P --> E["4. dist/ui, exports ./ui"]
    E --> C["5. plugin-ui-consumer"]
    X["app of this repository"] -->|"TypeScript paths, source"| U["src/ui"]
    U --> S
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `HarnessTerminalHttpError` and `HarnessTerminalClientError` extend `TerminalError`, not `HarnessError`; code and name stay |
| package | `./ui` is an ESM Angular entry: Node and CommonJS readers use `./shared`; peer `@decaf-ts/harness` goes, `tslib` comes |
| readers | `plugin-ui-exports.test.ts` loads `./ui` in Node and moves to `./shared`; `GET /plugins/terminal/ui/index.js` serves the new file; the app reads the source and sees nothing |
| stored data | nothing to migrate |

Data: none - no stored entity is touched.

## Surface

None - no route is added and no signature changes.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Package subpath `./ui` | `"./ui": "./dist/ui/fesm2022/decaf-ts-harness-terminal-ui.mjs"` with `decaf-ts-harness-terminal-ui.d.mts` beside it, and `"files": ["lib", "dist/ui"]` | a `{ types, default }` object: `build-scripts` rewrites `exports` on every build and drops the `types`; seen in the spike |
| 2. Dev dependency `ng-packagr` | `"ng-packagr": "^21.2.7"` in the root `devDependencies` | `@angular/build:library`, which npm names as its replacement: it exists only from Angular 22 and this repository is on 21. `ngc` alone: it does not compile the SCSS and leaves extensionless imports |
| 3. Shared code stays outside the entry | the entry imports `@decaf-ts/harness-terminal/shared` | bundling `src/shared` in it: an app that uses both subpaths gets two `TerminalSettings` classes |
| 4. Base class of the client errors | `class HarnessTerminalHttpError extends TerminalError` | keeping `HarnessError`: the outside app would need `@decaf-ts/harness`, and the published 0.4.0 has no `./shared` |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The plugin build makes the entry (P1)

`npm --prefix plugins/terminal run build` leaves an importable Angular entry.

**Acceptance Criteria**

1. WHEN the plugin is built THEN `dist/ui` SHALL hold exactly `README.md` and, in `fesm2022`, the `.mjs`, `.mjs.map` and `.d.mts` of `decaf-ts-harness-terminal-ui`
2. The entry SHALL import only packages that the plugin manifest declares in `dependencies` or `peerDependencies`, and its own `./shared`
   - `@decaf-ts/harness/shared` → violation; a relative path → violation; `tslib` → declared peer
3. WHEN the plugin is built twice THEN its `package.json` SHALL stay byte for byte the same
4. The entry SHALL export the names `src/ui/public-api.ts` exports
5. The lock file SHALL gain packages and lose or change none, apart from the root `devDependencies` and the `plugins/terminal` entry

### S2: An outside app uses it (P1)

A consumer with no harness shows the terminal.

**Acceptance Criteria**

6. WHEN the consumer fixture is built THEN the Angular build SHALL exit 0, resolving `@decaf-ts/harness-terminal/ui` through the package manifest and no TypeScript path
7. WHEN a user types `echo outside-ok` in the consumer THEN the screen SHALL show `outside-ok` and the status `Connected`, with no request to `/terminal/pty`
8. The `TerminalSettings` of `./ui` and of `./shared` SHALL be the same class in the consumer

### S3: This repository does not notice (P1)

**Acceptance Criteria**

9. The app SHALL keep compiling `src/ui` from source: the three typechecks and the application build exit 0
10. The terminal frontend specs SHALL pass, with the client errors checked against `TerminalError`
11. The server suites of the terminal and the plugin ui route SHALL pass
12. WHEN `npm run build:plugins` runs THEN it SHALL exit 0
13. The settings class check of the six plugins SHALL pass, the terminal one through `./shared`

### S4: The recipe is written down (P2)

**Acceptance Criteria**

14. The `harness-plugin` skill SHALL give the steps to add the ui build to another plugin, and the terminal `README.md` SHALL list what an outside app installs and provides
    - no document says the published `./ui` has no component

## Out of scope

| Excluded | Why |
| --- | --- |
| Building the ui of the other plugins | asked: recipe only |
| Publishing `@decaf-ts/for-angular` or the plugin, and version bumps | owner; see the open questions |
| Shipping default colours and texts with the plugin | open question 2 |
| Repairing `npm ci` | `BUG-21-12-2026-23` |
| Moving to `@angular/build:library` | needs Angular 22 |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Deprecated tool | use `ng-packagr` 21 | the only library builder Angular 21 supports; one script holds it, so the swap is local | n |
| Proof of the consumer | a fixture in `tests/fixtures`, built with the repository's `node_modules` | about 3 s and offline; the packed plugin in a clean app was proven once in the spike | n |
| `./ui` in Node | not supported any more | an Angular entry cannot load there; `./shared` has the same models | n |
| Range of the peer `@decaf-ts/for-angular` | stays `^1.7.2` until question 1 is answered | the version that has the components does not exist yet | n |

**Open questions:**

1. Which version of `@decaf-ts/for-angular` will publish `DcfButtonComponent`, `DcfIconComponent` and `TerminalEmulatorComponent`? The published 1.7.2 has none of them. (blocks go-live)
2. Do the colours and texts of the terminal ship with the plugin, or does the outside app provide them? (open)

## Differences from the source

None - the source is a ticket, no screen is drawn

## Sources

- `workdocs/ai/artifacts/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin.md` - task source
- `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` sections 3.3 and 5 - `./ui` as `dist/ui` and a consumer app
- `evidence/SPIKE.md`, `evidence/recipe/` - what was run and the files that worked
