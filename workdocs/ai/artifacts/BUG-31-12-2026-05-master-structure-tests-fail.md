# BUG: suites fail on code coming from master/account-login

- **Date:** 31-12-2026
- **Found:** regression triage of the full suites on `DECAF-895-prompt-studio`; every failure below reproduces in the baseline worktree (f48ac3b8a with f07f3a86c merged, dependencies copied, SDK and plugins built) with the same test files.
- **Not caused by Prompt Studio:** every failing line is either from master/account-login code or the missing built client; none is in Prompt Studio code.

## Unit (12 tests)

1. `tests/unit/bin/init-env.test.ts` (2): `TEMPLATE_KEYS` is 34 but `.env.template` declares 35 keys (`HARNESS__AUTH__SESSION_DAYS` added by account-login).
2. `tests/unit/cli/phase5-surface.test.ts` (2): the CLI registers `account` beside the eight documented top-level commands.
3. `tests/unit/frontend/harness-ui/text-contrast-css.test.ts` (1): `src/frontend/src/app/pages/login/theme.ts` pairs `color-text-danger` on `color-danger`, contrast 1.00 light and 1.51 dark (account-login).
4. `tests/unit/core/workspace/work-folder.test.ts` (1): `workFolderSkillRoots(first)` returns an extra `/tmp/docs/skills` beside `<first>/docs/skills`.
5. `tests/unit/structure/ui-skill.test.ts` (1): native `<button>` (10) in `plugins/browser/src/ui/components/panel/panel.component.html`, and unknown input `kind` on `ngx-decaf-harness-folder-field` in `plugins/hooks/src/ui/components/harness-hooks-advanced/harness-hooks-advanced.component.html:322`.
6. `tests/unit/desktop/pack.test.ts` (5): fails on the baseline tree because the client page `build/client/browser/index.html` is not built (environment; `npm run build:client` builds it).

## Integration (18 tests)

1. `tests/integration/frontend/run-updates.test.ts` (4, websocket carrier): `NG0200: Circular dependency detected for Router`, path `DcfHarnessAuthService -> Router` (account-login).
2. `tests/integration/server/conversation-delete.test.ts` (12): `[InternalError][500] No Adapter registered under ram`.
3. `tests/integration/server/remote-access.test.ts` (1, C60 full): `expected 0 to be greater than 0`.
4. `tests/integration/server/skills-parity.test.ts` (1, `[C28] GET /skills carries invocation for every skill`): `invocation` is `undefined`.

## Frontend (31 tests)

1. `plugins/core/src/ui/components/folder-field/folder-field.component.spec.ts` (1): retry without start path after a 400 does not call `hostDirectoryPick` a second time.
2. `plugins/workspaces/src/ui/components/harness-workspaces-list/harness-workspaces-list.component.spec.ts` (1): the new-workspace form has no `role="dialog"`.
3. `plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.component.spec.ts` (1): same missing `role="dialog"`.
4. `plugins/skills/src/ui/layout/SkillsLayoutModel.spec.ts` (1) and `plugins/skills/src/ui/components/preferences/preferences.component.spec.ts` (4): the preferences fields are not drawn / saves not sent.
5. `src/app/components/main/main.component.spec.ts` (19): settings form fields not drawn or read as expected (browser, terminal, git/webhooks, server catalogue, skills).
6. `src/app/pages/settings/plugin-settings.registry.spec.ts` (4): `workspace settings block`.

## Fixed outside this file

- `tests/unit/structure/child-environment.test.ts` (2): `src/backend/core/project/suggest.ts` now builds the `git` environment with `childEnvironment()` and clears inherited `GIT_*` names; fixed at the source.

## Date-dependent usage spec (found 2027-01-01)

`plugins/usage/src/ui/components/screens/screens.component.spec.ts` > "the period and the provider
read again, and month and day stay" fails on the first day of a month: `OLD` (line 35) is
`max(1, today - 2)`, which is today on day 1, so "today" adds both rows ($15.00 instead of $10.00).
This branch does not change `plugins/usage`.
