# DcfHarnessGitArtifactDiffComponent

`ngx-decaf-harness-git-artifact-diff`: a text diff, or one hunk of it, inline, with the line numbers of both sides.
The git diff component draws one per hunk and gives the coloured text of each line through `lineTemplate`; the
gen-ui `diff` block draws one per file with `showHeader`.

| Input | Meaning |
|:--|:--|
| `previous`, `current` | the two texts, or their lines (which tell one empty line from none) |
| `previousStart`, `currentStart` | number of the first line of each |
| `lineTemplate` | optional (plain text without it); gets the line as `$implicit` and its `side` |
| `showHeader` | header with the added and removed counts; two equal texts show a notice instead |
| `theme` | class slots merged over `artifactDiffTheme` |
| `className` | classes joined to the root |

Contracts (do not regress):

- Without `showHeader`, equal texts still draw their lines.
- Each added or removed line says so to a screen reader. The texts are the `component.agent.artifact_diff` keys of
  the application catalogue (`en.json`, `pt.json`).
- Over 250,000 cells the comparison is skipped and the whole block is shown as replaced.

Spec: `artifact-diff.component.spec.ts`.
