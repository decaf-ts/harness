# undrawn

Parts of the Workspace capability that no route, slot or template draws today. They came from
`src/ui/harness/workspaces` in part 2 of `src-ui-move`; only their stories and specs mount them.

| Folder | What it was for |
| --- | --- |
| `harness-workspaces-page/` | the Workspace list page with its cards/table, toolbar, folder browser and new-workspace dialog, superseded by the Home page and the side menu |
| `harness-workspace-session/` | the `/workspaces/:workspaceId` detail screen: session transcript and Run graph / Files / Usage / Checks inspector |

## Why `package.json` says `sideEffects: false`

The root `package.json` marked `src/ui` as side-effect free, so the production build left out every file no drawn
screen imports. A plugin package says `sideEffects: true` or nothing, so without this `package.json` the same files
would enter the first load of the application (measured: 204 kB). `private: true` keeps the folder out of any publish.

## What happens next

No route, slot or drawn template reaches these folders; the plugin's `public-api.ts` still exports the two page classes
for the page contribution of the server catalogue and for their specs. Whether they are deleted is the owner's decision;
the list is `workdocs/ai/specs/features/src-ui-move/evidence/MAP.md`.
