# DcfHarnessGitArtifactDiffComponent

`ngx-decaf-harness-git-artifact-diff`: one hunk of a text diff, inline, with the line numbers of both sides.
The diff component draws one per hunk and gives the coloured text of each line through `lineTemplate`.

| Input | Meaning |
|:--|:--|
| `previous`, `current` | the two texts, or their lines (which tell one empty line from none) |
| `previousStart`, `currentStart` | number of the first line of each |
| `lineTemplate` | required; gets the line as `$implicit` and its `side` |
| `className` | classes joined to the root |

Contracts (do not regress):

- Equal texts still draw their lines.
- Each added or removed line says so to a screen reader. The texts are the `component.agent.artifact_diff` keys of
  the library catalogue.
- Over 250,000 cells the comparison is skipped and the whole block is shown as replaced.

Spec: `artifact-diff.component.spec.ts`.
