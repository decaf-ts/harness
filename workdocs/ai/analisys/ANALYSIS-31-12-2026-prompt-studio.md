# Prompt Studio: decisions and components (2026-12-31)

This is the current document. [The first comparison](ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md) keeps the research (tool matrix, harness reading, sources).

## Decisions (owner)

1. We build a prompt IDE as a **new plugin**, not inside `plugins/evals`. It uses evals pieces only when needed.
2. v1 ships only with **functional parity** with Promptmetheus. Parity is the floor: what we already have and serves the IDE goes in.
3. **LLM judge** goes in (Promptmetheus only plans it).
4. **Code evaluator and sandbox** go in, as a **separate spec**.
5. **Team features** (organizations, members, shared workspace) are out of parity.
6. LiteLLM proxy is not a parity item: it is a provider, already covered by `plugins/providers`.
7. The **page belongs to the application** (page model in `src/frontend` placing plugin components with `@uislot`). The plugin delivers components.
8. The block editor is built from our own components.
9. Several specs and a roadmap, implemented from the first to the separate ones. No spec is written before the definition is closed.
10. Specs state only what was verified. Anything else is an open question or a thing to prove.
11. `AGENTS.md` rules (such as no `with-ai` dependency in core) may be revisited.
12. `src/ui` naming: to look at later.
13. **Every evaluator type** of the reference picker is in, those marked "soon" included: Length, Regex, Boolean, Text, Number, JSON, Format, LLM, Time, External. Ours also keep schema and code, and add cost (maximum cost of a completion). "Soon" never puts a type out of scope.
14. **The plugin only selects a provider and model.** Registration, API keys and custom providers and models live elsewhere (`plugins/providers`).
15. The reference captures are **functional reference**, not a visual to match.
16. **The model picker is only a selector** of what is registered in providers. The single addition is the context window size. No type or price column, no sort by price, no model info link, no release date; a shortcut to registration or info may come later. The price per 1M tokens in the model bar and the cost estimate are outside the picker and stay.

## Approved (2026-12-31)

The owner approved the seven plans: name **Prompt Studio**, the core `Project` (`default` when the person chose none), enabled by default, CLI providers out of the model list.

## Not decided

- Mechanism of the code evaluator sandbox (the evaluator itself is required on every platform we ship): `@decaf-ts/as-graph` `IsolatedVmCodeSandboxEvaluator` first, else the harness `bwrap` runner.

## To prove in the code evaluator spec

- `isolated-vm` loads in the packed desktop app. It is a native module, only a `devDependency` of `as-graph`, not installed here. Version 6.2.0 declares Node 22 or later and ships binaries for Node 22 and 24; the desktop omits optional dependencies, so it must be a normal one.
- Node needs `--no-node-snapshot`; proposed: a child process started with that argument.
- The evaluator is exported by the root of `as-graph`, which fails to load today because `isolated-vm` is absent. It also needs `acorn`, `acorn-walk` and `typescript`, only `devDependencies` of `as-graph`: the spike must prove the root loads in the packed desktop, else a subpath or dependency change is needed.
- No `isolated-vm` 6.2.0 binary for macOS x64 or Windows arm64.
- `bwrap` is Linux only, off by default, and does not isolate the network in ordinary profiles.

## Reuse

| Source | Use |
|:--|:--|
| `plugins/providers`, `src/backend/core/ai/pricing.ts`, `src/backend/core/cost` | models, keys, price, cost |
| `src/backend/core/eval` | datasets; `exact`, `contains`, `regex`, `schema` graders |
| `decaf/with-ai/evals/lib/judge.ts` | judge prompt and parser |
| ChainForge `template.ts` (MIT) | variable scanner ported (plan 2); combinations not ported because a run varies one block only (plan 3) |

`llm-judge` in the harness is declared and not implemented (`BUG-31-12-2026-01`).

## Components

"We have" is what a name search and some reading found in `plugins/*`, `src/ui` and `for-angular`. It does not prove the component does what the picture shows. Fill the last column.

### New (nothing found)

