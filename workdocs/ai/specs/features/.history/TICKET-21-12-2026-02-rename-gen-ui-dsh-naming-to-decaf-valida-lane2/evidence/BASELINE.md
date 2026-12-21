# Planner baseline - lane 2 rename (2026-12-21)

Base commit: `cf7d325230df8f697295a87bbe5ed4c188410364` (branch `task/genui-2f58d598`, worktree
`/home/demerson/development/pdm/harness/.claude/worktrees/genui`). Working tree at measurement:
clean except the generated `src/frontend/src/environments/environment.ts` and untracked evidence
folders from prior flows.

| Gate | Command | Result |
| --- | --- | --- |
| Gen-ui plugin build | `npm --workspace @decaf-ts/harness-genui run build` | exit 0, 5.0 s |
| Server/library typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0, 2.9 s |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 345 errors, all TS6059; 0 other, 2.8 s |
| Scoped lint | `npx eslint plugins/gen-ui/src --no-warn-ignored` | exit 0 |
| Scoped lint | `npx eslint tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui --no-warn-ignored` | exit 0 |
| Scoped lint | `npx eslint src/ui/gen-ui/fence.ts --no-warn-ignored` | exit 0; broader `src/ui/gen-ui` has pre-existing `no-control-regex` error in `mermaid-safe.spec.ts` and warning in `schedule-data.ts` |
| Unit + integration scoped | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" npx jest tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui/genui-contract.test.ts tests/integration/server/genui-plugin-boot.test.ts tests/integration/server/genui-plugin-inactive.test.ts tests/integration/server/genui-plugin-default.test.ts tests/integration/server/genui-fence-feedback.test.ts tests/integration/server/genui-plugin-v2.test.ts tests/integration/server/genui-actions-assets.test.ts --verbose` | 18 suites, 166 tests passed, 16.4 s |
| Checks build line | `validate_checks.py <spec>/checks.md --execute` | exit 0, 12.2 s |

## Pre-existing failures / not measured

- `tests/unit/frontend/gen-ui/schedule-data.test.ts` fails at base (`safeScheduleColor › accepts
  literal colours and host tokens`, expected `var(--dcf-static-harness-400)`, received
  `undefined`) because the test imports the linked `@decaf-ts/for-angular/gen-ui` build; not
  touched by this task and excluded from the `Run jest` line.
- `npm run lint` crashes before linting on missing `angular-eslint` (`BUG-20-12-2026-02`), so scoped
  eslint is the lint gate.
- `src/ui/**/*.spec.ts` do not run in the Jest program (`TICKET-20-12-2026-04`).
- `tests/integration/server/saa-3804-background-flows.test.ts` and
  `tests/integration/server/p9v-plugin-contributions-live.test.ts` boot every workspace plugin;
  only 7 of 27 plugin lib builds exist in this worktree and `.provider`/`.apiKey` are absent, so
  they are not runnable at base. They are updated statically (`validate_decaf_ui`) and the
  reviewer checks the diff; their genui subset is covered by the six runnable integration suites.
- Full `npm run test:unit` / `npm run test:integration` were not measured (heavy; prior flow
  recorded 28 environmental failures from unbuilt plugins).

## Baseline greps (ticket verification)

- `grep -rln validate_dsh_ui` (exclusions: node_modules, dist, .git, upstream, graphify-out,
  workdocs/ai): 21 files (ticket listed 20; `tests/integration/server/genui-plugin-default.test.ts`
  is the extra one).
- `grep -rlE "dsh-ui"` with the same exclusions plus `.history`: 47 files (46 outside
  `workdocs/ai`), including the docs, i18n and test files listed in the ticket.
- `plugins/gen-ui/src/shared/genui/i18n/en.ts` and `zh.ts`: 20 `dsh-ui` lines each.
