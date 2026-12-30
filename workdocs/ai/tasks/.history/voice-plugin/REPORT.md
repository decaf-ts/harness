# REPORT — voice plugin, first version over `@decaf-ts/for-os`

Branch `spec/usage-and-claude-cli`, worktree `usage-and-claude-cli`, per the owner's correction
in the task page (the page's first "Where" named a folder/branch that do not exist). Baseline:
the repository head before the first voice commit (`fdf28b2d docs(providers)`), with the
`usage-accounts` and `claude-cli-provider` tracks working in the same tree.

## What was built

`@decaf-ts/harness-voice` (`plugins/voice`, id `voice`, default **off**), committed in four
slices (`git log --grep="(voice)"` lists them): the server (settings model + routes + service +
for-os engine + tests), the microphone seat (`chat-region.composer.microphone`) in the chat
host and the workspaces plugin, the mic button component with its seat registration and
wiring, and the docs.

### Server (`plugins/voice/src/backend`)

- `services/VoiceSettingsService.ts` (`harness-voice-settings`): the `VoiceSettings`
  singleton row (`harness_voice_settings`, id `voice`), validation of every field, and the
  credential rule — a raw key is stored in the encrypted secret store
  (`ctx.secrets`, name `HARNESS_VOICE_API_KEY`) and the row keeps only
  `${credential:HARNESS_VOICE_API_KEY}`; clearing deletes the secret; a reference passes
  through. Listeners notify the dictation service of every persisted update.
- `services/VoiceService.ts` (`harness-voice`): the recording state machine. The seat of the
  one recording is reserved synchronously before the first await, so two calls at once never
  make two recordings; `preparing` covers the first-use model download; a recording ends at
  the settings cap (2..29 s) and hands its text to the stop that comes later, once
  (`hasPendingText`); cancel works while starting (flag checked on every await of the start
  flow) and discards a pending text; `dispose()` (plugin off, server stop) cancels a live
  recording and releases the engine. Never logs the transcript, the audio or the key.
- `engines/contract.ts`: the harness `VoiceEngine` (`id`, `available()`, `prepare()`,
  `start()`, `stop()` answering the text, `cancel()`, `dispose()`); `engines/index.ts` is the
  one-line list; `engines/for-os.ts` is the only file importing `@decaf-ts/for-os`, always by
  dynamic import, with the module loader injectable for tests. The for-os `Config` is built in
  code (no `VOICE_*` variables, no `voice.config.json`, capture environment scrubbed to PATH +
  audio/locale basics); the hotkey service, clipboard paste and tool routing of for-os are
  never started.
- `http/VoiceController.ts`: `GET /voice/status`, `POST /voice/start`, `POST /voice/stop`
  (`{ text }`), `POST /voice/cancel`, `GET`/`PUT /voice/settings`; start/stop/cancel enforce
  `loopback.ts` (copied rule of `plugins/open-with`, machine-only by peer socket address).
- `bundle.ts`: model + controller + service, every registration through `ctx.effect`, the
  secret store handed to the settings service.

### UI

- `src/ui/harness/workspaces/composer-mic.registry.ts` + the chat host
  (`harness-workspace-chat`): the composer end row draws the entry of the new
  `chat-region.composer.microphone` slot while its plugin is active, and the always-disabled
  `ngx-decaf-chat-mic-button` otherwise. The seat-inputs helper is shared with the branch
  seat. Slot declared in `plugins/workspaces/src/ui/slots.ts`.
- `src/ui/agent/components/chat-mic-button`: new optional raw `label` input (accessible name +
  tooltip override); empty keeps today's translated disabled text.
- `plugins/voice/src/ui/`: `VoicePlugin` (settings section `voice.settings`, texts en/pt,
  `settings.off.about.voice`), `VoiceMicPanel` on the microphone seat,
  `transport/voice.client.ts` (`VoiceClient` + the `VOICE_TRANSPORT` injection token) and
  `components/mic-button/DcfHarnessVoiceMicButtonComponent` — polls the status once a second,
  starts on click or on the configured key, stops on the next click/press or on the release of
  a key held past 500 ms, cancels on Escape, inserts the transcript at the caret through
  `DcfHarnessComposerInsertService`, never sends the message. The tooltip is the accessible
  name: phase, or failure reason. The key listener is a capture listener owned by the
  component, so it dies with it; events from the button itself are left to its click.

### Wiring

`package.json` (`build:plugins` += `plugins/voice`), the workspace symlink made by hand
(`node_modules/@decaf-ts/harness-voice -> ../../plugins/voice`), `src/frontend/tsconfig.json`
+ `tsconfig.spec.json` + `src/app/plugins/tsconfig.browser-app.json` paths and includes,
`src/frontend/src/tailwind.css` `@source`, `npm run plugin-list` (generated
`plugins.generated.ts`), `tests/unit/structure/plugin-list.test.ts` package list, the slot
table of the `harness-plugin` skill, `PARITY.md` §4 row, root `AGENTS.md` module map, plugin
`README.md` + `AGENTS.md`.

## Gates — real output

| Gate | Result |
|:--|:--|
| Plugin unit tests (`jest`, `plugins/voice/tests/unit`) | `Tests: 59 passed, 59 total` (settings 24, service 13, for-os engine 9, loopback 13) |
| Structure tests (`tests/unit/structure`) | `voice-plugin-structure` `✓` (one for-os import; not in `DEFAULT_ENABLED_PLUGINS`); `plugin-list` `Tests: 5 passed` |
| Chat host spec | `Tests 46 passed (46)` (incl. the new mic-seat test: entry replaces the button while the plugin is on, the disabled button stays otherwise) |
| Mic button spec (`plugins/voice/src/ui/components/mic-button`) | `Tests 12 passed (12)` (states, disabled reasons, failure tooltip, shortcut start/second press, repeat ignored, hold, quick release, Escape, own-key guard) |
| Voice plugin spec (seat contract, saveSettings coercion) | `Tests 2 passed (2)` |
| Workspaces plugin spec (slots change) | `Tests 3 passed (3)` |
| `npx tsc -p tsconfig.json --noEmit` | `TypeScript: No errors found` |
| `npx tsc -p tsconfig.app.json --noEmit` (frontend) | exit 0 |
| `npx tsc -p tsconfig.spec.json --noEmit` | exit 0 |
| `npm --prefix plugins/voice run build` | clean (`tsc`) |
| `npm --prefix plugins/voice run lint` | clean |
| `npm run lint` | 0 problems in the files of this task; the run reports 7843 pre-existing errors from `angular-lib/fesm2022/*` build bundles (`ngDevMode` no-undef etc.) — baseline noise outside this task |

Full suite not run (page: no full suite). No browser validation (page: the owner does it).

## Decisions (flagged for review)

- `DECISION FLAGGED FOR REVIEW: cancel with nothing recording is a no-op vs a clear error like stop — the page requires the error only for stop; cancel is idempotent so the Escape key is always safe.`
- `DECISION FLAGGED FOR REVIEW: the shortcut setting is one KeyboardEvent.code name (F1-F24, KeyA, Digit1, Space, Enter, Tab; no modifier combos) vs a full binding parser — the page says only "default F8"; the shortcuts runtime of src/frontend is not reachable from a plugin, so the component owns the listener and needs only one code.`
- `DECISION FLAGGED FOR REVIEW: GET /voice/settings answers the credential as the ${credential:NAME} reference (never key material) vs omitting the field — the form must round-trip a save that did not touch the key; the providers plugin answers its credentialRef the same way.`
- `DECISION FLAGGED FOR REVIEW: the engine is rebuilt on every persisted settings change (epoch listener) vs rebuilding only when engine fields changed — a key rotated under the same ${credential:NAME} reference would otherwise stay stale in the engine config; after the first download the for-os prepare is a local presence check, so the rebuild is cheap.`
- Not decisions, page-settled: the remote-only fields are always visible, labelled "(remote only)" (the form engine has no value-conditional visibility); the loopback rule is copied from open-with instead of a cross-plugin import (a plugin does not import another plugin's backend).

## What the owner must do to try it

1. Build once: `npm run build:plugins` (voice is in the list). The workspace symlink already
   exists in this worktree: `node_modules/@decaf-ts/harness-voice -> ../../plugins/voice`
   (recreate with `ln -sfn ../../plugins/voice node_modules/@decaf-ts/harness-voice`).
2. Enable the plugin (it is default off): `PLUGINS__ENABLED__0=@decaf-ts/harness-voice`, or
   `POST /plugins/voice/enable`, or the `harness_plugins` tool.
3. Settings → Voice (`Enabled` is the switch of the plugin, on since step 2): `Backend` `Local model` for dictation on this machine
   (first use downloads ~17 MB; the button shows "Preparing…"), or `Remote endpoint` with the
   endpoint/model/key; pick the language (`auto` first; the local model does not list
   Portuguese — for Portuguese use a remote backend); the key is stored encrypted, never
   returned.
4. What to look at: the mic button at the right end of the composer replaces the disabled one
   while the plugin is on; click it (or press `F8`) → it records (red icon); again → the text
   appears at the caret, nothing is sent; hold the key for push-to-talk; Escape cancels; the
   tooltip names the phase and any failure ("ffmpeg is missing" means install the for-os
   capture dependency); with the plugin off the disabled button is back.

## What waits for the next spec

- SKT Voice fields with no effect today: `polish` (mode, prompts, provider/model), `narrator`,
  `noteRecord`, `acceleration` (Vulkan/CUDA), `silenceTimeoutSeconds`, `noiseGate`,
  `modelSources`, `userAddedFolder`, `wakePhrase`, the microphone picker with device labels
  (the `device` field is free text for now), `voxtype`/`superwhisper` backends, the engine and
  model catalogue (Whisper/Parakeet as more files in `VOICE_ENGINE_FACTORIES`).
- `sessionId` input of the mic button is accepted for the seat contract and unused today.

## For other tracks

Shared files touched, one line each, committed alone (`git show` verified only voice lines):
`package.json` (`build:plugins`), `AGENTS.md` (module map), `PARITY.md` (§4 row),
`workdocs/ai/skills/harness-plugin/SKILL.md` (slot table), `tests/unit/structure/plugin-list.test.ts`
(package list), `src/frontend/src/tailwind.css` (`@source`), the three frontend tsconfigs
(paths/includes), `plugins.generated.ts` (generated). The files of the `usage-accounts` and
`claude-cli-provider` tracks were never touched. `plugin-settings.registry.spec.ts` and
`src/frontend/src/environments/environment.ts` were left as the other tracks hold them.

## Fix round 1

Review `REVIEW.md` of this folder; the round follows the review: each finding got its failing
test first, then the fix, one commit per finding. No commit message of this round carries an
AI attribution line (finding 6). The old commits keep theirs; rewriting them is the
orchestrator's job, not this round's.

| Finding | Line (REPORT of the round) |
|:--|:--|
| 1 — limit text delivered without a press | Commit `fix(voice): the text of a recording ended by the limit is delivered without a press`: the component that drew the recording (`drewRecording`) asks for the stop itself when the status says `hasPendingText`, once; a click or a press in that state delivers instead of starting; a component that drew no recording (a page reload) leaves the text for the first press. Tests: mic spec `delivers the text by itself…`, `a press while a text is pending…`, `a key press while a text is pending…` (all fail-first) |
| 2 — cancel during the transcription delivers no text | Commit `fix(voice): a cancel during the transcription delivers no text`: `transcriptionCancelled` set by `cancel()` while a stop or a limit end is transcribing — the stop answers empty, the limit end stores nothing. Tests: `a cancel during the transcription of the limit delivers no text`, `a cancel during a stop delivers no text` (fail-first, gated fake engine) |
| 3 — cleanup on a failed transcription + reason in the tooltip | Commit `fix(voice): the recording artifacts go on a failed transcription, and the reason is shown`: the engine `end()` runs `cleanup` in a `finally` (no temporary audio survives a failed transcript); `finishByLimit()` failures set `engineDetail`, so the status detail (and the tooltip) name the reason. Tests: `cleans the artifacts up even when the transcription fails` (engine), `a limit end that fails to transcribe names the reason in the status detail` (service), both fail-first |
| 4 — release/blur during preparing cancels | Commit `fix(voice): a hold released while the start prepares is cancelled, and the window takes the key`: a keyup or a window `blur` past the hold threshold (500 ms) while `preparing` asks for the cancel — no recording opens with no key held; a short tap still records; the blur only clears the hold of a live recording. Tests: `a key released while it is preparing cancels…`, `a short tap during preparing still records`, `losing the window while it is preparing cancels…`, `losing the window clears the key held` (fail-first; correction after REVIEW-2 note a): `a short tap during preparing still records` also pins non-regression and passes without the fix too — it is not a fail-first proof) |
| 5 — Escape yields, F1-F24 only, modifiers ignored | Commit `fix(voice): Escape yields to the surfaces that own it, and the shortcut key is F1-F24`: Escape cancels only with no dialog/menu/listbox/popup in the document and only when there is something to cancel (never a `preventDefault` it did not earn); ctrl/alt/shift/meta never match the shortcut; the server accepts only `F1`-`F24` now (`shortcut accepts only F1 to F24 for now…`) and the settings help says it in en and pt (`voice.settings.shortcutHelp`). Tests: mic spec `escape leaves the key to an open dialog…`, `escape does nothing while idle…`, `a key down with ctrl, alt, shift or meta…`; settings tests `refuse {"shortcut":"KeyA"/"Digit1"/"Space"/"F25"}…`, `the shortcut accepts only F1 to F24…` (fail-first; correction after REVIEW-2 note a): `escape does nothing while idle and lets the event go on` also pins non-regression and passes without the fix too — it is not a fail-first proof) |
| 6 — no AI attribution in new commits | Applied: every commit of this round has none; the five old commits keep theirs (not rewritten here) |
| Notes — `attach()` listener leak | Commit `fix(voice): the settings listener does not leak across turn-on cycles…`: `dispose()` removes the listener of `attach()`; test `dispose removes the settings listener, so no turn-on cycle leaks one` (fail-first) |
| Notes — `void voice.attach(...)` | Same commit: the bundle catches the attach promise and logs it (no unhandled rejection) |
| Notes — capture backend `auto` | Not changed: for-os does not resolve `auto` outside `parseConfig` (the `Config.backend` type has no `auto`), and `parseConfig`'s own `auto` resolves exactly to what the engine builds in code (darwin `avfoundation`, win32 `dshow`, else `pulse`). No behavioural difference; no change to make |

