# Prompt Studio evaluators verification

**Verdict**: PASS (round 3; minor findings R6, R7 open)
**Proofs**: `proofs.md` at 944863fd9; round 3 re-ran only `ext` and `judge` (13 pass)
**Verifier**: independent sub-agent (author != verifier), with a real-app walk (isolated home, fake OpenAI-compatible provider and external service on 127.0.0.1:3098)

## Checks

Files: `ev` = `prompt-studio-evaluators.test.ts`, `ext` = `prompt-studio-external.test.ts`, `judge` = `prompt-studio-judge.test.ts`, `types` = `evaluator-types.test.ts`, `seam` = `eval-score-output.test.ts`, `evals` = `evals-judge.test.ts`.

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `ev` [C1] | yes |
| C2 | `ev` [C2] | yes |
| C3 | `ev` [C3] | yes |
| C4 | `ev` [C4] | yes |
| C5 | `ev` [C5] | yes |
| C6 | `ev` [C6] | yes |
| C7 | `ev` [C7] | yes |
| C8 | `ev` [C8] | yes |
| C9 | `ev` [C9] | yes |
| C10 | `ev` [C10] | yes |
| C11 | `ev` [C11] | yes |
| C12 | `ev` [C12] | yes |
| C13 | `evaluator-list.component.spec.ts` [C13] | yes |
| C14 | `evaluator-form.component.spec.ts` [C14] | yes - does not notice the unlabelled switches (F4) |
| C15 | `evaluator-list.component.spec.ts` [C15] | yes |
| C16 | `evaluator-form.component.spec.ts` [C16] | yes |
| C17 | `PromptStudioPage.spec.ts` [C17] | yes |
| C18 | `ev` [C18] | yes - round 2: a fast result is required while the slow judge runs |
| C19 | `ev` [C19] | yes |
| C20 | `types` [C20] | yes |
| C21 | `prompt-studio-evaluator-restart.test.ts` [C21] | yes |
| C22 | `completion-card.component.spec.ts` [C22] | yes |
| C23 | `types` [C23] | yes |
| C24 | `types` [C24] | yes |
| C25 | `types` [C25] | yes |
| C26 | `seam` [C26] | yes |
| C27 | `seam` [C27] | yes |
| C28 | `types` [C28] | yes |
| C29 | `types` [C29] | yes |
| C30 | `types` [C30] | yes |
| C31 | `types` [C31] | yes |
| C32 | `types` [C32] | yes |
| C33 | `ev` [C33] | yes |
| C34 | `ext` [C34] | yes |
| C35 | `ext` [C35] | yes |
| C36 | `ext` [C36] | yes |
| C37 | `ext` [C37] | yes |
| C38 | `ext` [C38] | yes |
| C39 | `ext` [C39] | yes |
| C40 | `judge` [C40] | yes |
| C41 | `judge` [C41] | yes |
| C42 | `judge` [C42] | yes |
| C43 | `judge` [C43] | yes |
| C44 | `judge` [C44] | yes - round 2: claim reworded, `quote` asserted without amount |
| C45 | `evals` [C45] | yes |
| C46 | `evals` [C46] | yes |
| C47 | `evals` [C47] | yes |
| C48 | `evals` [C48] | yes |
| C49 | `seam` [C49] | yes |
| C50 | `seam` [C50] | yes |
| C51 | grep proof | yes |
| C52 | file proof | yes |
| C53 | `own-texts.test.ts` | yes |
| C54 | grep proof | yes |
| C55 | structure tests | yes |
| C56 | `ev` [C56] | yes |
| C57 | `ev` [C57] | yes |
| C58 | `ev` [C58] | yes - round 2: `PromptStudioPage.spec.ts` [C58] re-reads the completion on the update |

## Findings

