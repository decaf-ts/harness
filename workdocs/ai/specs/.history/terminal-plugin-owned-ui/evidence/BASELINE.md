# Baseline

Measured by the planner on 2026-12-21 at base `97e8125`, on the real checkout. The implementer does not re-measure it.

| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | seconds |
| plugin typecheck | `npx tsc -p plugins/terminal/tsconfig.json --noEmit` | exit 0 | seconds |
| frontend typecheck (app, spec, browser-app) | `npx tsc -p <config> --noEmit --rootDir ../..` in `src/frontend` | exit 0, all three | about 3 s each |
| scoped lint | `npx eslint plugins/terminal src/ui/terminal tests/unit/structure tests/unit/plugins` | exit 0 | seconds |
| terminal frontend specs (the pin) | `npm run test:frontend -- '../ui/terminal/**/*.spec.ts' 'src/app/plugins/terminal-panel*.spec.ts'` | 5 files, 30 tests passed | 15 s |
| whole frontend run | `npm run test:frontend` | 13 files, 51 tests passed; no spec reaches `plugin-settings.registry.ts` or `WorkspacePageModel.ts` | under a minute |
| unit | jest `tests/unit/structure`, `tests/unit/plugins/terminal`, `plugin-ui-exports`, `model-decoration-metadata` | 11 suites, 77 tests passed | 3 s |
| server | jest `tests/integration/terminal` and the four server suites of `Run server` | 9 suites, 21 tests passed | 6 s |
| override and manifest suites | jest `tests/integration/server/terminal-approval-timeout.test.ts`, `tests/unit/plugins/with-ai-dependency-edge.test.ts` | 2 suites, 6 tests passed | seconds |
| app build | `npx ng build harness-client --output-path <scratch>` in `src/frontend` | exit 0 | 11 s |

Already red at the base, not this task's gates:

- `npm run lint` over the whole repository: 7805 errors, almost all in `angular-lib/`.
- frontend `tsc` without `--rootDir ../..`: only `TS6059` (sources outside `rootDir`), 372 in the app config and 10 in the spec config.

The unfiltered frontend test list (`ng test harness-client --watch=false --list-tests`) shows no file
outside `src/app`: the terminal specs run today only when their path is passed. The glob in
`tsconfig.spec.json` typechecks them and does not make the runner discover them.

Compiled stylesheet of the base build, comments removed, for the AFTER comparison:

```
65dc15df3c5f8f9b4bc6b0e0e39115f1bb42bde74dbd6f19a6f0d27dbcbec935
```

Command: `perl -0pe 's#/\*.*?\*/##gs' <out>/browser/styles.css | sha256sum`. The parallel browser task can
change this file too; a difference is read, not refused.
