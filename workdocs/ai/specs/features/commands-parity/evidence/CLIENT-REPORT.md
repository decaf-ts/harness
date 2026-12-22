# Commands parity — client lane report (S4, S5)

Lane: client. Workdir `/home/demerson/development/pdm/harness`, branch `spec/terminal-plugin-owned-ui`.
S6 was left for a later run as dispatched; S1 was already committed by the API lane.

## Slices and commits

| Slice | Commit | Content |
| --- | --- | --- |
| S4 | `45430a5` | `DECAF-895 feat(commands): S4 command menu, directory and transport` |
| S5 | `39bddf1` | `DECAF-895 feat(commands): S5 dispatch kinds, popup, claim chip and transcript rows` |

### S4 (`45430a5`)

- `src/ui/agent/components/chat-slash-commands/command-menu.ts` (+ `command-menu.spec.ts`): pure menu
  model — first-party faces by `definitionId`, dsh section order (`Add`: File, Goal, Plan, Feedback;
  `Commands`: Compact, Permission, Model, Export; plugin rows sorted by name), fuzzy ranking (prefix
  first, then substring, then ordered subsequence, no headings on a typed query), `/name` alias rule,
  dispatch kinds `popupSelect | action | leadingInput | execute`, `resolveMenuRow`.
- `chat-slash-commands/`: evolved `DcfChatSlashCommandsComponent` — sectioned listbox, glyphs
  (`paperclip`, `target`, `clipboard-list`, `send`, `arrows-minimize`, `shield`, `cpu`, `download`),
  localized title/description/alias, `navigate/pickActive/dismiss`, Tab accept, Shift+Tab close,
  `listId`/`activeDescendant`, new theme slots, README. Legacy `{ name, description }` rows keep the
  `DcfAgentChatComponent` contract.
- `chat-composer/`: `slashMenuOpen`, `slashMenuId`, `slashActiveDescendant` inputs and
  `slashNavigate`, `slashPick`, `slashDismiss` outputs; key routing before submit; native textarea
  carries `aria-controls`/`aria-expanded`/`aria-activedescendant` while open and drops them on close.
  Defaults keep `DcfAgentChatComponent` and `DcfAgentComposerShellComponent` unchanged.
- `services/harness-command-directory.service.ts` (+ spec): per-session catalogue cache, alias
  resolution, invalidation on `plugin.catalog` and browser `online`, stale-pull epoch guard.
- `tokens/agent-chat.tokens.ts`: `AgentCommandTransport` interface and `AGENT_COMMAND_TRANSPORT`
  injection token (execute request, feedback input, list/execute/recordFeedback/downloadExport/
  onCatalogChange).
- `src/frontend/src/app/transport/harness-agent-command.transport.ts` (+ spec): session catalogue
  with `GET /commands` fallback on 404, `ensureSession` before writes, attachment upload then
  `{ id }` dispatch, feedback, export download with bearer token + server file name, catalog SSE
  subscription; `app.config.ts` provides the token.
- `harness-api.client.ts`: `listSessionCommands`, `dispatchSessionCommand`,
  `recordSessionFeedback`, `downloadSessionExport`, `startCatalogStream`; `HarnessCommandDescriptor`
  extends the shared door-2 `CommandDescriptor`.
- `en.json` / `pt.json`: `harness.commands.*` and `component.agent.slash_commands.*`.
- `types.ts` gains the slash-row face fields and the `command` role/part types; `chat-message` theme
  and avatar cover the new role so the union map stays exhaustive; `index.ts` exports the new API.

### S5 (`39bddf1`)

- `harness-command-popup-select/`: `DcfHarnessCommandPopupSelectComponent` — focused search on
  desktop, local fuzzy/substring filtering, highlight opens on the `active` option (check glyph marks
  the current value), wrap-around arrows, Enter/Tab accept, Escape/Shift+Tab dismiss, combobox ARIA.
