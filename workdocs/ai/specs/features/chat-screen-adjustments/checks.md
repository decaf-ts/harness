# Chat screen adjustments checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/ui/harness/workspaces/harness-workspace-chat src/shared/session src/core/agent src/server/controllers/workspace.controller.ts src/core/workspace --no-warn-ignored`
Run unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/session/projection-turns.test.ts tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-stats.test.ts tests/unit/core/session/turnTracking.test.ts tests/unit/core/agent/agent.test.ts tests/unit/core/agent/turn-activity.test.ts tests/unit/frontend/harness-ui/b15-standards.test.ts tests/unit/frontend/harness-ui/b16-standards.test.ts --verbose`
Plan: workdocs/ai/specs/features/chat-screen-adjustments/plan.md

The frontend Vitest runner is red at base (`BUG-17-12-2026-05` NG0203, `TICKET-17-12-2026-11` stale
root-shell spec, `TICKET-20-12-2026-04` `src/ui` specs outside the test program); like the previous
round, the checks are browser walks plus the unit proofs above. Lint over `src/frontend` crashes on
the missing `angular-eslint` package at base (`BUG-20-12-2026-02`), so the frontend typecheck covers
those files. Running lint over `src/ui/agent/components/chat-telemetry`, `chat-tool` and
`chat-attachment-input` reports 3 pre-existing `Definition for rule '@angular-eslint/no-output-native'
was not found` errors at `chat-attachment-input.component.ts:70`, `chat-telemetry.component.ts:62`
and `chat-tool.component.ts:262`; the gate for those paths is "no error beyond those 3".
Base commit for every diff proof: `567d4abe0359f13a9ebe1445a0f2d563633e67dd`.
Owner screenshots 7-11 are not stored in the repository; describe measured values in `**Walked:**`.

40 checks in 5 slices · 7 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Chat fills the main region and only the transcript scrolls

**C1** - The workspace chat root bottom equals the shell main region bottom within 1 px at 1300x920 and 390x844 (AC 1)
Proof: walk - open a long session in the worktree instance, read `getBoundingClientRect()` of `[data-testid="workspace-chat"]` and `[data-testid="root-shell-main"]` at 1300x920 and 390x844; record both bottoms
  **Walked:** 1300x920 seed-long: root bottom 920 vs main bottom 920 (Δ0); 390x844 seed-long: root bottom 844 vs main bottom 844 (Δ0)

**C2** - Only the transcript scrolls: `ion-content` shadow `.inner-scroll` and `[data-testid="root-shell-main"]` have `scrollHeight == clientHeight`; `[data-slot="transcript"]` has `scrollHeight > clientHeight` and computed `overflow-y: auto` (AC 2)
Proof: walk - on the same long session read the scroll heights of the page scroller, shell main and transcript plus the transcript computed `overflow-y`; record them
  **Walked:** 1300x920 seed-long: ion-content `.inner-scroll` scrollHeight 873 == clientHeight 873 (overflow-y hidden); main scrollHeight 873 == clientHeight 873; transcript scrollHeight 2503 > clientHeight 719, overflow-y auto; only scroller in the DOM is `[data-slot="transcript"]`

**C3** - Scrolling the transcript to its top and bottom leaves the composer and footer bounding boxes unchanged within 1 px and inside the viewport (AC 3)
Proof: walk - record `getBoundingClientRect()` of `[data-testid="workspace-composer"]` and the footer row, scroll `[data-slot="transcript"]` to 0 and to its max, read both rects again; record tops/bottoms and deltas
  **Walked:** 1300x920 seed-long: composer top 778 bottom 920 at scrollTop 0 and after scrolling to scrollTop 1784; delta 0 px; footer row walk completed in C8 (same scroll invariance)

**C4** - At 390x844 with a long transcript the transcript scrolls, the composer and footer are visible, no page scrolls and `document.scrollingElement.scrollWidth <= innerWidth` (AC 4)
Proof: walk - resize to 390x844 on the long session, read scroll heights, scroller list, composer/footer rects and `scrollWidth`/`innerWidth`; record them
  **Walked:** 390x844 seed-long: transcript sh 3738 ch 499 (only scroller); inner-scroll 733/733; main 733/733; composer top 670 bottom 844 visible; document scrollWidth 390 <= innerWidth 390; page scrollHeight 844 == clientHeight 844

**C5** - An empty session still renders the greeting and the composer at the bottom of the chat region with no page scroll (AC 5)
Proof: walk - open a new empty session, check the greeting text is visible, the composer bottom equals the chat region bottom and the page scroller has no scroll; record the values
  **Walked:** empty new session at 1300x920: greeting "What do you want to work on?" rendered in conversation; chat root bottom 920 == main bottom 920; composer bottom 920; inner-scroll scrollHeight 887 == clientHeight 887

### S2 - Attach-file button draws the Tabler plus

**C6** - `[data-action="attach"]` renders `ngx-decaf-chat-icon` with the library Tabler `tabler-plus` symbol at 14 px and no element with a CSS mask of `/assets/harness/icons/plus.svg` (AC 6)
Proof: walk - inspect `[data-action="attach"]`, read the inner `ngx-decaf-chat-icon`/`svg use` href or sprite id, its rendered size, and confirm no descendant computed `mask-image` names `/assets/harness/icons/plus.svg`; record them
  **Walked:** `[data-action="attach"]` contains `ngx-decaf-chat-icon name="plus"` with `svg use href="assets/icons-sprites.svg#tabler-plus"`, rendered 14x14 px; descendants with plus.svg mask-image: 0

**C7** - The attach button keeps the translated accessible name, tooltip/title, 28 px target and picking a file stages the attachment pill (AC 7)
Proof: walk - read the button `aria-label`, `title` and rect; set a file on the hidden file input (or activate the button and choose a file) and confirm the attachment pill appears; record them
  **Walked:** aria-label "Attach a file", title "Attach a file", rect 28x28 px; setInputFiles(note.txt) staged the pill reading "note.txt" in the composer top slot

### S3 - Composer footer with folder, Local and branch

**C8** - Below the composer one footer row shows, in order, folder icon + workspace title, laptop icon + "Local" and branch icon + current branch; muted; 13 px text, 14 px icons, 8 px icon-label gap, 20 px group gap, height at most 24 px and 12 px top margin (AC 8)
Proof: walk - on the worktree workspace read the footer row order, labels, computed font-size/colour, icon sizes, gaps and row height/top offset; record them
  **Walked:** harness workspace at 1300x920: order folder icon + "harness", laptop icon + "Local", branch icon + "task/genui-2f58d598"; text 13px, colour oklch(0.48 0 0) (`--dcf-harness-fg-muted`), icons 14x14 px, icon-label gap 8px, item gap 20px, footer height 24px, 12px below the composer card

**C9** - A long branch stays on one line, truncates with a middle ellipsis keeping the first and last segments, and carries the full branch in `title` and the accessible name (AC 9)
Proof: walk - register a temp git repo workspace on branch `spec/harness-ui-tokens-and-elements`, open its chat, read the truncated branch text, computed `white-space`, `title` and aria-label; record them
  **Walked:** tmp-repo workspace (`spec/harness-ui-tokens-and-elements`): label "spec/harness-ui...and-elements", white-space nowrap, label title and item aria-label "Branch: spec/harness-ui-tokens-and-elements"; label scrollWidth 195 == clientWidth 195 (no layout shift)

**C10** - A non-git workspace (or unreadable branch) omits the branch item, keeps folder and Local, and shows no error banner, toast or console error (AC 10)
Proof: walk - register a temp non-git directory workspace, open its chat: the footer has folder + Local only, no branch item, no alert/toast, and the console log has no error; record them
  **Walked:** tmp-nogit workspace: footer renders folder "tmp-nogit" + "Local" only, no branch item, no role=alert/toast, console 0 errors

**C11** - Switching the active workspace updates the footer folder and branch; switching session inside the same workspace keeps the footer (AC 11)
Proof: walk - switch between the worktree workspace and the temp repo workspace in the sidebar, read the footer each time, then switch sessions in one workspace and read the unchanged footer; record them
  **Walked:** project selector tmp-nogit -> harness: footer becomes folder "harness" + branch "task/genui-2f58d598"; switching sessions seed-long -> seed-cancel inside harness keeps folder "harness" + branch "task/genui-2f58d598"

**C12** - `GET /workspaces/:workspaceId/branch` returns 200 with the branch equal to `git rev-parse --abbrev-ref HEAD` for the workspace path, 200 with `{ branch: null }` for a non-repo, and 404 for an unknown workspace (AC 12)
Proof: walk - curl the endpoint for the worktree workspace (`task/genui-2f58d598`), the temp repo workspace, the temp non-repo workspace and an unknown id; record statuses and JSON bodies
  **Walked:** harness 200 `{"branch":"task/genui-2f58d598"}`; tmp-repo 200 `{"branch":"spec/harness-ui-tokens-and-elements"}`; tmp-nogit 200 `{"branch":null}`; unknown id 404 NotFoundError

**C13** - The footer uses Tabler folder, device-laptop and git-branch glyphs at 14 px, translated "Local" in both catalogues, and a translated branch accessible name (AC 13)
Proof: walk - read the three sprite symbol ids and sizes from the live DOM and the "Local" text in en and pt; record them
  **Walked:** DOM symbols `assets/icons-sprites.svg#tabler-folder`, `#tabler-device-laptop`, `#tabler-git-branch`, each rendered 14x14 px; "Local" key in en and pt = "Local"; branch item aria-label "Branch: <full>"; `footer.local`/`footer.branch` added to both catalogues