### Round 3 (commits 2e610081c..944863fd9), open, minor

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| R6 minor: after a cancelled browser Back the prompt's "Description / Notes" field shows blank (introduced with the leave guard; same cause as R1) | Walk: notes saved, dirty evaluator form, Back, Keep Editing, Discard, Details tab: placeholder only. Stored notes and the component draft are intact, but text typed into the blank field then saved would replace them | re-bind the page fields too, or stop the library clearing on a cancelled navigation | 3b1edeb5d one place: the workspace provides a Router proxy without `NavigationStart` for its subtree (`services/field-values.ts`, `PROMPT_STUDIO_FIELD_VALUE_ROUTER`), so no Prompt Studio field clears on a cancelled navigation; `field-values.spec.ts` fails without it; walked: notes and search kept after Back/Keep Editing, edit then save stores |
| R7 minor: a cancelled Back drops the previous history entry (Angular `canceledNavigationResolution` default `replace`) | Walk: one Back, Keep Editing, then no back history left in that tab | `withRouterConfig({ canceledNavigationResolution: "computed" })` (not tried) | 7b7df01fc left: the cause is Angular Router's default `canceledNavigationResolution: "replace"`, router behaviour shared by the whole app (configured once in `provideDecafRoutes`), not this branch's guard; per the prompt it is reported and left |

The project selector also shows "Choose a project" after opening a prompt from the list, with no cancelled navigation; not caused by these commits.

### Round 2 (commits e7eb71748..9733dfdce), closed (confirmed in round 3)

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| R1 high: "Keep Editing" after browser Back shows an entirely blank form | Walk, real clicks: edit, type name, Back, Keep Editing. Name, Type, units and values all show placeholders although the draft is intact (Save still stores it). The typed input looks lost and retyping would overwrite it. Seen twice | keep the form rendered, or re-bind the fields after a cancelled navigation | 0dacbc137169eff70079dd858c3aed02c821e575 fields recreated (`fieldCycles`) on `NavigationCancel` and Keep editing; walked in the real app |
| R2 high: closing the discard question with its X still loses the form (F1 not fully fixed) | Walk: edit, type, Escape, X of "Discard changes?": form gone, input lost, Edit does nothing until reload. Same X during a Back question leaves the navigation promise unresolved and the form on screen with the address already changed. `evaluator-form.component.ts`: only `keepEditing`/`confirmDiscard` settle; the discard dialog close does neither | handle the discard dialog close as Keep Editing; test that path | 0dacbc137169eff70079dd858c3aed02c821e575 discard modal `closeEvent` keeps editing and settles the pending navigation as stay; X tested; walked in the real app |
| R3 low: C36 still has no test of a name resolving to a blocked address | `assertEgressUrl("http://localhost:1/x")` throws statically | use a resolver stub or a name that passes the static check | d41f3700429a5d564fc30e30deaa87490bd52e17 stubbed `node:dns` resolver answers `external-check.example` with loopback; zero requests and error |
| R4 minor: parallel judges all pass the budget gate before any cost is recorded | `evaluations.ts` `Promise.all`, `judge-score.ts` check then record: near a limit up to 6 calls go where 1 went. A limit already reached still blocks | run judge checks one after another | d41f3700429a5d564fc30e30deaa87490bd52e17 judge evaluators run one after another; gate stops the second call |
| R5 minor: after a stale `409`, Cancel then Edit reopens old row values until the list reloads | `handleStale` updates only the base, not the list (code read) | emit `changedEvent` there | 0dacbc137169eff70079dd858c3aed02c821e575 Edit reloads the stored row before reopening; stale reopen shows the other tab's values |

### Round 1, as re-checked

Fixed in the real app: F0, F2, F3 (API), F4, F5, F6, F7, F11, F14, dirty Back and reload now ask. F1 fixed for Keep Editing, not for the dialog X (R2). F13 not fixed (R3).

### Round 1