Gates of the round (real output):

| Gate | Result |
|:--|:--|
| Plugin unit tests | `Tests: 69 passed, 69 total` (settings 29, service 17, for-os engine 10, loopback 13) |
| Structure tests (`voice-plugin-structure`, `plugin-list`) | `Tests: 6 passed, 6 total` |
| Mic button spec | `Tests 22 passed (22)` |
| Chat host spec | `Tests 46 passed (46)` |
| Voice plugin spec + workspaces spec | `Test Files 3 passed (3)` / `Tests 27 passed (27)` |
| `npx tsc -p tsconfig.json --noEmit` | `TypeScript: No errors found` |
| `npx tsc -p tsconfig.app.json --noEmit` / `tsconfig.spec.json` | exit 0 both |
| `npm --prefix plugins/voice run build` | clean |
| `npm --prefix plugins/voice run lint` | clean |
| `npm run lint` (root) | no problem in any file of this task (the pre-existing `angular-lib/fesm2022` baseline is unchanged) |

The Angular build of the other tracks did not block this round: every spec run passed whole
(no `CliLayoutModel`/`models.component` failure at the time of this run).

## Fix round 2

REVIEW-2 of this folder closed findings 1-5 and refuses one: the ownership of a recording.
Same method — the failing tests first, then the fix; one commit; no AI attribution line.

