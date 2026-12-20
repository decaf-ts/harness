# conversation-body-parity - review (first delivery scope)

- **Base**: `1b41ac180d13a022fefa6a5d22da7c6aabb1c362`
- **Head**: `66a66cd` (6 commits, `git diff 1b41ac1..HEAD`: 40 files, +2427/-139)
- **Verdict**: **CHANGES REQUESTED**
- **Reviewer**: independent reviewer run (delegate), read-only on code and docs; no commits made.
- **Review evidence**: `workdocs/ai/reports/conversation-body-shots/evidence/review-head-*.png`, `review-a.json`, `review-b.json`, `review-c.json`, `reviewer-full-unit.log`, `reviewer-check-proofs.log`; proofs run left in `proofs.md` (see Notes).

## Scope verified

IN re-run at head from this worktree on free ports 3581 (API) and 4211 (web), isolated data/home under
`workdocs/ai/reports/conversation-body-shots/evidence/reviewer-data`, custom provider on 127.0.0.1:3598
(fake OpenAI-compatible stream: slow reasoning+markdown, XSS sample, tab-scheme sample), processes stopped
by PID and `src/frontend/src/environments/environment.ts` restored. OUT items (S3a/S3b/S6, AC 39/C41,
C57/C58, AC 18-34/47-51) were not judged except by grep confirmation. Untouched-file check passed:
`git diff --name-only 1b41ac1..HEAD` contains none of `projections.ts`, `AgentLoopService.ts`,
`turnTracking.ts`, `harness-event-mapping.ts`, `chat-telemetry`, `chat-approval`, `chat-nested-agent`,
`types.ts`, `workspace.service.ts`, `harness-session-transcript.ts`, `tokens.css`.

## Refusing findings (each with run proof at `66a66cd`)

### F1 (Major) - existing Jest standards suites fail at head because of new default theme slots

Command (at head):

```
NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest \
  tests/unit/frontend/harness-ui/b15-standards.test.ts \
  tests/unit/frontend/harness-ui/b16-standards.test.ts
```

Output: `Test Suites: 2 failed, 2 total` / `Tests: 3 failed, 15 passed, 18 total`.

- `b15-standards.test.ts:191` - `expect(message).not.toMatch(/opacity-\d/)` fails on
  `src/ui/agent/components/chat-message/theme.ts:163-164`: new `toolGroupChevron` /
  `toolGroupChevronOpen` carry `opacity-0` / `opacity-100`. Base theme had no `opacity-N` utility
  (`git show 1b41ac1:src/ui/agent/components/chat-message/theme.ts | grep -E "opacity-[0-9]"` -> none).
- `b16-standards.test.ts` (`has zero BEM...`): `textOpacity` (`/\bopacity-\d/`) fails on
  `src/ui/agent/components/chat-tool/theme.ts:95-96`: new `rowChevron` / `rowChevronOpen` carry
  `opacity-0` / `opacity-100`.
- `b16-standards.test.ts` (`keeps AA-safe dark focus outlines...`): `errorText400`
  (`/dark:[^\s'"]*text-error-400/`) fails on `src/ui/agent/components/chat-tool/theme.ts:112`:
  `diffCountRemove: 'text-error-700 dark:text-error-400'`; the AA-safe convention in this codebase
  is `dark:text-error-300` (e.g. `chat-message/theme.ts` `failed`, `toolError`).

Required at head: b15/b16 suites pass. The reveal-opacity classes belong to the workspace override
(or an allowed non-opacity utility) rather than the shared default theme slots, and the new dark
error text uses the AA-safe token. Base grep confirms these patterns were absent at base; the
regressions are introduced by this diff.

### F2 (Major) - code surfaces and inline code render in Montserrat, not monospace (AC 12 / C12, AC 16-17, AC 35/37, captures)

Probe at head (Playwright, session `fd6e753a-96ec-4c4d-8907-fdaf2a3abc2a`, 1920x1080 dark):

```
getComputedStyle(document.querySelector('ngx-decaf-chat-markdown p code')).fontFamily
  -> "Montserrat, ui-sans-serif, system-ui, sans-serif"
getComputedStyle(document.querySelector('ngx-decaf-chat-code-block code')).fontFamily
  -> "Montserrat, ui-sans-serif, system-ui, sans-serif"
tool row body pre[data-pane] fontFamily -> "Montserrat, ui-sans-serif, system-ui, sans-serif"
```

Concurrently `getComputedStyle(document.documentElement).getPropertyValue('--font-mono')` resolves
to `"Geist Mono Variable", "Geist Mono", ... monospace` and `.font-mono { font-family: var(--font-mono) }`
exists in the stylesheet. The utility loses to the unlayered rule
`html, body, * { font-family: var(--dcf-default-dynamic-font); }` in
`angular-lib/assets/main.no-core.scss:51-54` (pre-existing app-wide; the new inline code, markdown code
block and tool rows/JSON/diff surfaces newly rely on it).

Required: inline code at 12 px mono (AC 12/C12), code surface / JSON surfaces (AC 35/37) and reference
captures draw monospace. The implementer's report claims "inline code 12px mono"; the delivered CSS
computes Montserrat. `check_proofs.py` could not catch it because `Run pure` fails before the markdown
cases run (see Notes). Fix at the root or by scoping the code-surface font so it wins over the
universal rule.

### F3 (Major) - AC 2 / C2 fails at 1280x800: column is 558 px, not 768 px

Probe at head (Playwright, viewport 1280x800, dark, session `fd6e753a-...`):

```
column  getBoundingClientRect(): { x: 346, width: 558 }
transcript rect: { x: 330, width: 590 }
right panel rect: { x: 961, width: 319 }
```

AC 2: "the message column SHALL be 768 px wide (`max-w-3xl`), centred in the transcript, ...; at
1280x800 it SHALL still be 768 px and centred". C2 proof requires reading column/transcript at
1920x1080 and 1280x800. At 1920 the column is 768 (`x=561..1329`, `centerDiff=0`, `row-gap: 18px`,
`padding: 20px 16px 0`) and at 390 it is 328 (`transcript 360 - 32`), but at 1280 it is 558 because
the workspace shell reserves a 330 px left sidebar and a 319 px right panel, leaving a 590 px
transcript (closing the right-panel tab does not collapse the region). The implementer's walk only
recorded 1920 and 390; REPORT lists the right panel only as a screenshot limit.

Required at head: 768 px column at 1280x800, or an owner-approved AC 2 revision. The diff does not
touch the shell, so this needs a layout decision/fix outside the conversation-body files or a
planner/owner decision.

## Decisions flagged for review (reviewer calls)

