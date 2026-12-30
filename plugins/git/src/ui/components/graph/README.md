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
| `loading`, `loadingMore`, `error` | input | loading, load-more busy state and error text |
| `hasMore`, `maxReached` | input | shows Load more while more exists and 1000 is not reached |
| `accepted`, `pick` | output | row pressed (also opens/closes its details) |
| `viewDiff`, `revert`, `cherryPick` | output | row menu actions (only when `actions` is true) |
| `filter`, `refresh`, `more` | output | filter changed, refresh pressed, Load more pressed |

Behavior:

- Each row draws the lane SVG, ref chips (`HEAD` current highlighted with the brand colour, tags
  in amber), truncated subject with full title, locale date `MM/DD, hh:mm`, author and short hash.
  Date and Author hide below 560 px.
- Each row is reachable by Tab (`tabindex="0"`), named by its subject; Enter or Space toggles
  its details under the table: subject, author, date, parents, full hash, message and copy hash.
  Context menu, `Shift+F10` or the ContextMenu key on a row opens the menu only when `actions`
  is true; the menu copies short/full hash and subject itself.
- The parent keeps the menu entry across `closeEvent` (the shared menu closes before it emits
  `selectEvent`, so graph remembers the last menu context).

Spec: `graph.component.spec.ts`; the read-only footer use is covered in `branch.component.spec.ts`.
