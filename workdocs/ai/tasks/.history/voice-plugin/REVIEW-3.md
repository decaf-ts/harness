# REVIEW-3 — voice plugin, the second fix round (who owns a recording)

Third and last review of the orchestrated delivery: only fix round 2. Branch `spec/usage-and-claude-cli`,
worktree `usage-and-claude-cli`. The task page is ai-memory `prompts/voice-plugin-review-3.md`
(page_id `01a2a2d7-58f4-7cb2-be8e-6aaf23ea567e`, `truncated: false`, `total_chars: 1758`, read
whole before this run). Read whole before reviewing: `REVIEW-2.md`, `REPORT.md` (its "Fix round
2" section), `REVIEW.md` (the first review, for findings 1-5), root `AGENTS.md`,
`plugins/voice/AGENTS.md`; skills loaded whole: `code-reviewer` (+ `rules/universal.md`,
`languages/typescript.md`).

Reviewed commit set: exactly one `(voice)` commit after `0c7e7a71` — `ff037bf1` "DECAF-895
fix(voice): a recording is owned by the component that started it" (`git log --grep="(voice)"
0c7e7a71..HEAD`), read whole (`git show`). It is the only commit touching `plugins/voice` in
the range (`git log 0c7e7a71..HEAD -- plugins/voice`). The wider `git diff 0c7e7a71..ff037bf1`
carries other tracks' commits (usage, claude-cli, docs, spec texts) — outside this round's
scope and not reviewed here, as in REVIEW-2. Nothing of the other agents' files was restored,
reset, stashed, cleaned or committed; this file itself is not committed.

No AI attribution line in `ff037bf1` (`git log -1 --format=%B`: zero hits for
`Co-Authored-By` / `Generated with` / `claude`).

## Gates rerun (real output of this run)

| Gate | Result here |
|:--|:--|
| `npm --prefix plugins/voice run test:unit` (head) | `Tests: 72 passed, 72 total` (4 suites) — verified |
| `npx jest --testPathPatterns="(voice-plugin-structure\|structure/plugin-list)"` (root config) | `Tests: 6 passed, 6 total` — verified |
| Angular specs at head, one call: `npm run test:frontend -- <absolute spec paths>` (mic button, voice plugin, workspaces plugin, chat host) | `Test Files 4 passed (4)`, `Tests 77 passed (77)` = mic button 26 + voice plugin 2 + workspaces plugin 3 + chat host 46 — **verified** (absolute include paths, as REVIEW-2 established; relative/glob patterns from `src/frontend` match nothing) |
| Plugin `npm run typecheck` / `npm run lint` | exit 0 both (`tsc -p tsconfig.json --noEmit` silent, `eslint .` silent) — verified |
| Fail-first runs (below) | every half of the fix's regression tests fail with the fix's source reverted, the tests kept — verified per half |
| Sensitive-data scan of the `ff037bf1` diff | no credential, token, key, connection string, infrastructure detail or PII; the only id-like strings are synthetic test fixtures (`rec-other-tab`, `rec-another-tab`, `voice-stale`) and a runtime `randomUUID()`. No `workdocs/ai/project/secret-allowlist.md` exists; none needed. |
| Quality Gate scripts | `pr_analyzer --base ff037bf1~1 --head ff037bf1` (10 files, +342/−47, only the two commit-format nits below); `code_quality_checker plugins/voice` (57 files, average 94.6, grade A, 2 SOLID violations — structural heuristics); `review_report_generator` verdict **APPROVE, 95/100**. Supporting evidence only; a passing score never hides a finding. |
| Old `stop()` callers | the controller is the only production caller (`plugins/voice/src/backend/http/VoiceController.ts:88`, `stop(body?.id, this.context)`); the changed first-parameter signature breaks no positional-context caller (grep over `src/` and `tests/`) |

Analyzer nit, not a finding: it flags "does not follow conventional commit format" on a
subject that is `DECAF-895 fix(voice): …` — the ticket prefix trips the heuristic.

## Fail-first proof (refusing finding 1 of REVIEW-2.md is closed)

Method: a detached scratch worktree at `ff037bf1` under the job temp dir (created and removed
in this run; the delivery tree was never touched; `node_modules` symlinked from the delivery
tree), the fix's **source** reverted to `0c7e7a71` while the fix's **tests** stayed, then the
affected suite run. Each row quotes the real output.

| Half | Reverted to `0c7e7a71` | Run | Output |
|:--|:--|:--|:--|
| Client | only `mic-button.component.ts` (tests kept) | mic spec via `npm run test:frontend -- …/mic-button.component.spec.ts` | `Tests 3 failed \| 23 passed (26)` — `two tabs: only the one that started delivers the cap text, once, with no error in the other`, `a refused start claims nothing, and a pending text of another tab waits for a press` and `a recording of another tab shows busy, sends nothing, and ends without an error here` fail first |
| Server | only `VoiceService.ts` (`VoiceSettings.ts` kept, so the kept tests still compile) | `npm --prefix plugins/voice run test:unit -- --testPathPatterns voice-service` | `Tests: 3 failed, 69 passed, 72 total` — `start answers the id of the recording, and stop consumes only its holder`, `a stop without an id keeps working as today`, `the id of the pending text survives the cap and is cleared when consumed` fail first |

With the fix restored, all gates are green (72 + 6 + 77). Refusing finding 1 of REVIEW-2.md is
**closed with run proof**: without the fix both tabs ask for the delivery and the non-owner
sees a recording it cannot own; with the fix only the holder asks, a stale id refuses, and the
old no-id behaviour is preserved (`VoiceService.ts:229-253`, `mic-button.component.ts:239-252,
283-301`).

## Breakage hunt, item by item (focus list of this round)

| Hunted | Verdict |
|:--|:--|
| The poll of the other tab answers before the one that started | `two tabs: when the other tab polls first, the text still lands in the one that started` passes at the head. Note a: it also passes without the fix — it cannot tell which tab inserted; the discriminating proof is its sibling (`only the one that started delivers…`), which fails first (table above). Server side: only the holder's id passes the stop check (`voice-service.test.ts:328,349`). |
| The start answers late, after its recording was already cancelled | Nothing is claimed: `ownership` is set only from a successful start answer (`mic-button.component.ts:245-246`), a refused start claims nothing (test, fails first), and the server rolls the id back on a failed start (`VoiceService.ts:206`). A cancel during preparing is the round-1 fix (`cancelRequested` at `VoiceService.ts:190-194`), its tests still green. |
| A press in the other tab while the first one is recording | `a recording of another tab shows busy, sends nothing, and ends without an error here` (passes at the head): busy tooltip, `aria-disabled`, no stop, no cancel, no key handling, and the cap end raises no error there. Escape yields too (`mic-button.component.ts:347`). |
| A press in the other tab while transcribing | No branch acts: `handleToggle` handles only `idle` and `recording && mine()` (`mic-button.component.ts:226-232`); the computed `disabled` is true for `transcribing`, so the chat button swallows the click. |
| A press in the other tab with a text pending | `a refused start claims nothing, and a pending text of another tab waits for a press`: no auto-delivery (ownership null, id not its own), and the first press takes it (`deliverPending` sends no id → the preserved old-behaviour path, `VoiceService.ts:241-248`). |
| A reload in the middle of a recording | A fresh component has `ownership === null`: the live recording shows busy, nothing is sent from here; the recording runs to its cap and the pending text (which keeps its id) waits for the first press — see note c. |
| A stop with an old id | Server tests: a stale id refuses for a live recording (`voice-service.test.ts:328`) and for a pending text (`:349`), consuming nothing; the right id consumes once (`:330,351`); a stop without an id keeps the old behaviour (`:334`). |
| A restart of the server with a tab open | `dispose()` cancels and clears the id (`VoiceService.ts:311-317`); the open tab's poll sees the fresh service (idle, engine unavailable) and clears the local ownership when `recordingId` is null (`mic-button.component.ts:286`); no stop is sent (nothing pending) and no error is shown. The server-side `✓ the plugin going off ends the recording…` test is still green. |

## Findings 1-5 of REVIEW.md still closed

No commit after the round-1 fixes touched their code except `ff037bf1`, and every round-1
regression test is present and green in this run's 72/77: `delivers the text by itself…`,
`a press while a text is pending…`, `a cancel during the transcription of the limit delivers
no text`, `cleans the artifacts up even when the transcription fails`, `a key released while
it is preparing cancels the pending start`, `escape leaves the key to an open dialog…`, the
settings F1-F24 refusal rows, `dispose removes the settings listener…`. The mic spec still
holds 26 tests; the service suite 20.

## Notes (non-refusing)

- a) `REPORT.md` §"Fix round 2" overclaims fail-first for one mic test: `two tabs: when the
  other tab polls first, the text still lands in the one that started` passes **without** the
  fix too (my scratch run: the other tab delivers the single delivery and the test asserts a
  count, not the delivering tab). The round's regressions are still covered — the three tests
  that genuinely fail first are proven in the table above. Same pattern REVIEW-2 note a.
- b) A limit end that fails to transcribe leaves a stale non-null `recordingId` behind:
  `finishByLimit()` (`VoiceService.ts:418-436`) clears neither the id nor anything else on its
  error path, so the status view reports an id while `phase` is `idle` and `hasPendingText` is
  false — the state the `VoiceStatusView.recordingId` doc says carries `null`. Client impact:
  none found (a press starts fresh; a stop without an id answers `Nothing is recording` as
  before; the next successful start, cancel or null poll realigns the client). Cosmetic
  contract drift on an error path; a one-line `this.recordingId = null` next to the existing
  `engineDetail` assignment would close it.
- c) Reload trade-off worth the owner's word: while a recording of the closed tab runs, the
  reloaded tab shows `voice.mic.busy` and **cannot stop it** — the recording runs to the cap
  (bounded by `maxRecordingSeconds`) and the text is then delivered on the first press. Before
  this fix a reloaded tab could stop the recording; allowing that is exactly the two-tab race
  the fix closes, so the trade-off is deliberate and bounded, but it changes what a user can
  do after a reload.
- d) A non-owner pressing the shortcut while another tab records still has the key's default
  prevented (`mic-button.component.ts:354` runs before the phase guards). Pre-existing
  global-shortcut design, unchanged by this commit; for an F1-F24 shortcut the default is
  normally nothing, and a letter shortcut is REVIEW-2 note b's accepted narrowing.

## DOC FIXED

None. Every doc comment the commit touched matches the new behaviour (`VoiceController.stop`
`@summary`/`@param body`, `VoiceService.stop` `@param id`/`@throws`, the `VoiceStatusView.recordingId`
field comment, the component class summary, `ownership`/`starting`/`mine()`, the `disabled`
and tooltip comments, `VoiceTransport.stop`/`VoiceClient.stop`, the fake transport, the new
`voice.mic.busy` key in en and pt).

## Tokens

Not available — this harness exposes no token counts for the run.

APPROVED

STATUS: DONE