- DECISION FLAGGED FOR REVIEW: treated F2 (mono font) as a refusing finding vs an out-of-scope TICKET for the pre-existing unlayered universal font rule - AC 12 explicitly requires 12 px mono and the new surfaces newly reach the broken `font-mono` utility.
- DECISION FLAGGED FOR REVIEW: treated F3 (1280x800 column 558) as a refusing finding vs an out-of-scope TICKET for the pre-existing shell width - C2 is an in-scope check and fails at head; the fix may belong to the shell/panel or the AC may need revising.
- DECISION FLAGGED FOR REVIEW: treated F1 (b15/b16 standards tests) as a refusing finding even though the task page's gate list names only C56 suites - the full unit run shows these existing suites fail solely because of new diff lines (base had none of the matched patterns), and the shared default theme contract is an explicit reviewer focus.

## Notes (non-refusing)

- **check_proofs.py at head** (`python3 .../spec-lean/scripts/check_proofs.py conversation-body-parity`):
  `Result: 47 pass, 53 fail`. Failures are: out-of-round C57/C58; `Run pure` failing at top-level import of
  out-of-round `turnDuration`/`projectSessionTurns`; C59 failing because `REF_TERMS` is not exported in this
  shell (manual grep clean, see below); browser rows "no picture" because the implementer placed
  `.running.png` under `workdocs/ai/reports/...` rather than in the spec folder and `screens.md` is absent.
  In-scope markdown pure cases verified with an equivalent tsx probe: `types heading,paragraph,quote,list,table,code`;
  `nested list kept`; unterminated fence -> code block; `javascript:`, `data:` rejected, `https://`, `./a.md`,
  `mailto:`, `/abs`, `#frag` accepted, `//evil.com` rejected; raw HTML stays text; 223,200-char input parsed
  into 100 blocks in 23 ms. `Run pure` will only pass once `pure-rules-check.ts` imports the out-of-round
  modules lazily or S3 lands.
- **Full `npm run test:unit`** ran detached at head (`reviewer-full-unit.log`): many pre-existing failures
  unrelated to the diff (creator CSS, schedule colour, b1/b7/b17/b18 standards with pre-existing contradictory
  assertions, tokens-css missing `TOKEN-MAP.md`, plugin metadata, structure tests missing `angular-eslint`,
  vitest CJS specs). Delivery-caused failures are the b15/b16 ones in F1; `C56` suites pass (5 suites, 43 tests).
- **Other gates at head**: server `tsc` exit 0; frontend `tsc` 265 errors all TS6059, 0 others; scoped eslint
  18 errors = the pre-existing 18, 0 new; C16 pass; C52 pass (`theme-defaults-unchanged.mjs`); C55 pass;
  C59 clean by grep on diff/log/src/docs; C60 no images in commits; C61 `PARITY.md` + `DESIGN.md` changed;
  C62 upstream clean and no `upstream/deepseek` ref in `src/`; C63 no hex/rgb in chat-markdown/workspace chat;
  C64 no `dsw-`/`styles:`/`style=` added.
- **Shared component defaults (C52)**: default slot strings byte-identical; other consumers
  (`agent-chat`, `agent-composer-shell`) bind no new inputs in the repo and rely on defaults. Reviewed by code
  read + C52 script; `agent-chat` is not mounted in a live route, so default output was not visually captured.
- **Markdown safety**: no `innerHTML`/`bypassSecurityTrust`, no new dependency. Live XSS probe
  (`<script>`, `<img onerror>`, `<b>`, `javascript:`, `data:`): 0 script/img elements, 0 dialogs, raw HTML text,
  only safe anchors with `target="_blank" rel="noopener noreferrer"` (relative/fragment links get no target).
  `isSafeMarkdownHref` accepts a tab-smuggled scheme (`"java\tscript:window.__xss=1"` returns `true`); Angular's
  URL sanitizer rewrites the rendered href to `unsafe:java\tscript:...`, so clicking does not execute, but the
  pure parser should reject ASCII control characters/whitespace in schemes to honour its JSDoc. A markdown
  link with an unbalanced `)` leaves a stray `)` in the text (`[a](javascript:alert(1))` -> `a` + `)`).
- **Running tool visibility**: in the seeded running session the running shell + subagent (2 tool parts in one
  message) fold into a closed "Ran 2 tool calls" group; opening the group shows the `loader` icon + "Running"
  row (20 px) and the 22 px subagent row (`Done`, opens Arguments/Result). AC 38 says the running row is shown
  while a call runs; consider auto-opening a group containing a running/failed tool.
- **`chat-message` markdown branch**: the text-part branch uses `@else if (renderMarkdown())` without the
  `role() !== 'user'` guard that the `content()` branch has. Current history and live user messages have
  `hasParts() === false` (probed), so unreachable today; add the guard to match the README's "assistant text".
- **Docs**: READMEs, `DESIGN.md`, `PARITY.md` updated; new public symbols carry JSDoc. Minor:
  `DcfChatMarkdownComponent.trackToken` has a one-line comment while neighbouring public helpers document
  `@param`/`@returns`; no documentation fix committed by the reviewer.
- **code-reviewer scripts**: `pr_analyzer.py` / `review_report_generator.py` score 65/100 "BLOCK" driven by
  two heuristic false positives on Angular templates: `sql_concatenation` on
  `chat-message-actions.component.html` (`data-action="delete" ... t.action + ' '` matches the
  `DELETE.*\+.*['"]` regex) and `csharp_blocking_async` on `chat-tool.component.html` (the `result` slot
  matches `.Result`). No real SQL/injection or C# code exists; no manual Blocker for secrets/injection.
- **Sensitive data**: diff, commits and docs scanned for keys/tokens/credentials/IPs/connection strings; none.
  `workdocs/ai/project/secret-allowlist.md` does not exist; no allowlist needed.
- **Caveman/doc hygiene**: commit subjects all `DECAF-895 ...`; no AI attribution; no image/analysis file in
  commits; reference-app terms absent from diff/log/src/docs (checked with the dispatch regex).

## In-scope checks re-run at head

