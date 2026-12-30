# Report of track J: the tab "CLIs", and the CLI in the usage accounts

Closed: C51, C52, C53, C54, C55, C56, C57, C59. C58: `not run: the owner walks it`. Nothing is half done.

## What changed

- **Token.** `list`, `pane` and `models` read their state through `PROVIDERS_STATE` (`ui/services/state.ts`), whose
  default is `DcfHarnessProvidersService` (`e0834109`, its own commit, present specs green).
- **A list of programs.** The state may have `program` (`ProvidersViewProgram`): the pane then shows what is known of
  the program, the command with a copy button and the switch in a settings row; no test, no menu; the models are only
  fetched, ordered and switched, and show their reasoning levels. The keys screen is unchanged.
- **The tab.** `tabs.component` draws "CLIs" right after "Por chave", created when first opened, with
  `CliLayoutModel` under the directive `dcfHarnessProvidersCli`, which gives the CLI state to the same components.
- **`plugins/providers/src/cli/ui`**: transport and client, `DcfHarnessProvidersCliService` (state and saves), the
  layout, the two handlers, the lists as text (`helpers/fields.ts`), and the one new component
  `DcfHarnessProvidersQuotaComponent`.
- **Texts** under `harness.ai.cli` in the plugin's `en.json` and `pt.json`; the help texts are the ones of `texts.md`.
- **Wiring**: browser tsconfig, tailwind, `angular.json`, `tsconfig.spec.json`; `settings-layouts.test.ts` reads
  `src/cli/ui/layout` too.
- **Usage accounts**: `GET /usage/accounts` and `/:id` list a CLI that is on as `<cli>-cli`, `kind: "cli"`.
- One request helper for the two clients (`ui/transport/request.ts`), a copy helper (`ui/helpers/clipboard.ts`).

Commits: `e0834109`, `5c28b15d`, `9fa40edf`, `22f04ded`.

## Baseline (before any change)

- `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts'`: `Test Files 4 passed (4)`, `Tests 56 passed (56)`.
- `npx jest tests/unit/structure/settings-layouts.test.ts`: `Tests: 6 passed, 6 total`.
- `plugins/usage`, `npx jest tests/unit`: `Tests: 7 passed, 7 total`.
- `tests/integration/server/usage-accounts.accounts.test.ts`: `Tests: 5 passed, 5 total`.
- Typecheck of the application: 0 errors.

## Proofs

Run ui. The glob of `checks.md` (`../../plugins/...`) finds no test; the one that runs is
`npm run test:frontend -- '../../../plugins/providers/src/cli/ui/**/*.spec.ts'`:

```
✓ C51 adds its tab and keeps the first 137ms
✓ C52 draws the list and the selected program 278ms
✓ C53 every field says what it is for 216ms
✓ C54 saves on change and offers a retry 271ms
✓ C55 says what is missing and how to fix it 221ms
✓ C56 the models behave as the ones by key 212ms
✓ manages the profiles from their settings rows 241ms
✓ C57 reuses the parts that exist 3ms
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

Run server: `✓ C59 lists the program with the accounts (4093 ms)`.

C58, `not run: the owner walks it`:

1. Open Settings, Provedores, tab "CLIs".
2. Go through every control with Tab, Space and Enter: the list (arrows), the switch, the form, the profile select,
   the profile rows, "New profile", the quota refresh, the model handles (arrows) and switches.
3. Repeat in the dark theme, and at 390 px: one column under 640 px, all text readable.

| Gate, at the end | Result |
| --- | --- |
| providers specs and the two consumers (`plugin-settings.registry`, `main.component`) | `Test Files 7 passed (7)`, `Tests 142 passed (142)` |
| `plugins/providers`, `tests/unit` (C64 among them) | `Tests: 358 passed, 358 total` |
| `tests/integration/server/cli-provider` and `usage-accounts` | `43 passed, 1 failed`; the one is C1, see below |
| the same C1 with `env -u CLAUDE_CONFIG_DIR` | `Tests: 9 passed, 9 total` |
| `tests/unit/structure` | `79 passed, 1 failed` (`agents-module-map`, see below) |
| typecheck of the root, of the plugin and of the application; eslint on what changed | clean |

- C1 failed only because the shell of this run has `CLAUDE_CONFIG_DIR` set and `cli-provider.base.test.ts` does not
  remove it, as the models test does.
- `agents-module-map` fails as before this track: the root `AGENTS.md` does not list `plugins/usage`.
- With the core specs added to the run, two tests of `asset-row.component.spec.ts` (core plugin, untouched) failed.
- The application was not built for production nor opened in a browser (owner decision).

## Frontend

Reference Map: target, the providers section of the settings; analog `ui/layout/ProvidersLayoutModel.ts`; parts, its
list, pane and models, `DcfHarnessSettingsItemComponent`, `DcfHarnessSettingsTabsComponent`, `ngx-decaf-progress`,
`ngx-decaf-select`, `ngx-decaf-input`, `ngx-decaf-button`, `presentModalConfirm`; tokens `--dcf-harness-*`; command
with copy button as in `plugins/browser/src/ui/components/chrome-install`.

| Quality | State |
| --- | --- |
| loading, empty, error, success of the data views | verified by spec or template |
| destructive action confirms (remove a profile) | verified by spec |
| every control named, help in its description, names unique in repeated rows | verified by spec |
| focus after create, token and remove | verified by spec (create, remove) |
| `en` and `pt` | verified by spec |
| contrast, dark theme, 390 px, keyboard walk | not checked: C58 |

## Deviations and difficulties

- The CLI services of `guide.md` are asked as they are; nothing was changed in `src/cli/backend`.
- `GET /usage/accounts` reads the list through `CliService.list()`, which asks version and login of an installed CLI
  that is off too (short processes, as the settings do).
- Track I committed in the folder during the run; no file of it was touched.

## Decisions

- DECISION FLAGGED FOR REVIEW: the one new component draws the logins (settings rows) and the rows of the quota vs a
  second component for the logins - criterion 49 allows one new part, and criterion 44 puts both in one block.
- DECISION FLAGGED FOR REVIEW: the state of the CLIs reaches the list, header and models through a directive on the
  renderer vs a component of the tab - a directive is not a new part.
- DECISION FLAGGED FOR REVIEW: MCP servers and variables are text areas, one entry for each line (`name command
  arguments` or `name address`, `#` for off; `NAME=value`, `!` for secret) vs a new list control - no part that
  exists edits a list of objects. The format is in the placeholder only.