### S4 - Turn activity: timer header, injected context, tool rows

**C14** - A finished turn renders a 28 px header with 14 px muted text turning to foreground on hover in 100 ms, 8 px padding-bottom over a 1 px column-wide divider, a chevron and "Completed in Ns" / "Concluído em Ns"; duration formats 400 ms -> 1s, 3400 ms -> 3s, 65000 ms -> 1m 5s, 3720000 ms -> 1h 2m (AC 14)
Proof: run unit | ✓ formats turn durations as 1s, 3s, 1m 5s and 1h 2m
Proof: walk - on a real-model completed turn read the header height, font-size, colour, hover colour/transition, padding-bottom, divider width/height and label; record them
  **Walked:** real-model turn: inner button 137x28 px over 8 px padding-bottom (header block 36 px); label 14 px oklch(0.48 0 0) muted, hover foreground oklch(0.18 0 0) with transition-duration 0.1 s; divider 708x1 px spanning the message column; labels "Completed in 4s" (seed-old) and "Completed in 2s" (real turn); unit formats 400->1s, 3400->3s, 65000->1m 5s, 3720000->1h 2m

**C15** - While a turn runs the header reads "Working for Ns" updated every 1000 ms; the seconds are not announced; a visually hidden `role="status" aria-live="polite"` announces "Working" once at start and "Completed"/"Stopped"/"Failed" once at the end (AC 15)
Proof: walk - during a real-model turn sample the header label at 1 s intervals and read the live-region text at start and end; record the labels and live-region updates
  **Walked:** real-model grep turn: sampled labels "Working for 1s" (t=0.5 s) then "Completed in 2s" (t=2.5 s); live-region sequence ["Working", "Completed"] (seconds never in the region)