| Check | Result | Evidence |
| --- | --- | --- |
| C1-C4, C8, C9 | pass (except F2 font) | `review-head-full-dark-1920.png`, `hover-user/assistant`, probe JSON |
| C5 | pass | `formatTimestamp`: 14:05 / Yesterday · 09:00 / Nov 2, 2026, 10:30 / `""` |
| C6 | pass | opacity 0->1, `opacity 0.15s cubic-bezier(...)`, relative boxes unchanged (scroll delta equal) |
| C7 | pass | reduced motion transition-duration 0s on both rows |
| C10 | pass | clipboard read matches user message and assistant markdown source; `data-copied="true"` then cleared after 2 s; labels en (pt keys present) |
| C11 | pass | Tab reaches all 3 action buttons + wrap; 2 px solid focus ring; rows/actions opacity 1 when focused |
| C12 | **fail (F2)** | styles match AC 12 (p 8px, h2 14/600 12/4, list 16px/4px gap, quote 12px/1px, inline 12px 2x5 r4, link, table 12px th500 6x10) except computed font-family Montserrat |
| C13-C15 | pass (probe) / C15 walk pass | tsx probe in Notes; streamed DOM has no literal ``` in markdown |
| C16 | pass | grep no innerHTML/bypassSecurityTrust; package files unchanged |
| C17-C18 | pass (F2 on font) | card 768/r10/b1/pre 10x12/header lang; actions opacity 0->1; copy code only + Copied 2 s; wrap pre-wrap + aria-pressed |
| C35-C39, C42 | pass (F2 on mono; C42 seeded subagent) | rows 20px pad 2/4/2/0 gap 8 14px; chevron 0->1 rotate 90 open; group "Ran 4 tool calls · 1 file changed"; 1 call no group; shell/edit/generic/subagent bodies and counts |
| C40 | pass with note | loader icon + Running label + 22px subagent row after opening group |
| C43-C44 | pass | live UI send: Thinking row (role=status aria-live=polite) then streaming markdown, no raw fence, caret present |
| C45-C48 | pass | greeting 672px/no message; jump-to-latest 40/49 threshold, 28px round centred 12px gap, click scrolls max + hides; no toolbar, transparent root; no inline reasoning |
| C52 | pass | `theme-defaults-unchanged.mjs 1b41ac1` exit 0 |
| C53 | pass | light tokens; contrast bubble 16.5:1, muted 6.26:1 (5.73 on bubble), inline code/link 5.46:1 |
| C54 | pass | 390: column 328 = 360-32; table overflow-x auto; labels nowrap; scrollWidth 390 == innerWidth |
| C55-C56 | pass | i18n keys in en/pt; C56 5 suites / 43 tests |
| C57-C58 | out of round | fail by scope |
| C59-C64 | pass | hygiene checks above |
| F1 suites | **fail** | b15/b16 standards, 3 tests failing |

## Screens judged against captures

Pictures at `workdocs/ai/reports/conversation-body-shots/evidence/review-head-*.png`; captures from the
read-only reference folder. Verdict: **diverges** for every screen that draws code, inline code, JSON,
diffs or tool code surfaces because of F2 (monospace missing); all other regions match the captures except
plan `## Differences from the source` and the documented shell right-panel difference. At 1280x800 the
column diverges (F3).

- `full-dark-1920`, `hover-user`, `hover-assistant`, `hover-code`, `keyboard-focus`, `live-running`,
  `live-done`, `tools-group-open`, `tools-expanded`, `live` — layout, bubble, plain assistant text, hover
  opacity, action rows, code card geometry, table wrapper, list markers, quote rule, link colour, tool
  rows/expanded bodies, thinking inline row, empty greeting, scroll button, light and 390 layouts match;
  code/inline/tool code font differs (Montserrat vs monospace).
- `empty-dark-1920` — heading 672px centred; matches `ref-empty-greeting` (timer suffix out of round).
- `scroll-away-dark-1920` — 28px round centred button 12px above transcript bottom; matches.
- `light-full-1920`, `light-390`, `dark-390` — light palette/token contrast and narrow layout hold.
- `thinking-live-dark-1920` — inline Thinking row with spinner; reference's `· 2m` timer suffix is S3 out of round.

## Regression round recommendation (tests to write)

1. Pure `parseChatMarkdown` cases for C13-C15, safe/unsafe link schemes (including control/tab characters),
   huge input and unterminated fence; plus `formatMessageTimestamp` C5 examples (today/yesterday/older/invalid).
2. Standards regressions: b15/b16 suites must stay green; add a check that shared default themes carry no
   reveal-opacity or non-AA dark error text.
3. Component/DOM checks for action-row reveal (opacity only, no layout shift, reduced motion), copy/wrap,
   tool grouping (1/3/3+edit), tool row kinds and running/subagent rows, scroll-away 40/49 threshold,
   greeting width, 390 layout, and a layout measurement at 1280x800 for AC 2.
4. A computed-font regression test (inline code/code block/tool JSON use the monospace stack) because the
   class-string tests cannot see the cascade override.
5. Keep C56 suites plus a failed/normal `turn/end` reader test once S3 lands (out of this round).

## Token report

- reviewer: not available (harness exposes no token counts for this run)
- implementer / planner: `not available` (as recorded in REPORT.md)

## Documented symbols

- Reviewer changed no code or documentation; documented symbols affected by this delivery are listed in
  REPORT.md ("Documented symbols") and were verified present with JSDoc; no `DOC FIXED` entries.

CHANGES REQUESTED

## Re-review 3 rounds (`66a66cd..d3282a9`, commits f7320d2 / 9145ee7 / d3282a9)

- **Head**: `d3282a9` (52 files changed in the incremental diff, +699/-214; total diff 1b41ac1..HEAD = 70 files).
- **Verdict**: **CHANGES REQUESTED**
- **Run**: reviewer worktree instance on free ports 3582 (API) / 4211 (web), isolated data
  `workdocs/ai/reports/conversation-body-shots/evidence/reviewer3-data`; real provider env loaded into the
  API process only from the main `.env.local` (values never printed, logged or written; model `pdm`), then
  restarted with a local slow OpenAI-compatible provider on 3597 for streaming/queue/Stop/stream-close tests;
  API and web were run separately for the SIGKILL stream-close proof. All started processes stopped by PID
  and `src/frontend/src/environments/environment.ts` restored. Evidence: `review3-*.png`, `reviewer3-*.log`,
  `review3-*.json`? (JSONs in job tmp; screenshots/logs under `workdocs/ai/reports/.../evidence/`).

### Re-proof of first-verdict findings F1-F3

- **F1 fixed**: `npx jest tests/unit/frontend/harness-ui/b15-standards.test.ts tests/unit/frontend/harness-ui/b16-standards.test.ts`
  -> 2 suites passed, 18 tests passed. `C52` (`theme-defaults-unchanged.mjs 1b41ac1`) exit 0.
