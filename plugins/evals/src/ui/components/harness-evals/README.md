# Eval screens

The four evaluation pages of the evals plugin. They are presentational: each page takes its data through signal inputs and emits actions, and
never calls the server itself. No route or slot draws them today.

| Page class | Selector | Role |
|:--|:--|:--|
| `HarnessEvalsPage` | `ngx-decaf-harness-evals-page` | Suites and runs overview, with the overview, cases, runs, datasets, graders and settings tabs |
| `HarnessEvalRunPage` | `ngx-decaf-harness-eval-run-page` | One run: its cases, selection and rerun of failed cases |
| `HarnessEvalResultsPage` | `ngx-decaf-harness-eval-results-page` | Results and comparison of runs, with export and promotion actions |
| `HarnessPromptEvalPage` | `ngx-decaf-harness-prompt-eval-page` | Prompt comparison across models and variants |

The types and pure helpers live in `plugins/core/src/ui/api/eval-types.ts`; the eval engine and
its routes stay in the backend core. Each page keeps its spec and stories beside its source.

Run the specs from the repository root:

```bash
npm run test:frontend -- '../../../plugins/evals/src/ui/components/harness-evals/**/*.spec.ts'
```