| Component | Picture | We have | Your check |
|:--|:--|:--|:--|
| Message section (System, User) with token count | ![](assets/promptmetheus/components/message-section.jpg) | no | new, spec 2 |
| Prompt block (text or data) | ![](assets/promptmetheus/components/block.jpg) | no | new, spec 2 |
| Variant bar (version, active, rating colours, add) | ![](assets/promptmetheus/components/variant-bar.jpg) | no | new, spec 2 |
| Completion card with metrics | ![](assets/promptmetheus/components/completion-card.jpg) | no | new, spec 1 |
| Four-level rating | ![](assets/promptmetheus/components/rating.jpg) | no | new, spec 4 |
| Fragments trail with popover | ![](assets/promptmetheus/components/fragment-trail.jpg) | no (`gen-ui` popover takes plain text only; `gen-ui` steps not checked) | new, spec 4 |

### Extend what exists

| Component | Picture | We have | Your check |
|:--|:--|:--|:--|
| Variable highlight with popover | ![](assets/promptmetheus/components/variable-highlight.jpg) | `ngx-decaf-harness-text-editor` builds its own CodeMirror with decorations | extend, spec 2 |
| Model picker (context size) | ![](assets/promptmetheus/components/model-picker.jpg) | `ngx-decaf-harness-chat-model-selector`; it shows no context size | extend, spec 1; type, price, release date and info link cut by the owner |
| Custom model form with request preview | ![](assets/promptmetheus/components/custom-model.jpg) | `plugins/providers` | **out**: the plugin only selects a model, registration lives elsewhere |

### Compose from what exists

| Component | Picture | We have | Your check |
|:--|:--|:--|:--|
| Side menu: project, search, prompts, datasets | ![](assets/promptmetheus/components/side-menu.jpg) | `list`, `searchbar`, core menu | compose, spec 1 |
| Block menu | ![](assets/promptmetheus/components/block-menu.jpg) | `ngx-decaf-harness-menu` | compose, spec 2 |
| Model bar: model, price, parameters | ![](assets/promptmetheus/components/model-bar.jpg) | `button`, `badge`, `dropdown` as a parameter panel; menus use `ngx-decaf-harness-menu` | compose, spec 1 |
| Cost estimate breakdown | ![](assets/promptmetheus/components/cost-estimate.jpg) | `card`, modal | compose, spec 1 |
| Tabs | ![](assets/promptmetheus/components/tabs.jpg) | `tab` | compose, spec 1 |
| Variables, prompt and project | ![](assets/promptmetheus/components/variables.jpg) | `editable-table` | compose, spec 2 |
| Sent prompt dialog | ![](assets/promptmetheus/components/prompt-dialog.jpg) | `harness-modal`, `code-block` | compose, spec 4 |
| Fingerprint line | ![](assets/promptmetheus/components/fingerprint.jpg) | plain text | compose, spec 2 |
| Evaluator list | ![](assets/promptmetheus/components/evaluator-list.jpg) | `list` | compose, spec 5 |
| Evaluator form | ![](assets/promptmetheus/components/evaluator-form.jpg) | `crud-form`, `harness-modal` | compose, spec 5 |
| Dataset: details, affix, items | ![](assets/promptmetheus/components/dataset.jpg) | `list`, `text-editor` | compose, spec 3 |
| Affix templates | ![](assets/promptmetheus/components/affix-templates.jpg) | `button` | compose, spec 3 |
| Export prompt | ![](assets/promptmetheus/components/export-prompt.jpg) | `harness-modal`, `button`; no XLSX library | compose, spec 6 |
| Export completions | ![](assets/promptmetheus/components/export-completions.jpg) | `harness-modal` | compose, spec 6 |
| Project settings | ![](assets/promptmetheus/components/project-settings.jpg) | `crud-form` | compose, spec 2 |
| Dashboard | ![](assets/promptmetheus/components/dashboard.jpg) | `charts`, `plugins/usage` | compose, spec 6 |

### No picture yet

Preview view (compose, spec 2), Details tab (compose, spec 1), version history (compose, spec 4).

## Pictures

Cut from the public docs of Promptmetheus. Third-party material: do not commit `assets/promptmetheus/`.