- **F2 fixed for the required surfaces**: computed `font-family` on `ngx-decaf-chat-markdown p code`,
  `ngx-decaf-chat-code-block code/pre`, tool `pre[data-pane]`, `[data-slot='command']`, `[data-diff]` lines
  and the error message is the `--dcf-harness-font-mono` stack (`"Geist Mono Variable", ... monospace`) at
  12 px; body paragraph stays Montserrat 14 px. Inline-code punctuation gap 0 (`notes.txt` before `,` and
  `poller.ts` before `.`); caret inline in the paragraph with 2-7 px gap, no overlap.
  Residual note: code-block header language label (`figcaption [data-slot=title]`) and edit diff header
  path/counts (`[data-slot=path]`, counts) still compute Montserrat 12 px because their `font-mono` utility
  also loses to the universal rule (not in the component scss selectors).
- **F3 fixed per revised AC 2/C2** (`plan.md` AC 2 updated to `min(768, region - 32)`; decision flagged by
  implementer): 1920x1080 column 768 centred (`x=536`, centerDiff 0, gap 18, padding 20px 16px 0); 1280x800
  with right panel open transcript 640, column 608 = region - 32, centreDiff 0; 1280x800 with right panel
  closed via shell toggle transcript 960, column 768, centreDiff 0.

### Refusing findings at `d3282a9`

#### R3-F1 (Blocker) - the Stop button cannot stop a running turn in the workspace chat

- Source: `src/ui/agent/components/chat-composer/chat-composer.component.html:43-53` renders the Stop button
  in the `running()` branch with `(clickEvent)="submit()"`. With `[queueWhileRunning]="true"` (workspace
  chat), `submit()` (`chat-composer.component.ts:168-181`) takes the `if (this.queueWhileRunning())` branch:
  an empty draft returns (no stop), a non-empty draft calls `emitDraft()` (queues the draft) and returns;
  `this.stop.emit()` is unreachable while `queueWhileRunning` is true.
- Live proof at head (slow provider, 1440x900, session with `[stop]` stream): after 2.2 s text streaming
  (`mdLen 83`), clicking `button[aria-label="Stop"]` leaves `running=true`, Stop visible, caret present, no
  cancel request in the network log, and `mdLen` grew to 144 after 900 ms. Second proof: typing
  `queued by stop click` and clicking Stop while running adds a `[data-testid=workspace-queued-message]`
  with that text and keeps `running=true`/`caret=1` (`mdLen 107`).
- Impact: AC 21 Stop/Stopped, round-2 (c) "cursor cleared after Stop", and R3-5 "Stop stays the button"
  are broken; users can no longer cancel a turn. Required: Stop invokes `stop.emit()` (e.g. separate
  `stopClicked`/`stop()` handler or Stop button calls `stop.emit()` / `cancel()`) while Enter in the
  composer keeps queueing; default `queueWhileRunning=false` behaviour unchanged.

#### R3-F2 (Major) - assistant copy button hidden at rest, contradicting AC 8 / C8 and `ref-full-rest`

- `src/ui/harness/workspaces/harness-workspace-chat/theme.ts:57-58` makes the whole assistant action row
  `opacity-0` at rest and reveals on `group-hover`/`group-focus-within`. Measured at head:
  `assistantActionRow opacity "0"` at rest (copy button inside opacity 1 but parent row 0), `opacity "1"`
  on hover; `review3-full-dark-1920.png` shows no copy icon under the last answer. AC 8 / C8: "the copy
  button always visible on the last turn and the timestamp shown only on hover or focus-within"; reference
  `ref-full-rest` draws the action icons visible at rest and its measures record the action row opacity 1.
  Introduced in round 2 while fixing "copy icon visible while streaming". Required: hide copy only while
  streaming (or restore copy visible at rest on the last turn; user row stays hover-only, timestamp
  hover-only), so both round-2 streaming hiding and AC 8 hold.

#### R3-F3 (Major) - existing `menu-overrides` regression test fails at head

- Command: `npx jest tests/unit/frontend/harness-ui/menu-overrides.test.ts` -> `Test Suites: 1 failed`,
  `scopes every selector under ngx-decaf-imenu` fails for selector
  `ion-split-pane ngx-decaf-imenu > ion-menu.dcf-imenu` (test allows selectors starting `ngx-decaf-imenu`
  or `ion-split-pane:has(ngx-decaf-imenu`). `src/ui/harness/styles/menu.css:45-50` added two selectors with
  that prefix. Base suite passed (not in round-1 failures). Required: rewrite those selectors to satisfy
  the scoping contract while keeping specificity over the library 290/64 px rules (e.g.
  `ngx-decaf-imenu ion-menu.dcf-imenu` inside the media block, or `ion-split-pane:has(ngx-decaf-imenu) ...`).

### Notes (non-refusing)

- **Residual `font-mono` overrides**: code-block language label and edit diff path/counts compute Montserrat
  12 px (see F2 re-proof); extend `chat-code-block.component.scss` / `chat-tool.component.scss` selectors.
- **Tab strip on resize**: active tab scrolls into view on `activeIndex`/`tabItems` change; after resizing
  from 1440 to 390 without changing active tab, the selected tab stays off-screen (`x=616..780`,
  `scrollLeft=0`) until a tab/session change. Normal 390 flow (open drawer, pick a session at 390) scrolls
  selected to `x=209..354` inside `[0,390]`, host 390, `+` at 358..390. Add a resize/ResizeObserver scroll
  or document the resize edge.
- **Pure proof script not extended**: `evidence/pure-rules-check.ts` still has no R3-2/R3-3/R3-8a cases
  (no `HarnessTurnFolder`/`sessionTranscript`/`multi-step reasoning ids`), though ROUND3 asked for them.
  Reviewer probe against the real modules passed: distinct reasoning ids per step, step-2 text only,
  tool statuses `queued -> running -> succeeded`, failed `turn/end` -> `workflow.failed` with
  `error.name=AgentTurnError`/`message=model_not_found`, transcript failed/interrupted `data-error` rows.
- **Round-2 (c) cursor after Stop** could not be independently exercised because Stop is dead (R3-F1); the
  `isStreamingMessage` gating reads correctly and normal completion cleans the caret.
- **Pre-existing, unrelated to this diff**: `/settings` sidebar shows only the Home link (plugin settings
  menu items do not render; `app-settings-menu` host present but empty; SettingsMenuComponent untouched by
  rounds 1-3); right-panel tab/search controls show no visible focus outline; `settings` was already like
  this in harness-ui scope.
- **Retry durable side effect**: Retry drops the failed turn client-side and resends; the append-only log
  keeps the original failed turn, so a reload after Retry shows the old error row plus the new turn (server
  BUG/TICKET untouched per scope).

### ROUND3.md and round-2 proof replay at head

