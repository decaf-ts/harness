# Review: harness path input, fix round 2

Scope: commits `b61a95e` (failing tests), `08386d5` (fix), `fa595dd` (docs). Rounds 0 and 1 not re-reviewed.

## Verified at the head (scratch copy of `fa595dd`)

The clean archive of `fa595dd` does not compile because of other tasks' work in history and the working tree
(b9358be left `src/ui/harness/public-api.ts` exporting a moved files-tab path, and the files-plugin spec
imports absent helpers). In the scratch copy only, I dropped that stale export line and the broken files-plugin
spec (neither belongs to this task). No other change.

- New tests fail without the fix: component from `b61a95e` against the rest of `fa595dd` gives
  `Tests 3 failed | 125 passed (128)` — `[C40] closes the list before the modal after the clear button of the
  field`, `[C27] keeps a name typed for another folder when a late answer arrives`,
  `[C27] shows the new folder to a user who came back to its parent before the answer`.
- Path-input specs at the head: `Test Files 2 passed (2)`, `Tests 128 passed (128)`, both spec files named.
- Regression `harness-new-workspace-dialog`: `Test Files 1 passed (1)`, `Tests 18 passed (18)`.
- `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` and
  `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .`: both exit 0.
- `npx eslint --no-error-on-unmatched-pattern src/ui/harness/path-input src/ui/harness/public-api.ts`:
  exit 0, no issues.
- Probe build succeeds.

## Live checks (probe page, Chromium)

- `review-round1-clear-escape.js`: `no clear`, `mouse`, `keyboard` all give
  `{"open":1,"focus":"INPUT","list":0,"dialog":1}`. First Escape closes the list only; modal stays open.
- Outside a modal, two path fields on the page: clearing while the list is open leaves the list open with the
  same rows, focus on the field input, value empty, no loading/reload; Escape then closes the list and focus
  lands on the browse button (never body). Clearing while closed does not reopen the list. Clearing the folder
  field while the file field's list is open leaves the file list untouched.
- Inside the modal, mouse and keyboard clear: list stays open with the same rows, focus on the input; first
  Escape closes the list with the dialog open, second Escape closes the dialog.
- Late create: after the user entered another folder, the list stays there and the sent name is cleared; a name
  typed since is kept; after returning to the parent via breadcrumb the rows are refreshed and include the new
  folder.

## Code and docs

- `handleClear` focuses the cleared input; `handleCreateFolder` clears only the sent name and refreshes the
  parent only when the user is back there. JSDoc and README match. No sensitive data in the diff.

## Decisions

- AC 27 amendment (late create answer does not move the list; refreshes the parent when the user is back):
  accepted by the orchestrator, pending the owner's confirmation.
- Round 1 flagged decisions remain as reported (late create failure message still shown after the user moved).

## Tokens

- reviewer: not available

APPROVED
STATUS: DONE
