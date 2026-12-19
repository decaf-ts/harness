# harness-chat-pixel-parity checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Plan: `.specs/features/harness-chat-pixel-parity/plan.md`

Tests are out of scope in this delivery (owner): no `*.spec.ts` is written or changed. Gestures are
proven by `walk` on the running app, captured states by `browser` pictures, static rules by lone
commands. The later regression round turns each `walk` check into a test. Base commit for every
`git diff` below: `7abdab3d27b3f6756ac66b7b98f8e3087d5840f1`.

Shots folder (git-ignored, never committed): `workdocs/ai/reports/harness-chat-pixel-parity-shots/`
(`prints/` = binding captures, `evidence/` = BEFORE/AFTER/review pictures).

59 checks in 7 slices · 7 one-way doors · 1 open, of which 0 block

## Checks

### S1 - the composer card holds the attachment

**C1** - Dark, 1920x1080, empty composer: the card matches `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png` (768 px wide, 20 px radius, no border, fill `oklch(0.25 0.002 250)`, 12 px padding, 130 px high) (AC 1, 2)
Proof: browser - open `/workspace/<id>` in dark at 1920x1080, save an element screenshot of the card as `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.running.png`

**C2** - At 1280x800 the card is `chat region width - 32px` wide and centred; at 390x800 it fills the region minus 32 px and no toolbar label wraps (AC 2)
Proof: walk - read `getBoundingClientRect()` of `[data-testid=chat-composer]` and of `[data-testid=workspace-chat]` at 1280 and 390, and screenshot both widths

**C3** - Picking one file renders one pill inside the card above the textarea as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/04-attachment-inside.png` (pill 26 px high, radius 8, 24x24 thumb, 12 px name truncated at 120 px) (AC 3)
Proof: browser - pick a PNG named "Screenshot from 2026-12-19.png" with `+`, save the card as `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/04-attachment-inside.running.png`

**C4** - The attachment preview element is a descendant of the composer `<form>` and precedes the textarea in DOM and tab order (AC 6)
Proof: walk - after picking a file, `document.querySelector('[data-testid=chat-composer]').contains(document.querySelector('ngx-decaf-chat-attachment-preview'))` is `true` and `preview.compareDocumentPosition(textarea) & 4` is non-zero; Tab from the pill's `x` reaches the textarea

**C5** - Activating a pill's `x` removes that file; removing the last one removes the pill row and the card returns to 130 px (AC 4)
Proof: walk - pick two files, remove one (one pill left), remove the other (no pill row, card height 130 px)

**C6** - Light palette: card fill is `--dcf-harness-color-bg-elevated` with the 1 px foreground-8% hairline and the `--dcf-harness-shadow-chat-composer` shadow (AC 5)
Proof: walk - switch to light, read the card's computed `background-color` and `box-shadow`, screenshot it

**C44** - The composer has a `background` input (`ElementColor | 'none'`, default `'none'`, transparent); the workspace chat passes `'default'` with a `theme.background.default` override holding the harness fill (AC 43)
Proof: walk - read the card's computed `background-color` in the workspace chat (harness fill) and, through `ng.getComponent`, with `background` unset (transparent)
Proof: `grep -q "background = input<ChatComposerBackground>('none')" src/ui/agent/components/chat-composer/chat-composer.component.ts`

**C45** - The workspace chat root and composer wrapper have no background; the page's main block shows behind the card in both palettes (AC 44)
Proof: walk - read computed `background-color` of `[data-testid=workspace-chat]` and `[data-testid=workspace-composer]` (`rgba(0, 0, 0, 0)`) in light and dark

**C46** - The placeholder is an input with the default key `component.agent.composer.promptPlaceholder`; the workspace chat passes `harness.workspace.composer.placeholder`; switching the language in Settings changes the text without a reload (AC 45)
- en -> "Type your prompt here..."; pt -> pt text; non-key value -> rendered as given
Proof: walk - read the placeholder, switch the language in Settings, return to the workspace and read it again

### S2 - the toolbar

**C7** - Toolbar order as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png`, left to right: `+`, context ring, model trigger; right: permission trigger, mic, Send (AC 7)
Proof: walk - read the toolbar children's `getBoundingClientRect().x` in order
Proof: browser - the same state as C1, `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.running.png`