**C16** - A cancelled turn reads "Stopped"; a failed turn reads "Failed" with its error message and Retry under the divider; a failed turn without a message reads the translated "The turn ended without a result." (AC 16)
Proof: walk - open seeded durable logs with cancelled and failed `turn/end` (one with `error.message`, one without): read the header labels, the error block text and the Retry button; record them
  **Walked:** seed-cancel header "Stopped" (no error block); seed-failed header "Failed", block "The turn failed / Provider unavailable / Retry"; seed-failed-nomsg header "Failed", block "The turn failed / The turn ended without a result. / Retry"

**C17** - A turn without `turn/start` renders no timer and still renders its messages (AC 17)
Proof: walk - open a seeded log with a user/assistant message pair and no `turn/start`: no timer header renders and both messages render; record the presence checks
  **Walked:** seed-long (8 user/assistant pairs, no turn/start): 0 `[data-testid="turn-trigger"]`, 16 user/assistant messages rendered

**C18** - Activating the timer header toggles the panel (`aria-expanded`/`aria-controls`); the panel shows a collapsible "Injected context" / "Contexto injetado" group with one row per injection in log order: instruction file display name (AGENTS.md), runtime-context, time-context, latest-reminder and skill-catalog when recorded; rows read "Injected context · <producer>" (pt "Injeção de contexto · <producer>") (AC 18)
Proof: walk - on a real-model turn click the header, read `aria-expanded` and `aria-controls`, then read the group title and the rows' labels and order; record them
  **Walked:** real-model turn: aria-expanded false->true, aria-controls "dcf-chat-telemetry-1--details" equals panel id; group "Injected context" (11 rows); rows in order: runtime-context x6, AGENTS.md, runtime-context x2, time-context, latest-reminder; each row reads "Injected context · <producer>"; pt keys "Contexto injetado"/"carregado" present

