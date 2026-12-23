# REVIEW-2 — voice plugin, the first fix round

Second review of the orchestrated delivery: only the fix round. Branch `spec/usage-and-claude-cli`,
worktree `usage-and-claude-cli`. The task page is ai-memory `prompts/voice-plugin-review-2.md`
(page_id `01a2a2ba-7850-7ab2-b7fb-22a3688b3c7a`, `truncated: false`, `total_chars: 2110`); the
first task page is `prompts/voice-plugin-first.md`. Read whole before reviewing: the task page,
`REVIEW.md` (the first review), `REPORT.md` with its "Fix round 1" section, root `AGENTS.md`,
`plugins/voice/AGENTS.md`; skills loaded whole: `code-reviewer` (+ `rules/universal.md`,
`languages/typescript.md`), `harness-ui-components`, `decaf-angular-testing`.

Reviewed commit set: the seven `(voice)` commits after `54031f69` (`git log --grep="(voice)"
54031f69..HEAD`): `2c1b0c49`, `275f0034`, `05146b22`, `07ef105a`, `c69b322f`, `1ad69e2a`,
`eb066838` (a docs-only report commit). Nothing under `plugins/voice` changed after `eb066838`
(`git diff eb066838..HEAD -- plugins/voice` is empty); the commits after it on the branch belong
to the other tracks. Each fix commit was read whole (`git show`).

## Gates rerun (real output of this run)

| Gate | Result here |
|:--|:--|
| `npm --prefix plugins/voice run test:unit` (head) | `Tests: 69 passed, 69 total` (4 suites) — verified |
| `npx jest --testPathPatterns="(voice-plugin-structure\|structure/plugin-list)"` (root config) | `Tests: 6 passed, 6 total` — verified |
| Angular specs at head, one call: `npm run test:frontend -- <absolute spec paths>` (mic button, voice plugin, chat host, workspaces plugin) | `Test Files 4 passed (4)`, `Tests 73 passed (73)` = mic button 22 + voice plugin 2 + chat host 46 + workspaces plugin 3 — **verified**; the runner accepted absolute include paths (relative and `**/` glob patterns from `src/frontend` find nothing: the builder globs with `cwd: src/frontend`, so `../../plugins/...` patterns match nothing). The first review's blocker (the other tracks' broken test build) is gone in the current tree. |
| Fail-first runs (below) | every fix's regression tests fail with the fix's source reverted, the tests kept — verified per fix |
| Plugin `npm run typecheck` / `npm run lint` after the doc commit | exit 0 both — verified |
| Sensitive-data scan of the seven-commit diff | no credential shape found; the only key-like strings remain the synthetic test fixtures (`sk-…`) of the first delivery, outside this round. No `workdocs/ai/project/secret-allowlist.md` exists; none needed. |
| Finding 6 (orchestrator): AI attribution lines | `git log -1 --format=%B` of each of the seven commits: 0 hits for `Co-Authored-By` / `Generated with` / `claude` — closed |
| Quality Gate scripts | `pr_analyzer --base 22f04ded --head eb066838` (15 files, +556/−33, complexity 5 "Complex", 0 risks — the range carries one foreign docs commit, `e51b8ac6`); `code_quality_checker plugins/voice` (58 files, average 95.2, grade A, 1 SOLID violation); `review_report_generator` verdict **APPROVE, 100/100**. Supporting evidence only; a passing score never hides a finding. |

## Fail-first proof, per finding of REVIEW.md

Method: a detached scratch worktree at each fix commit (created under the job temp dir, removed
after the runs; the delivery tree was never touched), the fix's **source** files reverted to the
parent commit while the fix's **tests** stayed, then the affected test file run. Each table row
below quotes the real output.

