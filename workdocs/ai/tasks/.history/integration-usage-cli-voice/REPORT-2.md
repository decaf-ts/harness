# REPORT-2: the present `refactoring`, skills, README and clean-up

Task: ai-memory page `prompts/usage-cli-integration-2.md` (`01a2a31d-9f54-77b0-8fe1-f7221054ffc5`, not truncated), with two
later messages of the orchestrator: merge up to `d4bccc0a`, and the fix asked by `REVIEW-2.md`. Local branch only, nothing
pushed, the main checkout was not written. No screen was opened in a browser: nothing here is visually verified.

## Commits

| Commit | What |
| --- | --- |
| `04f6b4f4` | merge of `1510e73d` (font size, themes, fewer variables) |
| `6be96426` | merge of `12cf0e64` (settings pages, font size of wide screens) |
| `5e354639` | skills and documents |
| `ba368407` | clean-up |
| `ea1384c8` | merge of `d4bccc0a` (page title "Providers", scroll of the settings rows, width of the select list) |
| `566c2917` | the fix of `REVIEW-2.md`: C56, C57, and C50 of the usage |

## Conflicts

| File | Solution |
| --- | --- |
| `src/ui/harness/usage/theme.ts` | stays deleted. The rewritten screens in `plugins/usage/src/ui` have no fixed text size; their focus colour was adapted |
| `harness-workspace-chat.component.ts` | our inputs of the slot seats kept; `chatFontSize` gone, as there: the size is of the whole application now |
| `models.component.html`, `theme.ts` (providers) | their rows, with default, test, edit and delete under `!state.program` |
| `layout-styles.test.ts` (providers) | their expressions, which read the same form |
| `en.json`, `pt.json` (providers) | their title "Providers" / "Provedores", our "By key" / "Por chave" |

## Adapted

- Focus outline: `--dcf-harness-color-brand-logo` became `--dcf-harness-color-brand-primary` in the usage screens and in the
  list and header of the providers, which the CLIs also use.
- `text-[13px]` became a size that follows the font size, in the quota of the CLIs and in the header and models of the providers.
- `CliLayoutModel`: the frame has `harnessSettingsCardSurfaceClass`. The usage and voice screens have no copy of the frame.
  Both layouts of the providers were already in the new form; neither is in the PENDING list.
- The models component does not ask for the default of the application when it shows a CLI.
- The voice screens needed nothing.
- `plugins.generated.ts` was written by `npm run plugin-list`: no difference.

## Documents

| Document | Change and why |
| --- | --- |
| `README.md`, `workdocs/5-HowToUse.md` | new section of the voice plugin (use, how to turn it on, limits); `/usage` is a route; where the usage screens are; `voice` in the build list |
| `README.md` | 35 plugin packages, not 31 |
| `workdocs/4-Description.md` | still said `cost` |
| `workdocs/plugin-catalog.md`, `workdocs/plugin-development.md` | voice was missing; `/usage` among the routes |
| `AGENTS.md` | a CLI turned on is also a provider; who owns the slot of the provider tabs; the list of converted plugins was old |
| skill `harness-plugin` | slot `settings.providers.tab` and its owner; the microphone slot was there |
| skill `harness-settings` | the providers plugin gives `ProvidersTabsLayoutModel`; how a plugin adds a tab there; `withDefaults`; `PROVIDERS_STATE` |
| READMEs of the providers and its models | no order of models |

`PARITY.md` and the skill `harness-ui-components` were right. No `decaf-*` skill was touched.

## Removed

- Texts `mcpPlaceholder` and `environmentPlaceholder` (en, pt), which nothing used: item 1 of `TICKET-23-12-2026-06`, noted there.
- `resetForOsModule` and `VOICE_ENGINE_IDS` of the voice plugin, unused.
- The two `harness.ai.usage.*` keys in the list of `src/ui/harness/README.md`, whose counts are now the real ones.
- An old alias name in a comment of `tokens-css.test.ts`.
- `pass (Walked)` of C18, C41, C46 and C58 in the two `proofs.md`: now `open: the owner walks it`. The `Result` lines say so too.
- No debug file, commented code, `TODO` or empty folder was found.

