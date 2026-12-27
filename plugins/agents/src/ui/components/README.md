# Agents screens

This folder holds the agent screens. The component
folders (`harness-agent-editor`, `harness-agent-library`, `harness-agent-test-bench`) have their
own READMEs; the two standalone pages below live at the folder root and share this README because
no route or slot draws them yet.

| Page class | Selector | Role |
|:--|:--|:--|
| `HarnessAgentHierarchyPage` | `ngx-decaf-harness-agent-hierarchy` | Editable team hierarchy of agents, laid out from the pure hierarchy graph helper |
| `HarnessAgenticRunPage` | `ngx-decaf-harness-agentic-run` | Live view of an agentic team run: its steps, delegations and transcript |

- `HarnessAgentHierarchyPage` takes its hierarchy and callbacks through inputs and the API
  client; it uses `agent-hierarchy-graph.ts` for layout.
- `HarnessAgenticRunPage` takes `runId`, `session` and `hierarchy` inputs and follows the run
  through `HARNESS_PAGE_UPDATES`; `harness-agentic-model.ts` holds its pure event/frame helpers.
- Both pages keep their specs and stories beside their source.
- The files are owned by `@decaf-ts/harness-agents`; the data models and run engine stay in the
  backend core. A screen of the planned agent slices may replace or split these pages.

Run the specs from the repository root:

```bash
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'
```