Commit `fix(voice): a recording is owned by the component that started it`:

- Server: `POST /voice/start` answers `recordingId` (a fresh id per recording, part of the
  status view); `GET /voice/status` carries the id of the live recording or of its pending
  cap-end text (`null` when neither); `POST /voice/stop` accepts `{ "id": "..." }` and refuses
  with `VoiceStaleRecordingError` (409, "The recording ... is not the present one") when the
  id is not the present one; a stop without an id keeps the old behaviour (all previous tests
  unchanged). The id is assigned with the synchronous seat reservation, rolls back on a failed
  start, survives the cap with the pending text, and is cleared when the text is consumed,
  discarded, cancelled or disposed.
- Client: the component claims the recording only when its own start answers (`ownership`;
  a refused start claims nothing); it delivers a cap-end text by itself only when the pending
  id is its own; a press while a text is pending takes it with or without ownership (another
  tab's pending text, a reload — as before); a recording of another tab is `busy` in the
  tooltip, disabled (clicks swallowed), and its key and Escape are left alone — no stop, no
  cancel, no error when it ends.
- Tests (fail-first): server — `start answers the id of the recording, and stop consumes only
  its holder`, `a stop without an id keeps working as today`, `the id of the pending text
  survives the cap and is cleared when consumed`; mic spec — `two tabs: only the one that
  started delivers the cap text, once, with no error in the other`, `two tabs: when the other
  tab polls first, the text still lands in the one that started`, `a refused start claims
  nothing, and a pending text of another tab waits for a press`, `a recording of another tab
  shows busy, sends nothing, and ends without an error here`. The two-tab tests mount two
  components on the shared fake server; the second also orders the other tab's poll first.
  Correction after REVIEW-3 note a): `two tabs: when the other tab polls first, the text still
  lands in the one that started` passes without the fix too, as it counts the deliveries and not
  the tab that got them — it pins non-regression and is not a fail-first proof. The other three
  tests of the mic spec are.