Paths are under `plugins/prompt-studio/src/` unless they start with `src/`.

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| F0 critical: saving in the form rewrites a Length config's units | `POST` `{min:{op:">",value:5,unit:"chars"},max:{op:"<",value:7,unit:"words"}}`, open Edit, change only the name, Save: `GET` shows `max.unit: "chars"`. The form also cannot create AC 16's example. `ui/components/evaluator-form/evaluator-form.component.ts` `buildConfig` writes one `unit` to min, max and exact; `draftFromEvaluator` takes `min ?? max ?? exact` | one unit per bound | f7c882cb3d4321d51c811c82d16747b4014b4aeb per-bound length units in form and draft |
| F1 critical: "Keep Editing" discards the form and disables editing until reload | Walk: Edit, change Name, close with X or Escape (backdrop too), click Keep Editing. Form is gone, typed input lost, and no Edit button opens it again until page reload. Only the footer Cancel path keeps the form. `ui/components/evaluator-form/evaluator-form.component.ts:875-898` (`shown` is a linkedSignal already written false by the dialog and set true in the same turn; `open` stays true, so the list cannot reopen). The spec test only drives Cancel | reopen the dialog after a dialog-driven exit; test X and Escape | f7c882cb3d4321d51c811c82d16747b4014b4aeb Keep editing reopens the form with the typed text; X and Escape tested |
| F2 high: discard and delete dialog titles show raw keys | Walk: titles read `harness.promptStudio.evaluators.discardTitle` and `...deleteTitle`. `evaluator-form.component.html:557,586` pass the key without `translate` | add the `translate` pipe | f7c882cb3d4321d51c811c82d16747b4014b4aeb dialog titles translated |
| F3 high: a stale tab silently overwrites another tab | Walk by API: two `PATCH` with `baseVersion: 1` on a never executed evaluator: both `200`, second wins config and description (head updated in place, number stays 1). Name, description and enabled never move the number even when executed. `backend/services/evaluators.ts` `patchEvaluator` (baseVersion compares `head.number`), `PromptStudioService.ts:863`. The form spec passes against a fake transport that bumps the version, which the server does not | compare `updatedAt` (or a revision) instead of the config version number | f7c882cb3d4321d51c811c82d16747b4014b4aeb stale baseUpdatedAt answers 409 and keeps the typed text |
| F4 high (usability): switches with no visible label | Walk: Text form shows two bare switches (case sensitive, negate); Regex the negate one. `evaluator-form.component.html` uses `aria-label` only. A person cannot tell which one inverts the verdict | visible labels | f7c882cb3d4321d51c811c82d16747b4014b4aeb visible labels on the switches |
| F5 medium: an invalid regex is accepted at save | `POST` `{kind:"regex",config:{pattern:"(",negate:false}}` answers `201`; every completion then shows `error`. `evaluators.ts` `assertRegexSafe` rejects only `status === "failed"`, but `EvalService` answers `error` for `invalid regex` | also reject `error` with that reason | f7c882cb3d4321d51c811c82d16747b4014b4aeb invalid regex refused at save |
| F6 medium: checks do not finish on their own (AC 10) | Walk: slow external (8 s) then text check: at 4 s both `running`. A hung judge held the next check until the 60 s provider timeout. `backend/services/evaluations.ts` `for ... await` | run with `Promise.all`; writes are already queued; assert a fast result while a slow one runs | f7c882cb3d4321d51c811c82d16747b4014b4aeb evaluators run with Promise.all; C18 asserts a fast result while a slow one runs |
| F7 medium (usability): judge Provider and Model are free text | Walk: two empty text inputs; ids must be typed exactly | select from configured providers, as the model bar does | f7c882cb3d4321d51c811c82d16747b4014b4aeb judge provider and model chosen from configured providers through the chat model picker |
| F8 low: answer can close the judge data block | Judge prompt on the fake provider: an output holding `</data>` and a new `## Rubric` arrives unescaped (`src/backend/core/eval/judge.ts` `buildJudgePrompt`). Server keeps its own rubric and threshold; plan states the limit of data marking | escape or use a random delimiter | f7c882cb3d4321d51c811c82d16747b4014b4aeb data markers escaped in the judge prompt |
| F9 medium: browser Back or reload drops a dirty evaluator form with no question | Walk, both seen with the typed name on screen first: Back returns to `/studio/prompts` and reload reopens on Messages; no question, input lost | leave guard and `beforeunload` | f7c882cb3d4321d51c811c82d16747b4014b4aeb leave guard and beforeunload while the form is dirty |
| F10 low (read, not walked): a `409` for the six-evaluator limit is shown as the stale-tab message | `evaluator-form.component.ts` `handleSave` treats every 409 as stale | apply only when editing | f7c882cb3d4321d51c811c82d16747b4014b4aeb limit 409 shows the limit message on create |
| F11 low: rule wording | Walk: negated text check reads `does not contains "x"` (also `does not equals`, `does not starts with`). All rule strings are hard coded English, shown to pt users. `shared/evaluators.ts` `evaluatorRule` | translated keys with negated forms | f7c882cb3d4321d51c811c82d16747b4014b4aeb translated rule keys with negated grammar |
| F12 low: C44 test asserts the opposite wording of its claim | `prompt-studio-judge.test.ts` expects `totalCost` 0 for the unpriced judge row; claim says never 0 | reword the check (row carries `priceKnown: false`) or assert no amount | f7c882cb3d4321d51c811c82d16747b4014b4aeb C44 claim reworded and test asserts quote priceKnown false with no amount |
| F13 low: C36 has no hostname case | IP literals only | add a name resolving to loopback | f7c882cb3d4321d51c811c82d16747b4014b4aeb C36 adds a hostname resolving to loopback |
| F14 low: C58 page half untested | `ev` [C58] observes the server only | spec: an update on the prompt item re-reads the completion | f7c882cb3d4321d51c811c82d16747b4014b4aeb C58 page spec re-reads the completion on a prompt update |