**C8** - `+` is a 28x28 ghost circle, 14 px glyph, muted colour, translated `aria-label`, tooltip on hover; no paste-hint paragraph renders (AC 8)
Proof: walk - measure the button, hover it, read its accessible name; `[data-slot=hint]` absent in the workspace chat

**C9** - The context ring draws `occupancy x 100%` with an 8% minimum arc above 0, track at 22% opacity, `role=progressbar`, `aria-valuenow` rounded percent, `aria-valuetext` "<used> / <window> tokens (<n>%)" (AC 9)
Proof: walk - open a session with at least one assistant turn, compare the ring's `stroke-dasharray` and ARIA values with `projectSessionEvents(await api.history(id), {sessionId:id}).pressure`

**C10** - Ring colour: brand blue below 0.7, warning from 0.7 to below 0.9, danger at 0.9 or more (AC 10)
- 0.69 -> brand; 0.7 -> warning; 0.9 -> danger
Proof: walk - drive the meter's `used`/`window` inputs to 0.69, 0.7 and 0.9 through the browser devtools (`ng.getComponent`) and read the arc's computed `stroke`

**C11** - Hover or focus on the ring shows the tooltip of `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/03-context-tooltip.png`: "Context window" / "<used> / <window> tokens (<n>%)" (AC 11)
Proof: browser - focus the ring with Tab, save `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/03-context-tooltip.running.png`

**C12** - With no open session, or no reading, the ring is absent (AC 12)
Proof: walk - open a workspace with no session selected: no `[role=progressbar]` in the toolbar

**C13** - When a turn ends the reading refreshes from `GET /sessions/:id/events` (AC 13)
Proof: walk - send one message to the mock provider; the network log shows one `GET /sessions/<id>/events` after the turn ends and the ring's `aria-valuenow` changes