| Item | Result | Evidence |
| --- | --- | --- |
| R3-1 left gap flush | pass | 1440/1920: `ion-menu` 240, `aside` 240, grid x=240, topbar first tab x=240; collapsed menu 48, grid x=48, brand Home/pin 36x36; drawer <1200 inner 288 px |
| R3-1 blast radius home/settings | pass | home/settings 1920/1280/768/390 dark/light: sidebar 240/48/drawer, no horizontal overflow or clipping, footer toggles 36x36, Settings/Log out 36 px high, Home link 223x32, settings page renders; no menu CSS regression found |
| R3-4 sessions sidebar | pass | 1440: list 211, sessions 201, rows 201x32 stacked (y 198/231/264), title w 147 ellipsis, time right edge 207 = row right 215-8; Pinned/Sessions 201x28 full labels; overflow "Show 13 more sessions" 201x28 one line; refresh 28x28 search 20x20 new 24x24; Home/pin 36x36; 390 drawer rows 201, list hidden in collapsed rail (48) |
| R3-7 top tab strip | pass (resize note) | 1440 first tab x=240, all tabs <=167/180, long title tab w=180 span ellipsis `sw 409 > cw 148`, title tooltip; 390 flow host 390, tablist `cw 354 sw 782`, selected inside `x=209..354`, `+` at 358..390; 768 host 768 |
| R3-2 real model reasoning+tool turn | pass | custom provider model `pdm` (real env in API process only): 1440x900 prompt "List the files..." -> 2-step turn, no error banner/block at any time, tool group "Ran 2 tool calls", answer rendered live without reload, events `assistant/message` step0 reasoning+2 tool-calls / step1 reasoning+text, reasoning ids distinct (`:reasoning:0`, `:reasoning:1`), no inline reasoning; after opening group rows Read . / Read notes.txt succeeded |
| R3-8a live tool rows | pass | slow shell tool live: row appeared `running` ("Ran sleep 3 Running") then `failed`; real turn rows succeeded live after open; pure fold queue->running->succeeded; group auto-opens while running/failed |
| R3-3 failed turn | pass (frontend) | seeded failed turn: one error block 768 px, mono 12 px message radius 8 pad 8/12, Retry 28 px radius 8 font 12, no top banner; interrupted: one error row between turns with translated text; SIGKILL API mid-turn: within 153 ms running=false, Send back, Thinking 0, one error block `EventStreamClosedError`, no banner; clean Retry on failed session removed error block and produced "Default slow answer." |
| R3-5 composer queue | pass (except Stop R3-F1) | running: textarea enabled, Send hidden; type `second` + Enter: not cancelled, draft cleared, one queued bubble dashed/transparent/aria "Queued message" right-aligned; Enter empty no-op; flush replaces queued bubble with user `second` and "Queued answer."; switching to QueueSwitch B cleared queue, returning A showed queued 0 |
| R3-8b focus rings | pass | Tab from textarea: Attach -> Context window -> model pdm -> Accept edits -> mic, all outline solid 2px opaque (rgb(51,138,211) / token); sidebar Search/Refresh/New and sessions toggle/row solid 2px |
| R3-8c hidden file input | pass | native `input[type=file]` has `tabIndex=-1`; not in Tab sequence (Attach -> Context window) |
| R3-8d `/files/settings` 4xx | pass | workspace loads recorded 0 4xx and 0 `/files/settings` requests with Files off (net4xx [], filesReqs []) |
| Round-2 (a) short bubbles | pass | seeded "hello"/"hi": 1920 bubble 58x41.7 / 37x41.7, text rects 34x18 / 13x18 single line; 390 same widths, right edge 359, `scrollWidth 390` |
| Round-2 (b) cursor/copy streaming | partial | caret inside last paragraph same line (2-7 px gap, no overlap), copy row opacity 0 while streaming; copy hidden at rest after too (R3-F2) |
| Round-2 (d) whitespace/punctuation | pass | paragraph textContent exact `"Files: notes.txt, poller.ts. Done streaming."`, no leading/trailing space, `white-space: normal`; inline-code gaps before `,` and `.` = 0 |
| Round-2 (e) jump-to-latest light 1440 | pass | 300 px up: button 28x28, host 48 px seat below transcript (8 px below transcript viewport, 12 px above region bottom), 0 overlapping text rects; 40 px none / 49 px present |
| Round-2 (f) tool targets/failed edit | pass | string JSON args: `Read notes.txt`, `Ran ls -la`, `Edited scratch.txt Failed` (red danger label, no counts); expanded edit path scratch.txt, diff - change me / + changed by agent, Result error; diff lines mono 12 px |

### Gates and hygiene at `d3282a9`

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| frontend `tsc -p tsconfig.app.json --noEmit` | 265 errors all TS6059, 0 others |
| scoped eslint (original command) | 18 errors = same pre-existing 16 files, 0 new |
| C52 `theme-defaults-unchanged.mjs 1b41ac1` | exit 0 (all pre-existing slots unchanged) |
| b15/b16 Jest | 2 suites, 18 tests passed |
| `tests/unit/frontend/harness-ui` | b15/b16/b14/b13/b12/b11/b10/b9/b8/b6/b5/b4/b3/b2 pass; b1/b7/b17/b18/tokens-css pre-existing failures (b17/b18 contradictory assertions; tokens-css missing spec TOKEN-MAP); **menu-overrides new failure (R3-F3)** |
| C16 / deps | grep clean, package files unchanged |
| C55 | new keys `harness.workspace.composer.queued`, `harness.workspace.chat.error.title|retry|interrupted` present in en/pt |
| C59 | REF terms clean in diff/log/src/docs |
| C60 / C61 / C62 / C63 / C64 | no images/spec/ticket/ROUND3 in `git diff --name-only 1b41ac1..HEAD` (70 files code/docs only); PARITY/DESIGN changed; no upstream ref; no hex/rgb in chat-markdown/workspace; no `dsw-`/`styles:`/`style=` added; hex scan of added lines 0 |
| Hygiene | all commit subjects `DECAF-895 ...`; no AI attribution; ticket untracked not committed; API BUG/TICKET untouched |
| Sensitive data | none in diff; provider key/URL never printed, logged or written in this round |

### Decisions flagged for review (reviewer calls)

- DECISION FLAGGED FOR REVIEW: R3-F1 treated as Blocker (user cannot cancel a running turn) vs Major UI regression - Stop was previously working and the queue change made the Stop button dead in the workspace chat.
- DECISION FLAGGED FOR REVIEW: R3-F2 treated as refusing even though round 2 intentionally hid the action row while streaming - AC 8/C8/reference still require the copy visible at rest on the last turn; only the streaming state should hide it.
- DECISION FLAGGED FOR REVIEW: R3-F3 (`menu-overrides.test.ts`) treated as refusing although not in the task gate list - it was passing before round 3 and fails only because of the new `ion-split-pane` prefixed selectors in `menu.css`.

