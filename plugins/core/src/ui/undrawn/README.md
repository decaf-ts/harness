# undrawn

Parts of the core capability that no route, slot or template draws today. They came from `src/ui/harness` in
part 3a of `src-ui-move`; only their stories and specs mount them.

| Entry | What it was for |
| --- | --- |
| `harness-breadcrumb/` | the path breadcrumb of the old shell |
| `harness-command-palette/` | the command palette of the old shell |
| `harness-path-input/` | the path input (listing, pick mode) shared by folder pickers |
| `harness-rail/` | the collapsed rail of the old shell, with the inner aria directive |
| `harness-scoped-credentials/` | the projects page list of credentials scoped to one workspace, and its panel-contrast spec |
| `harness-scoped-integrations/` | the projects page list of integrations scoped to one workspace |
| `harness-shell/` | the old shell frame |
| `run-graph-mini/` | the miniature task graph of the run and project cards (`ngx-decaf-harness-run-graph-mini`) |
| `graph-layout.ts`, `scoping-validation.ts`, `session-grouping.ts`, `shell-types.ts` | pure helpers of the parts above |

## Why `package.json` says `sideEffects: false`

The root `package.json` marked `src/ui` as side-effect free, so the production build left out every file no drawn
screen imports. A plugin package says `sideEffects: true` or nothing, so without this `package.json` the same files
would enter the first load of the application. `private: true` keeps the folder out of any publish.

## What happens next

No route, slot or drawn template reaches these folders. Whether they are deleted is the owner's decision; the list is
`workdocs/ai/specs/features/src-ui-move/evidence/MAP.md`.