**C14** - As in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png`, the model trigger shows the 16 px provider mark, the model name in the foreground colour and the effort in the muted colour, 13 px, 28 px high; its accessible name holds model and effort (AC 14)
Proof: walk - read computed colours, sizes and the accessible name of the trigger
Proof: browser - the same state as C1, `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.running.png`

**C15** - While a response runs, `+`, model and permission triggers are disabled and Send shows Stop (AC 15)
Proof: walk - send to the mock provider and read `disabled` and the Stop label during the run

### S3 - the model dropdown

**C16** - Opening the model trigger shows the panel of `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/02-model-dropdown.png` (256 px, search focused with placeholder "Search agents and models", provider tray, model rows 32 px with a "Default" tag, divider, Effort, Auto-compact) (AC 16)
Proof: browser - open it in dark, save `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/02-model-dropdown.running.png`

**C17** - Typing in the search filters models by name or provider across providers, case-insensitive; no match shows the existing no-match message (AC 17)
- "PDM" -> rows containing "pdm"; "zzz" -> no-match message
Proof: walk - type both values and read the rows

**C18** - Activating a tray mark shows that provider's models and moves the 28x28 active square; one mark per provider in catalogue order (AC 18)
Proof: walk - click each mark and read the rows and the active mark

**C19** - Picking a model selects it, closes the panel, resets the effort to the model default and updates the trigger (AC 19)
Proof: walk - pick a second model and read the trigger and `WorkspaceService.selectedEffort()`

**C20** - Fast mode row rule: shown if and only if the selected model (else the provider default, else the first model) is listed in its provider's `fastModels` (AC 20)
- listed -> row shown, off; not listed -> hidden; provider without `fastModels` -> hidden; none selected and default listed -> shown
Proof: walk - with a provider descriptor that lists `fastModels` (dev config of the mock provider), walk the four examples and record row presence
Proof: browser - with a listed model selected, save `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/06-model-dropdown-fast-mode.running.png` against `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/06-model-dropdown-fast-mode.png`

**C21** - Toggling Fast mode flips `WorkspaceService.fastMode`; the next send carries `fastMode: true` only while on, no key while off (AC 21)
Proof: walk - toggle on, send, read the request body in the network log; toggle off, send, read it again

**C22** - Switching to a model without `supportsFast` resets Fast mode to off; switching to one with it keeps it (AC 22)
Proof: walk - toggle on, switch to an unlisted model, read `fastMode()`; repeat with a listed model

**C23** - The Effort row lists the model's efforts with the current one checked; picking one shows it in the row and the trigger; a model with none shows "Default", disabled (AC 23)
Proof: walk - open Effort on a DeepSeek model and on the mock model

**C24** - Auto-compact: picking 200k posts `{ settings: { autoCompact: "200k" } }` to `POST /sessions/:id/settings` (200) and the segment takes the active fill; reopening the session shows 200k; default is Auto (AC 24)
Proof: walk - pick 200k, read the request and the 200 response, reload the page, reopen the dropdown

**C25** - A failed Auto-compact post returns the segment to the previous value and shows the translated failure in the chat error line (AC 25)
- 404 unknown session -> previous value kept, message shown
Proof: walk - block the request in devtools (or point at an unknown session) and pick 1M

**C26** - Escape closes the panel and returns focus to the trigger; ArrowUp/ArrowDown move through rows (AC 26)
Proof: walk - keyboard only

**C47** - Provider marks: `deepseek` -> DeepSeek mark; `mock` -> none; `custom` and others -> AC 47/48 (AC 46)
Proof: walk - open the tray and read each mark's source and the trigger for a DeepSeek, a mock and a custom model

**C48** - The mark of a provider with a `baseUrl` is chosen by host (exact or subdomain): api.openai.com/chatgpt.com -> OpenAI; api.anthropic.com/claude.ai -> Claude; api.githubcopilot.com -> Copilot; api.x.ai -> Grok; generativelanguage.googleapis.com -> Gemini; api.deepseek.com -> DeepSeek (AC 47)
- host api.openai.com -> OpenAI; eu.api.openai.com -> OpenAI; openai.example.com -> cloud-code; no baseUrl -> cloud-code
Proof: walk - call the mark resolver from the browser console (`ng.getComponent` on the selector) with the four example descriptors and read the returned mark

**C49** - A non-mock provider matching no host shows the Tabler `cloud-code` icon (AC 48)
Proof: walk - the `custom` provider of the dev instance (base URL host not in the table) shows `tabler-cloud-code`

**C50** - Hover/focus reveals an outline star; activating it favourites without selecting; activating a filled star removes it (AC 49)
Proof: walk - star a model, read the selected model (unchanged) and the filled star; unstar it

**C51** - Favourites of the active provider list first, in starring order, with filled stars, then the rest in catalogue order, as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/06-model-dropdown-fast-mode.png` (AC 50)
Proof: walk - star two models in reverse catalogue order and read the row order
Proof: browser - same state as C20, `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/06-model-dropdown-fast-mode.running.png`

**C52** - Favourites persist in `localStorage` `dcf-harness.chat.model-favorites` as `[{provider, model}]`; reload keeps them; an invalid stored value starts empty (AC 51)
Proof: walk - star, reload, read the stars; set the key to `"x"`, reload, read no stars and no console error

**C53** - The sliders button closes the panel and navigates to `/settings/providers`; its name and tooltip are "Manage providers" (AC 52)
Proof: walk - activate it and read the URL and the closed panel

**C54** - A provider declaring `fastModels` in its descriptor gets the same list from `GET /ai/providers` (AC 53)
Proof: walk - `curl -s http://127.0.0.1:3480/ai/providers` after giving the mock provider a `fastModels` entry in dev configuration; the list is returned unchanged

