# Implementer, board-columns slice 13: Slack tells when something needs you

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 12 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person gives a channel of Slack and chooses what is told there: a card that waits for him, one that ended, one that failed, a workflow.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html` ("Notify", "Slack #harness-ci", "on"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/voice/`: a plugin with one settings model, a key in the vault and its own page: `src/shared/models/VoiceSettings.ts`, `src/backend/services/VoiceSettingsService.ts` (`attachSecrets`, `credential` that takes a key and gives back a reference, one save at a time), `src/backend/http/VoiceSettingsController.ts`, `src/backend/bundle.ts`, `package.json`, `src/ui/plugin.ts`.
2. `workdocs/ai/skills/harness-settings/references/model.md`: a page that is one form gives `settings`, with no layout and no component.
3. `plugins/inbox/src/services/InboxProjectionService.ts`: how a plugin hears `workflow/run` (`WORKFLOW_RUN_CHANNEL`) on the bus of its context, and stops.
4. `TaskService.onTask` (slice 8); `src/backend/core/llm/redaction.ts`: it imports nothing, and no plugin reaches it.
5. `node_modules/@decaf-ts/integrations/lib/types/comms/slack/SlackService.d.mts`: `postMessage`, `getConversation`.
6. Where a new plugin enters: what slice 11 changed for `board-gitlab`; and for one with a screen `workdocs/ai/skills/harness-ui-components/SKILL.md`, the wiring table.

## The text is masked by the same function

Move `src/backend/core/llm/redaction.ts` to `src/shared/redaction.ts` with `git mv`, export it from the index of `src/shared`, and leave in its place one file with `export * from "../../../shared/redaction"`: no caller changes. The plugin takes it from `@decaf-ts/harness/shared`.

## The plugin

`plugins/slack`, `@decaf-ts/harness-slack`, id `slack`, not on by default. It belongs to no other plugin: the board, the workflows and the inbox do not know it.

**`SlackSettings`** (`@table("harness_slack_settings")`, one row, id `slack`; door 9), in `src/shared/models/`:

| Field | Values | Default |
| --- | --- | --- |
| `enabled` | the switch of the plugin, as `VoiceSettings` | `true` |
| `credential` | a key is typed, a reference is stored; vault name `HARNESS_SLACK_TOKEN` | empty |
| `channel` | `#name` or the id, 1 to 100 characters | empty |
| `waits` | a card or a workflow waits for the person | `true` |
| `done` | a card is done, a workflow ended well | `false` |
| `failed` | a card is blocked with nobody at work, a workflow failed | `true` |
| `notify` | the block Notify of a workflow | `true` |
| `state` | only to read: `Sent, <hour>`, or the reason of the last failure; written by the service, left out of what `PUT` takes | empty |

Routes `GET /slack/settings` (`200`, `401`) and `PUT /slack/settings` (`200`, `400`, `401`, `403` limited device), as the ones of voice; the key is in no answer. **Saving is the test**: with a key and a channel, and one of the two new, `PUT` first sends `This channel hears the harness now.`; Slack refuses it → `400` with its reason in words, and nothing is stored, the old key included. So a page that says Saved is a connection that works.

**`SlackNoticesService`** (`src/backend/services/`): listens to `harness-tasks` `onTask` and to `workflow/run`, both let go with the plugin.
- Told, for a card with no parent: `beganToWaitForPerson(event)` (`@decaf-ts/harness/shared`, slice 8: also an event `changed`, for a card may wait for its checks, for its reviewer and then for the person in the same status) with the status `in_review` or `blocked` → `waits`; the status became `done` → `done`; `beganToWaitForPerson` with `blocked` and `waiting.on` `external` → `failed`, and not `waits` too. For a workflow: `awaiting_human` and `workflow/gate-late` → `waits`; `succeeded` → `done`; `failed` and `blocked` → `failed`; the event of the block Notify → `notify` with its text. A run of a workflow that belongs to a card (`variables.taskId`) is told only by the card, but for `notify`.
- The text, one message, plain, at most 1,000 characters, with the marks of Slack escaped (`&`, `<`, `>`) so that a title calls nobody, `unfurlLinks: false`, `unfurlMedia: false`, masked: `<what>: <title>` and, after a line break, the reason. `<what>` is `Waiting for you`, `Done`, `Failed` or the name of the workflow. No code, no address, no file.
- Once: the same card or run and the same state in 60 seconds is one message. At most 20 messages in one minute; over it, one that says how many were left out.
- A queue in memory, one at a time, outside the work of a card: a failure of Slack never holds or fails it. A failure of the network, or `429`, is tried again after 10 seconds, 1 minute and 5 minutes. `invalid_auth`, `not_in_channel` and `channel_not_found` are not tried again. The last answer of Slack is the field `state`. With the server stopped, what was in the queue is lost: what waits for the person is still in the board and in the inbox, which are the record.