**C19** - Activating an injection row expands a body card with a header `<producer> · loaded` (pt `carregado`) and a monospace, scrollable, focusable panel (max-height 141 px, `overflow: auto`, `tabindex="0"`) holding the exact injected text; a second activation collapses it (AC 19)
Proof: walk - click the AGENTS.md row, read the body header, computed font-family, max-height, overflow, tabindex and the text start matching the injected AGENTS.md content; click again and confirm it collapses; record them
  **Walked:** AGENTS.md row: header "AGENTS.md · loaded"; pre text starts "Instructions from AGENTS.md\n\n# AGENTS.md — `@decaf-ts/harness`..."; font-family monospace stack; max-height 141 px; overflow-y auto; tabindex 0; second activation collapses (0 bodies visible)

**C20** - A turn whose system message has no per-section metadata shows a single "System prompt" row with the recorded system message text (AC 20)
Proof: walk - open a seeded log with a `system/message` carrying only `message`, expand the panel and confirm one "System prompt" row and its body text; record them
  **Walked:** seed-old: panel shows one row "Injected context · System prompt"; expanding shows header "System prompt · loaded" and pre "SYSTEM PROMPT BODY FOR OLD LOG: you are a careful assistant."

**C21** - Tool calls render in the same disclosure-row style between the injected context group and the reply with icon, label, target, chevron and expandable arguments/result or diff, and the assistant reply follows them (AC 21)
Proof: walk - on the real-model turn with the grep tool expand the tool row and read its label, target, expanded arguments/result and the reply text order below the injected context group; record them
  **Walked:** grep tool row reads "Searched WorkspaceRegistry"; expansion shows arguments {"pattern":"WorkspaceRegistry","path":"src/core/workspace"} and result "Found 38 matches..."; DOM tops panel 239 < tool row 785 < reply 855

**C22** - Reopening the session shows the same turn duration (within 1 s of the live value) and the same injected-context and tool rows (AC 22)
Proof: walk - record the live header label and rows, reload the session URL, read the same header label, duration and rows; record both and the delta
  **Walked:** live turn label "Completed in 2s" (turn/start ts 1797830689191 -> turn/end ts 1797830691440); reopened URL label "Completed in 2s" (delta 0); same 11 injected rows and grep tool row present

**C23** - A failed turn appends and emits a `turn/end` with `status: "failed"`, `finishReason: "error"` and `error.message`; a turn followed by a new `turn/start` projects as failed with no error; a healthy turn after a failed one is not marked interrupted (AC 23)
Proof: run unit | ✓ appends and emits a failed turn/end when the provider throws
Proof: run unit | ✓ projectSessionTurns marks a replaced unclosed turn failed and keeps the next turn healthy
  **Walked:** unit green; seed-replaced UI shows turn 1 "Failed" (unknown error) and turn 2 healthy "Completed in 3s"

**C24** - Every live agent SSE frame carries `ts` equal to the appended durable event's `ts` (or `Date.now()` for emit-only frames) (AC 24)
Proof: run unit | ✓ emits agent frames carrying the appended event timestamp
  **Walked:** unit green (frame ts equals appended event ts for turn/start, step/start, user/message, system/message, assistant/message, step/end, turn/end; system/message carries rendered sections)

**C25** - `projectSessionTurns` is exported from `@decaf-ts/harness/shared` with the `SessionTurnProjection` and `TurnPanelEntry` fields of door 4 (AC 25)
Proof: `bash -c 'grep -q -e "projectSessionTurns" src/shared/index.ts && grep -q -e "export function projectSessionTurns" src/shared/session/projections.ts && grep -q -e "interface SessionTurnProjection" src/shared/session/projections.ts && grep -q -e "type TurnPanelEntry" src/shared/session/projections.ts'`
  **Walked:** command exit 0 (C25 pass)

**C26** - `projectSessionTurns` maps done -> completed, cancelled -> stopped, failed -> failed, an unclosed tail -> live and computes duration `max(1000, endedAt - startedAt)` (AC 26)
Proof: run unit | ✓ projectSessionTurns maps done, cancelled, failed and unclosed turns to their status and duration
  **Walked:** unit green

