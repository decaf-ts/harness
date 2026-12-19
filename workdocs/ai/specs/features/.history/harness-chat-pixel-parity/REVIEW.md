# Reviewer verdict - harness-chat-pixel-parity

**Base:** `7abdab3d27b3f6756ac66b7b98f8e3087d5840f1`
**Implementer head:** `9f6cdb5` (13 commits)
**Reviewer docs commit:** `460dd16` (`DECAF-895 docs(ui): align composer and selector doc comments`)
**Review mode:** read-only on code; live verification run from this worktree (API on `127.0.0.1:3580`, Angular dev server on `127.0.0.1:4310`, isolated persistence/home under the job temp dir; main checkout servers 3480/4210/3080 untouched).

## How the head was verified

- Static gates at the head: server `npx tsc -p tsconfig.json --noEmit` exit 0; frontend non-TS6059 errors 0; `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` = the 18 pre-existing errors (baseline 18, 0 new); plugin `npx tsc -p plugins/providers/tsconfig.json --noEmit` exit 0.
- Static proofs: C37 exit 0; C38 `theme-defaults-unchanged.mjs` exit 0 (composer 9, preview 13, input 9, selector 23 slots); C39 raw-colour grep empty and new token row in `DESIGN.md`; C41 icons dir + `angular.json` entry, reference-app terms grep empty; C42 i18n keys in both catalogs; C43 only `src/ui/harness/assets/icons/` images; C44 grep; C56 vendor-name grep empty.
- Git hygiene: `git log --format='%s%n%b' 7abdab3..HEAD` — every subject starts `DECAF-895 `, no AI attribution line; `git diff --name-only` images only under `src/ui/harness/assets/icons/`; no `*.spec.ts` or `tests/**` changed; no `dsw-`, `styles:`, `prefers-color-scheme` or `hex/rgb` literals added to theme/template files; no sensitive data found in the diff.
- Live backend (worktree API): C57 `POST /sessions/:id/settings {"settings":{"autoCompact":"5k"}}` -> `400` `ValidationError` and session stored no settings; valid `200k` -> `201`; C54 fixture `@llmProvider({fastModels:["alpha"]})` -> `GET /ai/providers` returned `fastdecl ... ["alpha"]` unchanged; C55 local HTTPS `/models` stub (m1 `service_tiers` priority, m2 `additional_speed_tiers` fast, m3 default, m4 none) custom provider -> `faststub {"fastModels":["m1","m2"]}` stored and returned; C56 stub stopped, re-save -> `faststub2 {"fastModels":[]}`; C58 Node over built core (`CompactionService.evaluate`, RAM): 200k/1,048,576@210,022 -> threshold 200000 compact; 1m/1,048,576@900,022 -> 1000000 keep; 1m/128,000@120,022 -> 128000 keep; auto@900,022 -> 891289 compact; auto@700,022 -> keep.
- Live UI (dark `1920x1080`, light, `1280x800`, `390x800`, Playwright; evidence in the git-ignored shots `evidence/review-head-*`): C1-C36, C40, C44-C55, C59 walked on the worktree dev app. Fixture providers `faststub`, `faststub2`, `fastdecl`, `aaa` and fixture sessions with assistant usage events were created in the isolated test store to exercise fast-tier and ring thresholds.

## Per-state inventory vs the prints (dark, 1920x1080)

