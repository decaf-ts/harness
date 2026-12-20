# conversation-body-parity checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Run pure: `npx tsx workdocs/ai/specs/features/conversation-body-parity/evidence/pure-rules-check.ts`
Plan: `.specs/features/conversation-body-parity/plan.md`

Regression tests are deferred to a later round (owner's flow): no `*.spec.ts` or `tests/**` file is written
or changed in this delivery. Pure rules are proven by the planner's script `evidence/pure-rules-check.ts`
(one `ok - <case>` line per example of the plan), gestures by `walk` on the running app, captured states by
`browser` pictures, static rules by lone commands. The later round turns each `run pure` case and each `walk`
into a test. Base commit for every `git diff` below: `1b41ac180d13a022fefa6a5d22da7c6aabb1c362`.

Shots folder (git-ignored, never committed): `workdocs/ai/reports/conversation-body-shots/` (`reference/` and
`dsh/` = binding captures with `measures.md`; the author's `<capture>.running.png` goes beside each capture;
BEFORE/AFTER/review pictures go to `evidence/` in the same folder).

64 checks in 7 slices · 5 one-way doors · 2 open, of which 0 block

## Checks

### S1 - messages read like the reference

**C1** - Dark 1920x1080, finished turn: the body matches `workdocs/ai/reports/conversation-body-shots/reference/ref-full-rest-1920x1080.png` (AC 1)
Proof: browser - open a session with a finished markdown turn in dark at 1920x1080, save `workdocs/ai/reports/conversation-body-shots/reference/ref-full-rest-1920x1080.running.png`

**C2** - The column is `min(768 px, region - 32 px)` wide and centred in the transcript: 768 px at 1920x1080 and at 1280x800 with the right panel closed, and region - 32 px at 1280x800 with the right panel open; turn items are 18 px apart; transcript padding is 20 px 16px 0 (AC 2)
Proof: walk - read `getBoundingClientRect()` of the column and of the transcript and the computed `padding` and `row-gap` at 1920x1080 and at 1280x800 with the right panel open and closed

**C3** - User bubble: right-aligned, `max-width` resolves to `min(78%, 560px)`, radius 10 px, padding 10px 12px, 14 px / 1.55, raised fill, border width 0; no avatar and no role label in the user row (AC 3)
Proof: walk - read the computed style of the bubble and query `[data-slot=avatar]`, `[data-slot=role]` inside the user row (none)

**C4** - Assistant message: no bubble (transparent background, border width 0), 768 px wide, 14 px / 22.12 px, no avatar and no role label (AC 4)
Proof: walk - read the computed style of the assistant message root and query avatar/role slots (none)

**C5** - Timestamp format: today -> `HH:MM`; yesterday -> `Yesterday · HH:MM`; older -> localized date and time; missing or unparsable -> no timestamp element (AC 5)
- today 14:05 -> `14:05`; yesterday 09:00 -> `Yesterday · 09:00`; 2026-11-02 -> date; `"x"` -> none
Proof: walk - from the devtools console, call the timestamp formatter (through `ng.getComponent` on a message) with the four inputs and read the results; then read the rendered timestamp of a today message

**C6** - Hover or focus-within shows the user action row by opacity 0 -> 1, `transition: opacity 0.15s` ease-out, and no element of the turn changes its box (AC 6)
Proof: walk - read the row's computed `opacity` and `transition` at rest and while hovered; read `getBoundingClientRect()` of the bubble, the row and the next turn item at rest and hovered (identical)

**C7** - With reduced motion emulated, the action rows' computed `transition-duration` is `0s` (AC 7)
Proof: walk - emulate `prefers-reduced-motion: reduce` and read the computed `transition-duration` of both rows

**C8** - Assistant action row: 28 px high, copy always visible on the last turn, timestamp opacity 0 at rest and 1 on hover; matches `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-assistant-message-1920x1080.png` (AC 8)
Proof: browser - hover the last assistant message, save `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-assistant-message-1920x1080.running.png`
Proof: walk - read the row height and the timestamp `opacity` at rest and hovered

**C9** - Hovered user message matches `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-user-message-1920x1080.png` (AC 9)
Proof: browser - hover a user message, save `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-user-message-1920x1080.running.png`

**C10** - Copy writes the message text (assistant: markdown source) to the clipboard, shows the copied state for 2 s; names "Copy message" / "Copy message as markdown" in en, translated in pt (AC 10)
Proof: walk - activate both copy buttons, read `navigator.clipboard.readText()` and the button state at 0 s and after 2 s; read both accessible names in en and pt

**C11** - Tab reaches every action button with a visible focus ring and shows its row; matches `workdocs/ai/reports/conversation-body-shots/reference/ref-keyboard-focus-1920x1080.png` (AC 11)
Proof: browser - Tab to the first user copy button, save `workdocs/ai/reports/conversation-body-shots/reference/ref-keyboard-focus-1920x1080.running.png`

### S2 - markdown renders

**C12** - Markdown blocks render with the AC 12 measures (paragraph margin 8 px, h2 14 px 600, list indent 16 px, blockquote padding-left 12 px muted, inline code 12 px mono padding 2px 5px radius 4 px, link colour, table 12 px with th 500 and cell padding 6px 10px), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-full-rest-1920x1080.png` (AC 12)
Proof: walk - read the computed style of each element kind in the C1 message
Proof: browser - the same state as C1, `workdocs/ai/reports/conversation-body-shots/reference/ref-full-rest-1920x1080.running.png`

**C13** - The parser returns heading, list, quote, table and code blocks for the AC 12 sample, keeping the nested list (AC 12)
Proof: run pure | ok - markdown -> heading,list,quote,table,code
Proof: run pure | ok - markdown -> nested list kept

**C14** - Link targets: javascript: -> text; data: -> text; https -> link; relative -> link (AC 13)
Proof: run pure | ok - markdown link javascript: -> text
Proof: run pure | ok - markdown link data: -> text
Proof: run pure | ok - markdown link https -> link
Proof: run pure | ok - markdown link relative -> link

**C15** - An unterminated fence while streaming parses as a code block and no raw fence reaches the output (AC 14)
Proof: run pure | ok - markdown streaming -> unterminated fence is a code block
Proof: walk - send a mock prompt whose answer holds a fenced block and read the streamed DOM for a literal "```" (none)

**C16** - No `innerHTML`/`bypassSecurityTrust` in the markdown renderer and no new dependency (AC 15)
Proof: `! grep -rnE "innerHTML|bypassSecurityTrust" src/ui/agent/components/chat-markdown src/ui/agent/utils/markdown.ts`
Proof: `git diff --quiet 1b41ac180d13a022fefa6a5d22da7c6aabb1c362 -- package.json package-lock.json src/frontend/package.json`

**C17** - Code block: card 768 px, radius 10 px, 1 px border, padding of the code 10px 12px, header with the language label; wrap and copy opacity 0 at rest and 1 on hover/focus-within; matches `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-code-block-1920x1080.png` (AC 16)
Proof: browser - hover the code block, save `workdocs/ai/reports/conversation-body-shots/reference/ref-hover-code-block-1920x1080.running.png`
Proof: walk - read the card and header-actions computed styles at rest and hovered

**C18** - Code copy copies only the code and shows "Copied" for 2 s; wrap toggles line wrapping and `aria-pressed` (AC 17)
Proof: walk - activate copy and read the clipboard and label; activate wrap and read the `pre` computed `white-space` and `aria-pressed`

### S3 - the turn timer

**C19** - Live: under the user row and above a 1 px rule, "Working for Ns" counts up once per second; the response streams under the rule; matches `workdocs/ai/reports/conversation-body-shots/dsh/dsh-live-counter-3s-1920x1080.png` in the reference look (AC 18)
Proof: browser - send a slow mock prompt, at about 3 s save `workdocs/ai/reports/conversation-body-shots/dsh/dsh-live-counter-3s-1920x1080.running.png`
Proof: walk - read the label three times 1 s apart (n, n+1, n+2) and the vertical order user row < timer < rule < response by `getBoundingClientRect().top`

**C20** - Completed: "Completed in Ns" + chevron, 28 px high, 14 px muted, hover to the foreground colour with a 0.1s colour transition, padding-bottom 8 px over a 1 px rule; matches `workdocs/ai/reports/conversation-body-shots/dsh/dsh-turn-finished-with-tools-1920x1080.png` (AC 19)
Proof: browser - after the C19 turn ends, save `workdocs/ai/reports/conversation-body-shots/dsh/dsh-turn-finished-with-tools-1920x1080.running.png`
Proof: walk - read height, font size, colour at rest and hovered, `transition`, `padding-bottom`, the rule's height

**C21** - Duration format: 400 ms -> 1s; 3 400 ms -> 3s; 65 000 ms -> 1m 5s; 3 720 000 ms -> 1h 2m (AC 20)
Proof: run pure | ok - duration 400ms -> 1s
Proof: run pure | ok - duration 3400ms -> 3s
Proof: run pure | ok - duration 65000ms -> 1m 5s
Proof: run pure | ok - duration 3720000ms -> 1h 2m

**C22** - A cancelled `turn/end` projects as `stopped`; Stop during a live turn shows "Stopped" with no duration (AC 21)
Proof: run pure | ok - cancelled turn -> status stopped
Proof: walk - send a slow mock prompt, activate Stop, read the timer label

**C23** - A failed `turn/end` projects as `failed` with its message; the timer reads "Failed" and the error block shows the message and Retry, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-error-turn-1920x1080.png` (AC 22)
Proof: run pure | ok - failed turn -> status failed
Proof: run pure | ok - failed turn -> error message
Proof: browser - with the failing provider of C33, save `workdocs/ai/reports/conversation-body-shots/reference/ref-error-turn-1920x1080.running.png`

**C24** - A turn with no `turn/end` followed by another `turn/start` projects as `failed` with no error, and the error block reads the translated unknown-failure text; the last open turn stays `live` with no duration (AC 23)
Proof: run pure | ok - turn without end followed by a turn -> failed, no message
Proof: run pure | ok - last turn without end -> live
Proof: run pure | ok - live turn -> no durationMs

**C25** - Messages with no `turn/start` produce no turn and render without a timer (AC 24)
Proof: run pure | ok - no turn/start -> no projection

**C26** - The completed projection carries `inputId`, `durationMs` from the log `ts`, provider and model, and the entries input, system, context, reasoning in log order plus usage (AC 25, 30)
Proof: run pure | ok - done turn -> one projection
Proof: run pure | ok - done turn -> status completed
Proof: run pure | ok - done turn -> durationMs from ts
Proof: run pure | ok - done turn -> inputId u1
Proof: run pure | ok - done turn -> entries in log order
Proof: run pure | ok - done turn -> usage entry present
Proof: run pure | ok - done turn -> provider and model

**C27** - Activating the settled timer toggles the panel with Input, System prompt (first line until opened), Context injection · latest-reminder, Thinking, tool rows and Usage; matches `workdocs/ai/reports/conversation-body-shots/dsh/dsh-analysis-expanded-inputs-1920x1080.png` (AC 25)
Proof: browser - click the C20 timer, save `workdocs/ai/reports/conversation-body-shots/dsh/dsh-analysis-expanded-inputs-1920x1080.running.png`
Proof: walk - click twice: `aria-expanded` true then false and the panel present then absent; read the row titles in order

**C28** - Activating the live timer toggles the panel with the entries recorded so far, as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-live-counter-clicked-1920x1080.png` (AC 26)
Proof: browser - click the live timer of a slow mock turn, save `workdocs/ai/reports/conversation-body-shots/dsh/dsh-live-counter-clicked-1920x1080.running.png`

**C29** - Activating a panel row toggles its full body (exact text, monospace for tool data, `max-height: 320px` with scroll), as in `workdocs/ai/reports/conversation-body-shots/dsh/dsh-context-row-clicked-body-1920x1080.png` (AC 27)
Proof: browser - open the System prompt row, save `workdocs/ai/reports/conversation-body-shots/dsh/dsh-context-row-clicked-body-1920x1080.running.png`
Proof: walk - compare the body text with the `system/message` content from `GET /sessions/:id/events` (equal) and read `max-height`

**C30** - The timer is a `button` with `aria-expanded` and `aria-controls` pointing at the panel id; the live seconds are outside every live region; one hidden `role=status aria-live=polite` region holds "Working" during the turn and "Completed"/"Stopped"/"Failed" after (AC 28)
Proof: walk - read the accessibility tree of the timer during and after a turn; check the counting text has no `aria-live` ancestor

**C31** - A turn with no panel entries shows its label with no chevron and no `aria-expanded` (AC 29)
Proof: walk - set the component's `turn` input to an entry-less completed turn through `ng.getComponent` and read the DOM

**C32** - Reopening a session shows each past turn with the same label, and a duration within 1 s of the live one (AC 30)
Proof: walk - note the C20 label, reload the page, reopen the session, read the label again

**C33** - A turn that fails on the server leaves `turn/end` with `status: "failed"`, `finishReason: "error"`, `error.message`, in the log and on the live stream (AC 31)
Proof: walk - on the delegate's own API instance, point a custom provider at `http://127.0.0.1:9` (nothing listens), send a prompt, read `GET /sessions/<id>/events` (last event `turn/end` failed with a message) and the SSE frame captured in the network log

**C34** - Every agent frame on the SSE stream carries a numeric `ts`; for appended events it equals the durable event's `ts` (AC 32)
Proof: walk - capture the `turn/start` and `turn/end` frames of one mock turn in the network log and compare their `ts` with the same events in `GET /sessions/<id>/events`

### S4 - tool rows

**C35** - Tool rows: 20 px, padding 2px 4px 2px 0, gap 8 px, 14 px, kind icon, label and target, chevron opacity 0 at rest and 1 on hover, rotated 90 deg and visible when open; matches `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-calls-list-open-1920x1080.png` (AC 33)
Proof: browser - open the tool list of a mock tool turn, save `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-calls-list-open-1920x1080.running.png`
Proof: walk - read the row box and the chevron `opacity`/`transform` at rest, hovered and open

**C36** - Consecutive calls of one step fold into "Ran N tool calls" (+ " · M files changed" after a successful edit tool) that opens the list, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-worked-group-open-1920x1080.png` (AC 34)
Proof: browser - open the group, save `workdocs/ai/reports/conversation-body-shots/reference/ref-worked-group-open-1920x1080.running.png`
- 1 call -> no group; 3 calls -> "Ran 3 tool calls"; 3 calls with one `fs_write` succeeded -> "Ran 3 tool calls · 1 file changed"
Proof: walk - three mock turns with those calls; read the summary text

**C37** - A shell row opens to the command and its output in a code surface, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-command-expanded-1920x1080.png` (AC 35)
Proof: browser - open a `shell` row, save `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-command-expanded-1920x1080.running.png`

**C38** - An edit row opens to the path and +/- lines with `+N -M`, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-filechange-expanded-1920x1080.png` (AC 36)
Proof: browser - open an `fs_edit` or `str_replace` row, save `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-filechange-expanded-1920x1080.running.png`
Proof: walk - compare the counts with the call's old/new text

**C39** - Any other tool row opens to its arguments and result as formatted JSON, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-mcp-expanded-1920x1080.png` (AC 37)
Proof: browser - open a `grep` or `mcp__*` row, save `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-mcp-expanded-1920x1080.running.png`

**C40** - A running tool row shows the spinner and the running label, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-running-expanded-1920x1080.png` (AC 38)
Proof: browser - during a slow `shell` call, save `workdocs/ai/reports/conversation-body-shots/reference/ref-tool-running-expanded-1920x1080.running.png`

**C41** - A live `tool/result` settles the row without reload: `isError: false` -> succeeded with output; `isError: true` -> failed with the error; no result before `turn/end` -> last known status (AC 39)
Proof: walk - run one succeeding and one failing tool call live and read each row's status and body before any reload

**C42** - A subagent tool call renders as the 22 px sub-agent row with name, task and status, opening to arguments and the final result, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-subagent-expanded-1920x1080.png` (AC 40)
Proof: browser - with the workflow plugin enabled, run a subagent spawn, save `workdocs/ai/reports/conversation-body-shots/reference/ref-subagent-expanded-1920x1080.running.png`; when no subagent tool is available on the instance, record `not walkable - <reason>` and flag it

### S5 - live states, empty state and navigation

**C43** - Before the first streamed text the thinking state shows in place of the response, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-thinking-no-output-yet-1920x1080.png` (AC 41)
Proof: browser - send a slow mock prompt, save `workdocs/ai/reports/conversation-body-shots/reference/ref-thinking-no-output-yet-1920x1080.running.png`

**C44** - Streaming text renders under the rule with the timer live above it, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-live-running-1920x1080.png` (AC 42)
Proof: browser - mid-stream, save `workdocs/ai/reports/conversation-body-shots/reference/ref-live-running-1920x1080.running.png`

**C45** - An empty session shows the greeting heading in a 672 px column, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-empty-greeting-1920x1080.png` (AC 43)
Proof: browser - open a new session, save `workdocs/ai/reports/conversation-body-shots/reference/ref-empty-greeting-1920x1080.running.png`
Proof: walk - read the greeting column width

**C46** - Scrolled more than 48 px up: a 28x28 round "Jump to latest" button, centred, 12 px above the transcript bottom, raised fill, 1 px border; activating it scrolls to the bottom and removes it, as in `workdocs/ai/reports/conversation-body-shots/reference/ref-scroll-away-bottom-button-1920x1080.png` (AC 44)
- 40 px up -> no button; 49 px up -> button
Proof: browser - scroll up in a long session, save `workdocs/ai/reports/conversation-body-shots/reference/ref-scroll-away-bottom-button-1920x1080.running.png`
Proof: walk - scroll to 40 and 49 px from the bottom and read the button presence, box and name; activate it and read `scrollTop` and presence

**C47** - The workspace transcript has no download toolbar and its conversation root has transparent background and border width 0 (AC 45)
Proof: walk - query `[data-slot=toolbar]` (none) and read the root's computed `background-color` and `border-width`

**C48** - No `ngx-decaf-chat-reasoning` renders in the workspace transcript; the reasoning text appears in the timer panel "Thinking" row (AC 46)
Proof: walk - after a mock turn with reasoning, query `ngx-decaf-chat-reasoning` in the transcript (none) and open the panel's Thinking row

### S6 - approval dock

**C49** - A pending approval of the open session shows the dock above the composer (744 px, padding 2px 4px), request text, Deny and Allow once (28 px, 12 px 500), as in `workdocs/ai/reports/conversation-body-shots/reference/ref-approval-request-1920x1080.png` (AC 47)
Proof: browser - with the terminal plugin enabled and the approval preset that asks before `shell`, run a shell prompt, save `workdocs/ai/reports/conversation-body-shots/reference/ref-approval-request-1920x1080.running.png`

**C50** - Allow once / Deny post the answer to `POST /terminal/interactions/:id/answer`, remove the dock and leave focus on the composer textarea (AC 48)
Proof: walk - activate each on two requests; read the request in the network log, the dock absence and `document.activeElement`

**C51** - Without the terminal plugin, or when the interactions request fails, no dock renders and the console has no error (AC 49)
Proof: walk - on an instance without the terminal plugin, open a session and read the dock absence and the console

### S7 - light palette and narrow widths

**C52** - Every pre-existing slot of the shared agent themes keeps its class string (defaults unchanged; the workspace look comes from `theme` inputs and opt-in inputs) (owner rule, door 4)
Proof: `node workdocs/ai/specs/features/conversation-body-parity/evidence/theme-defaults-unchanged.mjs 1b41ac180d13a022fefa6a5d22da7c6aabb1c362`

**C53** - Light palette: surfaces, text and rules use the light values of the same tokens; body and muted text contrast at least 4.5:1 (AC 50)
Proof: walk - switch to light, read the computed colours of bubble, text, muted text, rule, code fill and compute the contrast ratios

**C54** - At a 390 px chat region the column fills it minus 32 px, a table scrolls inside its block, no timer or action label wraps, `document.documentElement.scrollWidth <= innerWidth` (AC 51)
Proof: walk - resize to 390x800 and read the boxes, the table wrapper `overflow-x`, each label's line count and the page scroll width

### Delivery rules

**C55** - Every new UI string exists in both app catalogues (AC 10, 18-29, 34, 44, 47)
Proof: `node -e "const k=require('fs').readFileSync('workdocs/ai/specs/features/conversation-body-parity/evidence/i18n-keys.txt','utf8').trim().split(/\n/);for(const f of ['en','pt']){const j=require('./src/frontend/src/assets/i18n/'+f+'.json');for(const key of k){if(key.split('.').reduce((o,p)=>o&&o[p],j)===undefined){console.error(f,key);process.exit(1)}}}"`

**C56** - Existing session behaviour the failed `turn/end` touches still holds: stats, turn tracking and the agent loop unit suites pass (regression decision)
Proof: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/session/projection-stats.test.ts tests/unit/core/session/turnTracking.test.ts tests/unit/core/agent tests/unit/core/session-log.test.ts`

**C57** - `projectSessionTurns` and its types are exported from the public shared entry (door 1)
Proof: `grep -q "projectSessionTurns" src/shared/session/projections.ts && grep -rq "projections" src/shared/index.ts`

**C58** - `chat-telemetry` keeps `variant` default `'strip'`, so `agent-chat` renders it as before (door 4)
Proof: `grep -qE "variant = input<'strip' \| 'turn'>\('strip'\)" src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts`

**C59** - No file of the delivery names the reference app (owner rule)
Proof: `test -n "$REF_TERMS" && ! git diff 1b41ac180d13a022fefa6a5d22da7c6aabb1c362..HEAD | grep -iE "$REF_TERMS"` (`REF_TERMS` = the reference app's name and path as one regex, given by the orchestrator in the dispatch message, never written in a file)

**C60** - No image file enters the delivery's commits (owner rule)
Proof: `test -z "$(git diff --name-only 1b41ac180d13a022fefa6a5d22da7c6aabb1c362..HEAD | grep -iE '\.(png|jpe?g|webp|gif|bmp)$')"`

**C61** - `PARITY.md` and `DESIGN.md` carry the conversation-body rows (AGENTS.md rule 14, DESIGN rule)
Proof: `git diff --name-only 1b41ac180d13a022fefa6a5d22da7c6aabb1c362..HEAD | grep -qx PARITY.md && git diff --name-only 1b41ac180d13a022fefa6a5d22da7c6aabb1c362..HEAD | grep -qx workdocs/ai/design/DESIGN.md`

**C62** - `upstream/` stays untouched and `src/` does not reference it (AGENTS.md rule 14)
Proof: `test ! -d upstream/deepseek || test -z "$(git -C upstream/deepseek status --porcelain)"`
Proof: `! grep -rn "upstream/deepseek" src`

**C63** - The workspace chat theme and the new components use `--dcf-harness-*` tokens and no hex/rgb literal (repo rule)
Proof: `! grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(" src/ui/agent/components/chat-markdown src/ui/harness/workspaces/harness-workspace-chat --include=*.ts --include=*.html`

**C64** - No `dsw-` class prefix and no `styles:`/`style=` in the changed UI files (repo rule)
Proof: `! git diff 1b41ac180d13a022fefa6a5d22da7c6aabb1c362..HEAD -- src/ui | grep -E "^\+.*(dsw-|styles:|style=\")"`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| landing doors (5) | projectSessionTurns C26, C57 · failed turn/end C33, C23 · frame ts C34 · telemetry variant C58, C20 · markdown renderer C13, C16 | - |
| turn statuses (4) | live C19, C24 · completed C20, C26 · stopped C22 · failed C23, C24 | - |
| duration examples, AC 20 (4) | 400ms C21 · 3400ms C21 · 65000ms C21 · 3720000ms C21 | - |
| link targets, AC 13 (4) | javascript: C14 · https C14 · relative C14 · data: C14 | - |
| timestamp examples, AC 5 (4) | today C5 · yesterday C5 · older C5 · invalid C5 | - |
| markdown block kinds, AC 12 (8) | paragraph C12 · heading C12, C13 · list C12, C13 · quote C12, C13 · inline code C12 · link C12, C14 · table C12, C13 · code C13, C17 | - |
| panel entry kinds (7) | input C26, C27 · system C26, C29 · context C26, C27 · skills C27 · reasoning C26, C48 · tool C27 · usage C26 | - |
| tool row kinds (4) | shell C37 · edit C38 · other/mcp C39 · subagent C42 | - |
| tool result outcomes, AC 39 (3) | success C41 · error C41 · no result C41 | - |
| tool group examples, AC 34 (3) | 1 call C36 · 3 calls C36 · 3 with edit C36 | - |
| scroll threshold (2) | 40 px C46 · 49 px C46 | - |
| source controls: reference + dsh captures (9) | user copy C10 · assistant copy C10 · code copy C18 · code wrap C18 · timer C27, C28 · panel row C29 · tool chevron C35 · jump to latest C46 · Allow once/Deny C50 | - |
| captured states (19) | full-rest C1 · hover-assistant C8 · hover-user C9 · keyboard-focus C11 · hover-code C17 · live-3s C19 · finished C20 · error C23 · analysis-expanded C27 · live-clicked C28 · context-row-body C29 · tools-list C35 · worked-group C36 · command C37 · filechange C38 · mcp C39 · tool-running C40 · subagent C42 · thinking C43 | - |
| more captured states (4) | live-running C44 · empty-greeting C45 · scroll-away C46 · approval C49 | - |
| `turn/end` readers (4) | SessionStatsFold C56 · turnTracking C56 · sessionTranscript pending C32 · HarnessTurnFolder C23 | - |
| palettes and widths (3) | dark C1 · light C53 · 390 px C54 | - |

## Swept

- validation: C14 (unsafe link targets), C16 (no innerHTML)
- failure modes: C23, C24, C33 (failed turns), C51 (interactions request fails)
- idempotency: n/a - the body only reads; Allow once/Deny post once per click and the dock is removed after the first answer (C50)
- authorization: existing - the API's token guard covers `GET /sessions/:id/events` and `/terminal/interactions`; nothing new is exposed
- concurrency: C41 (tool results arriving during a live turn), C32 (live vs reopened timing agree)
- data lifecycle: C32 (reopen shows what live showed); nothing the user enters is stored by this change
- dependency failure: C33 (provider down -> failed turn), C51 (terminal plugin absent)
- state transitions: C19, C20, C22, C23, C24 (live -> completed/stopped/failed)
- observability: C33 (the failure is durable in the log and sent live); the existing `log.error` in `AgentLoopService` stays

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none yet
- **Boundary:** S1, S2, S4 (visual), S5, S7 and docs are implemented and verified; S3a, S3b, S6 and every AC/check that belongs to them are out of this round per the owner scope, plus AC 39 live `tool/result` mapping (left `harness-event-mapping.ts` unchanged).
- **Abandoned:** none
- **Walked:** (1) Markdown sample session `fd6e753a-96ec-4c4d-8907-fdaf2a3abc2a` opened at `/workspace/workspace-f032c712-ab0c-484b-b001-efbecbb9dd8d?sessionId=...` in dark 1920x1080 and light 1920x1080 and 390x800: full markdown answer (heading, nested ordered/unordered lists, quote, table, inline code, link, fenced code), hover user/assistant actions (opacity 0->1, 150ms, no box shift, row 28px, copy 28x28, labels "Copy message"/"Copy message as markdown"), keyboard Tab focus ring 2px, code block hover controls opacity 0->1, wrap aria-pressed/white-space pre-wrap, copy "Copied" 2s, timestamps today 14:05 / Yesterday · 09:00 / localized date / invalid none, light contrast (bubble 16.5:1, muted 6.54:1, inline/link 5.46:1), 390 column 328px = transcript 360 - 32, no horizontal page scroll, table wrapper overflow-x auto, labels nowrap. (2) Tools sample session `a1e0c11c-151d-4bf9-9b9b-dc56e3ba7f72` (seeded durable events; reopened history path): group "Ran 4 tool calls · 1 file changed" opens list of 20px rows (read/shell/edit/search/generic), shell body command+output code surface, edit body diff +2 -2, generic body Arguments/Result JSON; single generic tool row outside group; row chevron opacity 0 at rest, 1 on hover, transform rotate(90deg) when open. (3) Running sample session `d26c0ff7-5cfd-4ffe-8265-0019513fd93c` (seeded): running shell row with spinner/loader icon + Running label, subagent row 22px with robot icon, name/task/Done, opening Arguments/Result. (4) Live sample session `51792bab-b220-4635-847c-432bdee2887c` with a slow local custom provider: thinking row "Thinking" while reasoning streams and no assistant text; mid-stream markdown under user message with an unterminated fence rendered as an open code block and no raw ```; no inline reasoning (`ngx-decaf-chat-reasoning` absent). (5) Empty workspace route without sessionId: greeting heading "What do you want to work on?" in a 672px column, no message paragraph. (6) Scroll-away on the markdown session: 40px from bottom -> no button, 49px -> 28x28 round "Jump to latest" centred with 12px bottom gap; click scrolls to bottom and hides it; reduced-motion transition-duration 0s on both action rows; no download toolbar, no outer card border/fill, no avatar/role slots.