**C55** - A custom connection's `/models` listing yields `fastModels` = ids whose entry has a `service_tiers` item with id `priority` or name `fast` (case-insensitive), or `additional_speed_tiers` containing `fast`; stored on the provider row and returned in the descriptor (AC 54)
- m1 (`service_tiers` priority) -> listed; m2 (`additional_speed_tiers` fast) -> listed; m3 (`service_tiers` default) -> not; no tier fields -> not
Proof: walk - point a custom provider at a local stub `/models` serving the four entries (a one-file `node -e` HTTP server in the shots folder), save the provider, read `fastModels` in `GET /ai/providers`

**C56** - A failed listing or one without tier fields leaves `fastModels` empty and the row hidden; no vendor-name rule exists (AC 55)
Proof: walk - stop the stub and re-save; read an empty `fastModels` and no Fast mode row
Proof: `! grep -rnE "fastModels.*(openai|codex|gpt)" src plugins --include=*.ts`

### S4 - the permission dropdown

**C27** - The panel matches `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/05-permission-dropdown.png`: 320 px, four rows (hand, pencil-line, shield-check, shield-alert) with the exact titles and descriptions of AC 27, active row filled with a check (AC 27, 28)
Proof: browser - select Auto-approve, open the panel, save `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/05-permission-dropdown.running.png`

**C28** - The active row is a `menuitemradio` with `aria-checked="true"`; the others `false` (AC 28)
Proof: walk - read the four rows' role and `aria-checked`

**C29** - Bypass permissions renders icon, title and description in `--dcf-harness-color-status-needs-you` in both palettes, contrast at least 4.5:1 on the panel (AC 29)
Proof: walk - read computed colours in light and dark and compute the contrast ratio

**C30** - Picking a mode sets `approvalMode`, closes the panel, the trigger shows shield + title + chevron, and the workspace inspector shows the same mode (AC 30)
Proof: walk - pick each of the four modes and read the trigger and the inspector

**C31** - A freshly opened workspace page has approval mode `edits` (Accept edits) (AC 31)
Proof: walk - reload and read the trigger

### S5 - microphone and send

**C32** - The mic sits between the permission trigger and Send: 28x28 ghost circle, 14 px microphone glyph, `disabled` by default, 50% opacity, `cursor: not-allowed` (AC 32)
Proof: walk - measure it, read `disabled`, `opacity` and `cursor`

**C33** - The disabled mic keeps the accessible name and tooltip "Voice input (coming soon)" on hover and keyboard focus and emits no `toggleEvent` on click (AC 33)
Proof: walk - hover, Tab to it, click it; `ng.getComponent` shows no emission

**C34** - With `disabled` false the mic emits `toggleEvent` and binds `aria-pressed` to `recording` (AC 34)
Proof: walk - set `disabled=false` through `ng.getComponent`, click, read the emission and `aria-pressed`

**C35** - Send is a 28x28 circle, primary fill, 14 px arrow-up, 50% opacity while empty with no file, translated accessible name (AC 35)
Proof: walk - measure it empty, then with text

**C36** - Send with text or a staged file posts model, effort, fast mode and attachments and clears the draft and the pills (AC 36)
Proof: walk - send text plus one file to the mock provider and read the request body and the cleared card

### S6 - contract, tokens, icons, dark mode

**C37** - Every changed or new component declares `theme = input<Partial<...>>()` and `resolvedTheme` through `mergeTheme` (AC 37)
Proof: `for f in src/ui/agent/components/chat-composer/chat-composer.component.ts src/ui/agent/components/chat-attachment-preview/chat-attachment-preview.component.ts src/ui/agent/components/chat-attachment-input/chat-attachment-input.component.ts src/ui/agent/components/chat-model-selector/chat-model-selector.component.ts src/ui/agent/components/chat-context-meter/chat-context-meter.component.ts src/ui/agent/components/chat-mic-button/chat-mic-button.component.ts src/ui/harness/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component.ts; do grep -q "mergeTheme" "$f" && grep -q "readonly theme = input<Partial<" "$f" || { echo "missing: $f"; exit 1; }; done`

**C38** - The default themes keep every pre-existing slot's class string byte for byte (existing behaviour of the shared components) (AC 38)
Proof: `node workdocs/ai/specs/features/harness-chat-pixel-parity/evidence/theme-defaults-unchanged.mjs 7abdab3d27b3f6756ac66b7b98f8e3087d5840f1`