| State | Print | Result |
| --- | --- | --- |
| Empty composer (C1, C7, C14) | `01-composer-empty.png` (card 768x130) | card 768 wide, radius 20, no border, fill `oklch(0.25 0.002 250)`, padding 12, gap 6, toolbar 28, order `+`, ring, model / approval, mic, Send = **same**; card height 143 px vs 130 = **differs** (F1); editor text 14 px vs 16 = **differs** (F1); image mark 16x16 same, cloud-code mark 18x18 = **differs** (F7) |
| Model dropdown (C16) | `02-model-dropdown.png` | panel 256, radius 10, 1 px overlay hairline, popover shadow, search focused with placeholder, tray order, rows 32 px/13 px, "Default" tag, Effort row, Auto-compact active Auto = **same**; extra visible search label above the input (print has none/leading icon), "Default" tag right-aligned, Auto-compact label wraps to 2 lines (91.6x39 in a 36 px row) = **differs** (F8) |
| Context tooltip (C11) | `03-context-tooltip.png` | 20 px ring (r 9, stroke 3) in 28x28 box, track 22 %, two-line tooltip "Context window" (500) + tabular value = **same**; window value for a real session model = **differs** (F6) |
| One file attached (C3) | `04-attachment-inside.png` | preview is first child of `<form>`, before textarea (DOM + Tab); pill 26 px, radius 8, fill `interactive-hover`, 24x24 thumb, 12 px muted name max 120 ellipsis, 12 px x = **same** except thumb radius 8 px vs 6 = **differs** (F2); card 175 px (print 164) follows F1 |
| Permission dropdown (C27) | `05-permission-dropdown.png` | panel 320, radius 10, four `menuitemradio` rows in order with 16 px icons, 12 px titles, 11 px muted descriptions, active fill + 14 px check = **same**; Bypass red token `#f06445` renders at 4.29:1 on the dark panel (active row 3.54:1; light active row 4.43:1) = **differs** (F3) |
| Model dropdown + fast + favourites (C20, C51) | `06-model-dropdown-fast-mode.png` | tray marks, favourites first in starring order with filled stars, Fast mode switch shown iff `supportsFast`, switch 36x20 off, Effort Default disabled, Auto-compact segments = **same**; panel chrome diffs as F8; cloud-code mark 18 px (F7) |

Widths/palettes: 1920 card 768; 1280 region 590 -> card 558 = region-32, centred, no label wraps; 390 region 360 -> card 328 = region-32, centred, labels do not wrap, but the wrapped toolbar's second row overflows the 143 px card by 23 px (F4). Light card: `oklch(1 0 0)` (`--dcf-harness-color-bg-elevated`), hairlines/shadows from `--dcf-harness-shadow-chat-composer`, radius/padding/gap 20/12/6; workspace-chat and workspace-composer background `rgba(0, 0, 0, 0)` in both palettes, main block shows through; light/dark switch via `.dcf-palette-dark` (panels white/`oklch(0.3 0.002 250)`, pill fill switches). C46 placeholder en "Type your prompt here..." -> pt "Digite seu prompt aqui..." without reload, plus literal non-key value rendered as given.

## Refusing findings

### F1 - Composer card is 143 px high (required 130) and editor text is 14 px (required 16) - AC 1, C1, C5
- Proof (head, worktree app, 1920x1080 dark, empty composer): browser probe returned
  `card {"w":768,"h":143,"padding":"12px","gap":"6px","bg":"oklch(0.25 0.002 250)","radius":"20px"}`, `textarea {"fontSize":"14px","placeholder":"Type your prompt here..."}`; screenshot `evidence/review-head-01-composer-empty.png` is 768x143. Print `01-composer-empty.png` card rows 11..140 = 130 px. After removing the last pill the card returns to 143 px, not 130 px (C5).
- Causes in the diff: the composer template keeps the sr-only `ngx-decaf-label` as a flex child (`.chat-composer.component.html:9-14`) so the `gap-[6px]` root adds one extra 6 px gap; the library `ngx-decaf-text-area` wrapper is 79 px for a 72 px textarea (+7 px baseline); the theme's `text-base` (`harness-workspace-chat/theme.ts:43`) loses to the library textarea's `text-sm` (computed 14 px).
- Required: 16 px editor text and 130 px empty height (AC 1; C1; C5).

### F2 - Attachment pill thumbnail radius is 8 px (required 6) - AC 3, C3
- Proof (head, one PNG staged): `{"cls":"object-cover rounded-md size-6","radius":"8px"}` on the rendered `<img>`; `pillThumb` is `size-6 rounded-md` (`src/ui/agent/components/chat-attachment-preview/theme.ts:48`), and `rounded-md` resolves to 8 px in this project's theme. Print 04 draws a 24x24 thumbnail with 6 px corners.
- Required: 24x24 thumbnail, radius 6 px (AC 3).