## Walked and holding

- All twelve kinds created through the API (not through the form) and run (external only with `DECAF_EGRESS_ALLOW_PRIVATE_HOSTS`), results and reasons correct; live update of icons; tooltip and `aria-label` on focus.
- SSRF: 28 address forms refused at save (loopback, private, link-local, metadata, CGNAT, decimal/hex/short IPv4, IPv4-mapped, NAT64, 6to4, `fec0::`, credentials, non-http). `127.0.0.1.nip.io`, `localtest.me`, `localhost.` save (`201`) but are refused at run time, zero requests received.
- External request carries only `accept`, `content-type`, `host`, `connection`, `content-length`; redirect not followed, over 64 kB, timeout, non-200 answer `error`.
- Delete with stored results keeps them; rating during an evaluation is kept.
- Eval suites: `custom` refused `400`; `llm-judge` scores through the named provider.
- Dark theme (default) legible; 390 px list and form usable, no horizontal scroll.

## Round 2 walk

- All twelve kinds created through the form and run, results correct; mixed-unit Length survives edit and rename.
- Four completions with six checks each and ratings during the run: every result kept.
- No false question on unchanged forms; toggle then edit and save gives no `409` on six kinds.

## Round 3 walk (isolated home, fake provider on 127.0.0.1:39817)

- R1: dirty form, browser Back, Keep Editing keeps the typed name and description.
- R2: X on the discard question keeps the form and values, from Cancel and during Back; the address returns to the prompt.
- R4: three judges with a project limit of 0.000001 USD: one judge call reached the provider, the other two results are `error` "Budget reached".
- R5: stale `409`, Cancel, Discard, Edit shows the other tab's name and description.
- Form regression: create, edit, save, cancel dirty (asks) and clean (closes).
- C36 and C43 tests pass; C36 asserts the resolve-time reason.

## Not checked


- Creating each kind through the form, editing an executed config to v2 in the UI, two tabs in the UI (API only).
- Light theme, pt texts on screen, limited device in the UI, desktop pack, restart with a running result in the real app (test only), DNS rebinding between resolve and connect.