- `harness-feedback-dialog/`: `DcfHarnessFeedbackDialogComponent` on `DcfHarnessModalComponent` —
  seven `FEEDBACK_CATEGORIES` chips (`aria-pressed`), optional description, optional draft emitted on
  submit, `busy` disables controls.
- `harness-command-claim-chip/`: `DcfHarnessCommandClaimChipComponent` — token, localized title,
  input hint and an accessible remove button.
- `harness-workspace-chat/`: `/` and `+` open the same menu (the `+` replaces the attach button; the
  attachment input stays hidden and File opens its picker); composer combobox conventions; space
  after `/goal` or `/feedback` claims the row; menu pick of Goal claims, bare Feedback opens the
  dialog; Model/Permission popups apply via `selectModel`/`selectApprovalMode` keeping the draft;
  Plan dispatches `/plan` and toasts `Plan mode on`/`Plan mode off`; Compact/Export/plugin rows
  dispatch at once and clear the trigger token; Send routes a claim or any `/…` line as a command
  (also during a turn, never queued); unknown names and undeclared attachments refuse with a toast
  and keep draft/claim/attachments; draft/claim/attachments clear only after success
  (`clearOnSend` off); `/model` result mirrors into `page.selectModel`; `/export` downloads through
  the transport; command rows render through the `command` part/view role, with linked
  `feedback/record` (description) and `session/compacted` (counts) presentations.
- `workspace.service.ts`: `adoptSession()` shared with `sendMessage`, `refreshCommandTranscript()`
  re-reading history after a dispatch.
- `harness-session-transcript.ts`: `sessionTranscript` interleaves `command/run`+`command/done` rows;
  `mergeCommandTranscript` appends new rows without a reload.
- `AgentChatService.ts`: `agentChatMessagesFromUI` (exported) maps `data-command` parts to `command`
  rows and parts.
- `workspace-chat.component.spec.ts`: command-plane tests C11, C14, C16–C19, C21–C24, C29, C41–C44.

## Changed files

S4: `src/ui/agent/components/chat-slash-commands/*` (`command-menu.ts`, `command-menu.spec.ts`,
component ts/html/spec/theme/README), `src/ui/agent/components/chat-composer/*` (ts/spec/README),
`src/ui/agent/components/chat-message/{theme.ts,chat-message.component.ts,chat-message.component.spec.ts}`,
`src/ui/agent/services/harness-command-directory.service{.ts,.spec.ts}`,
`src/ui/agent/tokens/agent-chat.tokens.ts`, `src/ui/agent/types.ts`, `src/ui/agent/index.ts`,
`src/ui/harness/workspaces/harness-workspace-chat/theme.ts`,
`src/frontend/src/app/transport/harness-agent-command.transport{.ts,.spec.ts}`,
`src/frontend/src/app/app.config.ts`, `src/frontend/src/app/services/harness-api.client.ts`,
`src/frontend/src/assets/i18n/{en,pt}.json`.

S5: `src/ui/agent/components/harness-command-popup-select/*`,
`src/ui/agent/components/harness-feedback-dialog/*`,
`src/ui/agent/components/harness-command-claim-chip/*`, `src/ui/agent/index.ts`,
`src/ui/agent/services/AgentChatService.ts`,
`src/ui/harness/workspaces/harness-session-transcript.ts`,
`src/ui/harness/workspaces/workspace.service.ts`,
`src/ui/harness/workspaces/harness-workspace-chat/{harness-workspace-chat.component.ts,.html,.spec.ts,README.md}`.

## Proofs (real output, final head)