| Finding of REVIEW.md | Fix commit | Run with the fix's source reverted | Output |
|:--|:--|:--|:--|
| 1 — limit text unreachable | `2c1b0c49` | mic spec, only `mic-button.component.ts` reverted | `Tests 3 failed \| 12 passed (15)` — the three new tests fail first |
| 2 — cancel during the transcription delivers | `275f0034` | `voice-service.test.ts`, whole `plugins/voice/src` reverted | `Tests: 2 failed, 13 passed, 15 total` — both new tests fail first |
| 3 — cleanup on a failed transcription | `05146b22` | engine + service tests, whole `plugins/voice/src` reverted | `Tests: 2 failed, 24 passed, 26 total` — both new tests fail first |
| 4 — release/blur during preparing | `07ef105a` | mic spec, only `mic-button.component.ts` reverted | `Tests 3 failed \| 16 passed (19)` — three of the four new tests fail first; `a short tap during preparing still records` passes first too (note a) |
| 5 — Escape yields, F1-F24 only | `c69b322f` | mic spec (component + service + model + i18n reverted) and settings jest (`plugins/voice/src` reverted; tests live outside `src/`) | mic: `Tests 2 failed \| 20 passed (22)` — `escape leaves the key to an open dialog…` and `a key down with ctrl, alt, shift or meta…` fail first, `escape does nothing while idle…` passes first too (note a); settings: the refusal rows `{"shortcut":"KeyA"}`, `{"shortcut":"Digit1"}`, `{"shortcut":"Space"}` fail first (they were accepted before) |
| Notes — listener leak + `void attach` | `1ad69e2a` | `voice-service.test.ts`, whole `plugins/voice/src` reverted | `Tests: 1 failed, 16 passed, 17 total` — `dispose removes the settings listener…` fails first |

Findings 1-5 and the two claimed notes are **closed with run proof**, the delivery passes at the
head (`69` backend + `73` Angular + `6` structure, all green).

## Refusing findings

### 1. MAJOR — the automatic delivery of a limit-end text is not owned: two tabs both ask, the text lands in a nondeterministic conversation, and the loser shows a spurious failure

- Where: `plugins/voice/src/ui/components/mic-button/mic-button.component.ts:253` — **every**
  component instance that a poll ever saw in `recording`/`preparing` sets `drewRecording`; and
  `:215` — `start()` sets it **before** the transport answers, so even a refused start claims
  the seat; `:256-258` — each of those instances sends `POST /voice/stop` by itself when its
  poll answers `idle` + `hasPendingText`. The flag and the guard are per-instance; nothing ties
  a pending text to the client that started its recording (the server status view has no
  ownership token).
- Proof runs at the head:
  1. Client half (scratch spec, deleted after the run): `npm run test:frontend -- …/scratch-review-two-tabs.spec.ts` — two mounted components whose polls both saw the live recording and then both saw the cap end with the text still pending printed `OUT stops=2 inserts=2`: both tabs ask for the delivery.
  2. Server half (existing suite at the head): `✓ ends by the limit, hands the text to the late stop once, and refuses a second one` — the first `stop()` answers the text, the second gets 409 (`VoiceService.stop`, `plugins/voice/src/backend/services/VoiceService.ts:222-226`, "Nothing is recording").
- Failure scenario: two browser tabs of the same server, dictation in tab A runs to the cap
  (a plain click stop also races). Both tabs poll once a second; the polls that answer between
  the cap end and the first consumed stop both see `hasPendingText`, so both tabs send `stop`.
  Exactly one text is inserted — in whichever tab's stop the server answers first, possibly the
  conversation it was **not** spoken in — and the other tab shows `voice.mic.error: Nothing is
  recording` without any user action there. The reload case is properly covered (a fresh
  component has `drewRecording === false` and leaves the text for the first press — the spec
  proves it); the two-tab case has no test and no guard.
- Expected by the review focus of this round ("a text inserted twice (two tabs of the browser,
  a reload, a poll that answers late)", "a text inserted in another conversation than the one
  it was spoken in"): the text is not inserted twice — the server consumes the pending text
  once, proven — but the double ask is real, the placement is nondeterministic, and the losing
  tab is told it failed. The goal's "the text goes to the composer at the caret" is betrayed
  whenever another tab observed the recording.
- Remedy direction (for the implementer, not applied by this review): an ownership token — the
  start answer carries a delivery claim, `stop` consumes it only for its holder, or the client
  delivers only what it started and the server keeps the text for a press. Also stop claiming
  ownership on a refused `start()` (`mic-button.component.ts:215`).