### Token report (re-review)

- reviewer: not available (harness exposes no token counts)
- implementer rounds 1-3: `not available` (as recorded in REPORT.md)

### Documented symbols

- Reviewer changed no code or documentation in this re-review; no `DOC FIXED` entries. New delivery symbols
  (`HarnessToolState`, `WorkspaceQueuedMessage`, `queueWhileRunning`, `hostFull`, `scrollHost`, `rowFailed`,
  `caret`, `isSafeMarkdownHref` update) carry JSDoc/README updates.

CHANGES REQUESTED

## Re-review round 4

Scope: incremental diff `d3282a9..6c93a85` (`6c93a85 DECAF-895 fix(ui): round 4 stop button,
last-turn copy, menu scope, mono headers and tab resize`, 12 files, +67/-17) against `REPORT.md`
"Fix round 4" (R3-F1, R3-F2, R3-F3 and cheap notes). Proofs ran live at head from this worktree on
free ports 3582 API / 4211 web / 3597 slow local provider (owner ports 3080/3480/4210/4320/3500
untouched); real-provider test loaded the key/URL from the local env into the API process only and
never printed or wrote them. All reviewer processes were stopped by PID, `environment.ts` restored,
`.env.reviewer3` removed; ports 3582/4211/3597 free.

### Refusing findings

#### R4-F1 (Major) - older assistant turn action row is hidden at rest, not visible dimmed as reference

- Command / probe at head: Playwright probe `r4-a.mjs` on seeded 3-assistant-turn session
  `a79079c9-4286-4b7d-88c1-95dcb23a405a` (1440x900 dark, mouse parked at 2,2) plus streaming probes
  `r4-b.mjs` on `[stop]`/`[cursor]`.
- Output at head:
  - last assistant turn (i=2): action row `opacity=1` at rest, class `assistantActionsVisible`,
    timestamp `0` at rest -> `1` on hover, copy button `opacity=1`;
  - older assistant turns (i=0, i=1): action row `opacity=0` at rest, class
    `opacity-0 ... group-hover/message:opacity-100 group-focus-within/message:opacity-100`; hover
    sets `1`, timestamp `0` -> `1`;
  - streaming last turn (`[stop]`, `[cursor]`): action row `opacity=0`, caret present; after Stop or
    completion row returns to `opacity=1`, caret `0`.
- Required at head: reference `measures.md` line 11: "assistant action icons (copy, roll back, fork)
  are always visible on the last turn and dimmed otherwise"; reference captures
  `ref-live-running-1920x1080.png` and `ref-tool-running-expanded-1920x1080.png` show the older turn
  ("Added a bounded retry (3 attempts).") with its three action icons visible and dimmer than the
  last turn (probe of reference pixels: peak icon brightness 126-127 vs 145-147 on `ref-full-rest`,
  background 24,24,25), while the live streaming text has no action icons under it (matches our
  streaming hide). `DESIGN.md:331-332` records the deviation ("hover/focus-only on older turns"); it
  does not override the reference.
- Fix: render completed older assistant rows visible at rest in the dimmed reference style (hover /
  focus to full), keep last completed turn full visible, keep streaming hidden, keep user rows
  hover-only and timestamps hover/focus-only in every row; update `DESIGN.md:331-332`.

### Notes (non-refusing)

- **R4-F2 expanded edit diff-header counts still sans**: `r4-mono2.mjs` on session
  `44444444-4444-4444-8444-444444444444` expanded edit: diff path `[data-slot=path]` computes the
  mono stack 12 px, diff lines `[data-slot=diff] > div` mono 12 px, code-block header
  `figcaption [data-slot=title]` Geist Mono 12 px, inline code mono 12 px; but the expanded diff
  header counts spans (`+1`, `-1` inside `t.diffCounts`, `chat-tool.component.html:66-69`) have no
  `data-slot="counts"` and compute `Montserrat` 12 px. `chat-tool.component.scss:6`
  `[data-slot='counts']` matches only the trigger counts at line 36, and the app-wide
  `html, body, * { font-family: var(--dcf-default-dynamic-font) }` rule still overrides `font-mono`.
  Add `data-slot="counts"` to the expanded header span (or extend the SCSS selector) and re-measure.
- **`pure-rules-check.ts` still not extended** with the R3 round-trip/transcript cases (same note as
  round 3; scope unchanged, not part of round 4 claims).
- **Pre-existing API items**: `BUG-08-12-2026-04` and untracked
  `TICKET-20-12-2026-03-composer-approval-mode-must-reach-the-se.md` remain untouched.

### Round-4 re-proofs

| Item | Result | Evidence |
| --- | --- | --- |
| R3-F1 Stop, empty draft | pass | session `2c0ee11b-...`: during `[stop]` running=true, Stop 28x28 enabled, Send hidden, caret 1, mdLen 36, rowOpacity 0, draft "", queued 0; after click: running=false, Send visible, caret 0, partial message kept (`"This is a long streaming answer that"`, mdLen 36), queued 0, draft "", rowOpacity 1, no error. `review4-stop-empty-streaming-dark.png`, `review4-stop-empty-after-dark.png` |
| R3-F1 Stop, filled draft | pass | session `52f4663d-...`: during stream fill `my draft must stay`; after Stop running=false, caret 0, partial kept 36 chars, draft still `my draft must stay`, queued 0, rowOpacity 1, textarea enabled, no error. `review4-stop-filled-after-dark.png` |
| Enter while running queues and flushes | pass | session `92625424-...`: while streaming first answer, Enter on `second` -> queued bubble `second` (1), draft cleared `""`, still running; events log has second `user/message` seq 12 after first `turn/end`; fresh reopen shows 2 user bubbles (`[queue] first turn please`, `second`), 2 answers (`... End of first.`, `Queued answer.`), queued 0, running false, caret 0. `review4-queue-queued-dark.png`, `review4-queue-flushed-dark.png` |
| R3-F2 copy at rest, last turn | pass | `r4-a.mjs`: last assistant row `opacity=1` rest (`assistantActionsVisible`), copy button visible; timestamp `0` rest, `1` hover; hover last row copy visible. Matches reference `measures.md` line 11 last-turn rule and `ref-full-rest` action row opacity 1 |
| R3-F2 copy at rest, older turns | **fail (R4-F1)** | older rows `opacity=0` rest; reference says dimmed visible |
| R3-F2 copy while streaming | pass | `[stop]` and `[cursor]`: row `opacity=0` while streaming (class `assistantActions`), after completion/Stop `opacity=1` (`assistantActionsVisible`), caret removed; matches `ref-live-running-1920x1080.png` (no icons under streaming text) |
| R3-F3 `menu-overrides.test.ts` | pass | `npx jest tests/unit/frontend/harness-ui/menu-overrides.test.ts` -> 7 passed/7; test file unchanged since base (`git diff --quiet 1b41ac1 -- tests/unit/frontend/harness-ui/menu-overrides.test.ts` -> unchanged); `menu.css` now `ngx-decaf-imenu > ion-menu.dcf-imenu` (+ `.dcf-collapsed`) inside `@media (min-width: 1200px)` |
| Mono code header / diff path+counts | partial (R4-F2 note) | code-block header title, inline code, diff path, diff lines mono 12 px; expanded diff-header counts Montserrat 12 px |
| Active tab kept in view, resize 1440 -> 390 | pass | selected tab `Reviewer3 stream close` before x=891..1071; after resize to 390 x=174..354 inside `[0,390]`, tablist scrollLeft 477, clientWidth 390, host width 390, innerWidth 390. `review4-tabs-390-after-resize-dark.png` |
| Real model via custom provider env (API process only), model `pdm` | pass | session `06c3076f-...` prompt "Reply with the single word ok." -> answer `ok` in 1413 ms, running false, no error, no console errors. Key/URL never printed/logged/written |