- Closed later, REVIEW-3 note b): a recording ended by the limit that fails to transcribe, or whose
  transcription is cancelled, clears `recordingId`. Tests: `a limit end that fails to transcribe
  leaves no recording id behind` and `a cancel during the transcription of the limit delivers no
  text` (both fail first).
- Notes b) to e) of REVIEW-2 stay as they are; note a) is corrected in the Fix round 1 rows
  above. The spec texts (AGENTS.md, PARITY.md, README.md, workdocs) belong to another agent:
  untouched, except this REPORT.

Gates of the round (real output):

| Gate | Result |
|:--|:--|
| Plugin unit tests | `Tests: 72 passed, 72 total` (settings 29, service 20, for-os engine 10, loopback 13) |
| Structure tests (`voice-plugin-structure`, `plugin-list`) | `Tests: 6 passed, 6 total` |
| Angular specs, one call (mic button, voice plugin, workspaces, chat host) | `Test Files 4 passed (4)` / `Tests 77 passed (77)` (mic button 26, voice plugin 2, workspaces 3, chat host 46) |
| `npx tsc -p tsconfig.json --noEmit` | `TypeScript: No errors found` |
| `npx tsc -p tsconfig.app.json --noEmit` / `tsconfig.spec.json` | exit 0 both |
| `npm --prefix plugins/voice run build` | clean |
| `npm --prefix plugins/voice run lint` | clean |
| `npm run lint` (root) | no problem in any file of this task |

## Tokens

Not available — this harness exposes no token counts for the run.

STATUS: DONE