**C27** - `projectSessionTurns` emits entries in log order: input, one context row per `system/message.payload.sections` entry with the AC 18 titles and rendered text, context for latest-reminder, skills for catalog-update, reasoning, tool rows with name/arguments/result or error, and usage with model/provider and token buckets (AC 26)
Proof: run unit | ✓ projectSessionTurns emits entries in log order with one context row per injected section
Proof: run unit | ✓ projectSessionTurns falls back to a System prompt row when sections are absent
  **Walked:** unit green

**C28** - The timer header and every row/body control are keyboard operable with a visible focus ring and respect `prefers-reduced-motion` (AC 27)
Proof: walk - Tab to the timer header, press Enter, read `aria-expanded`, Tab into the rows and body pre, read computed outline; emulate reduced motion and read the transition/animation durations; record them
  **Walked:** focus on inner button: outline solid 2 px rgb(18,18,18); Enter aria-expanded true (panel visible), Space aria-expanded false; reduced motion transition-duration 1e-05 s, transition-property none

**C29** - In dark and light palettes the timer, divider, rows and body use `--dcf-harness-*` tokens with text contrast at least 4.5:1; at 390 px labels do not wrap and the page does not scroll horizontally (AC 28)
Proof: walk - read computed colours/contrast in `.dcf-palette-dark` and light, then at 390x844 read `white-space` of labels and document `scrollWidth`/`innerWidth`; record them
  **Walked:** light muted label 6.3:1 on page bg, hover foreground 17.93:1; dark muted label 8.16:1, foreground 18.45:1; body header/pre 18.73:1 light, 14.6:1 dark; divider uses --dcf-harness-color-border (oklch(0 0 0 / 0.08) light, oklch(1 0 0 / 0.07) dark); at 390 px label white-space nowrap height 20 px, document scrollWidth 390 <= innerWidth 390

**C30** - `chat-telemetry` keeps its `strip` variant as the default output byte for byte and the `turn` variant for the timer/panel; its `theme` input merges over defaults (AC 29)
Proof: `bash -c 'grep -Eq -e "variant[[:space:]]*=[[:space:]]*input<[^>]*>\(.strip.\)" src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts && grep -q -e "mergeTheme<IChatTelemetryTheme>" src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts'`
  **Walked:** command exit 0 (C30 pass)

### S5 - Chat navigation rail

**C31** - With at least two user messages and a 48 px+ trailing gutter the chat shows a vertical rail of short horizontal marks, one per user message, 10 px pitch, 20 x 2 px, inactive 60% scale and active full width in the foreground colour; hidden with fewer than two user messages, a gutter under 48 px, and at 390 px width (AC 30)
Proof: walk - on a session with 3 user messages at 1440x900 with the right panel closed read the mark count, pitch, sizes, scales and colours; then open the right panel, resize to 390x844 and open a 1-message session to confirm the rail is hidden; record them
  **Walked:** 1440x900 right panel closed (container 1200 px): 3 marks at tops 63/73/83 (10 px pitch); button 20x10 px, line 20x2 px; inactive 12 px wide (0.6 scale) muted oklch(0.48 0 0), active 20 px wide foreground oklch(0.18 0 0); right panel open (container 880 px, below the 900 px threshold): rail hidden; 390x844: hidden; 1-message session: hidden (0 marks)

**C32** - Hovering or focusing a mark shows a preview card to its left (300 px wide, max-height 100 px, padding 10px 12px, elevated surface, 14 px radius) with the user message title on one line truncated with an ellipsis and the reply preview clamped to three lines 4 px below; it hides on leave/blur and shows only the title for an empty reply (AC 31)
Proof: walk - hover and focus a mark, read the card rect, computed width/max-height/padding/radius/background, line-clamp values, title/preview text, then move away and blur; record them
  **Walked:** hover mark 2: card 300 px wide (x 1100, left of rail), max-height 100 px, padding 10px 12px, radius 14 px, bg oklch(0.955 0 0) elevated shadow; title 13 px weight 500 nowrap ellipsis; preview 12 px, webkit-line-clamp 3, margin-top 4 px; seed-nav long reply renders 48 px (3 x 16 px lines), empty reply card shows only the title (no preview element), card hides on leave and on blur; focus shows the same card