### F3 - Bypass permissions row contrast fails 4.5:1 in dark (and on the active row in light) - AC 29, C29
- Proof (head, rendered screenshots `evidence/review-head-05-permission-dropdown.png`, `review-head-05-bypass-active-dark.png`, `review-head-05-bypass-active-light.png`): dark panel pixels `(45,46,47)`, token `--dcf-harness-color-status-needs-you` `#f06445 = (240,100,69)` -> contrast **4.29:1** (active row fill `(58,59,60)` -> **3.54:1**); light panel `(255,255,255)` vs `#c2412d` = 5.14:1, light active row `(238,238,238)` -> **4.43:1**. The computed colours are the token values at `tokens.css:1021` (dark) and `:289` (light) applied by `harness-workspace-approval-selector/theme.ts:48-53`.
- Required: Bypass icon/title/description at least 4.5:1 on the panel in both palettes (AC 29).

### F4 - At 390x800 the wrapped toolbar overflows the composer card - AC 2, C2 (user-visible layout bug)
- Proof (head, 390x800 dark): `card {x:31,y:623,w:328,h:143}` -> bottom 766; `toolbar` children `start {y:726,h:31}` and `end {y:761,h:28}` -> end row bottom 789, 23 px below the card; screenshot `evidence/review-head-390-dark.png` shows the permission/mic/Send row outside the card and clipped. `actions` is a fixed `h-7` flex-wrap row (`harness-workspace-chat/theme.ts:44`).
- Required: at 390x800 the card fills the region minus 32 px, no toolbar label wraps, and the toolbar stays inside the card (AC 2; controls must remain usable).

### F5 - Attachment-only Send is enabled but the server rejects it with 400 - AC 36, C36
- Proof (head): with a staged PNG and an empty draft, Send is enabled (`disabled:false`, `opacity:"1"`); clicking it posts `{"content":"","provider":"FastStub","model":"m2","attachments":[{"id":"attachment:1","name":"Screenshot from 2026-12-19.png","mime":"image/png","size":7706}]}` and the response is `400` `[ValidationError] A message must carry non-empty content` (`src/server/services/SessionsApiService.ts:548-553`); the UI clears the pills/draft and shows the error in the chat alert. The change opened this path (`AgentChatService.ts:173`, `chat-composer.component.ts:98`, `harness-workspace-chat.component.html:56`).
- Required: Send with text **or** a staged file posts the message with model, effort, fast mode and attachments and clears the draft and pills (AC 36; plan state machine `Attached --> Running : Send`). The text+file path works (body carried content, provider/model/attachments; draft and pills cleared).

### F6 - Context ring uses 1,048,576 window for a session whose model window is 131,072 - AC 9, AC 11
- Proof (head): session `30b29883-...` has `model: "mock-model"` (`MODEL_CONTEXT_WINDOWS["mock-model"] = 131_072`, `src/shared/session/projections.ts:18`), yet the live probe returned `text: "0 / 1M tokens (0%)"`, `reading: {"used":0,"window":1048576}`, `sessionModel: "mock-model"`. `WorkspaceService.applyContextReading` calls `projectSessionEvents(events, { sessionId })` without the model (`workspace.service.ts:609`), and the fold's `turn/start`/`step/start` branch only reads `payload.model` when it is a string (`projections.ts:381`) while the harness appends `model: { provider, model }`.
- Required: the ring's `<window>` is the session model's context window (e.g. 131.1K for `mock-model`, 400K for `gpt-5-mini`); otherwise occupancy and the 0.7/0.9 colour thresholds are wrong for every model whose window differs from 1,048,576.

### F7 - Fallback provider mark (`cloud-code`) renders 18x18 px, not 16x16 - AC 14
- Proof (head): selecting `m2` (FastStub, host not in the host table) rendered `ngx-decaf-icon` at `w:18,h:18` in the trigger; tray icons for `FastDecl`/`FastStub` are `18x18` while OpenAI/DeepSeek images are `16x16`. The template passes `size="small"` (`chat-model-selector.component.html:44,117`).
- Required: provider mark 16 px (AC 14; tray 28x28 active square with a 16 px mark).

### F8 - Model panel visual parity: duplicate search label, wrapped Auto-compact label - AC 16, C16 (prints 02/06 are binding)
- Proof (head, dark 1920): the panel renders a visible `<label>` "Search agents and models" 242x20 px at y 683.5 above the 242x36 px bordered/focus-ringed search input; print 02 shows only the search field with a leading search icon. The Auto-compact label is measured 91.6x39 px (two lines, `white-space: normal`) inside the 242x36 px row (`chat-model-selector/theme.ts:138-139`; `chat-model-selector.component.html:288-289`); print 02 draws "Auto-compact" on one line. The "Default" tag is right-aligned at x 809 in the 242 px row instead of following the model name. Screenshots `evidence/review-head-02-model-dropdown.png`, `review-head-06-model-dropdown-fast-mode.png`.
- Required: panel matches the binding prints 02/06 (search field with placeholder and no duplicated visible label; single-line Auto-compact label within its 36 px row).