Build:
- `npx tsc -p tsconfig.json --noEmit` (TS 6.0.3) → exit 0.
- `npx tsc -p src/frontend/tsconfig.app.json --noEmit` → exit 0.
- `npx tsc -p src/frontend/tsconfig.spec.json --noEmit` → exit 0.
- `npx eslint --no-error-on-unmatched-pattern src/shared/commands … src/frontend/src/app/services` →
  1 error, in `src/frontend/src/app/services/harness-api.client.ts:2612` (`payloadAnswer` declared but
  never used). That line landed in neighbour commit `c878afb4` (`fix(settings): send provider settings
  saves to the providers endpoint`) and is outside this lane's diff; not touched. All client-lane files
  lint clean.

Run fe (nine client spec files, default build):
- `Test Files 10 passed (10)` (10 because `command-menu.spec.ts` adds a tenth file), `Tests 122 passed (122)`.
- Check-id lines:
  - `✓ C11 slash at start and the plus button open the same menu`
  - `✓ C12 empty query shows the Add and Commands sections in dsh order`
  - `✓ C13 fuzzy subsequence matching ranks prefixes first`
  - `✓ C14 menu keys move accept and close with aria-activedescendant`
  - `✓ C14 menu keys stay in the textarea and move the highlight with aria-activedescendant`
  - `✓ C16 popup select filters and opens on the current value`
  - `✓ C17 File opens the picker and Plan toggles plan mode`
  - `✓ C18 leadingInput rows claim the draft and Send dispatches`
  - `✓ C19 execute rows dispatch immediately`
  - `✓ C21 an error keeps the draft claim and attachments`
  - `✓ C22 undeclared attachments are refused before dispatch`
  - `✓ C23 a typed command line is dispatched not sent as a message`
  - `✓ C24 an unknown typed command is never downgraded to a prompt`
  - `✓ C29 bare feedback opens the dialog and submits`
  - `✓ C41 a new conversation lists commands and creates the session on dispatch`
  - `✓ C42 a command sent during a turn is dispatched not queued`
  - `✓ C43 a finished command shows one transcript row`
  - `✓ C43 a linked compaction event shows its counts and a linked feedback shows its description`
  - `✓ C44 export downloads the archive`
- `python3 …/structure.py client` → exit 0 (C46 prerequisite).
- `(cd src/frontend && npx ng test harness-client --watch=false --list-tests) | grep -oE … | sort -u | wc -l` → `9` (C47).
- C48: exact baseline command is currently blocked before tests by a neighbour's untracked
  `src/frontend/src/app/plugins/files-panel.registration.ts` importing `HarnessWorkspaceFilesTab`
  from `@decaf-ts/harness-files/ui`, which the pinned baseline tsconfig does not map
  (`TS2305`). The same spec run through the default build passes:
  `✓ DcfAgentChatComponent > opens the slash-command popover and inserts the chosen command`
  (`Test Files 1 passed (1)`, `Tests 43 passed (43)`).

## Deviations from the plan / instructions

- **Slice split of shared files.** S4 and S5 share `harness-workspace-chat` and `types.ts`; the
  workspace-chat integration and the three new components were committed in S5 because S4's menu is
  wired through them and the component cannot compile without them. S4 contains the menu model and
  component, composer combobox contract, directory and transport with their checks green.
- **Spec folders (`tsconfig.spec.json`, `angular.json`).** Skipped: both already include the general
  globs `../ui/**/*.spec.ts` / `../../ui/**/*.spec.ts` (and `../../node_modules/vitest/globals.d.ts`),
  so the C47 listing check already reports all nine files. `tsconfig.spec.json` was also dirty from
  neighbour work; it was not edited.
- **`component.agent.slash_commands`** added in both `en.json` and `pt.json` (it was missing), along
  with `harness.commands.*`.
- **Legacy slash rows.** `DcfChatSlashCommandsComponent` keeps accepting plain
  `{ name, description }` rows in input order without section headings so `DcfAgentChatComponent`
  (C48) is unchanged; only `buildCommandMenuRows` output carries sections, glyphs and sorting.
- **`agentChatMessagesFromUI`** is exported from `AgentChatService.ts` so the workspace spec stub can
  project `sdkChat.messages` through the real projection while still controlling `running`.