## Notes (non-refusing)

- a) `REPORT.md` §"Fix round 1" overclaims fail-first for two guard tests: `a short tap during
  preparing still records` (fix 4) and `escape does nothing while idle and lets the event go
  on` (fix 5) pass **without** their fixes too — by design, they pin non-regression of
  behaviour that already existed. The findings' regressions are still covered: the tests that
  genuinely fail first are proven in the table above.
- b) A settings row saved before the F1-F24 narrowing (e.g. `shortcut: "KeyA"`) keeps working:
  `get()` does not validate and the model carries no validator, so the loaded row and the key
  listener behave as before; only `update()` refuses, with the clear message and the new
  `shortcutHelp` in en and pt. A user who saved `KeyA` must change the key once before any
  other settings save goes through (the form save is refused until then). Deliberate "for now"
  narrowing; no data loss, nothing breaks at load.
- c) A held-key recording survives a window switch: `handleBlur` only clears the hold of a live
  recording (`mic-button.component.ts:347-355`), so the recording continues server-side until
  the cap and its text is then delivered. Bounded by `maxRecordingSeconds` (≤ 29 s); the
  alternative (cancel on blur) was not chosen — deliberate per the commit message, but worth a
  word from the owner.
- d) Cancel during the transcription discards the text: Escape pressed right after a click stop
  (or during the limit transcription) loses what was dictated (`VoiceService.cancel:273-279`).
  This implements the first review's finding 2 ("a cancelled recording never delivers text") —
  accepted semantics; named here because it is the "cancel that loses a text the person wanted"
  shape the round was asked to hunt: the person who cancels in that window actively loses it.
- e) A failed `stop()` leaves its reason in `engineDetail` until the next probe; it is invisible
  while the engine is available, so no stale tooltip can show it. Harmless.

## DOC FIXED

- DOC FIXED: `plugins/voice/src/backend/services/VoiceService.ts:251-254` (`cancel()` JSDoc) and
  the class summary `:26-28` — both still described cancel as working only "while it is still
  starting"; the fix round (`275f0034`) added the transcribing phase (the stop answers empty,
  the limit end stores nothing).
- DOC FIXED: `plugins/voice/src/ui/components/mic-button/mic-button.component.ts:96-100` — the
  `drewRecording` comment claimed "whether this component drew the recording"; the code sets it
  on a started recording **or** on any poll that observes one live (and on a refused start) —
  the comment now says what the code does. (The behaviour itself is refusing finding 1.)
- Committed as `0c7e7a71` `DECAF-895 docs(voice): the cancel doc and the recording-ownership
  comment match the fix round` (comment-only, those two files, no attribution line); plugin
  typecheck and lint re-run green after it.

## Breakage hunt, item by item (focus list of this round)

| Hunted | Verdict |
|:--|:--|
| Text inserted twice (two tabs, reload, late poll) | Not twice: the server consumes the pending text once (proven jest test) and `delivering` guards the per-instance re-entry. The two-tab race is refusing finding 1. Reload: covered — a fresh component leaves the text for the first press (spec, and it passed the fail-first run). Late poll: the same `delivering`/consumed-state guards cover it. |
| Text in another conversation than it was spoken in | Refusing finding 1 (two tabs). Within one tab the insert always goes to the one composer. |
| A short tap that no longer starts | No: `a short tap during preparing still records` passes at the head and passed before the fix too (fail-first run). |
| A cancel that loses a text the person wanted | Cancel-during-transcribing discards (note d); cancel with nothing recording stays a no-op; a pending text is discarded only by an explicit cancel — per the first review's finding 2. |
| Escape inside a dialog | Yields: `escape leaves the key to an open dialog, menu or popup` passes at the head and fails first without the fix; `defaultPrevented` asserted false. |
| Shortcut saved with a key no longer accepted | Note b: the saved row keeps working; only new saves refuse, with the clear message. |

## Tokens

Not available — this harness exposes no token counts for the run.

CHANGES REQUESTED

STATUS: DONE