## Notes (not refusing)

- **C44 unset-background probe:** the workspace chat passes `background="default"` (`ng.getComponent(ngx-decaf-chat-composer).background() === "default"`, card bg `oklch(0.25 0.002 250)`); the default `background.none` is `""` and the default `chatComposerTheme.root` carries no `bg-*` utility (verified from source; C38 script exit 0). An isolated second composer instance is not mounted in the app, so the unset-input computed probe was not rendered.
- **C13:** the network log shows `POST /sessions/<id>/messages` then `GET /sessions/<id>/events` after the turn ended; `aria-valuenow` stayed `0` because the mock provider reports usage `{inputTokens:0,outputTokens:0}` (pressure 0); the value could not change in this dev setup.
- **C9/C10 fixtures:** `projectSessionEvents` pressure for fixture `occ0093` = `pressureTokens 97518, contextWindow 1048576, occupancy 0.0930`; ring `now=9`, `dash=9.3000 100`, text "97.5K / 1M tokens (9%)" (matches). Thresholds: 0.69 -> brand `rgb(51,138,211)`, 0.7 -> warning `rgb(245,158,11)`, 0.9 -> danger `rgb(251,73,52)`; 0.001 -> 8% arc, 0 -> track only.
- **C20 none-selected example:** verified with fixture provider `aaa` (order 0, default `m1` listed in `fastModels`) and `selectedModel.set(null)` via devtools -> Fast mode row shown; selected listed shown, selected unlisted hidden, provider without `fastModels` hidden. Note the implementation resolves "provider's default model" as the first `isDefault` model in the flattened catalogue.
- **C34:** replacing inputs via `ng.getComponent` (`disabled=false`) emitted `toggleEvent` once and `recording=true` set `aria-pressed="true"`; the `buttonClass` computed did not re-evaluate under property replacement (no signal notification).
- **C52:** reload keeps favourites order/count; stored `"x"` starts empty with no console errors.
- **Code-reviewer scripts (supporting):** `pr_analyzer.py` complexity 7/10, `review_report_generator.py` score 80/100 "APPROVE WITH SUGGESTIONS". Its high `csharp_blocking_async` on `ProvidersService.ts` is a false positive (pattern `.Result|.Wait()` does not occur in the file); its `console_log` medium is a false positive on a markdown proof line in `checks.md`. Directory quality scores: `src/ui/agent` 90.8/A, `src/ui/harness/workspaces` 84.3/B, `src/shared` 92.9/A, `src/core` 88.7/B, `src/server` 91/A, `plugins/providers/src` 92.2/A, `src/frontend/src/app/transport` 97.5/A.
- **Regression test decision:** required, deferred by the owner; no tests were added or changed (owner rule). C38 exit 0 is the interim guard. The regression round should cover the REPORT list plus F1-F8 (card height/editor font, pill thumb radius, Bypass contrast both palettes, 390 width toolbar containment, attachment-only send server contract, context window from the session model, model-panel search/label layout, 16 px icon mark).
- Implementer-flagged decisions (P2 boundary, stored `fastModels`, localStorage favourites, icon symlink, component-owned tooltip, CSS masks) are consistent with the plan and verified in code/live; no decision change requested.

## DOC FIXED

- `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts:4-11` - summary now describes the attachment pill/attach/context-meter/model selectors in the top/start slots, approval+microphone in the end slot, and the 768 px card cap.
- `src/ui/agent/components/chat-attachment-preview/chat-attachment-preview.component.ts:39` - class doc covers the card and pill variants instead of "rendered above the composer".
- `src/ui/agent/components/chat-model-selector/chat-model-selector.component.ts:3,42` - module and class docs mention the compact triggers and the single-panel variant.

Committed as `460dd16` (`DECAF-895 docs(ui): align composer and selector doc comments`), only those three files; affected `tsc` (server exit 0, frontend non-TS6059 errors 0) and eslint (0 errors on the three files) re-run after the edit. No image was staged or committed.

## Token report

- reviewer: not available