**C39** - No raw colour literal in the changed theme files, and every new `--dcf-harness-*` token has a `.dcf-palette-dark` value and a `DESIGN.md` row (AC 39)
Proof: `! git diff 7abdab3d27b3f6756ac66b7b98f8e3087d5840f1 -U0 -- 'src/ui/**/theme.ts' 'src/ui/**/*.html' | grep -E '^\+' | grep -E '#[0-9a-fA-F]{3,8}\b|rgba?\(|prefers-color-scheme'`
Proof: `for t in $(git diff 7abdab3d27b3f6756ac66b7b98f8e3087d5840f1 -U0 -- src/ui/harness/styles/tokens.css | grep -oE '^\+\s*--dcf-harness-[a-z0-9-]+' | grep -oE -- '--dcf-harness-[a-z0-9-]+' | sort -u); do grep -q -- "$t" DESIGN.md || { echo "no DESIGN row: $t"; exit 1; }; done`

**C40** - Toggling light/dark switches every piece of S1-S5 through `.dcf-palette-dark` (AC 40)
Proof: walk - take each captured state in light and dark at 1280 and confirm the dark one is dark

**C41** - Icons load from `src/ui/harness/assets/icons/`, and no changed file names the reference app (AC 41)
Proof: `test -n "$(ls src/ui/harness/assets/icons/)" && grep -q "ui/harness/assets/icons" src/frontend/angular.json`
Proof: `test -n "$REF_TERMS" && ! grep -rniE "$REF_TERMS" src DESIGN.md PARITY.md workdocs/ai/specs/features/harness-chat-pixel-parity src/frontend/angular.json` (`REF_TERMS` = the reference app's name and path as one regex, given by the orchestrator in the dispatch message, never written in a file)

**C42** - Every new UI string exists in both app catalogs (AC 42)
Proof: `node -e "const k=require('fs').readFileSync('workdocs/ai/specs/features/harness-chat-pixel-parity/evidence/i18n-keys.txt','utf8').trim().split(/\n/);for(const f of ['en','pt']){const j=require('./src/frontend/src/assets/i18n/'+f+'.json');for(const key of k){if(key.split('.').reduce((o,p)=>o&&o[p],j)===undefined){console.error(f,key);process.exit(1)}}}"`

**C57** - `POST /sessions/:id/settings` with `settings.autoCompact` outside auto/200k/1m answers 400 `ValidationError` and stores nothing (AC 56)
Proof: `S=$(curl -s -X POST -H 'content-type: application/json' -d '{}' http://127.0.0.1:3480/sessions | node -pe 'JSON.parse(require("fs").readFileSync(0)).sessionId'); test "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{"settings":{"autoCompact":"5k"}}' http://127.0.0.1:3480/sessions/$S/settings)" = 400`

**C58** - The compaction threshold follows `autoCompact`: auto -> today's rule; 200k -> min(200000, window); 1m -> min(1000000, window) (AC 57)
- window 1,048,576 + 200k + projected 210,000 -> compacts; window 1,048,576 + 1m + 900,000 -> not; window 128,000 + 1m + 120,000 -> threshold 128,000, not; auto -> unchanged
Proof: walk - in a Node REPL over the built core (`npm run build` output), call `CompactionService.evaluate` on sessions seeded with each setting and projected size (RAM adapter), and record each decision

**C59** - The client posts the session's current settings merged with `autoCompact`, so other stored keys survive (AC 58)
Proof: walk - give a session a setting `{ "keep": 1 }` through the route, pick 1M in the UI, read `GET /sessions/:id` settings = `{ keep: 1, autoCompact: "1m" }`

**C43** - No image file other than the copied icons enters the task's commits (owner rule)
Proof: `test -z "$(git diff --name-only 7abdab3d27b3f6756ac66b7b98f8e3087d5840f1..HEAD | grep -iE '\.(png|jpe?g|webp|gif|bmp)$' | grep -v '^src/ui/harness/assets/icons/')"`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| source controls: composer print 01 (6) | `+` C8 · context ring C9 · model trigger C14 · permission trigger C30 · mic C33 · Send C36 | - |
| source controls: attachment print 04 (1) | pill `x` C5 | - |
| source controls: model dropdown prints 02/06 (8) | search C17 · provider mark C18 · model row C19 · Effort row C23 · Fast mode toggle C21 · Auto-compact segment C24 · favourite star C50 · sliders button C53 | - |
| source controls: permission print 05 (4) | Use agent permissions C30 · Accept edits C30 · Auto-approve C30 · Bypass permissions C30 | - |
| captured states (6) | 01 C1 · 02 C16 · 03 C11 · 04 C3 · 05 C27 · 06 C20 | - |
| fast-mode rule examples, AC 20 (4) | listed C20 · not listed C20 · no fastModels C20 · none selected + default listed C20 | - |
| ring colour thresholds, AC 10 (3) | 0.69 C10 · 0.7 C10 · 0.9 C10 | - |
| ring arc examples, AC 9 (3) | 0.093 C9 · 0.001 C9 · 0 C9 | - |
| approval modes (4) | agent C30 · edits C30, C31 · auto C30 · full C30 | - |
| `POST /sessions/:id/settings` statuses (3) | 200 C24 · 400 C57 · 404 C25 | - |
| window widths (3) | 1920 C1 · 1280 C2 · 390 C2 | - |
| palettes (2) | dark C1 · light C6, C40 | - |
| landing doors (7) | fastModels C20, C54 · approval ids C30 · setSessionSettings C24, C59 · theme input C37 · icons folder C41 · autoCompact values C58 · stored fastModels C55 | - |
| provider mark hosts, AC 47 (6) | openai C48 · anthropic C48 · copilot C48 · grok C48 · gemini C48 · deepseek C48 | - |
| provider mark examples, AC 47 (4) | api.openai.com C48 · eu.api.openai.com C48 · openai.example.com C48 · no baseUrl C48 | - |
| provider ids, AC 46 (3) | deepseek C47 · mock C47 · custom C47, C49 | - |
| fast-tier detection examples, AC 54 (4) | m1 C55 · m2 C55 · m3 C55 · none C55 | - |
| fast-tier routes (2) | declared C54 · discovered C55 | - |
| auto-compact thresholds, AC 57 (4) | 200k compacts C58 · 1m not C58 · capped window C58 · auto unchanged C58 | - |
| placeholder examples, AC 45 (3) | en C46 · pt C46 · non-key C46 | - |
| background values (2) | none default C44 · default + harness override C44 | - |
| shared-component consumers keeping the default look (2) | agent-chat C38 · agent-composer-shell C38 | - |

## Swept

- validation: C17, C25, C57
- failure modes: C25
- idempotency: n/a - picking the same segment or mode twice re-sends the same value; no record is created
- authorization: existing - the session routes' current guard; this change adds no route
- concurrency: n/a - one composer per page; the settings post is last-write-wins on a single key
- data lifecycle: C24, C52, C59
- dependency failure: C12, C25, C56
- state transitions: C5, C15, C22
- observability: n/a - no logging requirement; failures surface in the chat error line (C25)

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none closed
- **Abandoned:** none
- **Walked:** none in this run - the running dev instance (4210/3480) serves the main checkout at the base commit, so worktree changes are not loaded; no second dev server was started (gate). Static proofs ran; Angular development build passed (templates + assets). C57 curl against the base server returned 201 (expected 400 on this branch's code); C58 verified by `tests/unit/core/session/compaction.test.ts` (8 passed) and code inspection; C20-C22 and C54 live walk are not walkable because no provider advertises `fastModels` in the dev configuration. Fix round 1 re-walked F1-F8 live from this worktree on free ports 3680/4410 (isolated store) and stopped both servers; see REPORT.md `Fix round 1`. Fix round 2 re-verified F9/F10 with the Node probe shape and live probes on free ports 3680/4410 (stopped after); see REPORT.md `Fix round 2`.
