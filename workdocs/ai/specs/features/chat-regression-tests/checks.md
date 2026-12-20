# chat-regression-tests checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `node workdocs/ai/specs/features/chat-regression-tests/evidence/eslint-budget.mjs`
Run fe: `npm run test:frontend -- '../ui/**/*.regression.spec.ts' '../ui/agent/models/agent-chat-models.spec.ts'`
Run jest: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/agent/theme-defaults.test.ts tests/unit/frontend/agent/provider-mark.test.ts tests/unit/frontend/harness-ui/approval-selector-theme.test.ts tests/unit/core/session/projections-session-model.test.ts tests/unit/core/session/compaction-auto-compact.test.ts tests/integration/server/session-settings-auto-compact.test.ts tests/integration/server/session-send-attachments.test.ts --verbose`
Run tokens: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts -t "C7" --verbose`
Plan: `.specs/features/chat-regression-tests/plan.md`

Base commit: `e8e0544` (the regression round). The delivery under test: `7abdab3..ce61666`, plus
`244bf30` and `8151303`. Every new test's `it` text starts with its check id (`C5 ...`), so the
proof lines below are the titles to write. `scripts/check_proofs.py` reads the `Run` output with
ANSI colours stripped only if the reporter prints none; `ng test` and Jest print plain text when
stdout is not a TTY.

35 checks in 7 slices · 1 one-way door · 0 open, of which 0 block

## Checks

### S1 - the frontend runner runs the src/ui regression specs with TestBed

**C1** - The runner builds with no compile error and runs the existing `agent-chat-models.spec.ts` (12 tests) unchanged (AC 1)
Proof: run fe | ✓ harness-client ui/agent/models/agent-chat-models.spec.ts > AgentChatComposerModel — validation and UI decoration > requires the message field

**C2** - A `src/ui` spec that uses `describe`/`it`/`expect` as globals compiles and runs: `chat-mic-button.regression.spec.ts` imports none of them (AC 2)
Proof: run fe | ✓ harness-client ui/agent/components/chat-mic-button/chat-mic-button.regression.spec.ts > C5 the microphone button is disabled by default

**C3** - `TestBed.createComponent` of a component importing `@decaf-ts/for-angular` runs without `NG0203` (AC 3, BUG-17-12-2026-05)
Proof: run fe | ✓ harness-client ui/agent/components/chat-composer/chat-composer.regression.spec.ts > C8 labelOutOfFlow defaults to false

**C4** - The test target lists no root-shell spec and still lists the other `src/frontend/src` specs and the regression specs (AC 4)
Proof: `cd src/frontend && out="$(npx ng test harness-client --list-tests 2>&1)" && ! printf '%s' "$out" | grep -q 'root-shell.component.spec' && printf '%s' "$out" | grep -q 'footer.component.spec' && printf '%s' "$out" | grep -q 'chat-mic-button.regression.spec'`

**C5** - Default microphone button: `aria-disabled="true"`, the theme `disabled` slot classes (`cursor-not-allowed opacity-50`), and a click emits no `toggleEvent` (AC 5)
Proof: run fe | ✓ C5 the microphone button is disabled by default

**C6** - With `disabled` false a click emits `toggleEvent` once; `aria-pressed` is `"true"` with `recording` true and `"false"` otherwise (AC 6)
Proof: run fe | ✓ C6 an enabled microphone emits toggleEvent and reflects recording

### S2 - the shared composer keeps its defaults and holds the attachment

**C7** - Every slot of the four shared theme files at `7abdab3` has the same class string at `HEAD`; only the composer `root` may drop `bg-*`/`dark:bg-*` utilities; a changed slot fails (AC 7)
Proof: run jest | ✓ C7 shared agent themes keep every pre-existing slot

**C8** - Composer default: the `ngx-decaf-label` host has no `absolute` class; with `labelOutOfFlow` true it has (AC 8)
Proof: run fe | ✓ C8 labelOutOfFlow defaults to false

**C9** - Composer default `background` is `none`: the `<form>` class list contains none of the non-empty `chatComposerTheme.background` entries (AC 9)
Proof: run fe | ✓ C9 the default composer has no background fill

**C10** - A host-projected `[chatComposerTop]` element is inside the composer `<form>` and before the textarea (`compareDocumentPosition` following bit set) (AC 10)
Proof: run fe | ✓ C10 the chatComposerTop slot renders inside the form before the textarea

**C11** - Send is enabled for "hi" with no file and for "" with `hasAttachments` true; disabled for "   " with no file (AC 11)
Proof: run fe | ✓ C11 send is enabled by text or by a staged file

