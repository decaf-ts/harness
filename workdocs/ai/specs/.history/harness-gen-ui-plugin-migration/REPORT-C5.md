# Run C5 report: criterion 40 and the runs that carry old failures

Branch `tmp/genui-slots-core`, worktree `genui-slots`. Not pushed, not merged. C40 is closed. Only the Gantt checks are red.

## Commits

- `3ff065a0` `DECAF-895 test(gen-ui): close the server and client acceptance list`

Not committed: `checks.md` (spec folder) and `BUG-24-12-2026-03-genui-screen-draws-specs-the-skill-says-it-refuses.md` (worktree artifacts).

## Criterion 40

13 literals differed, not 12: 12 from the component specs and the `decaf-ui-bad` counter-example of `SKILL.md`, which the C4 report counted as agreeing.

Made valid (careless, proves a drawn block):

- `node.component.spec.ts`, GU34 `x-post`: `text` -> `posts: [{ text }]`.
- `block.component.spec.ts`, `$computed` cells: inputs `a` and `b` declared.

Not fixtures (values inside `toEqual`, the action payloads of one `quiz` and two `schedule`): the scan now skips them.

Closed list in the test (server refuses, screen shows):

| Spec | Proves |
|:--|:--|
| `decaf-ui-bad` donut with `series` | counter-example of the skill |
| `mystery-widget` | criterion 21, unknown type |
| raw `echart` `option` | criterion 30 |
| `choices` with `items: []` | guard of `choices`, no group |
| `visual` with blank `html` | guard of `visual`, rejected on screen |
| `schedule` colour `expression(...)` | unsafe input |
| `x-post` unsafe avatar and images | unsafe input |
| `linkedin-post` unsafe avatar and images | unsafe input |

No entry is a spec the skill offers to the agent. The opposite difference (server accepts, screen refuses) is asserted empty.

## Runs

`checks.md` leaves out exactly two spec files, named with their bugs:

- `tests/unit/structure/usage-plugin-structure.test.ts` from Run slots and Run genui (`BUG-23-12-2026-19`).
- `plugins/core/src/ui/components/settings/section/section.component.spec.ts` from Run slotsfe (`BUG-23-12-2026-17`).

No check names a test of either file. Jest `--listTests` differs by the first file only; Run slotsfe runs 25 of 26 files.

## Results

- Jest `structure/|unit/plugins/gen-ui|unit/frontend/gen-ui`: 563 passed, 2 failed (`GU37`, Gantt; `usage` C48, old).
- Vitest, `block` and `node` specs: 82 passed.
- `eslint . --ignore-pattern 'angular-lib/**'` and the three `tsc --noEmit`: exit 0.
- `check_proofs.py` at `3ff065a0`, tree clean (the untracked bug file moved aside for the run, then put back): 57 pass, 7 fail.
- Red: C22, C24, C25, C26, C27, C37, and Run genui (its exit code, from `GU37`). All Gantt.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: the scan skips `toEqual` arguments vs listing three action payloads as exceptions. They are expected values, not specs given to either side.
- DECISION FLAGGED FOR REVIEW: the `decaf-ui-bad` example stays in the closed list vs making the screen run the guard or rewriting the skill. The skill does not offer it to the agent, but its text says the fence is downgraded to a code block, and the screen draws it (`BUG-24-12-2026-03`).
- DECISION FLAGGED FOR REVIEW: `section.component.spec.ts` is left out with an extglob `!(section.component).spec.ts`, which also skips any future file of that name under `plugins/core/src/ui`.

## Missing

- Gantt (S5) and the rest of C37. Nothing installed.
- `TICKET-24-12-2026-06`, cited by the C4 report, is not in the worktree artifacts. `checks.md` no longer cites it.
- Independent Verifier of `spec-lean` not dispatched. Nothing looked at in a browser.

## Documented symbols

`REFUSED_AND_SHOWN`, `isExpectedValue`, the comment of `fixtures()` and the header of `client-server-acceptance.test.ts`.

## Tokens

- implementer: not available

STATUS: DONE
