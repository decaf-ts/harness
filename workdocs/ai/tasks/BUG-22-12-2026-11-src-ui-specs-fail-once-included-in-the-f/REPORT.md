# BUG-22-12-2026-11-src-ui-specs-fail-once-included-in-the-f

**Base commit:** 78a1b5b

## Playbook: bug-fix

The planner fixed it in the same run, as the coordinator asked.

## Hypotheses

Each failure was an outdated spec or a product defect; decided from the code and the history, below.

## Product defects, fixed

| Commit | What the user saw | Proof |
| --- | --- | --- |
| `3a274af` (test `85dc812`) | Save did nothing in the forms for scoped credentials and integrations and agent hierarchies; provider forms and the agent editor have the same markup | 14 specs; `evidence/empty-pattern.txt` in Chromium |
| `d38c35c` | An empty line on top of the project and workspace lists of the integrations page; came with `dc498ff` | integrations page spec |
| `a015a30` | A workspace that no longer exists showed as `ws-missing —` | picker and projects page specs |
| `b609d65` | Screen readers were pointed to a hint that does not exist on the provider name | provider manager spec |

`3a274af`: the library input renders `pattern=""`, and browsers reject every typed value against it.

## Outdated specs, updated (`28d0ec9`)

| Specs | Decided by |
| --- | --- |
| Agent components and decisions: old palette classes | `bef845e`, every colour from the harness tokens |
| Block action status read from the root injector | `7c433c6`, status scoped per block |
| Read-only key as text, `aria-disabled` absent when enabled | the library controls adopted in `ca38e2f` |
| Rewind dialog counted the backdrop as an action | the backdrop is a library button in the page markup |
| Chart colours: token names the library never reads | the token chain of `@decaf-ts/for-angular/charts` |
| Plot stylesheet compared on one line, picker prefix, panel title selector, mouse event without bubbling | spec mistakes |
| `GraphRunAgentChatTransport`: waited by counting ticks | spec mistake: Zone runs a whole chain in one tick |

Colour checks now use the compiled application stylesheet (`appCss`, `hasUtility`), because the library
`core.css` does not hold the harness classes.

## Decision

DECISION FLAGGED FOR REVIEW: `novalidate` on the harness forms vs waiting for the library fix; the forms check their
own fields, and the library is read-only here (`TICKET` filed).

DECISION FLAGGED FOR REVIEW: the console spec checks that the error state class is applied and compiled, not that it is
readable; the unreadable colours are a product defect filed apart, since `src/ui/agent` was open to specs only.

## Remaining

- Three failures in `src/ui/harness/workspaces`, outside this task. All three are outdated specs; the change is ready in
  `evidence/landing.patch`, with the globs and the structure test of TICKET-20-12-2026-04.
- With that patch, in a clone at `8c7b893`: 3129 passed, 5 failed. The 5 are in `main.component.spec.ts` and fail there without the patch too.

## Files to change

See `git show --stat` of the commits above.

## Baseline gates

- Every UI spec included: 80 failed at the start, 3 of them from the message id task.
- After: `npx jest tests/unit/frontend tests/unit/structure` 408 passed; default `npm run test:frontend` 498 passed; ESLint clean.

## Complexity

6/10: four product fixes and 43 test files; no public contract.

## Regression test

required: the specs above, plus `tests/unit/frontend/harness-ui/forms-novalidate.test.ts`.

## Not verified

The fixed screens were not opened in the running app.

## Tokens

- planner: not available
