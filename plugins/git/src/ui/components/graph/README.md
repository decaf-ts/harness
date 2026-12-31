# DcfHarnessGitGraphComponent

`ngx-decaf-harness-git-graph`: the Git Graph table (Graph, Description, Date, Author, Commit) used
by the panel graph dialog and, read-only, by the footer branch selector.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `entries` | input | `GitGraphEntry[]`, children before parents |
| `currentBranch` | input | current branch, highlights its ref chip on the HEAD row |
| `toolbar` | input | draws the branch filter select and refresh button |
| `actions` | input | enables the row menu (View diff, copies, Revert, Cherry-pick); false is read-only |
| `branches`, `branch` | input | filter options and current filter (`""` all branches) |
| `loading`, `loadingMore`, `error` | input | first-page loading text, loading row of the next page, and error text with a Retry row (also when there are no entries yet) |
| `hasMore`, `maxReached` | input | asks the next page while `hasMore` and not at the 1000-commit backend cap |
| `accepted`, `pick` | output | row pressed (also opens/closes its details) |
| `viewDiff`, `revert`, `cherryPick` | output | row menu actions (only when `actions` is true) |
| `filter`, `refresh`, `more` | output | filter changed, refresh pressed, next page asked |

Behavior:

- Each row draws the lane SVG, ref chips (`HEAD` current highlighted with the brand colour, tags
  in amber), truncated subject with full title, locale date `MM/DD, hh:mm`, author and short hash.
  Date and Author hide below 560 px.
- The list is infinite: with `hasMore` and not `maxReached`, `more` is emitted when the
  scroll container of the dialog (its own table wrap or an ancestor such as the modal body) comes
  within 80 px of the bottom, when the first page does not fill the viewport, and when Retry is
  pressed. One request at a time (`loading`/`loadingMore` guards it); the table stays mounted while
  the next page loads (a small loading row appears under it) so the scroll position is kept. A
  failed page keeps the rows and shows an error row with Retry instead of repeating the request; a
  failed first page with no rows draws the same error row and Retry. There is no Load more button. The backend caps one request at 1000 entries and has no offset, so
  the list stops at 1000 commits (`maxReached`).
- Each row is reachable by Tab (`tabindex="0"`), named by its subject; Enter or Space toggles
  its details under the table: subject, author, date, parents, full hash, message and copy hash.
  Context menu, `Shift+F10` or the ContextMenu key on a row opens the menu only when `actions`
  is true; the menu copies short/full hash and subject itself.
- The parent keeps the menu entry across `closeEvent` (the shared menu closes before it emits
  `selectEvent`, so graph remembers the last menu context).

The toolbar refresh icon button uses the kit tooltip `[ngx-decaf-tooltip]` and keeps its `aria-label` (no
native `title`).

Spec: `graph.component.spec.ts`; the read-only footer use is covered in `branch.component.spec.ts`.
