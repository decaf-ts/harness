# Review: BUG-22-12-2026-25 settings section is loaded twice

Reviewed commits: `fa64ddc`, `e77934c`, `aed2e48`, `6882294`, report `9e13a5a` (three files: `settings-menu.component.ts`,
`main.component.ts`, `main.component.spec.ts`). Small-fix playbook: 3 files against base `cf2abe2`, no one-way door,
diff touches only the named layer, no sensitive data in the commits.

Compiling state: HEAD does not compile because of parallel work (files-tab move, `TS2307` in
`src/ui/harness/public-api.ts:301` and the files plugin specs). Reviewed and ran on a scratch copy of `6ed0d3a`
(6ed0d3a is the last commit before that move) with the three files from `6882294`; node_modules linked, own temp
API (`HARNESS__PORT=37916`, own `HARNESS__HOME`/`PERSISTENCE__ROOT`, plugins workflow/providers/files enabled) and
its own `ng serve` on 4391.

## Gates run

- Proof at the task head (scratch): `NO_COLOR=1 npm run test:frontend -- 'src/app/components/main/main.component.spec.ts'`
  -> 31 passed (31), "one save at a time" and "pages kept by the router outlet" included.
- Regression test fails before the fix: old `settings-menu.component.ts`/`main.component.ts` (`6ed0d3a`) with spec
  `fa64ddc` -> 3 failed | 26 passed (29); same three failures as `evidence/before-spec.txt`.
- Typecheck: `npx tsc -p tsconfig.app.json --noEmit` and `-p tsconfig.spec.json` in the scratch copy -> clean.
- Live (scratch frontend + isolated API), scripts run from this folder:
  - `twice.cjs`: one load per navigation, return 1 GET, back 1 GET, `late second read {"ok":true,...}`.
  - `side.cjs`: 11 visible settings links before/after returning (0 expected only after `/home`).
  - `focus.cjs`: `during BODY after Update`; a field focused during the save keeps focus (`after heroHeadline`).
  - Extra probe (quick section changes, back/forward, direct reload, leave/return): one section GET per
    navigation, links stay 11 inside settings, 0 on `/home`, direct `/settings/workflow` sends 1
    `/workflow/settings` read (the extra `GET /settings` on a fresh load is the application preferences read).
- Doc fix commit `64281d1`: `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` clean; `tsconfig.spec.json`
  has errors only in unrelated `src/app/transport/harness-agent-command.transport.spec.ts`; `npx eslint` on the
  file clean.

## Findings

None.

## DOC FIXED

- `src/frontend/src/app/components/main/main.component.spec.ts:3` - module JSDoc linked `SettingsMenuComponent` as the
  section publisher; now `SettingsMenuService` publishes it and the component only starts the service.

## Notes

- `evidence/twice.cjs` wraps `SettingsMenuComponent.prototype.loadMain`, which no longer exists; its `calls`
  field is now always empty. The GET counts and the late-read scenario still prove the behaviour.
- `PARITY.md` settings row still describes settings page behaviour accurately; no line became false.

Token report: not available.

APPROVED
STATUS: DONE