## Map of the page (`/settings/slack`)

| Part of the base | Region | Component and exact props | Style | Text (`slack.settings.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| "Slack", "Notify" | menu of the settings, after "Board sources" | the section of the plugin, `decaf.plugin.settings` with `order: 212`. **Differs** from the base, where it is a row of the list of the sources: a plugin has its own page, and Slack is no source of cards | of the kit | `title`, `description` | `plugins/voice/package.json`, `plugins/terminal/src/ui/plugin.ts` |
| "on" | first row | field `enabled`, `switcher: true` | `ngx-decaf-harness-settings-item` | `enabled` | `VoiceSettings.ts` |
| "#harness-ci" | row 2 | field `channel`, text | the same | `channel`, `channelHelp` | the same |
| the key | row 3 | field `credential`, text, which shows the reference and never the key | the same | `credential`, `credentialHelp` | the same |
| - (what is told) | rows 4 to 7 | fields `waits`, `done`, `failed`, `notify`, `switcher: true` | the same | the same names | the same |
| "Test connection", "healthy" | last row | field `state`, `disabled: true`. **Differs**: no button, for saving sends the test | the same | `state` | the same |

States: the ones of a model section (loading, failure, plugin off). A refused save shows the reason of Slack and keeps what was typed.

| Key (`plugins/slack/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `slack.settings.title` / `slack.settings.description` | Slack / Tells a channel when something needs you. | Slack / Avisa num canal quando algo precisa de você. |
| `slack.settings.enabled` | Send to Slack | Enviar para o Slack |
| `slack.settings.channel` / `slack.settings.channelHelp` | Channel / Its name with #, or its id. Invite the app to it first. Saving sends one message there. | Canal / O nome com #, ou o id. Antes, convide o aplicativo para o canal. Ao salvar, vai uma mensagem para lá. |
| `slack.settings.credential` / `slack.settings.credentialHelp` | Key of the app / It begins with xoxb-. Kept in the vault and never shown again. | Chave do aplicativo / Começa por xoxb-. Guardada no cofre e nunca mais mostrada. |
| `slack.settings.waits` / `slack.settings.done` | Something waits for me / Something ended well | Algo espera por mim / Algo terminou bem |
| `slack.settings.failed` / `slack.settings.notify` | Something failed / A workflow has something to say | Algo falhou / Um fluxo tem algo a dizer |
| `slack.settings.state` | Last answer of Slack | Última resposta do Slack |

## Tests first

`plugins/slack/tests/unit/slack-notices.test.ts` (new; the client is given, fake clock): "tells only what was chosen" (a table: each state of a card and of a workflow, each switch; one row is a card in review by the program, by the reviewer, then by the person: 1 message, at the last); "tells each thing once, and a run of a card only by the card"; "a title calls nobody and a key is masked"; "a failure is tried again and never holds the card"; "too many are joined"; "turned off, or with no channel or key, it sends nothing".
`tests/integration/server/slack.test.ts` (new): "the key of Slack is answered nowhere"; "a save that Slack refuses stores nothing"; "the routes of Slack answer each status".
`tests/unit/structure` with the new plugin in its lists; `npm run plugin-list` writes the generated list.

## Checks

```bash
npm run plugin-list && npm --prefix plugins/slack run build && npm --prefix plugins/extensions-marketplace run build
npx vitest run plugins/slack/tests tests/integration/server/slack.test.ts plugins/extensions-marketplace/tests tests/unit/structure   # all pass
npx vitest run tests/integration/server/live-route-coverage.test.ts tests/integration/server/p9v-plugin-contributions-live.test.ts   # all pass
npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' '../../../plugins/slack/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README and `AGENTS.md` of the plugin (how to make the app in Slack and the permission `chat:write`); the module map of the root `AGENTS.md`; door 9 in `workdocs/ai/specs/STATE.md`; `PARITY.md`: the board and its sources are complete against the product plan.

### Rules of a screen (all of them, always)

- **No new component**, except one this page names as new. The order is: use the ready one as it is; give it the content or the input it takes; add an input to it, in the plugin that owns it. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens. No colour literal, no size by hand, no `style`, no `styles:`, no semantic class. The dark pair is in the same class string. A button you add takes `fill`, `color` and `size`, never `[unstyled]`; a select or an input takes no `className` of look.
- Action buttons are aligned to the RIGHT, the main one last. In a window: `<div dcfModalFooter>`, with no class of its own.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px, where the parts of a row wrap.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A message to the real Slack in a test. A command received from Slack: it only tells.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/board-columns/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-board-columns-13.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