## Flagged decisions

- `DECISION FLAGGED FOR REVIEW: workspace-chat integration and the three new components committed in
  S5 with their tests; S4 committed the menu model, composer contract, directory and transport — the
  two slices share the workspace chat file and the workspace chat imports the new components, so an
  earlier S4-only tree cannot compile if they are separated.`
- `DECISION FLAGGED FOR REVIEW: the claim chip shows the registered token /<name> (for example
  /goal) and dispatch sends /<name> [args], not the localized alias spelling for a menu pick — dsh
  keeps the locale token in the draft; the server resolves aliases either way, and typed aliases are
  dispatched verbatim as typed.`
- `DECISION FLAGGED FOR REVIEW: popup-select options are flat (no provider group headings for
  Model); the model list is already deduplicated by provider catalogue and C16/C41 do not require
  groups.`
- `DECISION FLAGGED FOR REVIEW: /model <id> result is mirrored by parsing the handler answer
  "Model: <provider>/<model>" (no structured payload); an unparsable text leaves the selector
  unchanged.`
- `DECISION FLAGGED FOR REVIEW: a linked event other than feedback/record or session/compacted shows
  the command result text; an unknown feedback category in a linked event falls back to empty text.`
- `DECISION FLAGGED FOR REVIEW: the command row renders as its own AgentChatRole "command" with an
  AgentChatCommandPart; chat-message theme state and default avatar were extended (terminal glyph)
  to keep the exhaustive Record<AgentChatRole, …> maps compiling.`

## Frontend report

**Reference Map** (target → analog, kit primitives, tokens, rules, gaps):

- Menu and popup: `src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.html`
  mirrors `src/ui/harness/chat/harness-at-file-picker/harness-at-file-picker.component.html:1-70`
  (panel above composer, listbox/option rows, `animate` leave is not used here — the menu is
  conditionally rendered), theme tokens from `src/ui/harness/workspaces/harness-workspace-chat/theme.ts:108-125`
  and `DESIGN.md:307` (6 px menu rows, popover shadow token `--dcf-harness-shadow-popover`).
- Composer wiring: `src/ui/agent/components/chat-composer/chat-composer.component.ts:139-220`
  (`at*` inputs/outputs analog) and `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts`
  `handleAtNavigate/handleAtPick/handleAtDismiss` analog.
- Kit primitives used: `ngx-decaf-button` (unstyled listbox/options, plus button, dialog submit),
  `ngx-decaf-icon` (row glyphs, check), `ngx-decaf-input` (popup search), `ngx-decaf-text-area`
  (dialog detail), `ngx-decaf-harness-modal` (dialog frame), `ngx-decaf-chat-icon`, `ngx-decaf-empty-state`,
  `ngx-decaf-chat-attachment-preview`/`-input` unchanged.
- Tokens: `--dcf-harness-color-*`, `--dcf-harness-fg*`, `--dcf-harness-bg-*`, `--dcf-harness-interactive-*`,
  `--dcf-harness-shadow-popover`, `--dcf-harness-color-primary(-contrast)`, `--dcf-harness-color-text-danger`
  only; no hex/rgb; dark handled by token flipping and `.dcf-palette-dark` host class via `NgxMediaService`.
- Repository rules applied: `harness-ui-components` (core UI in `src/ui/agent`), `decaf-angular-component`
  (`theme.ts`, `@Dynamic()`, OnPush, `templateUrl`/`styleUrl`, import type), `decaf-angular-styling`
  (utility-only classes, tokens/dark pairs), `decaf-angular-testing` (specs beside files, theme slot
  assertions), `harness-plugin` (client transport through injection token), `accessibility-audit`
  (combobox/listbox `aria-activedescendant`, focus kept in textarea, dialog frame, 24 px targets).
- Gaps: none in the kit; File reuses the existing attachment input picker through its hidden host.
  No new kit component was needed.

