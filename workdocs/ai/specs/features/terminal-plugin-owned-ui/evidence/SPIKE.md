# Spike: the move, done once on a throwaway copy

The planner moved the files on a copy of the tracked files in a scratch folder, to find what breaks. The repository
was not touched. The transport token, the new specs, the package manifest and the documents were not part of the spike.

| Finding | Proof | Consequence |
| --- | --- | --- |
| Mapping `@decaf-ts/harness-terminal/ui` straight to the source passes the three frontend typechecks | exit 0 with `--rootDir ../..` | no `terminal-ui.d.ts` shim |
| `angular.json` test option `include: ["**/*.spec.ts", "../../../plugins/terminal/src/ui/**/*.spec.ts"]` makes the runner list the moved specs | `--list-tests` named the three files | the pattern is relative to `src/frontend/src` |
| The 30 pinned tests pass from the new paths | 5 files, 30 tests passed | the `@harness/terminal` alias in `vitest.config.ts` can go |
| `ng build` FAILS after the move: the `peer-dedup` plugin of `src/frontend/esbuild.config.mjs` tries to resolve `@decaf-ts/harness/shared` from `node_modules`, where it does not exist, for importers under `plugins/` | build error at `terminal-pty.client.ts` | return `undefined` for `@decaf-ts/harness/shared`, so the TypeScript path resolves it; with that the build passes and holds one `HarnessError` class |
| The plugin `tsc` build FAILS with `src/ui` in it: `@decaf-ts/harness/shared` is outside `rootDir` (13 errors) | `build-scripts` aborted | `exclude` `src/ui` in `plugins/terminal/tsconfig.json`; the build then passes |
| Without the shims and `src/ui`, `lib/esm` holds only `backend`, `shared`, `index.js` | listing after the build | `./bundle` and `./ui` in `exports` need new targets |
| `shared/models/TerminalSettings.ts` imports `shared/config.ts` | source | moving the config needs a shared defaults constant |
| `backend/pty/types.ts` and the UI session file declare the same frame names | source | declare them once in `shared/contracts.ts`, in the UI shape (`type`, `totalLines`, `signal` optional, `signal` as `string`); both sides compile |
| Four suites of `tests/unit/plugins/terminal` and `model-decoration-metadata.test.ts` import the root shims | `grep` | point them at `shared/` and `backend/`; they pass |
| The compiled stylesheet has the same rules with the old and the new `@source` line | `diff` showed only path comments | a green build does not prove the `@source` line; C8 reads it |