**C12** - `pillThumb` of `chat-attachment-preview/theme.ts` contains `size-6` and `rounded-[6px]` (AC 12)
Proof: run jest | ✓ C12 the attachment pill thumbnail is 24 px with a 6 px radius

### S3 - approval modes and the Bypass danger token

**C13** - The open panel renders `workspace-approval-mode-agent`, `-edits`, `-auto`, `-full` in order as `menuitemradio`; only the `full` row's icon, title and description carry `text-[var(--dcf-harness-color-text-danger)]` (AC 13)
Proof: run fe | ✓ C13 the approval panel lists four modes and marks only Bypass as danger

**C14** - No slot of the approval selector theme references `--dcf-harness-color-status-needs-you`; the three danger slots reference `--dcf-harness-color-text-danger` (AC 14)
Proof: run jest | ✓ C14 the approval selector danger slots use the text-danger token

**C15** - `--dcf-harness-color-text-danger` has contrast >= 4.5:1 on `bg-elevated`, and on `interactive-hover` and `interactive-active` composited over `bg-elevated` (each is `color-mix(in oklch, <c> <p>%, transparent)`: `<c>` at alpha `p/100` over `bg-elevated`, blended in sRGB), light and dark (AC 15)
Proof: run tokens | ✓ Bypass danger text on the elevated panel passes AA in both themes
Proof: run tokens | ✓ Bypass danger text on the hover row passes AA in both themes
Proof: run tokens | ✓ Bypass danger text on the active row passes AA in both themes

**C16** - `tokens-css.test.ts` loads (TOKEN-MAP from the archived flow folder) and its C7 group runs (AC 16)
Proof: run tokens | ✓ text-primary on background passes AA in both themes

### S4 - context meter and the workspace service

**C17** - `window` 0 renders no `[data-testid=chat-context-meter]` (AC 17)
Proof: run fe | ✓ C17 the context meter renders nothing without a window

**C18** - 93/1000 -> `aria-valuenow` 9 and arc `stroke-dasharray` `9.3 100`; 1/1000 -> 0 and `8 100`; 0/1000 -> 0 and `0 100` (AC 18)
Proof: run fe | ✓ C18 the context arc follows occupancy with an 8 percent minimum

**C19** - 690/1000 -> `normal` slot; 700 and 899 -> `warn`; 900 -> `critical` (AC 19)
Proof: run fe | ✓ C19 the context arc colour follows the 0.7 and 0.9 thresholds

**C20** - `formatTokenCount`: 24100 "24.1K", 258400 "258.4K", 131072 "131.1K", 1000000 "1M", 999 "999", -5 "0", NaN "0" (AC 20)
Proof: run fe | ✓ C20 formatTokenCount uses compact K and M units

**C21** - `projectSessionEvents` with `model: "mock-model"` over a `turn/start` whose `payload.model` is `{ provider, model }` reports `pressure.contextWindow` 131072 (AC 21)
Proof: run jest | ✓ C21 the projection window follows the session model option

**C22** - `WorkspaceService` opening a session stored with `model: "mock-model"` whose history has one assistant usage event sets `contextReading().window` to 131072 (AC 22)
Proof: run fe | ✓ C22 the workspace context reading uses the session model window

**C23** - `WORKSPACE_APPROVAL_MODES` equals `['agent','edits','auto','full']`; a new service's `approvalMode()` is `edits` (AC 23)
Proof: run fe | ✓ C23 approval modes keep their order and default to edits

**C24** - `selectAutoCompact('200k')` on a session stored with settings `{ keep: 1 }` posts `{ keep: 1, autoCompact: '200k' }` (AC 24)
Proof: run fe | ✓ C24 auto-compact posts the merged session settings

**C25** - A rejected settings post restores the previous `autoCompact()` and sets the chat error (AC 25)
Proof: run fe | ✓ C25 a failed auto-compact post reverts and reports

### S5 - auto-compact on the server

**C26** - Thresholds: 1,048,576 + `200k` + 210,000 -> 200,000 compact; 1,048,576 + `1m` + 900,000 -> 1,000,000 keep; 128,000 + `1m` + 120,000 -> 128,000 keep; `auto` and absent -> today's threshold and decision (AC 26)
Proof: run jest | ✓ C26 200k compacts above 200000 tokens
Proof: run jest | ✓ C26 1m keeps below 1000000 tokens
Proof: run jest | ✓ C26 1m is capped by a smaller context window
Proof: run jest | ✓ C26 auto and absent keep the configured threshold

**C27** - `setSettings` with `autoCompact` "5k" or 200 throws status 400 code `ValidationError` and the stored settings stay; "auto", "200k", "1m" are stored (AC 27)
Proof: run jest | ✓ C27 invalid autoCompact values are rejected with 400 and not stored
Proof: run jest | ✓ C27 auto 200k and 1m are stored