### Regression guard

| Item | Result | Evidence |
| --- | --- | --- |
| Short bubble | pass | `hello`/`hi` at 1920 and 390: content 34x21.7 / 13x21.7, text rect height 18, single line (phase-A bubble boxes 58x41.7 / 37x41.7). `review4-hello-390-round4-dark.png` |
| Caret inline | pass | `[cursor]`: caret inside paragraph `P`, same line as last text rect (`sameLineAsText=true`), 3x16 px, aligned to line top/bottom; after completion caret 0, text exact `"Files: notes.txt, poller.ts. Done streaming."`, row opacity 1. `review4-cursor-streaming-dark.png`, `review4-cursor-done-round4-dark.png` |
| Error block + Retry | pass | seeded failed session: block width 768, Retry height 28 label `Retry`, no top banner (2 historical blocks from earlier retry side effect); click Retry -> running seen, completes `"Default slow answer."`, blocks stay 2, no new error, caret 0, row opacity 1. `review4-retry-round4-dark.png` |
| Tab strip | pass | 1920: tablist `overflow-x:auto`, tabs render, no overflow error; resize proof above; `review4-tabs-390-after-resize-dark.png` |
| Sidebar titles | pass | 1440: rows 201x32, title span `flex-1 min-w-0 ... truncate` 132 px, `text-overflow: ellipsis`, `white-space: nowrap`, time right-aligned; no sidebar changes in this round |
| 768 column at 1920 | pass | transcript x=280 w=1280; column x=536 w=768 centered in region (536+384=920) |
| b15/b16 Jest | pass | 3 suites (menu + b15 + b16) 25 tests passed; b15+b16 18 tests passed |
| C52 | pass | `theme-defaults-unchanged.mjs 1b41ac1` exit 0 (pre-existing slots unchanged) |
| `tsc` server | pass | `npx tsc -p tsconfig.json --noEmit` exit 0 |
| `tsc` frontend | pass (gate) | 265 errors all TS6059, 0 non-TS6059 |
| scoped eslint | pass (gate) | 18 errors = same pre-existing 16 files, 0 new |
| Hygiene | pass | all commit subjects `DECAF-895 ...`; no AI attribution; no image/analysis/ticket/spec/ROUND3 file in `git diff --name-only 1b41ac1..HEAD`; no upstream ref; no `dsw-`/`styles:`/`style=` added in `src/ui`; REF terms clean; API BUG/TICKET untouched |
| Sensitive data | none in diff or evidence; provider key/URL never printed, logged or written |

### Decisions flagged for review (reviewer calls)

- DECISION FLAGGED FOR REVIEW: R4-F1 treated as refusing Major - the reference measure and captures
  require older assistant action icons visible dimmed at rest; ours renders `opacity: 0` until hover.
  The implementer explicitly flagged this deviation in REPORT.md; reference parity decides it.
- DECISION FLAGGED FOR REVIEW: R4-F2 kept as a note (Minor) although diff counts mono was named in the
  round-4 checklist; it is a single small span, not a behavior regression, and can be fixed with R4-F1.

### Token report (re-review)

- reviewer: not available (harness exposes no token counts)
- implementer round 4: `not available` (as recorded in REPORT.md)

### Documented symbols

- Reviewer changed no code or documentation; no `DOC FIXED` entries. `DESIGN.md:331-332` documents
  the older-turn hover-only behavior that R4-F1 requires changing.

CHANGES REQUESTED

## Re-review round 5

Scope: incremental diff `6c93a85..e1d218d` (`e1d218d DECAF-895 fix(ui): round 5 configurable action
and timestamp visibility, mono diff counts`, 14 files, +71/-38) against `REPORT.md` "Fix round 5".
Proofs ran live at head from this worktree on free ports 3582 API / 4211 web / 3597 slow local
provider (owner ports 3080/3480/4210/4320/3500 untouched). Real-provider test loaded the key/URL
from the local env into the API process only and never printed or wrote them. All reviewer processes
were stopped by PID, `environment.ts` restored, `.env.reviewer5` removed; ports 3582/4211/3597 free.

### Findings

No refusing findings. R4-F1 and R4-F2 are fixed; the implementation follows the owner decision
(assistant action row visible at rest on every completed turn, streaming hidden, user row
hover/focus only, timestamp hover/focus only; configurable visibility inputs with unchanged shared
defaults).

### Round-5 re-proofs