- DECISION FLAGGED FOR REVIEW: the command that installs is a text of the plugin, `harness.ai.cli.install.<id>`
  (`npm install -g @anthropic-ai/claude-code`, from the official docs) vs from the API - the API gives no such command.
- DECISION FLAGGED FOR REVIEW: the account id of a CLI is the id of its provider (`claude-cli`) vs the id of the CLI -
  no user provider can have it.
- DECISION FLAGGED FOR REVIEW: a CLI that is on and cannot be asked is listed (`unavailable` when not installed,
  `unauthorized` when signed out) vs left out.
- DECISION FLAGGED FOR REVIEW: the windows of the account keep the field `model` of a weekly window of one model,
  which `UsageWindow` of `plugins/usage/src/shared` does not declare vs folding the name into `kind`.
- DECISION FLAGGED FOR REVIEW: `plugins/providers/AGENTS.md`, `plugins/providers/README.md`, `plugins/usage/AGENTS.md`
  and `plugins/usage/tests/unit/accounts.test.ts` changed outside the list vs leaving the docs stale.
- DECISION FLAGGED FOR REVIEW: the tab list of the section has no hidden state any more (`noList`, removed) - there are
  always two tabs.

## For other tracks

- `cli-provider.base.test.ts`: remove `CLAUDE_CONFIG_DIR` around the suite, as `cli-provider.models.test.ts` does.
- `CliService`: a way to list the CLIs and whether they are on without asking the program would spare the processes of
  `GET /usage/accounts`.
- Root `AGENTS.md`, module map: add `usage/`, and for `providers/` "and the CLIs installed on this computer (`src/cli`,
  `/cli` routes, the tab CLIs)".
- `PARITY.md`: the screen of the CLI providers of the owner's build is ported as the tab "CLIs" of the providers
  settings; `GET /usage/accounts` lists a CLI that is on.
- `plugins/usage/src/shared/accounts.ts`: declare `model?` on `UsageWindow`.

## Documented symbols

`ProvidersViewRow`, `ProvidersViewFact`, `ProvidersViewCommand`, `ProvidersViewProgram`, `ProvidersViewState`,
`PROVIDERS_STATE`, `requestJson`, `copyText`, `CliTransport`, `CLI_TRANSPORT`, `CliClient`, `CliLines`, `serversText`,
`serversOf`, `variablesText`, `variablesOf`, `DcfHarnessProvidersCliService`, `DcfHarnessProvidersCliDirective`,
`CliFormHandler`, `CLI_FORM`, `CliHeadingHandler`, the models of `CliLayoutModel`,
`DcfHarnessProvidersQuotaComponent`, `IHarnessProvidersQuotaTheme`, `UsageAccountsService.account`/`accounts`;
changed: the module comments of the list, pane, models and tabs, and `IHarnessProvidersPaneTheme`.

## Tokens

Input and output: not available.

STATUS: DONE