## The fix of REVIEW-2

- C56: the step that moved a model with the keyboard is out. It now also proves that the CLI uses the same list of rows, that
  no row has a handle, and that delete and default are absent. `checks.md` and `plan.md` (criterion 50) carry the note given.
- C57: `harnessSettingsCardSurfaceClass` is an expected import.
- C50 of the usage: the first title is "Providers"; the claim is the same.

## Gates

| Gate | Head | Result |
| --- | --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | code of `566c2917` | exit 0 |
| `npx tsc -p tsconfig.app.json --noEmit` (client) | code of `566c2917` | exit 0 |
| `npx eslint` on the changed files | `566c2917` | `8 problems (0 errors, 8 warnings)`, all "File ignored" |
| specs of providers, usage and core settings | code of `566c2917` | exit 1, `Test Files 17 passed (17)`, `Tests 131 passed (131)`, `Errors 3 errors` (older, below) |
| `tests/unit/structure` and `select-list-css.test.ts` | `566c2917` | exit 0, `Tests: 91 passed, 91 total` |
| `npm run build`, `npm run build:plugins` | `ba368407` | exit 0 both |
| `npm run test:unit`, whole | `ba368407` | exit 0, `Tests: 11 skipped, 3970 passed, 3981 total` |
| `npm run test:frontend`, whole | `ba368407` | exit 1, `Tests 6 failed, 3882 passed (3888)`, `Errors 3 errors`: C56 and C57, fixed since, and the four below |
| integration: plugins, usage, cost, cli, voice, providers (107 suites) | started at `ba368407` | exit 0, `Test Suites: 107 passed, 107 total`, `Tests: 358 passed, 358 total` |

The whole unit and frontend suites were not run again after `ba368407`, by order of the orchestrator. The merge of
`d4bccc0a` landed while the integration suites ran; it changes only screens, styles and specs.

## Failures proven older

Run in a detached worktree of `12cf0e64` with links to its own plugins, removed afterwards: `Tests 4 failed | 144 passed (148)`,
`Errors 3 errors`, the same as here.

| Failure | Record |
| --- | --- |
| `chat-message-editor` spec, "renders library components for every control and state" | `BUG-23-12-2026-02` |
| `harness-path-input` spec, C1, C40 and C27 | `BUG-23-12-2026-02` |
| settings `section` spec, 3 errors `No Component registered under span` | `BUG-23-12-2026-17` |

`checkbox-switch-css.test.ts`, red before, passes since `12cf0e64`.

## For the owner

- The default model of a CLI is the first one that is on, and the screen can no longer change the order. Another default takes
  turning off the ones before it. The server still accepts an order.
- The walks C18, C41, C46 and C58 are open.

## Decisions

- DECISION FLAGGED FOR REVIEW: the list, header and models in `plugins/providers/src/ui` were adapted too vs only the three folders
  the task names - the CLIs draw the same components, and `1510e73d` left them for this branch.
- DECISION FLAGGED FOR REVIEW: the variable `--dcf-harness-color-brand-logo` stays vs removing it - it has no reader now, but this
  branch did not add it, and `TOKEN-MAP.md` and the test that counts 138 names go with it.
- DECISION FLAGGED FOR REVIEW: binding decision 2 of `AGENTS.md` now names the CLIs vs leaving it - it said that a provider exists only
  by a registered row or by the environment.
- DECISION FLAGGED FOR REVIEW: `workdocs/4-Description.md` was corrected although it is not in the list of the task vs leaving `cost` there -
  its text is repeated in the README.
- DECISION FLAGGED FOR REVIEW: three specs give `getDefault` in their pretended transport vs leaving the error in the log - the models component
  asks for it now; no expectation changed by it.
- DECISION FLAGGED FOR REVIEW: the integration run left out the same three suites as before (`custom-provider-chat.live`,
  `browser-plugin-real-chrome`, `browser-plugin-real-install`) vs running them - they call a real provider or a real browser.

## Documented symbols

Module comment and `defaultModel` of `DcfHarnessProvidersModelsComponent`, `ProvidersViewProgram`, `DcfHarnessProvidersCliService.patch`.

## Tokens

Input and output: not available.

STATUS: DONE