CHANGES REQUESTED
STATUS: DONE

# Re-review round 1

**Incremental range:** `460dd16..d0df926` (commits `8a4c8e8` server F5, `22149f2` UI F1-F4/F6-F8, `d0df926` report).
**Environment:** live from this worktree on free ports `127.0.0.1:3680` (API, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`) and `127.0.0.1:4410` (Angular dev server); stopped after probes; main checkout 3480/4210/3080 untouched.

## Static gates at d0df926

- `npx tsc -p tsconfig.json --noEmit` exit 0; frontend non-TS6059 errors 0; `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` = 18 pre-existing (0 new); plugin tsc exit 0.
- C37 exit 0; C38 `theme-defaults-unchanged.mjs 7abdab3` exit 0 (composer 9, preview 13, input 9, selector 23); C39 raw-colour grep empty and DESIGN rows pass; C43 images only under `src/ui/harness/assets/icons/`; no `*.spec.ts`/`tests/**` changed; all commit subjects `DECAF-895 `, no AI attribution; reference-app terms grep empty; no sensitive data.

## F1-F8 re-probe results (all fixed)

- **F1 fixed:** dark 1920x1080 empty composer `card {w:768,h:130,bg:"oklch(0.25 0.002 250)",radius:"20px",border:"0px",padding:"12px",gap:"6px"}`; `textarea {fontSize:"16px",h:72}`; toolbar 28 px with both rows 28 px; `ngx-decaf-label` host `position:absolute` 0x0; hint absent. `evidence/review-r2-01-composer-empty.png`.
- **F2 fixed:** staged PNG -> pill 26 px / radius 8, `img {cls:"object-cover rounded-[6px] size-6", 24x24, radius:"6px"}`, inside `<form>`, first child, before textarea; card 162 px with pill, 130 px after clearing. `evidence/review-r2-04-attachment-inside.png`.
- **F3 fixed:** rendered pixel contrast: dark panel `(45,46,47)` vs `#ff8f76 (255,143,118)` = **6.12:1**, dark active row `(58,59,60)` = **5.05:1**; light panel `(255,255,255)` vs `#b03626 (176,54,38)` = **6.17:1**, light active row `(238,238,238)` = **5.32:1**. `--dcf-harness-color-status-needs-you` and the bridge mirror updated in `tokens.css`, `TOKENS.md`, `DESIGN.md`; the only consumer in `src/`, `plugins/` or the frontend is the approval selector (no library/plugin reference); the old hex values remain only on the unrelated `warning`/`amber` tokens. `evidence/review-r2-05-permission-dropdown.png`, `review-r2-05-bypass-active-dark/light.png`.
- **F4 fixed:** 390x800 card `{x:31,w:328,h:162,bottom:766}` (region 360-32, centred), toolbar `{y:694,h:60,bottom:754}` inside the card; start/end rows 28 px; all control buttons (`attach`, model trigger, approval, mic, Send) fit inside; labels `nowrap` h 13; no horizontal overflow. 1280x800 card `{x:346,w:558,h:130}` centred in the 590 region; 1920 unchanged. `evidence/review-r2-390-dark.png`.
- **F5 fixed:** UI staged PNG + empty draft: Send enabled (`opacity:1`), POST `{"content":"","provider":"DeepSeek","model":"deepseek-flash","attachments":[...]}` -> **201**, after: draft `""`, pills 0, preview gone, error `null`, card 130. Text-only -> 201 cleared; text+file -> 201 with attachments cleared; curl empty content without attachments -> **400** `ValidationError "A message must carry non-empty content or at least one attachment"`; empty content + object attachment -> **201**.
- **F6 fixed:** session model `mock-model` -> `reading {used:0,window:131072}`, ring `aria-valuetext="0 / 131.1K tokens (0%)"`. Threshold fixtures on the 131,072 window: 69% -> brand `rgb(51,138,211)`, 70% -> warning `rgb(245,158,11)`, 90% -> danger `rgb(251,73,52)`, texts "90.4K / 131.1K (69%)", "91.8K / 131.1K (70%)", "118K / 131.1K (90%)".
- **F7 fixed:** `ngx-decaf-icon [size]="16"` in trigger and tray: FastStub cloud-code trigger `16x16` (svg 16x16), tray icon `16x16`; image marks 16x16.
- **F8 fixed:** panel 256x260, radius 10, 1 px border, bg `oklch(0.3 0.002 250)`; visible labels `[]`; search field 242x36 border 0 radius 8 bg `oklch(0.97 0.002 250 / 0.04)` padding-left 32 px, focused on open, placeholder "Search agents and models", leading magnifier mask visible; aria snapshot `searchbox "Search agents and models"`; Auto-compact label 94.6x19.5 `nowrap` in the 36 px row; "Default" tag follows the name (name right 633.7, tag x 645.7, star x 741); rows 32 px; ArrowDown/Escape keyboard still close/return focus to trigger. `evidence/review-r2-02-model-dropdown.png`, `review-r2-06-model-dropdown-fast-mode.png`.

## New refusing findings

### F9 - `sendMessage` signature breaks gen-ui contextual args (regression from 8a4c8e8)
- `SessionsApiService.sendMessage(sessionId, content, attachments?, ...args)` (`src/server/services/SessionsApiService.ts:538-542`) inserts `attachments` before the trailing contextual args. Existing first-party callers still use the old positional contract: `GenuiActionService.ts:242` and `GenuiFenceFeedbackService.ts:188` call `api.sendMessage(sessionId, message, ...args)` against the `harness-session-api` service (`GenuiSessionApi.sendMessage(sessionId, content, ...args: any[])`, `plugins/gen-ui/src/shared/contracts.ts:206`); the call is untyped (`Service.get<any>`), so TypeScript does not catch it.
- Proof at the head (Node probe over the built lib, `SessionsApiService.prototype.sendMessage` with a recording fake):
  `genui-shape(3 args ctx) {"logCtxPositional":[[]],"getSessionArgs":[],"runTurnCtx":null}` vs `controller-shape(attachments, ctx) {"logCtxPositional":[[{"requestId":"req-1","organizationId":"org-1"}]],"getSessionArgs":[{"requestId":"req-1","organizationId":"org-1"}],"runTurnCtx":{"requestId":"req-1","organizationId":"org-1"}}`.
  The gen-ui context object binds to `attachments` (ignored because it is not an array), and `logCtx`, `getSession` and `runTurn` receive no contextual args.
- Required: gen-ui relayed actions and fence-repair turns keep forwarding their contextual args (update the gen-ui call sites to pass `attachments` explicitly, or keep contextual args trailing as the repository service convention requires).

### F10 - composer label SCSS removes the default consumers' pre-existing flex gap (regression from 22149f2)
- `src/ui/agent/components/chat-composer/chat-composer.component.scss:6-8` sets `ngx-decaf-label { position: absolute }` for every consumer of the shared `ngx-decaf-composer`. At base `7abdab3` the composer template had the label host in flow (base `chat-composer.component.html:9-14`) with no such SCSS rule, and the default theme root is `gap-4` (`src/ui/agent/components/chat-composer/theme.ts:26`; base `:15`), so base output includes a 16 px gap between the zero-height label host and the textarea.
- Proof at the head: toggling the label host to `position: static` in the live workspace composer (row gap 6 px) changes the card `{before h:130, after h:136}` (`deltaH: 6`, gap 6); with the default theme's `gap-4` the same removal is 16 px. C38 still exits 0 because it compares class strings, not rendered layout.
- Required: `agent-chat` and `agent-composer-shell` keep their pre-change default look beyond the declared transparent composer background (plan Out of scope / AC 38); scope the label positioning so only the workspace composer (or a caller that opts in) removes the gap.

## Notes

- `chat-model-selector.component.scss` `ngx-decaf-button { line-height: 0 }` only affects buttons without their own text utility: the default/compact triggers and rows keep `text-sm`/`text-xs` line heights and the compact trigger is a fixed `size-9` icon button; C38 classes unchanged. Default/compact variants are not mounted in the app, so this was checked by code/CSS inspection.
- The search input's accessible name now comes from its placeholder (`aria snapshot: searchbox "Search agents and models"`); no visible label remains, matching print 02.
- Implementation report's dark active-row ratio 4.97:1 vs the measured 5.05:1 (row background sampled 58,59,60); both pass 4.5:1.
- Regression test round remains deferred by the owner; docs commit `460dd16` from round 0 unchanged.

## Token report

- reviewer: not available

CHANGES REQUESTED
STATUS: DONE

# Re-review round 2

**Incremental range:** `d0df926..ce61666` (`61ce822` fix, `ce61666` report).
**Environment:** live from this worktree on free ports `127.0.0.1:3680` (API, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`) and `127.0.0.1:4410` (Angular dev server); stopped after probes; main checkout 3480/4210/3080 untouched.

## F9 and F10 re-probe results (both fixed)

- **F9 fixed:** `SessionsApiService.sendMessage(sessionId, input: string | { content: string; attachments?: readonly unknown[] }, ...args)` keeps contextual args trailing (`src/server/services/SessionsApiService.ts:537-552`); `SessionsController.send` passes `{ content, attachments: body?.attachments }` as second arg and `this.context` trailing (`sessions.controller.ts:287-291`); gen-ui callers (`GenuiActionService.ts:242`, `GenuiFenceFeedbackService.ts:188`) and `GenuiSessionApi` (`plugins/gen-ui/src/shared/contracts.ts:206`) match the string form again. Grep of all `sendMessage(` in `src/` and `plugins/` shows only the controller wrapping the options object; the frontend `HarnessApiClient.sendMessage` is a separate HTTP client.
  Node probe over built `lib/esm` (`SessionsApiService.prototype` + recording fakes):
  `genui-shape(3 args ctx) {"accepted":true,"logCtxPositional":[[{"requestId":"req-1","organizationId":"org-1"}]],"getSessionArgs":[{"requestId":"req-1","organizationId":"org-1"}],"runTurnCtx":{"requestId":"req-1","organizationId":"org-1"},"runTurnCount":1}`
  `controller-shape(options, ctx)` and `attach-only-shape(options, ctx)` return the same ctx propagation; `empty-no-attach(string, ctx)` and `empty-no-attach(options, ctx)` -> `[ValidationError][400] A message must carry non-empty content or at least one attachment`.
- **F10 fixed:** composer SCSS label rule removed; `DcfChatComposerComponent` gains `labelOutOfFlow = input(false)` bound as `[class.absolute]="labelOutOfFlow()"`; workspace passes `[labelOutOfFlow]="true"`; README row and JSDoc added. Live probe: workspace composer `{cardH:130, gap:"6px", labelClass:"absolute", labelPos:"absolute", labelH:0, taFont:"16px", inputTrue:true}`; simulated default consumer (remove `absolute`, default theme `gap-4`) -> `{cardH:156, gap:"16px", labelClass:"", labelPos:"static", labelH:0}` with the zero-height label back in flow and two 16 px gaps (pre-change layout restored). C38 exit 0 (composer 9, preview 13, input 9, selector 23 slots).

## Live send walk (worktree, 1920 dark)

- Staged PNG: card 162, pill visible, Send enabled (`opacity:1`).
- Attachment-only: POST `{"content":"","provider":"DeepSeek","model":"deepseek-flash","attachments":[{"id":"attachment:1","name":"Screenshot from 2026-12-19.png","mime":"image/png","size":7706}]}` -> **201**; draft `""`, pills 0, preview gone, error null, card 130.
- Text-only: POST `{"content":"r2 text only","provider":"DeepSeek","model":"deepseek-flash"}` -> **201**; cleared, card 130.
- Text+file: POST with attachments -> **201**; cleared, card 130.
- Curl: empty content without attachments -> **400** `ValidationError`; `{"content":"","attachments":[]}` -> **400**; text-only -> **201**.

## Static gates at ce61666

- `npx tsc -p tsconfig.json --noEmit` exit 0; frontend non-TS6059 errors 0; `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` = 18 pre-existing (0 new); plugin tsc exit 0.
- C37 exit 0; C38 exit 0; C39 raw-colour grep empty and DESIGN token rows pass; C43 images only under `src/ui/harness/assets/icons/`; no `*.spec.ts`/`tests/**` changed; all commit subjects `DECAF-895 `, no AI attribution; reference-app terms grep empty; no staged files or images; no sensitive data in the incremental diff.

## Notes

- No new findings; F1-F8 fixes from round 0/1 remain in place (this round touched only the composer label opt-in, the server message input shape and docs; composer card 130 px / textarea 16 px and attachment-only send re-verified above).
- Regression test round remains deferred by the owner; docs commit `460dd16` unchanged.

## Token report

- reviewer: not available

APPROVED
STATUS: DONE