### S6 - provider marks, favourites and the Fast mode row

**C28** - `resolveProviderMark` over the 15 examples of AC 28 (table-driven) (AC 28)
Proof: run jest | ✓ C28 provider marks follow the provider id and base URL host

**C29** - `toggleFavorite` stores `[{ provider, model }]` in starring order under `dcf-harness.chat.model-favorites`; a second service instance reads it; a second toggle removes it (AC 29)
Proof: run fe | ✓ C29 favourites persist in starring order and toggle off

**C30** - Stored `"x"`, `{}` and `[{"provider":1}]` each start a new service with no favourites (AC 30)
Proof: run fe | ✓ C30 invalid stored favourites start empty

**C31** - With models `a1,a2,a3` of one provider and favourites `[a3, a1]`, `activeModels` is `a3, a1, a2` (AC 31)
Proof: run fe | ✓ C31 favourites list first in starring order

**C32** - Row `fast-mode-row` absent by default with a `supportsFast` model; present with `fastModeEnabled` true; absent with `fastModeEnabled` true and a model without `supportsFast` (AC 32)
Proof: run fe | ✓ C32 the fast mode row needs fastModeEnabled and a fast model

### S7 - sending text, files or both

**C33** - `sendMessage` accepts "hello" and `{ content: "", attachments: [{ id, name, mime, size }] }` with `accepted: true` (AC 33)
Proof: run jest | ✓ C33 text or an attachment is accepted

**C34** - `""`, `{ content: "  ", attachments: [] }` and `{ content: "", attachments: [null] }` throw status 400 with the AC 34 message (AC 34)
Proof: run jest | ✓ C34 blank content without attachments is rejected with 400

**C35** - `sendMessage(id, "text", ctx)` and `sendMessage(id, { content: "text" }, ctx)` both hand the same `ctx` to the turn runner (AC 35)
Proof: run jest | ✓ C35 the positional gen-ui form keeps contextual args trailing

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| runner blockers found at base (4) | root-shell TS2339 C4 · Vitest globals C2 · src/ui discovery C1 · NG0203 C3 | - |
| landing doors (1) | test build configuration C3, C4 | - |
| shared theme files (4) | composer C7 · attachment preview C7, C12 · attachment input C7 · model selector C7 | - |
| shared-component consumers keeping the default look (2) | agent-chat C7, C8, C9 · agent-composer-shell C7, C8, C9 | - |
| reviewer findings in scope, F1 F4 F7 F8 are plan Out of scope (6) | F2 C12 · F3 C14, C15 · F5 C11, C33, C34 · F6 C21, C22 · F9 C35 · F10 C8 | - |
| approval modes (4) | agent C13, C23 · edits C13, C23 · auto C13, C23 · full C13, C23 | - |
| palettes for the Bypass contrast (2) | light C15 · dark C15 | - |
| Bypass row surfaces (3) | panel C15 · hover C15 · active C15 | - |
| ring arc examples (3) | 0.093 C18 · 0.001 C18 · 0 C18 | - |
| ring thresholds (4) | 0.69 C19 · 0.7 C19 · 0.899 C19 · 0.9 C19 | - |
| token count formats (7) | 24.1K C20 · 258.4K C20 · 131.1K C20 · 1M C20 · 999 C20 · -5 C20 · NaN C20 | - |
| auto-compact values (4) | auto C26, C27 · absent C26 · 200k C26, C27 · 1m C26, C27 | - |
| auto-compact threshold examples (4) | 200k compacts C26 · 1m keeps C26 · capped window C26 · auto unchanged C26 | - |
| invalid autoCompact examples (2) | "5k" C27 · 200 C27 | - |
| provider mark examples (15) | C28, table-driven over all 15 | - |
| invalid favourites payloads (3) | "x" C30 · {} C30 · [{provider:1}] C30 | - |
| fast row states (3) | default off C32 · enabled + fast C32 · enabled + not fast C32 | - |
| send inputs (5) | text C33 · attachment only C33 · "" C34 · blank + [] C34 · blank + [null] C34 | - |
| sendMessage call forms (2) | positional string C35 · options object C35 | - |
| composer send states (3) | text C11 · file C11 · blank C11 | - |

## Swept

- validation: C27, C34
- failure modes: C25
- idempotency: C29 (a second toggle removes, never duplicates)
- authorization: n/a - no route or guard changes; tests call services directly
- concurrency: n/a - tests only; each test owns its RAM alias and `localStorage` key and clears them
- data lifecycle: C24, C29, C30
- dependency failure: C25
- state transitions: C6, C32
- observability: n/a - no logging requirement

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none closed
- **Abandoned:** none
- **Walked:** none - no screen changes; pixel facts stay with the browser gate