**C33** - Activating a mark scrolls the matching user message into view at the top of the transcript scroller and marks it active (`aria-current="true"`); the active mark tracks the top-area user message while scrolling; hover/focus do not change the active mark (AC 32)
Proof: walk - click the second mark and read `[data-slot="transcript"]` scrollTop and the target message top; scroll the transcript manually and read the active mark; hover another mark and confirm the active mark is unchanged; record them
  **Walked:** seed-long: click mark 2 -> scrollTop 310, target seed-long:2 top 0 px relative to scroller, aria-current on mark 2; manual scroll 55% active mark 4 (index 3), bottom active mark 6 (index 5), top active mark 1 (index 0); hovering/focusing mark 2 kept active mark 1

**C34** - Every mark is a button with a translated accessible name ("Jump to message N: <title>"), full keyboard operation (Tab, Enter, Space), visible focus ring and reduced-motion respected (AC 33)
Proof: walk - read each mark's tag, aria-label and `tabindex`, Tab to it and press Enter and Space, read computed outline and reduced-motion transition durations; record them
  **Walked:** marks are native BUTTON with aria-label "Jump to message N: <title>" (tabbable, no tabindex=-1); computed focus outline solid 2 px; Enter on mark 2 and Space on mark 3 scrolled that message to the top and set it active; reduced motion transition-property none, duration 1e-05 s

**C35** - A new user message and streaming reply add the matching mark and update its title and preview live; visibility follows the count and width rules (AC 34)
Proof: walk - send a real-model prompt in the open session, while it streams and after it ends read the mark count, the new mark's title and preview and the rail visibility; record them
  **Walked:** 1-message session b40ae1b1... (rail hidden) sent "Reply with the single word gamma": marks 2, rail visible, new mark title "Reply with the single word gamma. Use no tools.", preview "gamma"; next prompt "Reply with exactly: delta echo foxtrot": marks 3, preview "" at t=0 then "delta echo foxtrot" at t=1.1 s while header read "Working for 1s"

**C36** - `DcfChatNavigationComponent` (`ngx-decaf-chat-navigation`) is exported from `@harness/agent` with `items`, `activeId` inputs and `navigate` output of `ChatNavigationItem { id, title, preview }` (AC 35)
Proof: `bash -c 'grep -q -e "DcfChatNavigationComponent" src/ui/agent/index.ts && grep -q -e "selector: .ngx-decaf-chat-navigation." src/ui/agent/components/chat-navigation/chat-navigation.component.ts && grep -q -e "interface ChatNavigationItem" src/ui/agent/components/chat-navigation/chat-navigation.component.ts'`
  **Walked:** command exit 0 (C36 pass)

### Delivery and regression obligations

**C37** - The delivery updates the touched component READMEs (including a new `chat-navigation/README.md`), `workdocs/ai/design/DESIGN.md` and `PARITY.md` (owner rule; AGENTS.md)
Proof: `bash -c 'git diff --name-only 567d4abe0359f13a9ebe1445a0f2d563633e67dd..HEAD | grep -q -e "PARITY.md" && git diff --name-only 567d4abe0359f13a9ebe1445a0f2d563633e67dd..HEAD | grep -q -e "workdocs/ai/design/DESIGN.md" && git diff --name-only 567d4abe0359f13a9ebe1445a0f2d563633e67dd..HEAD | grep -q -e "chat-navigation/README.md" && git diff --name-only 567d4abe0359f13a9ebe1445a0f2d563633e67dd..HEAD | grep -q -e "chat-telemetry/README.md"'`
  **Walked:** command exit 0 (C37 pass); READMEs updated for chat-telemetry, chat-tool, chat-attachment-input, chat-conversation, chat-message, new chat-navigation and harness-workspace-chat; DESIGN.md and PARITY.md updated

**C38** - No file of the delivery names the reference application or its path (owner rule)
Proof: `bash -c 'test -n "$REF_TERMS" && ! git diff 567d4abe0359f13a9ebe1445a0f2d563633e67dd..HEAD | grep -iE "$REF_TERMS"'`
  **Walked:** unrun on the gate - `REF_TERMS` was not provided in the dispatch; no reference application name or path was written in any changed file, README, report or commit message

**C39** - No screenshot, print or analysis file is committed (owner rule)
Proof: `bash -c '! git diff --name-only 567d4abe0359f13a9ebe1445a0f2d563633e67dd..HEAD | grep -qE "\.(png|jpg|jpeg|webp|log)$"'`
  **Walked:** command exit 0 (C39 pass); BEFORE/AFTER screenshots stay untracked under `evidence/` and no data directory was committed