| Item | Result | Evidence |
| --- | --- | --- |
| Assistant actions at rest, old and last turns | pass | seeded 3-turn session `a79079c9-...` (1440x900 dark): all 3 assistant action roots (i=1,3,5) `opacity=1`, `visibility=visible`, `display=flex`, class `dcf-chat-message-actions flex gap-2 items-center` (no opacity class); copy button visible; row 28.5 px high |
| Assistant actions hidden only while streaming | pass | slow local provider, session `6f0ecf39-...`: turn 1 completed row `opacity=1 visible`; turn 2 streaming row `opacity=0 visibility=hidden display=flex` (workspace `never`: `invisible opacity-0 pointer-events-none`, height 28.5 px, no layout shift), hover on streaming turn keeps it hidden; after Stop row becomes `opacity=1 visible`, `data-streaming=null`, caret 0; old turn stays visible throughout. `review5-stream-action-hidden-dark.png`, `review5-stream-after-stop-dark.png` |
| Timestamp hover/focus | pass | workspace: assistant and user timestamps rest `opacity=0`; hovering old assistant -> old ts 1, other ts 0; hovering last -> last ts 1, others 0; hovering first user -> ts 1, others 0; focus copy button (`focus-within/message`) -> ts 1. Shared `ngx-decaf-chat-message` with `showMeta=true` via devtools: `timestampMode='always'` rest class only `t.time` opacity 1; `'hover'` rest 0 -> hover 1 -> focus sibling copy button 1 (`aria-label=Copy message`); `'never'` `display:none` |
| User row hover/focus only | pass | user action root rest `opacity=0 visible`; hover user -> action 1 and ts 1, other user rows remain 0; focus copy button -> action 1 and ts 1 |
| Input flips via devtools (`actionsMode`) | pass | workspace theme, both user and assistant components: `always` rest `opacity=1 visible flex`; `hover` rest `0` -> hover `1` -> focus `1`; `never` rest/hover `opacity=0 visibility=hidden display=flex` (not focusable). Shared default theme (theme input cleared to default): resolved `visibility` `{always:'', hover:'opacity-0 ... group-hover/message:opacity-100 ...', never:'hidden'}`; rendered `always` opacity 1, `hover` opacity 0, `never` `display:none` |
| Input flips via devtools (`timestampMode`) | pass | `DcfChatMessageComponent` (workspace message, `showMeta` toggled true via signal input devtools): `always` opacity 1, `hover` 0 -> hover 1 -> focus-within 1, `never` `display:none`; default input value `'always'` returns no extra class |
| Diff header counts computed mono 12 px | pass | seeded tools session `44444444-...` expanded edit: `[data-slot=counts]` `+1-1` and inner `+1`/`-1` spans compute `"Geist Mono Variable", "Geist Mono", ...` 12 px; `[data-slot=path]` and `[data-slot=diff] > div` mono 12 px. `review5-diff-counts-mono-dark.png` |
| DESIGN.md / READMEs updated for inputs | pass | `DESIGN.md:328-336` documents all-turn assistant actions, hover timestamp, user hover-only, `timestampMode`/`actionsMode` (`always`/`hover`/`never`, defaults `always`); `chat-message-actions/README.md:29` and `chat-message/README.md:27,45` document both inputs and `visibility` map; `PARITY.md` updated |
| Shared defaults unchanged | pass | `theme-defaults-unchanged.mjs 1b41ac1` exit 0 (all pre-existing slots checked: message 35, actions 10, tool 18, etc.); b15/b16 + menu-overrides Jest 3 suites/25 tests pass; menu-overrides test file unchanged since base |
| Real model live turn (env in API process only) | pass | session `Round5 real` model `pdm`: "Reply with the single word ok." -> `ok` in 2425 ms, running false, no error, no console errors; key/URL never printed, logged or written. `review5-real-done-dark.png` |

### Regression guard

| Item | Result | Evidence |
| --- | --- | --- |
| Stop | pass | `[stop]` stream with draft `draft stays after stop`: before click running true, caret 1, partial text streaming; after click running false, Send visible, caret 0, partial message kept, draft retained `draft stays after stop`, queued 0, no error |
| Queue | pass | session `e83271ff-...`: Enter on `second` while `[queue]` turn streams -> queued bubble `second`, draft cleared `""`, still running; flush -> 2 answers (`... End of first.`, `Queued answer.`), 2 user bubbles, queued 0, running false; fresh reopen same. `review5-queue-queued-dark.png`, `review5-queue-flushed-dark.png` |
| Error block + Retry | pass | seeded failed session at 1920: error block width 768, Retry 28 px label `Retry`; click Retry -> running seen -> completes `"Default slow answer."`, historical blocks stay 2, no new error, no banner |
| Tab strip | pass | 6 tabs, tablist `overflow-x:auto`; 1440 selected `R4 cursor` x=763..863; resize 390 x=254..354 inside `[0,390]`, scrollLeft 269, host 390, innerWidth 390. `review5-tabs-390-dark.png` |
| Sidebar titles | pass | rows 201x32, title span width 132-147 px, `text-overflow: ellipsis`, `white-space: nowrap` |
| Short bubble | pass | `hello` 34x21.7, `hi` 13x21.7, text rect height 18, single line, at 1920 |
| 768 column at 1920 | pass | transcript x=280 w=1280; column x=536 w=768 centered |
| `tsc` server | pass | `npx tsc -p tsconfig.json --noEmit` exit 0 |
| `tsc` frontend | pass (gate) | 265 errors all TS6059, 0 non-TS6059 |
| scoped eslint | pass (gate) | 18 errors = same pre-existing 16 files, 0 new (`chat-message-actions.component.ts:97` pre-existing `no-output-native` rule-definition error) |
| Hygiene | pass | all commit subjects `DECAF-895 ...`; no AI attribution; no image/analysis/ticket/spec/ROUND3 file in `git diff --name-only 1b41ac1..HEAD`; no reference-app terms in diff/log/src/docs added lines; no `dsw-`/`styles:`/`style=` added; REF terms clean; API BUG/TICKET untouched |
| Sensitive data | none in diff or evidence; provider key/URL never printed, logged or written |

### Notes (non-refusing)

- Workspace rows render their visible timestamps outside `ngx-decaf-chat-message` (with
  `showMeta=false`) using the workspace `timestamp`/`timestampAssistant` hover classes; the new
  `timestampMode` input was verified live on the shared message component by toggling `showMeta`
  through devtools. Behaviour matches the owner decision.
- `pure-rules-check.ts` remains without the R3 round-trip/transcript cases (unchanged prior note,
  outside this round's diff).

### Decisions flagged for review (reviewer calls)

- None; owner decision applied as specified. R4-F1 and R4-F2 closed.

### Token report (re-review)

- reviewer: not available (harness exposes no token counts)
- implementer round 5: `not available` (as recorded in REPORT.md)

### Documented symbols

- Reviewer changed no code or documentation; no `DOC FIXED` entries. New symbols
  `AgentChatVisibilityMode` (exported from `src/ui/agent/types.ts` via the public barrel),
  `DcfChatMessageActionsComponent.actionsMode`, `IChatMessageActionsTheme.visibility`,
  `DcfChatMessageComponent.timestampMode` and `timestampModeClass()` carry JSDoc and README/DESIGN
  updates.

APPROVED