**Deviations from the analog:** the command menu does not use `animate.enter/leave` (the at-file
picker's leave timer would delay menu acceptance and is host-owned there); it renders while
`commandMenuOpen()`. Popup-select is a flat listbox (`role="option"`) rather than the approval
selector's `role="menuitemradio"` menu, matching the dsh popup shell's combobox contract.

**Quality checklist:** decoration (no reflex decoration) — verified by review, no decorative
gradients/eyebrows; states & feedback (loading/empty/error/success) — empty catalogue and no-match
lines in popup, empty "No matching commands" in menu, error toasts and kept drafts covered by specs —
verified; accessibility (WCAG 2.2 AA) — labels, `aria-pressed`, `aria-selected`, `aria-expanded`,
`aria-controls`, `aria-activedescendant`, focus return to composer, 24 px targets (remove button
`size-6`, rows `min-h-6`, popup options `min-h-6`, plus `size-7`) — verified by specs; contrast —
token pairs only, not screenshot-verified; reduced motion — no new animations; light/dark/390 px
visual checks — **not checked** (S6 live scenario deferred).

**Screenshots / visual verification:** `not visually verified` — S6 (live scenario, C15/C49 and the
before/after screenshots) was left for a later run as dispatched. To complete it, run the live
scenario of `IMPLEMENTER-PROMPT.md` against a mocked server and shoot the menu, fuzzy query, empty
query, popup, chip, dialog, transcript row and error toast at wide/390 and light/dark.

**Kit findings worth a ticket:** none opened; note that `DcfInputFieldComponent`'s inner native input
is reached imperatively for combobox ARIA because the library input does not forward
`aria-controls`/`aria-activedescendant`.

## Documented symbols (doc comments added/updated in the same change)

- `src/ui/agent/components/chat-slash-commands/command-menu.ts`: module doc, `CommandMenuRow`,
  `resolveCommandKind`, `normalizeMenuQuery`, `matchTextTier`, `filterCommandMenuRows`,
  `buildCommandMenuRows`, `resolveMenuRow`, `CommandTranslate`.
- `chat-slash-commands.component.ts`: class and `sectionHeading` doc, key methods updated.
- `chat-composer.component.ts`: slash-menu inputs/outputs and `syncSlashMenuAttributes`.
- `harness-command-directory.service.ts`: module doc, `HarnessCommandDirectoryStatus`, class and
  `load`/`refresh`/`resolve`.
- `tokens/agent-chat.tokens.ts`: `AgentCommandExecuteRequest`, `AgentCommandFeedbackInput`,
  `AgentCommandTransport`, `AGENT_COMMAND_TRANSPORT`.
- `harness-agent-command.transport.ts`: module doc, class doc, transport methods.
- `harness-api.client.ts`: `HarnessCommandDescriptor`, `listSessionCommands`, `dispatchSessionCommand`,
  `recordSessionFeedback`, `downloadSessionExport`, `startCatalogStream`.
- `harness-command-popup-select.component.ts`: `HarnessCommandPopupOption`, `filterPopupOptions`, class doc.
- `harness-feedback-dialog.component.ts`: `HarnessFeedbackDraft`, class doc.
- `harness-command-claim-chip.component.ts`: class doc.
- `AgentChatService.ts`: `agentChatMessagesFromUI` export doc.
- `harness-session-transcript.ts`: `mergeCommandTranscript`, `sessionTranscript` summary updated.
- `workspace.service.ts`: `adoptSession`, `refreshCommandTranscript`.
- `workspace-chat.component.ts`: new claim/popup/dialog fields and handlers documented.
- `types.ts`: `AgentChatCommandKind`, `AgentChatCommandSection`, extended `AgentChatSlashCommand`,
  `AgentChatCommandData`, `AgentChatCommandPart`.

## Tokens

- implementer (client lane): not available

STATUS: DONE