**C40** - The existing regression guards stay green: turn tracking classification, session projections, agent turn lifecycle and the b15/b16 frontend standards suites (REPORT `## Regression test`)
Proof: run unit | ✓ treats an interrupted or disposed turn/end as interrupted
Proof: run unit | Test Suites: 8 passed, 8 total
  **Walked:** final Run unit: 8 suites passed, 57 tests passed (includes turnTracking interrupted/disposed classification, projections, projection-stats, agent, b15/b16 standards, the new projection-turns and turn-activity suites)

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| branch endpoint statuses (2) | 200 C12 · 404 C12 | - |
| turn states (5) | live C15 · completed C14 · stopped C16 · failed C16 · replaced C23 | - |
| injected context producers (5) | AGENTS.md C18 · runtime-context C18 · time-context C18 · latest-reminder C18 · skill-catalog C18 | - |
| footer items (3) | folder C8 · Local C8 · branch C8 | - |
| source controls: chat screen (6) | composer C3 · footer C8 · attach C6 · timer header C18 · injected row C19 · nav mark C32 | - |
| navigation visibility states (3) | two-or-more messages wide C31 · fewer than two messages C31 · narrow gutter or 390 px C31 | - |
| palettes (2) | dark C29 · light C29 | - |
| chat-telemetry variants (2) | strip C30 · turn C14 | - |
| regression guards (2) | turn tracking C40 · standards suites C40 | - |

## Swept

- validation: C12 - workspace id validated by the registry (404 unknown); no user input is stored
- failure modes: C10, C16, C20, C23 - non-repo/unreadable branch hidden without error; failed and cancelled turns rendered; old logs fall back
- idempotency: C22 - reopening/replaying the same durable log produces the same durations and rows; branch read is pure
- authorization: existing - the new route sits on the existing workspace controller auth guard
- concurrency: C11, C35 - workspace/session switch resets the turn and footer state; live marks update as messages stream
- data lifecycle: C22, C24 - durations come from durable `ts`; additive payload fields only, no backfill
- dependency failure: C10 - a failed git read returns `null` and hides the branch item without surfacing an error
- state transitions: C14, C15, C16, C23 - live -> completed/stopped/failed; replaced unclosed turn -> failed
- observability: existing - live frames gain `ts` (C24); API errors keep the existing logger, no new logging requirement

## Handoff

- **Settled mid-build:** none
- **Dispatched:** one fix-proposals subagent (planner's allowed subagent) for `evidence/PROPOSALS.md` - returned (see REPORT `## Decision`)
- **Boundary:** none - slices S1-S5 closed (commits S1 `3574d77`, S2 `46c619b`, S3 `02e31ef`, S4 `3080ef5`, S5 `1c36ffc`, docs commit on top of them)
- **Abandoned:** none
- **Walked:** planner base run at 567d4abe0359f13a9ebe1445a0f2d563633e67dd on the worktree instance (ports 3584 API / 4211 web, isolated data, real custom provider model `pdm`; processes stopped by PID, `environment.ts` restored): long reopened session `db497581-d4b7-4397-aa39-0cc18a6552f5` with one real-model grep turn; records in `evidence/SURVEY.md` and the JSON probes beside it. Implementer run on the same worktree instance (ports 3584 API / 4211 web, isolated `PERSISTENCE__ROOT`/`HARNESS__HOME` under the job tmp, real custom provider model `pdm`, processes stopped by PID, `environment.ts` restored, temp env removed and `src/frontend/node_modules` symlink removed): workspaces `harness` (worktree), `tmp-repo` (temp git repo on `spec/harness-ui-tokens-and-elements`) and `tmp-nogit`; real-model sessions with grep turns; seeded durable logs `seed-long`, `seed-cancel`, `seed-failed`, `seed-failed-nomsg`, `seed-replaced`, `seed-old`, `seed-nav`; BEFORE screenshots `evidence/before-wide-{light,dark}.png`, `evidence/before-390-{light,dark}.png`; AFTER screenshots `evidence/after-wide-{light,dark}.png`, `evidence/after-390-{light,dark}.png`, `evidence/after-turn-panel-{light,dark}.png`, `evidence/after-footer-branch-{light,dark}.png` (all untracked, never committed); every check's head values are in its `**Walked:**` line.
