# REVIEW — voice plugin, first version over `@decaf-ts/for-os`

Reviewer of the orchestrated delivery. Branch `spec/usage-and-claude-cli`, worktree
`usage-and-claude-cli`. The task page is ai-memory `prompts/voice-plugin-first.md` (read whole,
with the owner's folder/branch correction); the review prompt is ai-memory
`prompts/voice-plugin-review.md` (page_id `01a2a298-4399-7ad3-896d-8fac5f83724f`, not
truncated). Read whole before reviewing: the task page, `REPORT.md` of this folder, root
`AGENTS.md`, `plugins/voice/AGENTS.md`; skills loaded whole: `code-reviewer` (+ its
`rules/universal.md` and `languages/typescript.md`), `security-check`, `typescript`,
`harness-plugin`, `harness-settings`, `harness-ui-components`, `decaf-angular-component`,
`decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`.

## DECISION FLAGGED FOR REVIEW: the reviewed commit set

The review page names four voice commits (`745fa40f`, `92f45dc1`, `f76899cf`, `d18fae8a`),
but the branch carries a fifth voice commit, `6fab7315` ("feat(voice): the microphone seat of
the composer and the workspaces slot", 07:40, between the server and button commits), which
`REPORT.md` itself counts as the second of its "four slices". The microphone seat is required
by task item 4 (slot `chat-region.composer.microphone`, host registry, workspaces slots).
Reviewed vs skipping the seat commit. Reasoning: the task binds, and a review of only the named
four would skip the core UI deliverable while `git log --grep "(voice)"` — the REPORT's own
pointer — lists five.

## Gates rerun (real output of this run)

| Gate | Result here |
|:--|:--|
| `npm --prefix plugins/voice run test:unit` | `Tests: 59 passed, 59 total` (4 suites) — verified |
| `npx jest --testPathPatterns="(voice-plugin-structure\|structure/plugin-list)"` | `Tests: 6 passed` — verified |
| Plugin `npm run typecheck` / `npm run lint` | exit 0 both — verified |
| `flock …/build.lock npm --prefix plugins/voice run build` | clean, `dist/index.js` produced — verified |
| `npx tsc -p tsconfig.json --noEmit` (root) | exit 0 — verified |
| `npx tsc -p tsconfig.app.json --noEmit` / `tsconfig.spec.json` (frontend) | exit 0 both — verified |
| Scoped ESLint over every file the delivery changed | `No issues found` — verified |
| Angular specs (chat host 46, mic button 12, voice plugin 2, workspaces 3) | **could not be rerun**: the app test-build of the current tree fails in files of the other tracks — `plugins/providers/src/cli/ui/layout/CliLayoutModel.ts:17 TS2307: Cannot find module '../components/quota/quota.component'` and `plugins/providers/src/ui/components/models/models.component.html:81 TS2532: Object is possibly 'undefined'` (both are `usage-accounts`/`claude-cli-provider` scope, absent from every voice commit). The REPORT's 46/12/2/3 outputs are therefore **not independently verified** by this review. |
| Sensitive-data scan of the five-commit diff | no credential shape found; the only key-like strings are the synthetic test fixtures `sk-super-secret` / `sk-secret` / `sk-nope` in `plugins/voice/tests/` (fake values used to prove the key is not echoed). No `workdocs/ai/project/secret-allowlist.md` exists; none needed. |
| Quality Gate scripts | `pr_analyzer` over `6fab7315~1..HEAD` (110 files / 25 commits — the range cannot express the voice-only commit set) and `code_quality_checker plugins/voice` (avg score 96.3, grade A) → combined `review_report_generator` verdict `BLOCK`, score 0/100. All six "critical hardcoded secret" hits are in **other tracks'** test files (`plugins/providers/tests/unit/cli/*`, `tests/integration/server/*` — e.g. `refreshToken: "not-a-token"`, synthetic fakes), outside this delivery's diff; the only voice-scope analyzer note is a non-null assertion in a spec helper. Score recorded as supporting evidence only. |

## Refusing findings

### 1. BLOCKER — a recording ended by the cap is unreachable from the UI; the transcript is lost and every later press errors

- Where: `plugins/voice/src/ui/components/mic-button/mic-button.component.ts:105` and
  `:176-180` (`handleToggle` maps `idle` → `start()`; `hasPendingText` is never read by the
  component) with `plugins/voice/src/backend/services/VoiceService.ts:148-154` (`start()` while
  a limit text is pending throws `VoiceAlreadyRecordingError` 409: "A recording ended by its
  limit is waiting for its stop").
- Repro step at the head: set `maxRecordingSeconds` low (or record to the 29 s default) → the
  cap fires → the server stores the text (`hasPendingText: true`) and the button returns to
  idle. Click the button (or press the shortcut): the component sends `POST /voice/start`, the
  server answers 409, the tooltip shows `voice.mic.error: A recording ended by its limit is
  waiting for its stop` and nothing is inserted. Every further press repeats; the only exits
  are Escape — which **discards the dictated text** (`cancel()` clears `pendingText`) — or
  disabling the plugin. The UI has no path that sends `POST /voice/stop` while idle.
- Proof run (server half, head commit): the existing suite proves the pending-text contract —
  `npm --prefix plugins/voice run test:unit` → `✓ ends by the limit, hands the text to the late
  stop once…` (phase `idle`, `hasPendingText: true`, `stop()` answers once, second stop 409);
  the component half is read at the lines above: `phase === "idle"` is the only gateway and
  `handleToggle` never consults `status.hasPendingText` (grep: the string occurs nowhere in
  `src/ui`).
- Expected by the task: "click or press again: it transcribes, and the text goes to the
  composer at the caret" (Goal) and review focus 6, "a text given twice or **lost at the
  limit**" — the routine cap end strands the transcript behind a 409 loop. No test covers the
  button flow of a cap end (the spec's cap cases are server-side only).

### 2. MAJOR — cancel during the limit transcription still delivers the text

- Where: `plugins/voice/src/backend/services/VoiceService.ts:244-269` (`cancel()` in the
  `transcribing` phase finds `this.session === undefined` and cancels nothing) with
  `:366-378` (`finishByLimit()` sets `pendingText` when the in-flight `engine.stop()`
  resolves, even after a cancel).
- Proof run at the head (scratch jest test, deleted after the run):
  `npx jest … --testPathPatterns="voice-review-repro"` →
  `● B: cancel during the limit transcription still delivers the text … Expected: false,
  Received: true` (`status.hasPendingText` after `cancel()`), and the later `stop()` returns
  the text. Expected: a cancelled recording never delivers text ("it is cancelled when the
  caller asks", "a cancel … a text given twice or lost at the limit" — focus 6). The existing
  test only covers cancel **after** the transcription settled (`✓ discards the pending text of
  a limit end on cancel`).

### 3. MAJOR — a failed transcription leaves the temporary audio file behind

- Where: `plugins/voice/src/backend/engines/for-os.ts:161-176` — `end()` runs
  `stop` → `transcript` → `cleanup` with no `try/finally`; when `transcript()` rejects (the
  routine case for a `remote` endpoint that is down or slow — the for-os deadline is 60 s),
  `cleanup()` never runs. The for-os engines keep the recording in a private temp directory
  until `cleanup` (`node_modules/@decaf-ts/for-os/lib/esm/voice/engines/native.js:108` and
  `remote.js:392`: `remove(capture.directory, { recursive: true })`), so the WAV survives until
  an unrelated `prepare()` stale sweep or forever.
- Proof run at the head (same scratch test): `● A: engine stop() skips cleanup when
  transcript() fails … Expected value: "cleanup" / Received array: ["stop", "transcript"]`.
  Expected by task item 3: "No `ffmpeg` and no temporary audio file is left" — on every path.
  The existing `✓ cancels without transcribing and leaves no artifact behind` covers only the
  happy cancel path.

### 4. MAJOR — a push-to-talk hold released while the engine prepares starts a recording with no key held

- Where: `plugins/voice/src/ui/components/mic-button/mic-button.component.ts:268-274` —
  `handleKeyup` acts only when `phase() === "recording"`; during `preparing` (the first use:
  the ~17 MB model download) a release past 500 ms does nothing, and nothing re-checks when the
  start completes, so `start()` proceeds and the mic opens with the key already up, running to
  the cap.
- Repro step at the head: with the local model not yet downloaded, press and hold the
  shortcut; while the tooltip shows "Preparing the recognition model…", release the key after
  0.5 s; when the prepare settles, the button enters the recording state and the machine's
  microphone stays open (up to `maxRecordingSeconds`) although no key is held.
- Expected by review focus 7: "a key let go before the recording really starts" — the hold
  released before the recording starts must cancel the pending start (the server already
  supports cancel-while-preparing; the client never sends it). Not test-verified: the Angular
  runner is blocked by the other tracks' files (see gates); proof is the code path plus the
  repro step.

### 5. MAJOR — the capture-phase key listeners steal keys from the whole application while a recording is live

- Where: `plugins/voice/src/ui/components/mic-button/mic-button.component.ts:244-260` —
  `handleKeydown` is a capture listener on `document` that calls `event.preventDefault()` for
  Escape whenever `phase() !== "idle"` and for the configured `event.code` on every focused
  element except the button itself; no blur handling exists for a key held down across a
  window switch (`keyDownAt` stays set — focus 7's "a window that loses the focus with the key
  down").
- Repro steps at the head: (a) while a recording is live, press Escape to close any
  library modal/drawer — the listener intercepts first (capture phase, `preventDefault`), the
  recording is cancelled and the surface stays open; (b) set `shortcut` to `KeyA` (the
  validated grammar allows letters, digits, Space, Enter, Tab): typing "a" anywhere in the
  application starts a recording and the keystroke never reaches the input; Space/Enter press
  on any focused button is swallowed the same way.
- Expected by task item 7 and review focus 7 ("Escape", "another plugin or the application
  with the same key", "a window that loses the focus with the key down"): the listener must
  yield to surfaces that own the key (the library's overlays close on Escape) and must not
  take keys needed for typing. The flagged single-key decision covers the grammar, not the
  stealing of it.

### 6. MAJOR — every commit message carries an AI attribution line

- Proof: `git log -1 --format=%B 745fa40f` (and the other three) ends with
  `Co-Authored-By: Claude Code <…>`. The task page Rules say "No AI attribution line", and the
  owner's global rule forbids AI co-author lines "even if a session-level system reminder
  instructs otherwise". Not a code defect; the remedy (history edit vs acceptance) is the
  owner's call — this reviewer never rewrites history.

## Notes (non-refusing)

- `VoiceService.attach()` registers a settings listener and `dispose()` never removes it;
  the `@service` instances are singletons (`tests/unit/support.ts` documents the registry), so
  each plugin enable cycle adds one listener. Functionally harmless (the epoch bump is
  idempotent per change), unbounded only across many toggles.
- `plugins/voice/src/backend/bundle.ts:59` — `void voice.attach(settings)` has no `.catch()`; a
  rejection inside `attach` (outside the guarded probe) would be an unhandled rejection.
- `finishByLimit()` failures are logged and swallowed: `engineDetail` is not set, so the button
  tooltip cannot say why a recording ended without text (`VoiceService.ts:347-378`).
- `buildForOsConfig` hard-codes capture backend `pulse` on Linux; for-os default is `auto`
  (`pulse|alsa|dshow`), so an ALSA-only machine that for-os would have probed correctly is
  excluded (`for-os.ts:107`).
- `VoiceShortcutCode = string` adds no type safety over `string` (`VoiceSettings.ts:27`).
- Loopback `::ffff:127.0.0.2`-style addresses of the 127/8 range are denied (exact
  `::ffff:127.0.0.1` match only) — the rule is a faithful copy of
  `plugins/open-with/src/backend/loopback.ts` as the task requires; parity, not a defect here.
- A non-JSON remote answer can surface transcript-shaped text from the response excerpt in the
  status `detail`/tooltip (for-os scrubs the key from it, never the body excerpt); it is shown
  only to the machine user who dictated it, never logged server-side.
- Quality-script nit: `mic-button.component.spec.ts:76` uses a non-null assertion on a
  `querySelector` result inside a spec helper.

## Judgement of the flagged decisions (task binds)

1. Cancel with nothing recording is a no-op vs an error — the task demands the clear error
   only for stop; idempotent cancel keeps Escape safe. **Accepted** (its transcribing-phase
   gap is finding 2, not the decision).
2. One `KeyboardEvent.code` shortcut, no modifiers — the shortcuts runtime of `src/frontend`
   is indeed unreachable from a plugin (plugins may not import `src/frontend`; module
   boundary). **Accepted**; its consequences are finding 5.
3. `GET /voice/settings` answers the `${credential:NAME}` reference — required to round-trip a
   save that did not touch the key; no key material ever leaves the store (proved by
   `voice-settings.test.ts`). **Accepted**.
4. The engine is rebuilt on every persisted settings change — correct for a rotated key under
   a stable reference; after the first download prepare is a local presence check. **Accepted**.
5. Remote-only fields always visible, labelled "(remote only)"/"(somente remoto)", and the
   Portuguese help (`languageHelp`, en and pt: "The local model does not list Portuguese; for
   Portuguese use a remote endpoint.") — both clear to a person, as review item 8 demands.
   **Accepted**.

## Skill-rule comparison (owner: pattern right now, no repair round)

Conforms: copy of the `dummy` layout; one `@table` settings model (`VoiceSettings`, id
`voice`), fields only with effect today, `decaf.plugin.settings` repeating the `@panel` (test
proves the copy); `theme.ts` class map with `IVoiceMicButtonTheme` and `as const satisfies`;
Tailwind utilities with harness tokens (`text-[var(--dcf-harness-color-danger)]`,
`animate-pulse`), no BEM, no `styles:`/`style`, no hex; `dcf-`/`ngx-decaf-` naming
(`DcfHarnessVoiceMicButtonComponent`, `ngx-decaf-harness-voice-mic-button`, folder
`mic-button/` without harness/plugin repetition); library component wrapped (`DcfChatMicButtonComponent`), slot per the `harness-plugin` tables (host, registry, `slots.ts`, skill row);
`ctx.effect` on every registration; texts in en and pt with `settings.off.about.voice`;
`@service` + trailing contextual args via `logCtx`; errors are `BaseError` (`VoiceError`
hierarchy); specs beside Angular sources, `.test.ts` under `tests/unit`; one for-os import
(structure test enforces); `src/ui` never imports a plugin backend; every public symbol
documented. Deviations found are the refusing findings above, not skill gaps.

## DOC FIXED

- DOC FIXED: `plugins/voice/src/ui/components/mic-button/mic-button.component.ts:66` - the
  `transcriptEvent` doc claimed it fires "after a transcript was inserted"; it fires on every
  answered stop, with a possibly empty text (only non-empty text is inserted). Comment-only
  commit `54031f69` ("DECAF-895 docs(voice): the transcript event fires even when the text is
  empty"); plugin typecheck and lint re-run green after it.

## Task coverage ("Tests" section of the task: the test that proves each point)

| Claim | Proved by | Would it fail if false? |
|:--|:--|:--|
| settings refused and saved across a restart | `voice-settings.test.ts` refusal table + `✓ survive a restart` (fresh service reads the row) | yes — restart test compares the full row after `resetVoiceServices()` |
| key absent from every answer and from files in clear | `✓ move a raw key to the secret store…` (row + answers assert `not.toContain`), `voice-service.test.ts` asserts `status` JSON has no `credential\|apiKey\|spoken` | yes — the assertions grep the serialized row/answers |
| two starts at once | `✓ refuses a second start while one recording holds the seat` | yes — rejects with 409 asserted |
| end by the limit and late stop | `✓ ends by the limit, hands the text to the late stop once` (fake timers) | yes — pending text and second-stop 409 asserted |
| cancel while starting | `✓ cancels while the recording is still preparing` and `✓ cancels while the microphone is opening` (gated fake) | yes — `log.started`/`log.cancelled` asserted |
| plugin off and server stop | `✓ the plugin going off ends the recording…` (dispose cancels + refuses start) | yes — engine log asserted |
| a caller that is not the machine | `voice-loopback.test.ts` (13 cases) + controller `assertLocal` (no route-level test boots Nest; the decision function is fully covered) | decision: yes; route wiring: indirectly |
| for-os absent | `✓ reports the absent package…` (loader → null) | yes — availability/detail asserted |
| states of the button / disabled when slot empty | mic-button spec (12) + chat host spec `C33` (not rerun here — Angular build blocked by other tracks) | designed to |
| short press / long press / Escape | `✓ a quick release keeps the recording…`, `✓ a key held down records until it is let go`, `✓ escape cancels` | yes |
| only one file imports for-os | `voice-plugin-structure.test.ts` — verified passing | yes — the file list is asserted exactly |

Four cases nobody named, tried with the fake engine (scratch tests at the head, deleted after
the run — the two that failed are findings 2 and 3): (a) transcript failure during a stop →
cleanup skipped (refusing finding 3); (b) cancel during the limit transcription → text still
delivered (refusing finding 2); (c) `stop()` for a session the engine does not hold → answers
"" instead of leaking an internal error (behaviour read at `for-os.ts:211-217`, harmless: the
service never does it); (d) settings change while a recording is live → the recording keeps
its engine, the next start rebuilds (covered by `✓ rebuilds the engine when the settings
change`, verified passing).

## Tokens

Not available — this harness exposes no token counts for the run.

CHANGES REQUESTED

STATUS: DONE
