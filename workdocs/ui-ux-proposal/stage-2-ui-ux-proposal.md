# Stage 2 — UI/UX Proposal: A Plugin-Scalable Harness Product

> **Self-contained edition.** This committed copy lives under `workdocs/ui-ux-proposal/` so the proposal is readable directly from the repository with no Paperclip API. Source: `workdocs/reports/stage-2-ui-ux-proposal.md` (internally labelled **rev 4**; this issue tracks it as **rev 5**, dated 2026-12-09; self-contained edition assembled 2026-12-10). All **26** screenshots are local committed images under `images/` — 20 proposed mockup renders plus 6 current-state captures. The mockup HTML/CSS/`shoot.cjs` sources are in `mockups/` for reproducibility.


| Field | Value |
|:--|:--|
| **Run / issue** | Revision 3 — `a86cfad7-16af-4577-ac9e-398a42224925` (Rev 2: `c81ede46…`, Rev 1: `45a33846…`) / SAA-3205 |
| **Author role** | UI Studio Director |
| **Timestamp** | 2026-12-09 (rev 4) |
| **Revision pin** | Harness `41aa606` (root `7c20bf1`) + current shared tree, Context Manifest `ea96d4a9-6c0c-47c8-aff8-82ff708fefe0` |
| **Source inputs** | SAA-3205 brief, rev-2 wake comment (`b58eb4d4…`), rev-3 wake comment (`d81d35bb…`), rev-4 wake comment (`b29546f9…`), SAA-3203 Context Manifest, current `src/client/app/**`, `app.routes.ts`, `src/client/app/plugins/*`, `src/plugins/*`, parity UI evidence, plugin/slot contracts |
| **Status** | `ready` (rev 4) |
| **Scope** | Design proposal only. No application code was implemented; every code block is illustrative. |
| **Rev 2 delta** | Multi-provider models + routing (assignable per agent/block), agent fallback + cheap model, Codex/Claude/opencode harness runners, chat decisions + rich graphics, per-plugin Readme, `--dcf-*` token rebrand, cost per agent/task/project, multi-project management, deterministic-vs-workflow comparison, and 8 new mockups. Plugin `apiVersion` stays **2** — no version increment. |
| **Rev 3 delta** | (1) Deterministic and workflow are now **one screen each** with a plain-language difference, replacing the old side-by-side "actual vs" screen (§5.15). (2) New **Evals** destination — management, execution and results screens (§5.16). (3) New **prompt evaluation** surface, promptmetheus-style, launched from a prompt input and promoting a winning variant back to the target (§5.17). Screenshot count rises 15 → 20. Plugin `apiVersion` stays **2**. |
| **Rev 4 delta** | (1) The **Studio › Agents** tab now has its own screen and description (§5.6) — it was only described, never shown. (2) The redundant **Deterministic** mode/tab is removed; workflow and deterministic are **one editor**, where "deterministic vs LLM" is simply which block types the user drops onto the canvas, not a separate feature or screen (§5.6, §5.15). Screenshot set stays 20 (`deterministic.png` replaced by `studio-agents.png`; `studio.png` re-shot without the Deterministic tab). Plugin `apiVersion` stays **2**. |

---

## 1. Executive summary

The harness today is a credible, well-architected **single-project chat shell**: a session sidebar, a transcript with tool/reasoning rendering, a composer, a settings drawer, a plugins page, a terminal/approvals surface, and a real plugin contribution plane (v1 slots, revisioned catalog, theme/i18n isolation). It is honest and functional, and its extension seam is genuinely good.

What it is **not yet** is the product described in the brief. There is no project model, no workspace/diff coding surface, no board, no task-decomposition graph, no agent/persona studio, no workflow builder, no usage/cost control, no per-user/per-project credentials, no multi-provider routing, no external harness-runner integration, no plugin documentation pages, and no creator console that edits the running program. The plugin plane can mount panels, pages, flows, themes, locales and LLM providers, but it cannot yet contribute **commands, settings sections, board columns, usage widgets, inspector tabs, or toolbar actions** as first-class citizens.

This proposal defines the **full product vision as a screen-by-screen system**, not a feature list:

1. A **persistent icon rail + context sidebar + top bar + contextual inspector** navigation model that scales from one project to many without redesigning the shell.
2. **Nine top-level destinations** — Sessions, Workspaces, Projects, Board, Graph, Studio, Extensions, Evals, Usage — plus Settings, Creator mode, and a global command palette.
3. A **plugin/slot model v2** that adds the missing contribution kinds (command, settings section, board source/column, inspector tab, usage widget, toolbar action, status item) while preserving the frozen v1 vocabulary and revisioned catalog reconciliation.
4. A **design-token and component contract** built on the existing `--dcf-alias-*` semantic layer so every new surface inherits light/dark, radius, elevation, motion and plugin theming for free.
5. **Responsive and accessibility requirements** with a measurable 95–100 target and a browser-evidence gate.
6. **Multi-provider model routing** — N providers, each with its own models, prices, rate limits and monthly caps, assignable at the agent *and* workflow-block level, with a fallback chain and a cheap/draft model.
7. **External harness runners** — the same task can execute natively or through **Codex CLI, Claude Code or opencode**, with one unified stream, cost ledger and approval model.
8. **Decision-first chat** — first-class decision cards, comparison tables, charts and small graphs inside the transcript, so a run pauses for a real choice instead of asking for prose.
9. **Documented plugins and attributable cost** — every plugin ships a Readme/usage page, and every token is attributed to an agent, task, project, provider and runner.
10. **One automation engine, blocks decide the mode** — a single **workflow** editor where the user drops *any* block type: LLM/agent/human-gate for work that must think, or command/branch/notify for byte-for-byte deterministic steps that cost zero tokens. "Deterministic vs workflow" is the mix of blocks the user chooses, not a separate feature or screen (§5.6, §5.15).
11. **Evals as a first-class destination** — suites, datasets and graders with **management**, **execution** and **results** screens, gating prompt/model changes and feeding the same cost and attribution model (§5.16).
12. **Prompt evaluation in the loop** — a promptmetheus-style playground launched straight from a prompt input, comparing variants and models on a frozen dataset and promoting the winner back to the workflow/agent node (§5.17).
13. A **phased roadmap** mapped to concrete files in the current codebase, so this document is a delivery plan and not a mood board.

> **Why this shape.** The harness category (Claude Code / Codex / Cursor / Linear-style agent boards) is won by **continuity of context**: the user moves between a conversation, a diff, a task, a graph, and a cost report without losing the thread. A chrome that treats those as separate apps forces context re-entry. A single rail + context sidebar + one inspector is the cheapest architecture that makes all of them feel like one product, and it is exactly the shape the existing `AppShellComponent` can grow into.

### Evidence

Current state (pinned revision, parity fixtures):

![Current chat surface](images/current-chat.png)
![Current workspace/files surface](images/current-workspace.png)
![Current settings drawer](images/current-settings.png)
![Current terminal/approvals](images/current-terminal.png)
![Current workflow inspector](images/current-workflow-inspector.png)
![Current plugin card](images/current-plugin-card.png)

Proposed target (design mockups rendered at 1440×900; source HTML in `workdocs/reports/stage-2-mockups/`, re-rendered in rev 2):

**Core surfaces (rev 1)**
![Proposed workspace and inspector](images/workspace-light.png)
![Proposed board and decomposition drawer](images/board.png)
![Proposed studio — workflows tab (the block mix decides deterministic vs LLM)](images/studio.png)
![Proposed extensions and contribution map](images/extensions.png)
![Proposed usage, budgets and creator mode](images/usage.png)
![Proposed workspace, dark](images/workspace-dark.png)

**Rev-2 surfaces**
![Multi-provider models and routing](images/providers.png)
![Multi-provider routing, dark](images/providers-dark.png)
![Harness runners: Codex, Claude Code, opencode](images/runners.png)
![Jira / GitHub integration configuration](images/integrations.png)
![Multi-project management](images/projects.png)
![Plugin detail with Readme](images/plugin-readme.png)
![Chat decisions and rich graphics](images/chat-decisions.png)
![Cost per project, task and agent](images/usage-cost.png)

**Rev-3 surfaces**
![Workflow editor — one canvas, any block type](images/workflow.png)
![Evals — suite management](images/evals.png)
![Evals — run execution](images/eval-execution.png)
![Evals — results and comparison](images/eval-results.png)
![Prompt evaluation — variants, from a prompt input](images/prompt-eval.png)

**Rev-4 surfaces**
![Studio — Agents tab (library + agent editor + test bench)](images/studio-agents.png)

### Revision 2 — request → section map

| Rev-2 request | Where it is answered |
|:--|:--|
| Multi-provider support (models, limits) assignable per agent/workflow block | §5.12, §6.3, §8.7, §8.9 |
| Agent provider/model fallback + cheap model | §5.12, §8.7 |
| Harness integration (Codex / Claude / opencode) | §5.13, §8.9 |
| Decisions and rich graphics in chat | §5.14, §8.8 |
| Per-plugin Readme page with instructions | §5.7.1, §7.2 |
| `dsh`/`ds`/`dsw` → decaf (`dcf`) token rebrand | §6.1 (with migration table) |
| Cost per agent / task / project | §5.8.1, §8.10 |
| Multi-project management | §5.3.1 |
| Keep plugin version number the same | §7.1, §7.9 |
| More/better screenshots incl. Jira/GitHub config and deterministic vs workflow | Evidence gallery, §5.7.2, §5.15 |

### Revision 3 — request → section map

| Rev-3 request (comment `d81d35bb…`) | Where it is answered |
|:--|:--|
| “workflow vs deterministic meant **one screen of each** and what the difference is — not an actual-vs screen. Remove that.” | §5.15 rewritten: the old side-by-side comparison screen and its attachment removed; difference stated in prose + table. (Rev-3 split into two screens; **superseded by rev-4**: one editor whose block mix decides — see the Rev-4 map below.) |
| “I also want **evals** (management, execution, results)” | New **Evals** destination and §5.16 with three dedicated screens: `evals.html` (management), `eval-execution.html` (execution), `eval-results.html` (results) |
| “**prompt evaluation** (like promptmetheus) screens (accessible for ex from a prompt input)” | New §5.17 + `prompt-eval.html`, launched from the chat prompt input “Evaluate this prompt” and from a workflow LLM node’s “Open in prompt evaluation” |
| “re-do the report” | This revision r3, with updated IA, route map, component inventory, roadmap and acceptance criteria |

### Revision 4 — request → section map

| Rev-4 request (comment `b29546f9…`) | Where it is answered |
|:--|:--|
| “in the studio, you are missing the image and description of the agents tab” | §5.6 now documents the **Agents** tab explicitly (identity, persona, model/fallback, tools, memory, handoff, test bench) and embeds the new `studio-agents.png` screen |
| “workflows and deterministic can be one single feature (it’s a matter of which blocks the user decides to use); the first screen was right, just had the unnecessary deterministic option” | §5.6 mode list is now **Agents / Workflows** only; §5.15 rewritten as **one editor** — deterministic vs LLM is the block mix, not a separate screen. `deterministic.html`/`deterministic.png` retired; the separate deterministic tab is removed from `studio.html` |

---

## 2. Honest assessment of the current harness

### 2.1 What exists (verified at `41aa606`)

| Area | Current implementation | File(s) |
|:--|:--|:--|
| App shell | Collapsible `ngx-decaf-dsw-sidebar` with sessions, plugin status, footer actions; `<router-outlet>`; `dock` slot; desktop overlay | `src/client/app/shell/app-shell.component.{ts,html,scss}` |
| Routes | `/chat`, `/chat/:sessionId`, `/settings`, `/plugins`, `/terminal`, `/terminal/:sessionId`, `/plugin-demo`, `/plugins/pages/:pageId` | `src/client/app/app.routes.ts` |
| Chat | Session header, `chat-region` slot, `ngx-decaf-agent-chat`, optional workspace/files sidebar, session panel, workflow inspector panel, skills bar, deliverable list, two composer variants | `src/client/app/pages/chat/**` |
| Settings | One drawer page: model selection, account, masked secrets, general (guard/theme/language/self-update) | `src/client/app/pages/settings/**` |
| Plugins | Plugin cards rendered through `ngx-decaf-model-renderer`, per-plugin enable/disable, plugin config cards, creator unlock, skills list | `src/client/app/pages/plugins/**` |
| Terminal | Session-scoped terminal tabs + approval/question surface | `src/client/app/pages/terminal/**` |
| Contribution plane | Revisioned catalog (`GET /plugins/ui-contributions`, SSE `plugin.catalog`), `decaf-slot`, `decaf-page-outlet`, `decaf-desktop-overlay`, per-contribution error boundary, theme token policy, plugin i18n | `src/client/app/plugins/**`, `src/client/app/core/contributions/**` |
| Plugin host | Manifest v2 (`decaf.plugin`), bundles, panels/pages/flow/theme/locale/generator/LLM-provider registrations, process trust | `src/plugins/types.ts`, `src/plugins/PluginLoaderService.ts`, `src/plugins/contributions/**` |
| Slots | Frozen v1: `sidebar`, `dock`, `chat-region`, `pages`, `desktop.overlay` (+ dotted descendants) | `src/client/app/plugins/slot-vocabulary.ts` |

### 2.2 What is missing against the brief

| Brief requirement | Current reality | Gap severity |
|:--|:--|:--|
| Multiple continuous sessions with persistent history | Session list + `SessionEvent` log exist; sessions are a flat, ungrouped list; no pinning, search, folders, or resume context summary | Medium |
| Workspaces, diff files, LLM coding | File tree/`@path` reference sidebar only; **no editor, no diff review, no per-workspace state** | High |
| Projects | No project model; UI is implicitly single-project | High |
| Per-user and per-project credentials + integrations | One singleton settings row; environment-managed provider auth; no user/project scoping, no integrations manager | High |
| Agent orchestration (agents + personas) | Single agent loop per turn; no agent definitions, personas, teams, per-agent models/tools | High |
| Deterministic workflow with LLM steps | Workflow panel is a **state inspector** (Plan/Goal/Schedule/Permission/Jobs/Team), not a builder or runner | High |
| Kanban board to ask agents to work | None | High |
| Jira/GitHub ticket → task | None | High |
| LLM task decomposition into prioritized graph | None (the turn graph is internal and not surfaced) | High |
| Skill/tool/MCP/plugin/integration management | Plugins + skills list; no tool/MCP browser, no marketplace, no per-capability permissions | Medium–High |
| Usage/cost visualization and control | None (per-run token counts appear only inside agent events) | High |
| Creator mode (LLM changes the running program) | Unlock + creator skills + demo scaffold; no program-editing UI, preview, diff, or rollback | High |
| Settings | One drawer with five sections; not extensible by plugins; no provider/routing surface | Medium |
| Multi-provider models, limits and routing | One provider selected by env; no catalog, no per-agent/block assignment, no fallback or cheap model | High |
| Harness runner integration (Codex/Claude/opencode) | Native loop only; no external CLI runner, no runner registry or selection | High |
| Decisions and rich graphics in chat | Text + tool cards only; no decision card, comparison, chart or mini-graph in the transcript | High |
| Per-plugin Readme / usage instructions | Plugin cards only; no detail page, no rendered Readme, no per-plugin docs | Medium |
| Cost per agent/task/project | Per-run token counts inside events; no attribution across task, agent, project, runner or provider | High |
| Evals (management, execution, results) | None — no suites, datasets, graders, runs or regression gates; quality is unmeasured | High |
| Prompt evaluation (promptmetheus-style) | None — prompts are edited inline with no dataset, variant comparison or promotion path | High |
| Additional high-value capabilities | No command palette, inbox/notifications, audit trail, onboarding, mobile layout | Medium |

### 2.3 What is genuinely strong and must be preserved

- **One extension plane, not two.** The v2 contribution catalog is revisioned, owner-partitioned, and reconciled by `catalogRevision`; the v1 slot vocabulary is frozen and dotted descendants are allowed. This is the right foundation for a plugin-scalable product.
- **Server-driven UI.** Panels/pages render through `NgxRenderingEngine` + `ngx-decaf-model-renderer`, so a plugin can contribute UI without shipping Angular code.
- **Security boundaries already exist.** Theme overrides are allowlisted to the host token families (currently `--dsw-alias-*`/`--dsh-*`, rebranded to `--dcf-*` in §6.1) under `html[data-harness-plugin-theme]`; plugin-private tokens are namespaced (`--ds-plugin-<id>-*` → `--dcf-plugin-<id>-*`); CSP fallback and error boundaries are per-contribution.
- **Transport abstraction.** `AgentChatTransport` keeps wire shapes out of the UI; the AI-SDK-compatible fold is a durable seam.
- **Token discipline.** Feature styles consume semantic tokens only (rebranded `--dcf-alias-*`); light/dark are first-class.

> Design rule: **every new surface must be expressible as either a core screen or a contribution into a slot.** If a feature cannot be added without editing the shell layout, the slot model is incomplete — fix the model, not the page.

---

## 3. Product vision and design principles

### 3.1 One-sentence product

> A local-first AI workbench where a person runs continuous coding sessions, turns tickets into agent tasks, watches a prioritized task graph execute, reviews diffs and evidence, and controls cost — with every capability, panel, page and integration installable as a plugin.

### 3.2 Principles

1. **Continuity over navigation.** The user should never lose the active session. Chat, board, studio and diff open in-place or in the inspector; deep links restore full context.
2. **The agent is a visible worker, not a chat novelty.** Every run has a plan, a graph, a budget, evidence and an owner. The UI surfaces all five.
3. **Deterministic where possible, LLM where valuable.** Workflows are graphs with typed nodes; LLM steps are explicit nodes with cost and exit conditions, never hidden magic.
4. **Plugin-first extensibility.** New panels, pages, commands, settings sections, board sources, inspector tabs, usage widgets and themes are *contributions*, not host edits.
5. **Progressive disclosure.** Default view is calm and single-column; complexity lives in the inspector, drawers and the studio canvas.
6. **Evidence, not assertion.** Screens that claim success show the command, the result and the artifact path.
7. **Accessible and responsive by construction.** Keyboard-first, semantic, 95–100 a11y target, usable at 390px.
8. **Cost is a first-class object.** Every run, session and project has a budget; the UI shows spend before the user asks.

### 3.3 Design language

- **Feel:** calm, technical, high-contrast text on quiet surfaces; one accent; dense but breathable.
- **Density:** 13px base UI text, 12px metadata, 11px labels; 4/8px spacing scale; 12px card radius.
- **Color:** neutral grays for surfaces, a single indigo brand accent, semantic green/amber/red for state, violet for LLM, cyan for tools, green for deterministic steps.
- **Motion:** 120–180ms ease-out for state changes; no motion on data-dense tables; `prefers-reduced-motion` disables transitions.
- **Iconography:** 16px line icons; the harness `◈` mark is the brand anchor.

---

## 4. Information architecture and navigation model

### 4.1 Top-level destinations

| # | Destination | Route | Job | Why it matters |
|:--|:--|:--|:--|:--|
| 1 | **Sessions** | `/chat`, `/chat/:sessionId` | Continuous conversation with history, tools, reasoning, diffs | The core loop; must stay the default landing surface |
| 2 | **Workspaces** | `/workspaces`, `/workspaces/:workspaceId` | File tree, editor, diff review, checks, branches | LLM coding is only credible if the repo is a first-class surface |
| 3 | **Projects** | `/projects`, `/projects/:projectId` | Group workspaces/sessions/tasks, project settings, members, credentials | The unit of isolation and billing; enables multi-project scale |
| 4 | **Board** | `/board`, `/board/:taskId` | Kanban of agent tasks, intake from Jira/GitHub, run status | Converts intent into delegated work and makes agent activity legible |
| 5 | **Graph** | `/graph`, `/graph/:rootTaskId` | Prioritized subtask DAG with dependencies, cost, owners | Decomposition is the core intelligence of the product; show it |
| 6 | **Studio** | `/studio`, `/studio/agents/:id`, `/studio/workflows/:id` | Define agent personas, and one workflow editor where the block mix decides deterministic vs LLM | Orchestration is the differentiator beyond chat |
| 7 | **Extensions** | `/extensions` (+ `/extensions/:id`) | Plugins, skills, tools, MCP, integrations, contribution map | Plugin scalability must be visible, not a config file |
| 8 | **Evals** | `/evals`, `/evals/:suiteId`, `/evals/:suiteId/runs/:runId`, `/evals/prompt` | Eval suites, datasets, graders; run management, live execution and results; prompt playground | Quality is a first-class, measurable, gated quantity — not a vibe |
| 9 | **Usage** | `/usage` | Spend, budgets, per-project/agent/model breakdown, control | Cost anxiety is the main adoption blocker for agentic tools |
| — | **Settings** | `/settings` (+ `/settings/:section`) | Global + per-project + per-user settings, contributed sections | Configuration must scale with plugins |
| — | **Creator** | `/creator` and an overlay | Request → plan → preview → approve → apply/rollback to the running program | Turns the product into a self-extending tool |

Settings sits *above* the nine as a global action (footer of the rail), not as a tenth destination, because it is visited rarely and must be reachable from anywhere.

### 4.2 Chrome anatomy

```
┌──────┬────────────────────┬───────────────────────────────────────────────┬──────────────────┐
│ Rail │ Context sidebar    │ Top bar (breadcrumb · status · command ⌘K)     │ Inspector        │
│ 64px │ 248–288px          │                                               │ 320–360px        │
│      │                    ├───────────────────────────────────────────────┤ contextual       │
│ 8    │ per destination:   │ Main surface                                  │ tabs: Graph /    │
│ icons│ sessions, files,   │ chat · board · canvas · table · dashboard     │ Files / Usage /  │
│      │ tasks, agents…     │                                               │ Checks / Activity│
│      │                    ├───────────────────────────────────────────────┤                  │
│      │                    │ Bottom dock: terminal · approvals · composer  │                  │
└──────┴────────────────────┴───────────────────────────────────────────────┴──────────────────┘
```

- **Rail (64px):** brand, nine destinations, usage meter, settings, avatar. Collapses to a 56px icon rail at ≤1024px and to a bottom tab bar at ≤768px.
- **Context sidebar (248–288px):** scoped to the destination — session list on Sessions, file tree on Workspaces, task filters on Board, agent library on Studio. Toggleable with `[`.
- **Top bar (52px):** breadcrumb (project / context / item), branch + model + live cost chips, primary actions, command palette trigger (`⌘K` / `Ctrl K`).
- **Inspector (320–360px):** contextual to the selected object. Tabs are contributed by core *and plugins*. Collapsible with `]`; becomes a bottom sheet at ≤768px.
- **Bottom dock:** only when relevant (terminal, pending approvals, composer). It never overlaps content; it participates in layout height.
- **Overlays:** command palette, modals, toasts, creator preview. All are focus-trapped, `inert` the background, and restore focus on close.

### 4.3 Navigation behaviors

- **Deep links are complete.** `/board/SAA-3204?inspector=graph` restores board + task + inspector tab.
- **Selection is URL state**, not component state, for board cards, sessions, workspaces, agents, workflows and settings sections.
- **Cross-surface jumps preserve context:** "Open session" from a board card routes to `/chat/:sessionId`; "Open task" from a session routes to `/board/:taskId`.
- **Command palette** indexes destinations, sessions, tasks, files, agents, workflows, plugins, settings sections and contributed commands. It is the fastest path for power users and the accessibility fallback for deep navigation.
- **Back/forward** restores the same surface; no full reloads between destinations (lazy routes, persistent shell).

### 4.4 Route map (proposed)

```ts
export const routes: Routes = [
  { path: "", pathMatch: "full", redirectTo: "chat" },
  { path: "chat", loadComponent: () => import("./pages/chat/chat.page").then(m => m.ChatPage) },
  { path: "chat/:sessionId", loadComponent: () => import("./pages/chat/chat.page").then(m => m.ChatPage) },
  { path: "workspaces", loadComponent: () => import("./pages/workspaces/workspaces.page").then(m => m.WorkspacesPage) },
  { path: "workspaces/:workspaceId", loadComponent: () => import("./pages/workspaces/workspace.page").then(m => m.WorkspacePage) },
  { path: "projects", loadComponent: () => import("./pages/projects/projects.page").then(m => m.ProjectsPage) },
  { path: "projects/:projectId", loadComponent: () => import("./pages/projects/project.page").then(m => m.ProjectPage) },
  { path: "board", loadComponent: () => import("./pages/board/board.page").then(m => m.BoardPage) },
  { path: "board/:taskId", loadComponent: () => import("./pages/board/board.page").then(m => m.BoardPage) },
  { path: "graph", loadComponent: () => import("./pages/graph/graph.page").then(m => m.GraphPage) },
  { path: "graph/:rootTaskId", loadComponent: () => import("./pages/graph/graph.page").then(m => m.GraphPage) },
  { path: "studio", loadComponent: () => import("./pages/studio/studio.page").then(m => m.StudioPage) },
  { path: "studio/agents/:agentId", loadComponent: () => import("./pages/studio/studio.page").then(m => m.StudioPage) },
  { path: "studio/workflows/:workflowId", loadComponent: () => import("./pages/studio/studio.page").then(m => m.StudioPage) },
  { path: "extensions", loadComponent: () => import("./pages/extensions/extensions.page").then(m => m.ExtensionsPage) },
  { path: "extensions/:extensionId", loadComponent: () => import("./pages/extensions/extensions.page").then(m => m.ExtensionsPage) },
  { path: "evals", loadComponent: () => import("./pages/evals/evals.page").then(m => m.EvalsPage) },
  { path: "evals/prompt", loadComponent: () => import("./pages/evals/prompt-eval.page").then(m => m.PromptEvalPage) },
  { path: "evals/:suiteId", loadComponent: () => import("./pages/evals/evals.page").then(m => m.EvalsPage) },
  { path: "evals/:suiteId/runs/:runId", loadComponent: () => import("./pages/evals/eval-run.page").then(m => m.EvalRunPage) },
  { path: "usage", loadComponent: () => import("./pages/usage/usage.page").then(m => m.UsagePage) },
  { path: "settings", loadComponent: () => import("./pages/settings/settings.page").then(m => m.SettingsPage) },
  { path: "settings/:section", loadComponent: () => import("./pages/settings/settings.page").then(m => m.SettingsPage) },
  { path: "creator", loadComponent: () => import("./pages/creator/creator.page").then(m => m.CreatorPage) },
  { path: "plugins/pages/:pageId", loadComponent: () => import("./pages/plugin-demo/plugin-page-host.component").then(m => m.PluginPageHostComponent) },
  { path: "**", redirectTo: "chat" },
];
```

> Migration note: the current `/plugins` route becomes `/extensions` (with `/plugins` kept as a redirect), and the current plugin page cards become the "Installed" tab. No bookmarks break.

---

## 5. Screen-by-screen catalog

Legend: **C** = core surface, **P** = plugin-contributed, **N** = new in this proposal. Every screen lists its widgets, primary actions, and rationale.

### 5.1 Sessions (C, exists + N)

**Purpose:** run continuous LLM sessions with persistent history, tools, reasoning and artifacts.

**Context sidebar**
- Project switcher (new).
- Search (`⌘K` scope: sessions), filter chips (All / Running / Pinned / Shared).
- Grouped session list: Pinned, Today, Yesterday, Earlier; each row shows title, model, relative time, run state, unread marker.
- Bulk actions: pin, archive, rename, duplicate, export transcript.
- Footer: usage meter, "New session".

**Main**
- Session header: title (inline-editable), model badge, branch chip, status pill, "Share".
- `chat-region` slot (plugin panels: gen-ui fences, file mentions, memory receipts).
- Transcript column (max 720–760px) with:
  - user and assistant messages, timestamps, token counts;
  - collapsible **reasoning** blocks;
  - **tool cards** (read/edit/search/run/approval) with status, duration, and result preview;
  - **diff cards** (inline unified diff, expandable to full workspace diff);
  - **artifact cards** (deliverables with path, size, open/download);
  - **citation/source cards** for web or repo references;
  - inline **run graph** summary with link to `/graph/:rootTaskId`.
- Composer: multiline, `Shift+Enter` newline, `/` commands, `@` file mentions, attachment drop, model selector, agent-mode toggle, token/cost estimate, send/stop.
- Skills bar (collapsible): available skills with search; selecting inserts a skill invocation.
- Deliverables strip: files produced in the session; click opens preview or diff.

**Inspector tabs**
- **Run**: current turn plan, step status, elapsed, token/cost.
- **Graph**: mini task graph for the session root (new).
- **Files**: changed files with `+/−`.
- **Usage**: per-turn and per-session spend.
- **Checks**: tests/builds run, pass/fail, links to logs.
- **Activity**: agent handoffs, approvals, plugin actions.

**Why better than today**
Today the transcript is good but the session has no *object model*: no project, no pinning, no graph, no cost, no changed-file awareness. The proposal keeps the calm single-column chat but adds a persistent inspector that answers "what is the agent doing, what did it change, what did it cost" without leaving the conversation. That is the difference between a chat toy and a workbench.

**Key widgets to build**
`SessionHeader`, `SessionList`, `SessionSearch`, `TranscriptColumn`, `ReasoningBlock`, `ToolCallCard`, `DiffCard`, `ArtifactCard`, `RunGraphMini`, `CostChip`, `Composer` (evolve existing), `SkillsBar` (exists), `DeliverablesStrip` (exists).

---

### 5.2 Workspaces (C, N)

**Purpose:** a real coding surface: file tree, editor, diff review, checks, branches.

![Workspace target](images/workspace-light.png)

**Layout**
- Sidebar: workspace switcher (repo/branch), file tree with search, changed-files filter, bookmarks.
- Main: tabs (file, diff, preview, checks), editor pane with syntax highlighting, breadcrumb path, save/revert, blame link.
- Right inspector: **Diff** (one file or all), **Checks**, **Related session/task**, **Comments**.
- Bottom dock: terminal (reuse the existing terminal tabs component).

**Screens**
- **Workspace overview:** repo card, branch, last activity, sessions/tasks linked, changed files summary, checks.
- **File view:** read/edit (guarded by agent scope or user permission), line numbers, search-in-file, `@` reference insertion.
- **Diff review:** unified/split toggle, per-file accept/reject, staged vs unstaged, "ask agent to fix" inline action per hunk.
- **Checks:** test/build matrix with logs, rerun, and evidence links.
- **Branch/commit panel:** commit author from local Git config only (never agent attribution), commit message suggestion, no auto-commit without approval.

**Why it matters**
LLM coding collapses if the user cannot see and review what changed. A diff review surface is also the natural place to enforce the "no self-certification" rule: the implementer agent's diff is reviewed here by a human or a reviewer agent, with evidence attached to the task.

**Plugin hooks**
`workspace.header`, `workspace.sidebar`, `workspace.editor`, `workspace.inspector.tab`, `workspace.toolbar`, `workspace.diff.renderer` (dotted descendants of `workspace`).

---

### 5.3 Projects (C, N)

**Purpose:** the isolation and billing unit: group workspaces, sessions, tasks, agents, credentials, members and budgets.

**Screens**
- **Projects list:** cards with health (active runs, spend, open tasks, failing checks), search, create/import.
- **Project overview:** summary KPIs, recent sessions/tasks, pinned workspaces, team, integrations, budget burn.
- **Project settings:** general, members/roles, credentials (user vs project scope), integrations, budgets, defaults (model, guard, theme), danger zone.
- **Project switcher** in the rail/sidebar; switching is URL state and preserves the current destination where possible.

**Why it matters**
The moment a user has two repos or two clients, a single-project shell breaks. Projects also make per-project credentials and cost caps possible, which the brief explicitly requires.

#### 5.3.1 Multi-project management (rev 2)

![Multi-project management](images/projects.png)

**Screens and behaviors**
- **Portfolio overview** (`/projects`): KPI strip (active projects, open tasks, spend MTD, budget left) and a project grid + cross-project activity table. Each card shows workspaces, open tasks, spend/budget, health and paused state.
- **Project switcher** in the rail/sidebar: pinned projects first, then all. Switching is URL state (`/projects/:id/<destination>`), so the current destination survives the switch.
- **Per-project isolation**: workspaces, sessions, tasks, agents, credentials, integrations, budgets and board columns are all scoped to a project. A task cannot mount a workspace from another project.
- **Bulk operations**: pause/resume all runs, archive, export usage, rotate project-scoped secrets.
- **Cross-project views**: "Portfolio spend", "All open tasks", "Needs attention" (blocked or over-budget) across projects, without leaving the Projects surface.
- **Paused projects**: stop all new runs but keep history/diffs inspectable; resuming is one toggle and is audited.

**Why it matters**
Multi-project is not a nicety — it is what makes per-project credentials, per-project budgets and per-project board scoping coherent. It is also the guard against the "one giant workspace" failure mode where a task from client A can see client B's secrets.

---

### 5.4 Board (C, N)

**Purpose:** ask agents to work on tasks, and see the work move.

![Board target](images/board.png)

**Layout**
- Top bar: project, sprint/filter, assignee agent, source (Jira/GitHub/local), cost today, "Sync", "New task".
- Columns: **Intake → Planned → In progress → Review → Done** (configurable via settings; plugins may add source columns).
- Card anatomy: identifier, priority, source badge, title, agent avatar, elapsed, step progress, cost, state pill, blocker count.
- Right drawer (selected task): description, acceptance criteria, assigned agent, **decomposed task graph**, activity timeline, token/cost budget, evidence links, approve/retry/cancel.
- Drag-and-drop between columns; keyboard move (`⌘↑/↓` on a focused card) for accessibility.
- Bulk intake: paste ticket URLs, Jira sync, GitHub issue import; "Decompose" turns a ticket into a prioritized graph.

**States**
- Empty (no tasks), loading skeletons, error with retry, offline (local persistence), permission-denied for non-members.
- Running cards animate a subtle progress ring, not a blinking dot; reduced motion shows static progress.

**Why it matters**
This is the bridge between human intent and agent autonomy. It also makes agent runs auditable: every card links to the session, the graph, the diff and the evidence. That is what a "kanban board to ask agents to work" must be — not a decorative board, but the control surface for delegated work.

---

### 5.5 Graph (C, N)

**Purpose:** show LLM task decomposition as a prioritized, dependency-aware graph.

**Layout**
- Canvas with left-to-right DAG; nodes are subtasks; edges are dependencies; node color = state, node badge = priority, node footer = cost/agent.
- Left panel: focus/root selector, filters (blocked, runnable, done), priority sort.
- Right inspector: selected node details — acceptance criteria, owner agent, estimate, evidence, blockers, "run now".
- Toolbar: auto-layout, zoom to fit, collapse subtrees, export (Mermaid/JSON), "re-plan" (LLM) with a diff of the proposed graph before applying.

**Interactions**
- Drag to re-parent (with cycle prevention).
- Click "Run" on a runnable node; dependencies auto-schedule.
- Critical path highlighted; blocked nodes show the blocking node.
- Cost projection for the whole graph and per subtree.

**Why it matters**
Decomposition is the product's intelligence. A list hides priority and dependency; a graph makes the plan inspectable and editable. It also gives the user a veto point before the agent spends money on a bad plan.

---

### 5.6 Studio — agents + workflows (C, N)

**Purpose:** define who works and how work flows, in one place.

![Studio — Workflows tab: one canvas, any block type](images/studio.png)

**Two tabs (no third mode)**
1. **Agents:** the reusable library of agents/personas and the agent editor.
2. **Workflows:** one graph builder. There is **no separate “Deterministic” mode** — the user simply drops whichever blocks the flow needs (LLM/agent/human-gate for reasoning, or command/branch/notify for zero-token deterministic steps). See §5.15.

#### 5.6.1 Agents tab

The **Agents** tab is the library plus a full-screen editor for the selected agent, with a live **test bench** on the right.

![Studio — Agents tab (library + agent editor + test bench)](images/studio-agents.png)

- **Library (left):** every agent with avatar, name and a one-line role (“plans, never edits”, “edits within scope”); clone-from-role presets; agents are reusable across sessions and workflows.
- **Identity:** name, role, description.
- **Persona / system prompt:** rich text with variables (`{{project}}`, `{{workspace}}`, `{{task}}`, `{{plan}}`).
- **Model & budget:** primary model + cheap/fallback chain, temperature, max tokens, cost cap, and “on cap reached” behaviour.
- **Tools & permissions:** per-tool allowlist (read/edit/run/web/MCP) with per-scope restrictions.
- **Memory scope:** none / session / project / cross-session, plus context-source policy.
- **Handoff rules:** who reviews, who can approve, escalation, and what happens on repeated failure.
- **Test bench (right):** run the agent against a sample task with a token/cost budget and read the transcript before publishing.
- **Publish:** the agent is versioned (`published · v4`); workflows reference a pinned version.

#### 5.6.2 Workflows tab

One canvas for every automation. The block palette offers the full set; the mix the user chooses *is* the mode.

- Typed blocks: Trigger, LLM, Agent, Human approval gate, Deterministic command, Branch, Parallel, Merge, Notify.
- Each block inspector: inputs/outputs, model/budget, timeout, retries, exit condition, on-failure route.
- Validation: unreachable blocks, missing exits, unbounded loops, missing approval before destructive actions.
- Run view: live block states, per-block cost, logs, pause/resume/cancel.
- Versioning: draft → published; runs pin a version; rollback.

**Why it matters**
The brief asks for “define agents and personas” and “deterministic workflow with possible LLM interactions”. These are not two products — they are two *kinds of block* on one engine. One Studio with an **Agents** tab and a **Workflows** tab keeps each surface focused without inventing a second app or a confusing third “deterministic mode”: a flow is deterministic exactly when it contains no LLM/agent block, and it becomes a workflow the moment the user drops one in. Typed blocks make the flow auditable and safe (human gates before destructive steps).

---

### 5.7 Extensions (C, N) — plugin/skill/tool/MCP/integration management

**Purpose:** install, configure, inspect and scale every capability.

![Extensions target](images/extensions.png)

**Tabs**
1. **Installed:** plugin cards with name (visible, not an editable CRUD input), version, state, capabilities, contributed slots, configure/enable/disable/uninstall.
2. **Marketplace:** searchable catalog with trust/signature badges, install, versions, changelog, permissions requested.
3. **Contribution map:** live tree of slots and what occupies them, including settings sections, commands, board sources, inspector tabs.
4. **Integrations:** Jira, GitHub, GitLab, Slack, Linear, webhooks; connect/disconnect, sync direction, scopes, last sync.
5. **Secrets:** per-user and per-project credentials, masked, with scope, last used, rotate/revoke; never display values.
6. **Skills & tools:** skill catalog, tool registry, MCP servers, per-tool permissions and usage counts.

**Plugin card anatomy**
- Icon, display name, package id, state pill, trust model (`process` in v1), version.
- Capability chips (`panel`, `page`, `command`, `settings.section`, `board.source`, `theme`, `llmProvider`).
- Contributed slots as chips.
- Actions: Configure, Enable/Disable (persisted), Uninstall, View logs.
- Error state shows the error text and a "Disable and report" action.

**Why it matters**
Plugin scalability is only real if users can see it. The contribution map turns an invisible catalog into a comprehensible system, and gives plugin authors a debugging surface. It also makes the v1 defect (names hidden inside a CRUD renderer, state unclear) structurally impossible: the card owns its identity and state, the renderer only renders configuration.

#### 5.7.1 Plugin detail page with Readme / usage instructions (rev 2)

![Plugin detail with Readme](images/plugin-readme.png)

Every plugin gets a first-class detail page at `/extensions/:extensionId`, not just a card. Tabs:

1. **Readme** — the plugin's own `README.md`, rendered as markdown: what it does, a numbered quick start, usage from chat/commands, screenshots, troubleshooting. The manifest declares `readme: "README.md"`; the renderer resolves it from the installed package (with a safe markdown subset: headings, lists, code, images from the plugin bundle, links).
2. **Configuration** — the model-rendered or code-based config (the existing renderer, never the card identity).
3. **Contributions** — exactly which commands, settings, slots, board sources and inspector tabs this plugin adds.
4. **Permissions** — requested vs granted, with usage counts; ungranted scopes are visibly disabled.
5. **Changelog** — versions with notes; the current version is marked.
6. **Versions** — installed vs latest vs available, with rollback.
7. **Logs** — plugin-scoped logs and the last error, with "Disable and report".

**Why it matters**
A plugin the user cannot understand is a plugin they disable. In-product Readme is the difference between "installable" and "usable", and it lets plugin authors ship instructions without touching core docs.

#### 5.7.2 Integration configuration — Jira, GitHub and ticketing (rev 2)

![Jira / GitHub integration configuration](images/integrations.png)

The Integrations tab is a left list of providers + a right configuration pane per provider. A ticketing integration is configured, not coded:

- **Connection**: site URL, account, token (masked, stored as a scoped secret), test-connection with inline health.
- **Scope**: user vs project; project scope wins for shared boards, user scope for personal data.
- **Sync rules**: project keys, JQL filter, direction (two-way / pull / push), create-task-on-new-issue, write-status-back, push-run-evidence-as-comment.
- **Status mapping**: Jira status → board column → agent action (run / pause / stop / archive). Unmapped statuses are skipped and surfaced in the sync log.
- **Field mapping**: task field ← provider field (`fields.summary`, `fields.description`, `key`, …).
- **Recent sync**: pull/push/skip rows with reasons, so a mapping error is debuggable in place.

GitHub follows the same shape (repo, issue/PR selection, label filters, PR linking, checks). Linear/Zendesk/GitLab are marketplace plugin entries using the same `boardSource` contract described in §7.

**Why it matters**
The brief names Jira/GitHub/ticketing explicitly. If configuring them requires editing env files or code, the integration is not a product feature — it is a developer task. This surface makes ticket intake self-service and auditable.

---

### 5.8 Usage and cost (C, N)

**Purpose:** visualize and control spend.

![Usage target](images/usage.png)

**Screens**
- **Overview:** KPIs (today, month, tokens, cache savings), daily spend chart with budget line, breakdown by project/model/agent, top sessions.
- **Sessions:** spend per session, drill-down to per-turn.
- **Agents:** cost per agent/persona, cost per successful task, retry waste.
- **Budgets:** workspace, project, per-agent, per-run caps; alert thresholds; hard-stop vs ask; fallback model.
- **Invoices/export:** CSV/JSON export, billing codes.
- **Creator mode panel** (see 5.9) lives here because creator actions are the most expensive and riskiest.

**Control semantics**
- Caps are checked before each model call; reaching a cap stops the run, persists partial state, and leaves the task resumable.
- A "cost preview" appears in the composer before sending an expensive request and in the graph before running a subtree.
- Budget changes are audited (who, when, old → new).

**Why it matters**
Agentic products fail on trust when a run silently costs $20. Visible budgets and pre-call enforcement turn cost from a surprise into a control.

#### 5.8.1 Cost attribution — per agent, task and project (rev 2)

![Cost per project, task and agent](images/usage-cost.png)

Cost is a first-class record, not a number floating in a transcript. Every model call writes a **cost row** with:

`runId · sessionId · taskId · projectId · agentId · runnerId · providerId · modelId · inputTokens · outputTokens · cacheRead/writeTokens · priceSnapshot · costUsd · retryOf? · timestamp`

The Usage screen pivots those rows by **project → task → agent → model / runner / provider**:

- **Drill-down table**: expand a project to its tasks, a task to its agents; each row shows tokens, model, cost, retries, cost-per-success and budget. Retry waste is visible, not hidden.
- **Cost per success**: `total cost / tasks reaching Done` per agent and per task — the honest number, because it includes failed attempts.
- **Provider usage limits** sit beside project spend, so a provider cap (e.g. Gemini at 76% of its monthly allowance) is visible before it throttles a run.
- **Runner attribution**: in-app vs Codex vs Claude Code vs opencode runs are comparable, so a cheaper runner can be chosen deliberately.
- **Budget caps** at project, task, run, agent and provider level; hard stop persists partial state and leaves the task resumable.

**Why it matters**
"Cost per agent/task/project" is the question a buyer asks in the first demo. Attribution also drives the routing policy: if `gpt-5.1-codex` is 4× the cost-per-success of `claude-haiku` for a task class, the routing table should say so.

---

### 5.9 Creator mode (C, N)

**Purpose:** let the LLM change the running program safely.

**Flow**
1. Natural-language request ("add a coverage widget to the board").
2. Plan: files to add/change, capability/plugin to register, permissions needed.
3. Sandboxed build + typecheck + preview at a scoped URL.
4. **Diff review** of the program change (same diff component as Workspaces).
5. Approval gate (human by default; configurable for trusted scopes).
6. Apply to the running app; the plugin catalog updates and the UI mounts the new contribution without a full reload.
7. Rollback to the previous program snapshot in one click.

**Safety**
- Creator actions run with the same plugin trust model and are logged.
- The preview is isolated; applying is explicit.
- Secrets are never readable by the creator agent; only declared environment references.

**Why it matters**
This is the "program that changes itself" promise. It is only acceptable if it is visibly safe: plan, preview, diff, approve, rollback.

---

### 5.10 Settings (C, N)

**Purpose:** one place for global, project and user configuration, extensible by plugins.

**Navigation:** left section list, right detail pane; sections are URL-addressable (`/settings/:section`).

**Core sections**
- General (appearance, language, reduced motion, density).
- Models & routing (default, fallback, per-agent overrides, provider status).
- Account & members.
- Credentials & secrets (user scope / project scope, masked).
- Integrations.
- Plugins (link to Extensions).
- Budgets (link to Usage).
- Advanced (developer flags, telemetry, logs).
- About.

**Contributed sections**
A plugin registers `{ kind: "settings", id, title, icon?, order, renderer/model }`; the settings screen enumerates core + contributed sections and mounts each in a slot. The existing `HarnessSettingsModel` remains the core model; plugin sections can be model-rendered or code-based.

**Why it matters**
Today settings is a single drawer. With plugins, projects and per-user credentials, it must become a sectioned, addressable, contributable surface — otherwise every new capability either invents its own settings page or edits the core drawer.

---

### 5.11 Additional high-value surfaces (N)

| Surface | Why it matters | Placement |
|:--|:--|:--|
| **Command palette** | Power-user speed + accessibility fallback; unifies navigation and plugin commands | Global overlay (`⌘K`) |
| **Inbox / notifications** | Surfaces approvals, failures, completed runs, mentions without polling chat | Rail badge + `/inbox` drawer |
| **Activity & audit** | Who/what changed a task, budget, credential or plugin; required for trust | Inspector tab + project settings |
| **Memory browser** | Inspect what the agent remembers across sessions; edit/forget | `/extensions/memory` page contribution |
| **Onboarding** | First-run: connect provider, choose project, create first task | First-run route + checklist |
| **Keyboard shortcuts** | Every primary action has one; cheat sheet in palette | Global registry |
| **Share/export** | Shareable session transcript, task summary, usage report | Top bar actions |
| **Mobile layout** | Review tasks/approvals on the go | Bottom nav + sheets |

---

### 5.12 Providers and model routing (C, N)

**Purpose:** support N model providers, each with its own models, pricing, rate limits and monthly allowance, and route every agent and workflow block deliberately.

![Multi-provider models and routing](images/providers.png)
![Multi-provider routing, dark](images/providers-dark.png)

**Provider catalog**
- Cards per provider: OpenAI, Anthropic, Google Gemini, DeepSeek, a local Ollama/vLLM endpoint, and "Add provider" (OpenAI-compatible, Azure, Bedrock, Vertex, OpenRouter).
- Each card shows connection health, model count, key fingerprint (never the key), **spend vs provider cap** and **rate utilization**.
- Local providers show VRAM/queue instead of spend — the limit is the machine, not a bill.

**Model catalog**
- Table of models with context window, input/output price per 1M tokens, p50 latency, usage-limit meter, and tags (`cheap`, `fast`, `reasoning`).
- Prices are per-model and editable; a provider that bills differently is still attributed correctly.

**Routing policy (the important part)**
- **Assignable at three levels**: global default → agent → workflow block/board card. The most specific wins, and the UI always shows which level is in effect.
- **Primary model** + **cheap / draft model** + **fallback chain** (`opus-4.5 → gpt-5.1-codex → deepseek-v3.2`).
- **Cheap model** handles classification, summaries, plan drafts and cheap retries; the primary model verifies before an edit is applied ("escalate on low confidence").
- **Fallback triggers**: rate limit (wait once, then fall), provider 5xx, timeout, budget-threshold, or explicit capability failure. Each fallback is recorded on the run so the transcript can say which model actually answered.
- **Per-block override**: any workflow node or board card can pick a different model/fallback without editing the agent.

**Why it matters**
A single hard-wired provider is a single point of failure and a single bill. Model routing is also the main cost lever: most agent turns do not need the most expensive model, and a visible cheap model makes that choice safe.

---

### 5.13 Harness runners — Codex, Claude Code, opencode (C, N)

**Purpose:** let the same agent/task execute in the in-app loop or through an external coding harness the user already trusts.

![Harness runners: Codex, Claude Code, opencode](images/runners.png)

**Runner registry**
- Cards per runner: **opencode**, **Claude Code**, **Codex CLI**, **Native (in-app)**. Each shows version, binary path, workspace, concurrency, approval mode and capability chips (`stream`, `tools`, `MCP`, `subagents`, `sandbox`, `hooks`, `skills`, `workflows`, `creator`).
- Health + auth state is honest: "needs auth / sign in required" is a first-class state with a fix action, not a silent failure.
- "Register runner" adds another CLI via a declarative adapter (binary, version command, stream parser, capability flags).

**Routing**
- Runner is chosen **per session, task or workflow block**: `Board card → Agent definition → Runner selection → Model routing → Tools & workspace → Event stream`.
- The same task can be re-run on a different runner for comparison; cost, transcript, approvals and evidence look identical because every runner emits the same AI-SDK-compatible stream.

**Assignment inspector**
- Runner, model, cheap fallback, approval mode (Ask first / Auto-safe / Plan), workspace, sandbox-filesystem toggle, stream-tool-events toggle, per-run budget.

**Why it matters**
Users already have a preferred harness. Forcing them into one engine loses trust; wrapping Codex/Claude/opencode behind one task/board/cost model keeps the product as the control plane even when execution happens elsewhere.

---

### 5.14 Decisions and rich content in chat (C, N)

**Purpose:** make a run able to *ask for a decision* and *show real artifacts* inline, instead of returning prose the user must mentally parse.

![Chat decisions and rich graphics](images/chat-decisions.png)

**Decision cards (interactive, in the transcript)**
- A decision card states the question, 2–4 options with consequence text and a cost/time estimate, a recommendation, and actions (`Approve`, `Discuss`, or pick another option).
- Decisions are typed records with an id, options, the chosen option, who decided and when; they appear in the inspector's **Decisions** tab and are auditable.
- The run can be configured to block on a decision (human gate) or to proceed with the recommendation after a timeout.

**Rich content blocks**
- **Comparison** (Option A vs B, pros/cons), **data table**, **bar/line/donut chart**, **mini schema/flow graph**, **artifact preview** (image/PDF/markdown), **diff card**, **timeline** and **check matrix**.
- Each rich block is a contribution kind (`chatCard`), so a plugin can add a new renderer without touching the transcript.
- All rich content has a text/table fallback for screen readers and copy/export.

**Chat-sidecar controls**
- The composer row shows runner + model + approval mode + cost estimate; the inspector exposes the active decision set and evidence.

**Why it matters**
Agentic work is full of forks (migration strategy, library choice, scope). A prose question gets a prose answer and is lost; a decision card is answerable in one click, blocks safely, and leaves a record. Rich blocks turn the transcript into the place where work is actually reviewed, not just described.

---

### 5.15 Workflows — one editor; the block mix decides deterministic vs LLM (C, N)

#### 5.15.1 The difference, in plain terms

Workflow and deterministic automation are **the same graph engine and the same editor** — same validation, versioning, runs and audit. The distinction is not a mode switch or a second screen; it is **which block types the user drops onto the canvas**:

- Drop only `trigger`, `command`, `branch`, `notify` → the flow is **deterministic**: it never calls a model, the same trigger always produces the same result, every step is a command you could run yourself, and it costs **$0 in tokens** (sync, builds, migrations, releases, anything you must replay byte-for-byte).
- Drop an `llm`, `agent` or `human-gate` block into the same canvas → it becomes a **workflow** that is allowed to *think*, because the path can depend on a model's output. Each LLM/agent block declares its model, cheap fallback, budget, timeout, retries and exit condition, and a human gate can stop the graph before anything destructive.

So “deterministic vs workflow” is a property of the blocks chosen, not a destination. A deterministic flow can gain a single LLM block and become a workflow with **no rewrite and no migration** — and a workflow can be made cheaper by swapping an LLM block for a deterministic one. The editor shows a live, block-derived badge (`deterministic · $0 tokens` when no LLM/agent block is present, `workflow · per-block budget` otherwise) so the user always knows which one they built.

#### 5.15.2 The editor (one screen)

One screen of the workflow editor: a typed canvas with a full block palette and an inspector that states the model routing, cheap fallback, budget and exit condition for the selected block.

![Workflow editor — one canvas, any block type](images/workflow.png)

- The canvas header carries the **derived mode badge**, block count, gate count and a **per-run cost cap**.
- Each block is typed by color and pill: `LLM` (violet), `AGENT` (brand), `HUMAN` (amber), `DETERMINISTIC` block (green), `TRIGGER` (cyan), `BRANCH` (green).
- The palette offers every block type at once; there is no mode you must pick before you start.
- The inspector shows the selected block’s **prompt/instruction** (LLM/agent) or **verbatim command + exit contract** (deterministic), the **routing stack** (block → cheap → fallback → agent → global), budget & exit, output schema, and the inherited **runner**.
- A prompt block links to **“Open in prompt evaluation”** (§5.17) so a model block’s prompt can be tested on a dataset before publish.
- A deterministic block shows its guarantees inline: `0 tokens · byte-for-byte · audit = command + exit + logs`, with the last-run command/exit trace.

#### 5.15.3 At a glance

| Property | Deterministic flow (no LLM/agent block) | Workflow (has LLM/agent block) | Ad-hoc chat |
|:--|:--|:--|:--|
| Blocks | trigger, command, branch, notify | + llm, agent, human-gate | none (free turn) |
| Repeatable | exact (byte-for-byte) | bounded by block contracts | not guaranteed |
| Cost | $0 tokens | per-block budget | per-turn |
| Human gates | optional | first-class block | approval cards |
| Best for | sync, builds, migrations, releases | triage, decomposition, coding with review | exploration, one-offs |
| Audit | command + exit code + logs | block graph + evidence | transcript |

**Why it matters**
“Deterministic vs workflow” is the central mental model of the product, and the safest way to express it is **the blocks you add, not a separate screen you can pick wrong**. A single editor with the full palette means a user cannot land in the “wrong” mode, cannot be blocked from adding an LLM block to a deterministic flow, and always sees a live badge of what they built. The guarantees stay explicit — a flow with no LLM/agent block is labelled `$0 tokens · byte-for-byte` — so users neither distrust automation (“is it calling a model?”) nor over-pay for deterministic work.

---

### 5.16 Evals — management, execution, results (C, N)

**Purpose:** make quality a measurable, gated, first-class quantity. A suite binds a *target* (an agent, a workflow LLM node, or a plain prompt), a *frozen dataset*, a set of *graders* and a *regression gate*; runs are executed against real providers or recorded fixtures and every result is attributable to a model, runner and prompt revision.

Evals is a top-level destination (`/evals`) because it is the counterweight to cost: without it, "cheaper model" and "new prompt" are unprovable changes. It reuses the §5.12 provider/routing model and the §5.8 cost ledger rather than inventing parallel concepts.

#### 5.16.1 Evals management

The suite list is the home: pass-rate badges per suite, last-run age and target kind, plus a dataset library. The detail view is tabbed (Overview / Cases / Runs / Datasets / Graders / Settings) and the overview shows the suite definition — target, model under test, dataset version, graders, regression gate and schedule — with a live run table.

![Evals — suite management](images/evals.png)

- **Suite = target + dataset + graders + gate.** This is the unit a plugin can contribute (`evalGrader`, `evalDatasetProvider`) and the unit a CI/webhook can trigger.
- **Datasets are versioned and frozen** (`jira-history-2026 · v4`); a run pins the dataset revision so a score is always reproducible.
- **Regression gate** is explicit: “block publish if pass-rate drops > 3% vs baseline v2.3” — this is what makes evals *control*, not just reporting.
- **Schedule/triggers:** on prompt change and nightly, so prompt edits and model swaps cannot ship unmeasured.
- Management responsibilities covered: create/duplicate a suite, edit graders and gate, freeze a dataset version, list and filter runs, and open any run.

#### 5.16.2 Evals execution

A run is a live, streamed execution surface: a case list (pass / fail / running / queued) on the left, a per-case **trace** in the middle (input → model output → each grader's score → judge note) and a run trace of events. The run bar shows progress, pass counts, spend and the model/runner.

![Evals — run execution](images/eval-execution.png)

- **Execution is the same event stream as a normal agent run** (SSE, §5.13), so cost, latency and approvals are consistent with the rest of the product.
- Each case shows the **ground truth vs actual**, each grader with its own score, and a judge note explaining the failure — the reviewer does not have to re-derive why it failed.
- Controls: stop, re-run failed, and (from a case) open the exact model call. A budget warn fires when the run approaches its cap.
- Execution responsibilities covered: start a run, watch it live, inspect any case, re-run failures, stop, and see spend in real time.

#### 5.16.3 Evals results

Results is the decision surface: headline tiles (pass rate, weighted score, gate PASS/FAIL, cost/run), a **model / prompt comparison** table on the same frozen dataset, a score trend, a score distribution with failures-by-grader, and a failing-cases table.

![Evals — results and comparison](images/eval-results.png)

- The comparison table makes the tradeoff legible: best pass-rate, best cost, best latency, and Δ vs baseline — so "promote opus" vs "keep haiku" is an evidence-backed choice.
- **Gate state is prominent** (PASS / FAIL) and blocks publish when the regression threshold is crossed.
- Results are exportable (report) and promotable ("Promote prompt v7") — the bridge to §5.17 and to the workflow/agent target.
- Results responsibilities covered: compare variants/models, confirm or fail a gate, drill into failing cases, export a report, and promote a winning configuration.

---

### 5.17 Prompt evaluation — the promptmetheus-style playground (C, N)

**Purpose:** let a user test and improve a prompt *where they write it*. From the chat prompt input ("Evaluate this prompt") or from a workflow LLM node ("Open in prompt evaluation"), the user lands on a playground that compares prompt variants across models on a frozen dataset and promotes the winner back to the target.

![Prompt evaluation — variants, opened from a prompt input](images/prompt-eval.png)

- **Entry points:** the composer "Evaluate" action and the LLM-node inspector both route to `/evals/prompt` with the current prompt pre-filled — the sidebar shows the "Opened from the chat prompt input" breadcrumb.
- **Variants** (A baseline, B few-shot + rules, …) are edited side-by-side with a **diff view**; each variant runs against the same frozen dataset with a chosen model set (haiku / gpt-5-mini / gemini-flash).
- **Live comparison** is promptmetheus-style: a variant×model table (pass, score, cost/run, p50, verdict), a "Case fixed" panel showing A vs B outputs on the case that changed, and a "Where B regressed" panel so wins are never traded silently for losses.
- **Promotion** writes the winning variant back to the workflow node / agent and re-runs the gating suite (§5.16) before it can ship — so "improving a prompt" is a measured, reversible edit, not a hunch.
- The same screen is the authoring home for a plain `prompt`-kind eval suite (no agent/workflow target), which is how a user can evaluate a prompt before it belongs to anything.

**Why it matters**
Prompt quality is the highest-leverage and least-measured part of an agentic product. A prompt playground that opens from the prompt field, compares variants on a frozen set and promotes the winner keeps prompt iteration on the same evidence standard as code — and it closes the loop between authoring (§5.12/§5.13), measurement (§5.16) and cost (§5.8).

---

## 6. Component and design-token recommendations

### 6.1 Token layers and the decaf (`dcf`) rebrand

Keep the existing three layers and add nothing that bypasses them:

1. **Primitive tokens** (`--dcf-*` palette/scale/type/motion) — owned by the theme.
2. **Semantic aliases** (`--dcf-alias-*`) — the only tokens feature code may consume.
3. **Plugin-private tokens** (`--dcf-plugin-<id>-*`) — declared on `[data-plugin-id="<id>"]` only.

> **Rev 2 — naming.** The current tree still carries the copied upstream `--dsw-*` / `--dsh-*` / `--ds-plugin-*` names. Because this is the decaf harness, the contract is rebranded to **`--dcf-*`**. The rename is a Phase 0 codemod with a compatibility alias layer so existing SCSS keeps working during the transition:

| Current (upstream names) | Proposed (decaf) | Notes |
|:--|:--|:--|
| `--dsw-alias-*` | `--dcf-alias-*` | semantic layer; the only tokens feature code may use |
| `--dsw-*` (palette/scale/type) | `--dcf-*` | primitive layer |
| `--dsh-*` (font/behavior vars) | `--dcf-*` (e.g. `--dcf-font-family-text`) | rebranded, not removed |
| `--ds-plugin-<id>-*` | `--dcf-plugin-<id>-*` | plugin-private namespace |
| `data-dsh-*` / `data-harness-plugin-theme` | keep attribute names; map host tokens | behavior attributes are not part of the visual contract |

During Phase 0 the theme defines both sets:

```scss
:root {
  --dcf-alias-bg-base: #ffffff;
  /* bridge: old names resolve to the new ones while features migrate */
  --dsw-alias-bg-base: var(--dcf-alias-bg-base);
}
```

A stylelint rule then blocks any new `--dsw-*`/`--dsh-*`/`--ds-plugin-*` usage in feature code; the bridge and the compatibility aliases are removed once the codemod is complete. Implementation identifiers such as `ngx-decaf-dsw-sidebar` are class/component names, not tokens, and are renamed separately only if desired.

New semantic families required by this proposal (all under `--dcf-alias-*` so plugin themes can override them):

| Family | Examples | Use |
|:--|:--|:--|
| Surface | `bg-base`, `bg-app`, `bg-layer-1..3`, `bg-hover`, `bg-overlay` | Shell, cards, drawers |
| Text | `label-primary`, `label-secondary`, `label-tertiary`, `label-inverted` | Typography |
| Border | `border-l1..l4`, `border-selected` | Dividers, focus |
| Brand | `brand-primary`, `brand-primary-hover`, `brand-soft` | Actions, active nav |
| State | `state-success-*`, `state-warning-*`, `state-error-*`, `state-info-*` | Pills, toasts |
| Code | `code-bg`, `code-diff-added`, `code-diff-deleted` | Editor, diffs |
| Data viz | `chart-1..6`, `chart-grid` | Usage charts, graph |
| Elevation | `shadow-1..3` | Cards, popovers, modals |
| Motion | `motion-fast`, `motion-base`, `motion-ease` | Transitions |

The current theme already exposes many of these (`--dcf-alias-code-diff-added`, `--dcf-alias-chart-*`, etc.); the proposal formalizes them into a documented subset and a lint rule.

### 6.2 SCSS contract

```scss
// Feature styles consume semantic tokens only.
.harness-board__card {
  background: var(--dcf-alias-bg-base);
  border: 1px solid var(--dcf-alias-border-l1);
  border-radius: var(--dcf-alias-radius-lg, 12px);
  box-shadow: var(--dcf-alias-shadow-1);
  color: var(--dcf-alias-label-primary);
  transition: box-shadow var(--dcf-alias-motion-fast) ease-out;

  &:hover { background: var(--dcf-alias-bg-hover); }
  &[data-state="running"] { border-color: var(--dcf-alias-brand-primary); }
  &[data-state="error"] { border-color: var(--dcf-alias-state-error-primary); }
}
```

Forbidden in feature code: hex values, `white`/`black`, raw palette variables, hard-coded radii/elevations, local dark-mode overrides. Enforce with stylelint + a small custom rule or code review checklist.

### 6.3 Component inventory

**Primitives (reuse or build once)**
`Button` (primary/secondary/ghost/danger, sizes), `IconButton`, `Pill`/`Badge`, `Card`, `Tabs`/`SegmentedControl`, `Input`/`Textarea`/`Select`, `Toggle`, `Checkbox`, `Slider`, `Tooltip`, `Popover`, `Menu`, `Dialog`/`Sheet`, `Toast`, `Banner`, `EmptyState`, `Skeleton`, `Spinner`, `Avatar`/`AgentAvatar`, `Meter`, `ProgressRing`, `Kbd`, `Breadcrumb`, `SearchField`, `FilterChip`, `DataTable`, `Timeline`, `Tree`, `CodeBlock`, `DiffViewer`, `Chart` (line/bar/donut), `GraphCanvas`.

**Domain components**
`SessionRow`, `Transcript`, `MessageBubble`, `ReasoningBlock`, `ToolCallCard`, `DiffCard`, `ArtifactCard`, `RunGraphMini`, `Composer`, `SkillsBar`, `DeliverablesStrip`, `TaskCard`, `TaskDrawer`, `BoardColumn`, `SubtaskGraph`, `AgentCard`, `AgentEditor`, `WorkflowNode`, `WorkflowCanvas`, `PluginCard`, `ContributionTree`, `SettingsSection`, `BudgetCard`, `UsageChart`, `ApprovalCard`, `TerminalTabs`, `CreatorPlan`, `PreviewFrame`, `EvalSuiteCard`, `EvalSuiteDefinition`, `EvalCaseList`, `EvalCaseTrace`, `EvalGraderRow`, `EvalRunBar`, `EvalComparisonTable`, `EvalScoreTrend`, `EvalScoreDistribution`, `PromptVariantEditor`, `PromptVariantDiff`, `PromptVariantCompare`, `ModelRoutingStack`.

**Component rules**
- Standalone Angular components, `OnPush`, signals for state, `inject()` for dependencies.
- Inputs are `input()`/`model()` signals; outputs are `output()`.
- No component reads a global store directly unless it is a page/shell; pass data in.
- Every component has a loading, empty, error and disabled state.
- Every interactive element has a visible focus style and an accessible name.
- Text is never hard-coded in templates; use `translate` / `translateFallback`.

---

## 7. Plugin/slot extension model (scale to v2)

### 7.1 What exists and what must be added

The v1 plane (preserve exactly):

- Manifest: `package.json#decaf.plugin` with `bundles | entry`, `apiVersion`, `id`, `capabilities`, `dependsOn`.
- Contribution kinds: `panel`, `page`, `flow`, `theme`, `locale`, `generator`, `llmProvider`.
- Catalog: `GET /plugins/ui-contributions` + SSE `plugin.catalog`, revisioned deltas, owner-partitioned.
- Client slots: `sidebar`, `dock`, `chat-region`, `pages`, `desktop.overlay` (+ dotted descendants).
- Rendering: `NgxRenderingEngine` + `ngx-decaf-model-renderer`; build-time components pinned in `dynamic-components.ts`.
- Isolation: per-contribution error boundary, CSP fallback, theme token allowlist, namespaced i18n.

Add in v2 (no removal, no break):

| Kind | Payload | Where it mounts | Why |
|:--|:--|:--|:--|
| `command` | `{ id, title, group, keybinding?, icon?, handler/model }` | Command palette, shortcuts, menus | Every feature needs an entry point; without it, plugins can only occupy space |
| `settings` | `{ id, title, icon?, order, model? , renderer? }` | Settings nav + detail slot | Settings must scale without core edits |
| `inspectorTab` | `{ id, title, icon?, order, model?, renderer? }` | Inspector tab strip | Contextual plugin views (usage, memory, checks) |
| `boardSource` | `{ id, title, sync, mapping }` | Board intake + sync | Jira/GitHub/Linear become plugins, not core |
| `boardColumn` | `{ id, title, order, accepts }` | Board columns | Custom workflows (e.g., "Blocked on design") |
| `usageWidget` | `{ id, title, order, renderer }` | Usage dashboard grid | Cost views per provider/plugin |
| `toolbarAction` | `{ id, surface, title, icon, order, handler }` | Top bar / editor / board | Contextual actions |
| `statusItem` | `{ id, surface, order, renderer }` | Status bar / top bar | Live signals (indexing, sync, budget) |
| `modelProvider` | `{ id, title, models[], limits, auth }` | Settings/Models, agent + block model pickers | Providers become pluggable without core edits |
| `harnessRunner` | `{ id, title, binary, versionCmd, capabilities, stream }` | Extensions/Runners, assignment inspector | Codex/Claude/opencode and future CLIs |
| `chatCard` | `{ id, title, match, renderer \| model }` | Transcript rich blocks + decision cards | New in-chat decision/graph/table renderers |
| `evalGrader` | `{ id, title, kind: "exact"\|"schema"\|"llm-judge"\|"custom", score, config }` | Eval suite grader picker + run scoring | Quality checks become pluggable without core edits |
| `evalDatasetProvider` | `{ id, title, sync, mapping }` | Evals datasets library | Datasets from Jira/GitHub/files become plugins |
| `theme` (extend) | existing | existing | Unchanged |
| `locale` (extend) | existing | existing | Unchanged |
| `llmProvider` (extend) | existing | existing | Unchanged |

New slot roots to add **under the same `apiVersion: 2`**: `rail`, `topbar`, `composer`, `inspector`, `board`, `studio`, `usage`, `settings`. Keep the v1 five frozen.

> **Version policy (rev 2):** the manifest `apiVersion` **stays `2`** while the system is still being designed — no minor or major bump. The "v2" in this document is the *generation name of the contribution model*, not a manifest version increment. All rev-2 kinds are additive registrations under `apiVersion: 2`.

### 7.2 Manifest example

```json
{
  "name": "@acme/harness-jira",
  "version": "0.4.0",
  "decaf": {
    "plugin": {
      "id": "acme.jira",
      "apiVersion": 2,
      "readme": "README.md",
      "capabilities": ["board.source", "command", "settings", "inspectorTab"],
      "dependsOn": { "harness.workflow": "^1.2.0" },
      "bundles": ["./dist/bundle.js"]
    }
  }
}
```

### 7.3 Server contribution registration

```ts
// plugins/jira/src/backend/bundle.ts
import type { HarnessBundle, BundleContext } from "@decaf-ts/harness/plugins";

export const jiraBundle: HarnessBundle = {
  name: "acme.jira",
  register(ctx: BundleContext) {
    ctx.effect(
      ctx.contributions!.registerBoardSource({
        kind: "boardSource",
        id: "acme.jira",
        pluginId: "acme.jira",
        title: "Jira",
        order: 10,
        mapping: {
          title: "fields.summary",
          description: "fields.description",
          priority: "fields.priority.name",
          externalId: "key",
        },
        async sync(projectKey: string) {
          return jiraClient.search(`project = ${projectKey} AND status != Done`);
        },
      })
    );

    ctx.effect(
      ctx.contributions!.registerCommand({
        kind: "command",
        id: "acme.jira.sync",
        pluginId: "acme.jira",
        title: "Sync Jira tickets",
        group: "Integrations",
        icon: "sync",
      })
    );
  },
};

export default jiraBundle;
```

### 7.4 Client catalog reconciliation (existing pattern, extended)

```ts
// src/client/app/plugins/contribution-registry.ts (extended)
@Injectable({ providedIn: "root" })
export class ContributionRegistry {
  private readonly state = signal<ContributionCatalog>(EMPTY_CATALOG);
  private revision = -1;

  readonly commands = computed(() =>
    this.state().commands.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  );
  readonly settingsSections = computed(() =>
    this.state().settings.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  );

  async start(): Promise<void> {
    const first = await this.api.getCatalog();
    this.reconcile(first);
    this.disposeStream = this.api.streamCatalog((change) => {
      if (change.rev <= this.revision) return;
      void this.api.getCatalog().then((catalog) => this.reconcile(catalog));
    });
  }

  private reconcile(next: ContributionCatalog): void {
    if (next.catalogRevision <= this.revision) return;
    this.revision = next.catalogRevision;
    this.state.set(next);
  }

  dispose(): void {
    this.disposeStream?.();
    this.state.set(EMPTY_CATALOG);
    this.revision = -1;
  }
}
```

### 7.5 Slot host component

A single generic outlet replaces per-feature mounting code. Dotted descendant matching is already implemented in `pluginSlotMatches`; reuse it.

```ts
@Component({
  selector: "decaf-slot",
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    @for (entry of contributions(); track entry.key) {
      <ng-container *ngTemplateOutlet="renderer; context: { $implicit: entry }" />
    }
    <ng-template #renderer let-entry>
      <ngx-decaf-contribution-renderer [contribution]="entry" />
    </ng-template>
  `,
})
export class DecafSlotComponent {
  private readonly registry = inject(ContributionRegistry);
  readonly slot = input.required<string>();
  readonly contributions = computed(() =>
    this.registry.bySlot(this.slot())
  );
}
```

### 7.6 Command registry

```ts
export interface HarnessCommand {
  id: string;
  title: string;
  group?: string;
  icon?: string;
  keybinding?: string;
  run: (ctx: CommandContext) => void | Promise<void>;
  when?: (ctx: CommandContext) => boolean;
}

@Injectable({ providedIn: "root" })
export class CommandRegistry {
  private readonly core = signal<HarnessCommand[]>([]);
  private readonly contributed = computed(() => this.contributions.commands()
    .map((c) => this.fromContribution(c)));

  readonly commands = computed(() => [...this.core(), ...this.contributed()]);
  readonly visible = computed(() => this.commands().filter((c) => c.when?.(this.ctx()) ?? true));

  register(command: HarnessCommand): () => void {
    this.core.update((list) => [...list, command]);
    return () => this.core.update((list) => list.filter((c) => c.id !== command.id));
  }

  async execute(id: string): Promise<void> {
    const command = this.commands().find((c) => c.id === id);
    if (!command) throw new HarnessError(`Unknown command: ${id}`, "UnknownCommandError", 404);
    await command.run(this.ctx());
  }
}
```

Core commands to register in Phase 0: `nav.sessions`, `nav.workspaces`, `nav.projects`, `nav.board`, `nav.graph`, `nav.studio`, `nav.extensions`, `nav.usage`, `nav.settings`, `session.new`, `session.search`, `task.new`, `task.decompose`, `run.stop`, `theme.toggle`, `language.toggle`, `creator.open`, `help.shortcuts`.

### 7.7 Settings sections

```ts
// core settings
const sections = computed(() => [
  { id: "general", title: "General", order: 10 },
  { id: "models", title: "Models & routing", order: 20 },
  { id: "credentials", title: "Credentials", order: 30 },
  { id: "integrations", title: "Integrations", order: 40 },
  ...this.contributions.settingsSections(),
]);
```

```html
<nav class="harness-settings__nav" aria-label="Settings sections">
  @for (section of sections(); track section.id) {
    <a
      class="harness-settings__nav-item"
      [routerLink]="['/settings', section.id]"
      routerLinkActive="is-active"
    >
      <span class="icon" aria-hidden="true">{{ section.icon }}</span>
      {{ section.title }}
    </a>
  }
</nav>
<decaf-slot [slot]="'settings.section:' + activeSection()" />
```

### 7.8 Themes and i18n (preserve the policy)

A plugin theme remains **data + CSS only** and must satisfy `validateThemeCss`:

```css
:root[data-harness-plugin-theme="acme.ocean"] {
  --dcf-alias-brand-primary: #2f7fd4;
  --dcf-alias-brand-primary-hover: #2a71bf;
  --dcf-alias-bg-base: #f7fbff;
}
```

Host tokens outside the active selector are rejected; unscoped `:root` rules are rejected; plugin-private tokens use `--dcf-plugin-acme-ocean-*` on `[data-plugin-id="acme.ocean"]`. Locales merge through `PluginI18nService` with the existing `{lang}` / `<lang>.json` / language-map resolution.

### 7.9 Scaling rules

- **Owner partitioning:** catalog keys include `pluginId`; two plugins may use the same `kind:id`.
- **Deterministic ordering:** `order`, then `weight`, then registration sequence; stable across reloads.
- **Disposal:** every registration returns an idempotent disposer; disable/uninstall removes only that plugin's entries and re-renders affected slots.
- **Failure isolation:** one contribution that throws must not blank a page; the error boundary shows a retry/disable card and logs with the plugin id.
- **Version negotiation:** unknown contribution kinds are ignored with a warning, never crash the client. During the design phase `apiVersion` stays `2`; additive kinds (including `modelProvider`, `harnessRunner`, `chatCard`) register under it. Versioned negotiation is deferred until the contract is frozen, and when it resumes a minor bump may add roots while a major bump may change payloads.
- **Trust:** v1 is process trust (documented in `PLUGIN_TRUST_MODEL`); the UI must display it. A future sandbox tier gets a distinct badge and permission list.
- **Testing:** every new kind gets a catalog round-trip test (server), a reconciliation test (client), and a fixture screenshot.

---

## 8. Concrete Angular / TypeScript / SCSS snippets

### 8.1 Shell with rail + context + inspector

```ts
@Component({
  selector: "harness-app-shell",
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DecafSlotComponent, CommandPaletteComponent],
  templateUrl: "./app-shell.component.html",
  styleUrl: "./app-shell.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShellComponent {
  private readonly nav = inject(NavigationService);
  private readonly palette = inject(CommandPaletteService);
  readonly collapsed = signal(false);
  readonly inspectorOpen = signal(true);
  readonly destinations = this.nav.destinations;
  readonly active = this.nav.activeDestination;

  constructor() {
    this.nav.bindKeyboardShortcuts();
  }

  toggleSidebar(): void { this.collapsed.update((v) => !v); }
  openPalette(): void { this.palette.open(); }
}
```

```html
<a class="skip-link" href="#main">Skip to content</a>
<div class="harness-shell" [class.is-sidebar-collapsed]="collapsed()">
  <nav class="harness-rail" aria-label="Primary">
    <a class="harness-rail__brand" routerLink="/chat" aria-label="Decaf Harness">◈</a>
    @for (item of destinations(); track item.id) {
      <a
        class="harness-rail__item"
        [routerLink]="item.route"
        routerLinkActive="is-active"
        [attr.aria-current]="active() === item.id ? 'page' : null"
        [attr.title]="item.title"
      >
        <span aria-hidden="true">{{ item.icon }}</span>
        <span class="sr-only">{{ item.title }}</span>
      </a>
    }
    <div class="harness-rail__spacer"></div>
    <a class="harness-rail__item" routerLink="/settings" aria-label="Settings">⚙</a>
    <decaf-slot slot="rail" />
  </nav>

  <aside class="harness-sidebar" aria-label="Context">
    <decaf-slot [slot]="active() + '.sidebar'" />
  </aside>

  <main id="main" class="harness-main">
    <header class="harness-topbar">
      <harness-breadcrumb />
      <decaf-slot slot="topbar" />
      <div class="harness-topbar__spacer"></div>
      <button type="button" class="harness-topbar__palette" (click)="openPalette()">
        <span aria-hidden="true">⌕</span> Search
        <kbd>⌘K</kbd>
      </button>
    </header>
    <router-outlet />
  </main>

  <aside class="harness-inspector" [class.is-closed]="!inspectorOpen()" aria-label="Inspector">
    <decaf-slot [slot]="active() + '.inspector'" />
  </aside>

  <decaf-desktop-overlay />
  <harness-command-palette />
</div>
```

### 8.2 Command palette (accessible)

```ts
@Component({
  selector: "harness-command-palette",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="palette-backdrop" (click)="close()"></div>
      <div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <input
          #search
          class="palette__input"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
          placeholder="Search commands, sessions, tasks, files…"
          aria-controls="palette-results"
          aria-activedescendant="palette-option-0"
        />
        <ul id="palette-results" role="listbox">
          @for (result of results(); track result.id; let i = $index) {
            <li
              [id]="'palette-option-' + i"
              role="option"
              [attr.aria-selected]="i === selected()"
              (click)="run(result)"
            >
              <span class="icon">{{ result.icon }}</span>
              <span class="palette__title">{{ result.title }}</span>
              @if (result.keybinding) { <kbd>{{ result.keybinding }}</kbd> }
            </li>
          } @empty {
            <li class="palette__empty">No matches</li>
          }
        </ul>
      </div>
    }
  `,
})
export class CommandPaletteComponent {
  private readonly commands = inject(CommandRegistry);
  private readonly search = inject(SearchService);
  readonly open = signal(false);
  readonly query = signal("");
  readonly selected = signal(0);
  readonly results = computed(() =>
    this.search.query(this.query(), this.commands.visible())
  );

  constructor() {
    this.commands.bind("Mod+K", () => this.open.set(true));
  }

  close(): void { this.open.set(false); this.query.set(""); }
  run(result: CommandResult): void { this.close(); void result.run(); }
}
```

### 8.3 Board task model (decorated, plugin-safe)

```ts
@uimodel("ngx-decaf-crud-form", { class: "harness-task-model", cols: 2 })
@model()
export class HarnessTask extends Model {
  @pk() id!: string;
  @required() @prop() title!: string;
  @prop() description?: string;
  @prop() column!: TaskColumn;
  @prop() priority!: TaskPriority;
  @prop() source?: TaskSource;          // plugin-provided source id
  @prop() externalId?: string;
  @prop() assigneeAgentId?: string;
  @prop() parentTaskId?: string;
  @prop() dependencyIds!: string[];
  @prop() estimateUsd?: number;
  @prop() actualUsd?: number;
  @prop() state!: TaskState;
  @prop() createdAt!: string;
  @prop() updatedAt!: string;
}
```

Board columns are derived from core + contributed `boardColumn` entries, so a plugin can add "Blocked on design" without touching the page.

### 8.4 Run graph mini (inspector)

```ts
@Component({
  selector: "harness-run-graph",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="run-graph" aria-label="Task steps">
      @for (node of nodes(); track node.id) {
        <li class="run-graph__node" [attr.data-state]="node.state" [style.--depth]="node.depth">
          <span class="run-graph__dot" aria-hidden="true"></span>
          <span class="run-graph__title">{{ node.title }}</span>
          <span class="run-graph__cost">{{ node.cost | currency: 'USD' }}</span>
        </li>
      }
    </ol>
  `,
})
export class RunGraphMiniComponent {
  readonly nodes = input.required<RunNode[]>();
}
```

### 8.5 Usage meter with budget semantics

```ts
@Component({
  selector: "harness-budget-meter",
  standalone: true,
  template: `
    <div class="budget" [attr.data-state]="state()">
      <div class="budget__labels">
        <span>{{ label() }}</span>
        <b>{{ spent() | currency: 'USD' }} / {{ cap() | currency: 'USD' }}</b>
      </div>
      <div
        class="budget__track"
        role="meter"
        [attr.aria-valuemin]="0"
        [attr.aria-valuemax]="cap()"
        [attr.aria-valuenow]="spent()"
        [attr.aria-label]="label() + ' budget'"
      >
        <span class="budget__fill" [style.width.%]="percent()"></span>
      </div>
      @if (state() === 'warning') {
        <p class="budget__hint" role="status">Approaching the cap — runs will stop at 100%.</p>
      }
    </div>
  `,
})
export class BudgetMeterComponent {
  readonly label = input.required<string>();
  readonly spent = input.required<number>();
  readonly cap = input.required<number>();
  readonly percent = computed(() => Math.min(100, (this.spent() / this.cap()) * 100));
  readonly state = computed(() => this.percent() >= 100 ? "over" : this.percent() >= 80 ? "warning" : "ok");
}
```

### 8.6 Responsive shell SCSS

```scss
.harness-shell {
  display: grid;
  grid-template-columns: 64px 272px minmax(0, 1fr) 336px;
  grid-template-areas: "rail sidebar main inspector";
  height: 100dvh;
  background: var(--dcf-alias-bg-app);

  &[data-inspector="closed"] { grid-template-columns: 64px 272px minmax(0, 1fr); }
  &[data-sidebar="collapsed"] { grid-template-columns: 64px minmax(0, 1fr) 336px; }
}

@media (max-width: 1280px) {
  .harness-shell { grid-template-columns: 64px 248px minmax(0, 1fr); }
  .harness-inspector { position: fixed; inset-block: 0; inset-inline-end: 0; width: min(360px, 92vw); }
}

@media (max-width: 768px) {
  .harness-shell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) 56px;
    grid-template-areas: "main" "rail";
  }
  .harness-rail {
    flex-direction: row;
    justify-content: space-around;
    border-block-start: 1px solid var(--dcf-alias-border-l1);
    border-inline-end: 0;
  }
  .harness-sidebar, .harness-inspector { position: fixed; inset: 0; width: 100%; }
}
```


### 8.7 Provider routing (decorated model)

```ts
export type RoutingLevel = "global" | "agent" | "block";

@model()
export class HarnessModelRoute extends Model {
  @pk() id!: string;
  @prop() level!: RoutingLevel;
  @prop() ownerId!: string;              // agentId or block id; "*" for global
  @prop() providerId!: string;
  @prop() modelId!: string;
  @prop() role!: "primary" | "cheap" | "fallback";
  @prop() priority!: number;             // fallback order
  @prop() maxCostUsd?: number;
  @prop() escalateOnLowConfidence?: boolean;
}

// Resolution: most specific wins, then priority.
export function resolveRoutes(routes: HarnessModelRoute[], ctx: { agentId: string; blockId?: string }) {
  const score = (r: HarnessModelRoute) =>
    r.level === "block" && r.ownerId === ctx.blockId ? 3 :
    r.level === "agent" && r.ownerId === ctx.agentId ? 2 : 1;
  const ranked = routes.slice().sort((a, b) => score(b) - score(a) || a.priority - b.priority);
  return {
    primary: ranked.find((r) => r.role === "primary"),
    cheap: ranked.find((r) => r.role === "cheap"),
    fallbacks: ranked.filter((r) => r.role === "fallback").sort((a, b) => a.priority - b.priority),
  };
}
```

### 8.8 Decision card in the transcript

```ts
export interface ChatDecision {
  id: string;
  question: string;
  options: { id: string; title: string; consequence: string; costUsd?: number }[];
  recommendationId?: string;
  blocking: boolean;
  chosenOptionId?: string;
  decidedBy?: string;
  decidedAt?: string;
}
```

```html
<section class="decision" role="group" aria-labelledby="decision-title">
  <h3 id="decision-title" class="decision__head">◆ Decision needed · {{ decision().question }}</h3>
  @for (option of decision().options; track option.id) {
    <button
      class="decision__option"
      [attr.aria-pressed]="option.id === selected()"
      (click)="select(option.id)"
    >
      <span class="decision__title">{{ option.title }}</span>
      <span class="decision__consequence">{{ option.consequence }}</span>
    </button>
  }
  <div class="decision__actions">
    <button class="btn" (click)="discuss()">Discuss</button>
    <button class="btn primary" [disabled]="!selected()" (click)="approve()">Approve</button>
  </div>
</section>
```

### 8.9 Harness runner adapter

```ts
export interface HarnessRunner {
  id: string;
  title: string;
  probe(): Promise<{ version: string; healthy: boolean; auth: "ok" | "missing" }>;
  run(input: RunnerRunInput): AsyncIterable<AgentStreamEvent>; // same AI-SDK shape as native
}

// Registration is a contribution, so a new CLI is a plugin, not a core edit.
ctx.contributions!.registerHarnessRunner({
  kind: "harnessRunner",
  id: "opencode",
  pluginId: "harness.opencode",
  title: "opencode",
  binary: "opencode",
  versionCmd: ["--version"],
  capabilities: ["stream", "tools", "mcp", "subagents"],
  stream: opencodeStreamAdapter,
});
```

### 8.10 Cost attribution row

```ts
@model()
export class HarnessCostRow extends Model {
  @pk() id!: string;
  @prop() runId!: string;
  @prop() sessionId!: string;
  @prop() taskId!: string;
  @prop() projectId!: string;
  @prop() agentId!: string;
  @prop() runnerId!: string;
  @prop() providerId!: string;
  @prop() modelId!: string;
  @prop() inputTokens!: number;
  @prop() outputTokens!: number;
  @prop() cacheReadTokens!: number;
  @prop() costUsd!: number;             // computed from an immutable price snapshot
  @prop() retryOf?: string;
  @prop() createdAt!: string;
}
```

### 8.11 Eval suite, dataset revision and grader scoring

```ts
@model()
export class HarnessEvalSuite extends Model {
  @pk() id!: string;
  @prop() projectId!: string;
  @prop() title!: string;
  @prop() targetKind!: "agent" | "workflow_node" | "prompt";
  @prop() targetId!: string;
  @prop() datasetId!: string;
  @prop() datasetRevision!: string;          // frozen: a score is never re-interpreted
  @prop() graderIds!: string[];              // ordered; plugin-contributed graders allowed
  @prop() baselineRunId?: string;
  @prop() regressionThreshold!: number;      // e.g. 0.03 (block if pass drops > 3%)
  @prop() gatePolicy!: "block" | "warn" | "off";
  @prop() schedule?: string;                  // cron: nightly + on prompt change
}

export interface HarnessEvalGrader {
  id: string;
  kind: "exact" | "schema" | "llm-judge" | "custom";
  weight: number;
  score(input: unknown, output: unknown, expected: unknown, ctx: HarnessCtx): Promise<number>; // 0..1
}

export function weightedScore(graders: HarnessEvalGrader[], scores: number[]): number {
  const totalWeight = graders.reduce((s, g) => s + g.weight, 0);
  return scores.reduce((s, v, i) => s + v * graders[i].weight, 0) / totalWeight;
}
```

### 8.12 Prompt-evaluation variant comparison (from a prompt input)

```ts
export interface HarnessPromptVariant {
  id: string;               // "A", "B", …
  label: string;
  prompt: string;
  modelIds: string[];       // compare the same variants across models
}

export interface HarnessVariantResult {
  variantId: string;
  modelId: string;
  pass: number;             // 0..1
  score: number;            // weighted
  costUsd: number;
  p50Ms: number;
  deltaVsBaseline: number;  // score delta, signed
  regressions: { caseId: string; delta: number; reason: string }[];
}

@service()
export class PromptEvalService extends ClientBasedService {
  async compare(
    datasetRevision: string,
    variants: HarnessPromptVariant[],
    suffix?: string,
  ): Promise<HarnessVariantResult[]> {
    // Runs each variant×model over the frozen dataset through the same eval
    // runner as a suite run, then attributes cost through HarnessCostRow.
    return this.runner.runMatrix(datasetRevision, variants, { onEvent: this.stream(suffix) });
  }

  async promote(variantId: string, targetId: string, suffix?: string): Promise<void> {
    // Writes the winning prompt back to the workflow node / agent, then
    // re-runs the gating suite (§5.16) before the change can ship.
    await this.writeBack(variantId, targetId);
    await this.evals.reRunGate(targetId, suffix);
  }
}
```

---

## 9. Responsive and accessibility contract

### 9.1 Breakpoints

| Breakpoint | Layout |
|:--|:--|
| ≥1440px | rail + sidebar + main + inspector (full) |
| 1024–1439px | rail + sidebar + main; inspector overlays |
| 768–1023px | rail collapsed to icons, sidebar toggled, inspector sheet |
| <768px | bottom tab bar, single column, sheets for sidebar/inspector, board horizontal scroll |

### 9.2 Accessibility requirements (target 95–100)

- **Semantics:** one `<main>`, labeled `<nav>` per region, `<aside>` for inspector; headings in order; lists for lists.
- **Keyboard:** every action reachable; `Tab` order follows visual order; `Esc` closes overlays; arrow keys in lists/menus/tabs; palette with `aria-activedescendant`; focus trap in dialogs; skip link.
- **Names:** every icon-only button has `aria-label`; state changes use `aria-live="polite"`; errors use `role="alert"`.
- **Contrast:** text ≥4.5:1, large text ≥3:1, UI boundaries ≥3:1 in both themes.
- **Targets:** ≥44×44 CSS px on touch; ≥24px on desktop with spacing.
- **Motion:** `prefers-reduced-motion` removes transitions and progress animation; no essential information conveyed by motion alone.
- **Zoom:** usable at 200% and 400% reflow; no content loss at 320px width.
- **Forms:** labels tied to inputs, errors associated, no placeholder-only labels.
- **Charts:** data tables or summaries available; color not the only encoding (shape/label too).
- **Testing:** axe-core in Playwright for every page; keyboard-only journey test; Lighthouse a11y ≥95; manual screen-reader smoke (NVDA/VoiceOver) before release.

### 9.3 Performance budget

- LCP < 2.5s on the chat route; route-level code splitting; board/graph lazy-loaded.
- No layout shift from asynchronously mounted contributions: reserve slot min-height and use skeletons.
- Graph canvas virtualizes beyond 200 nodes; transcript virtualizes beyond 200 messages.
- Images/icons inline SVG where possible; no icon font.

---

## 10. Phased roadmap mapped to the existing codebase

> Each phase is independently shippable, ends in a gate, and preserves the working chat surface. Phases 1–5 are ordered by dependency, not by excitement.

### Phase 0 — Shell foundations (1 sprint)

**Goal:** the new chrome without new domains.

- Rail with nine destinations + settings; route scaffolding that redirects unbuilt destinations to a "coming soon" state (or hides them behind a feature flag).
- `AppShellComponent` grid layout, context sidebar slot, inspector shell, top bar, command palette, shortcut registry.
- Navigation service; URL-state helpers; breadcrumb.
- Token rebrand codemod (`dsw`/`dsh`/`ds` → `dcf`) with the compatibility alias bridge; then stylelint rule for the semantic subset.
- Move `/plugins` → `/extensions` with redirect; keep plugin cards working.

**Files:** `src/client/app/shell/*`, `src/client/app/app.routes.ts`, `src/client/app/core/navigation/*` (new), `src/client/app/core/commands/*` (new), `src/client/app/pages/command-palette/*` (new), `src/client/app/core/shortcuts/*` (extend), `src/client/styles.scss`.

**Gate:** existing e2e suites pass; keyboard palette journey; light/dark screenshots at 3 viewports; no visual regression on chat.

### Phase 1 — Board, tasks, graph (2 sprints)

**Goal:** convert intent to delegated work.

- Task model + persistence (server `ModelService`); task events; assignment to agents.
- Board page with columns, cards, drawer, drag-and-drop + keyboard moves.
- Task intake: local creation; plugin `boardSource` interface with a mock source.
- Graph page: DAG layout, runnable/blocked states, run/stop, re-plan diff.
- Agent run linkage: board card ↔ session ↔ run graph ↔ evidence.

**Files:** `src/client/app/pages/board/*` (new), `src/client/app/pages/graph/*` (new), `src/client/app/models/harness-task.model.ts` (new), `src/server/controllers/tasks.controller.ts` (new), `src/server/models/task.ts` (new), `src/plugins/contributions/ContributionRegistry.ts` (add `boardSource`/`boardColumn`), `src/client/app/plugins/slot-vocabulary.ts` (add roots).

**Gate:** create → decompose → run → review → done journey with screenshots; graph cycle prevention test; a11y on board (keyboard drag alternative).

### Phase 1.5 — Providers, runners, rich chat (1–2 sprints)

**Goal:** the model/runner plane and the in-chat decision surface.

- Provider catalog + model catalog; secrets per provider; spend/rate meters.
- Routing policy model (`primary` / `cheap` / `fallback`) with global → agent → block precedence.
- Runner registry + adapters: opencode, Claude Code, Codex CLI, native; health/auth probe.
- Runner assignment in the session/task inspector and workflow block inspector.
- Decision cards (`chatCard` kind) + comparison/table/chart/graph blocks in the transcript.
- Cost rows on every model call; provider limits panel.

**Files:** `src/client/app/pages/settings/providers/*` (new), `src/client/app/pages/extensions/runners/*` (new), `src/client/app/models/harness-model-route.model.ts` (new), `src/client/app/models/harness-cost-row.model.ts` (new), `src/client/app/pages/chat/decisions/*` (new), `src/client/app/plugins/contribution-registry.ts` (new kinds), `src/plugins/types.ts` + `src/plugins/contributions/*` (modelProvider, harnessRunner, chatCard), `src/core/llm/*` (routing), `src/core/usage/*` (new), `src/server/controllers/providers.controller.ts` (new).

**Gate:** switch a task from native → opencode → Claude Code with the same transcript shape; force a rate-limit fallback and show the model switch on the run; answer a blocking decision card; cost rows reconcile to the provider bill export.

### Phase 1.6 — Evals and prompt evaluation (1–2 sprints)

**Goal:** make quality measurable and gated, and put prompt iteration on the same evidence standard as code. Depends on Phase 1.5 (providers, runners, cost rows).

- Eval suite model (target, dataset revision, graders, regression gate, schedule) + dataset library.
- Grader kinds: exact/threshold, JSON-schema validity, LLM-judge rubric; plugin-contributed `evalGrader`.
- Evals destination: management (`/evals`), streams execution (`/evals/:suiteId/runs/:runId`), results/comparison.
- Prompt-evaluation playground (`/evals/prompt`) reached from the chat prompt input and workflow LLM nodes; variant diff, model comparison, promote-back.
- Gate integration: block prompt/model publish on regression; cost rows on every eval case.
- One workflow editor: deterministic vs LLM is just the block mix (no separate deterministic mode or screen).

**Files:** `src/client/app/pages/evals/*` (new: `evals.page`, `eval-run.page`, `prompt-eval.page`), `src/client/app/models/eval-suite.model.ts` + `eval-run.model.ts` + `eval-result.model.ts` (new), `src/server/controllers/evals.controller.ts` (new), `src/core/evals/*` (new: runners, graders, dataset versioning), `src/client/app/pages/studio/*` (Agents tab + one workflow editor), `src/plugins/types.ts` + `src/plugins/contributions/*` (`evalGrader`, `evalDatasetProvider`), `src/client/app/app.routes.ts` (evals routes), `src/client/app/core/shell/rail` (Evals destination).

**Gate:** create a suite on a frozen dataset; run it against two models; fail the regression gate for a worse variant and pass it for a better one; promote a prompt variant from the chat prompt input and re-run the gating suite green.

### Phase 2 — Workspaces and diff coding (2 sprints)

**Goal:** real coding surface.

- Workspace model (repo path, branch, base ref), file tree API (bounded), file read/write with scope guard.
- Editor + diff viewer; changed-files inspector; checks panel (reuse terminal/tests).
- Link sessions and tasks to workspaces; `@` references resolve from the workspace.
- Inline "ask agent to fix this hunk".

**Files:** `src/client/app/pages/workspaces/*` (new), `src/client/app/components/diff/*` (new), `src/server/controllers/workspaces.controller.ts` (new), `src/plugins` files capability integration, `src/client/app/pages/chat/chat.page.ts` (workspace linkage).

**Gate:** open a real file, edit via agent, review diff, accept/reject; no secret exposure; large-file guard.

### Phase 3 — Studio: agents, personas, workflows (2–3 sprints)

**Goal:** orchestration.

- Agent model (persona, model, tools, budget, memory), library + editor.
- Workflow model (nodes/edges/typed), canvas, validation, draft/publish/version.
- Run engine for workflows with LLM + deterministic + human gate nodes; live run view.
- Per-agent tool permissions enforced server-side.

**Files:** `src/client/app/pages/studio/*` (new), `src/client/app/components/graph-canvas/*` (new), `src/server/models/agent.ts`, `src/server/models/workflow.ts` (new), `src/server/controllers/studio.controller.ts` (new), `src/core/agent/*` (extend), `src/core/workflow/*` (new).

**Gate:** author an agent and a 5-node workflow; run it on a sandbox task; human gate blocks; per-node cost recorded; rollback.

### Phase 4 — Integrations, credentials, usage (2 sprints)

**Goal:** trust and control.

- Integrations manager (Jira/GitHub first) using `boardSource`; OAuth/connection state; sync status.
- Credentials service: user scope and project scope; masked UI; rotation; audit.
- Usage telemetry (per run/session/project/model/agent), budgets, pre-call enforcement, alerts, export.
- Settings sections for integrations/secrets/budgets.

**Files:** `src/client/app/pages/extensions/*` (new/refactor of plugins page), `src/client/app/pages/usage/*` (new), `src/client/app/pages/settings/*` (refactor to sectioned), `src/server/controllers/integrations.controller.ts`, `src/server/controllers/usage.controller.ts` (new), `src/core/usage/*` (new).

**Gate:** import a Jira ticket → task; cost cap stops a run; secret never rendered; export matches recorded rows.

### Phase 5 — Creator mode, marketplace, polish (2 sprints)

**Goal:** self-extension and release quality.

- Creator console: request → plan → sandbox build → preview → diff → approve → apply/rollback.
- Marketplace tab: catalog, signatures, install, permissions.
- Memory browser, inbox, audit, onboarding, mobile layout.
- Full a11y and visual gate; performance pass.

**Files:** `src/client/app/pages/creator/*` (new), `src/client/app/pages/extensions/marketplace/*` (new), `src/client/app/core/creator/*` (new), `src/server/controllers/creator.controller.ts` (extend), `src/client/app/pages/inbox/*` (new).

**Gate:** creator adds a real plugin exposing a page, previewed and approved, then rolled back; marketplace install/disable; axe ≥95 on all routes; mobile screenshots.

### Dependency graph

```
Phase 0 ──► Phase 1 ──► Phase 3 ──► Phase 5
   │            │            ▲
   └──► Phase 2 ┘            │
              └──► Phase 4 ──┘
```

Phase 2 and Phase 4 can run in parallel after Phase 0/1 if staffing allows; Phase 3's run engine is a prerequisite for the creator console's workflow integration.

---

## 11. Tradeoffs, assumptions, and open questions

### 11.1 Tradeoffs

| Decision | Alternative | Why chosen |
|:--|:--|:--|
| One shell with rail + inspector | Separate apps per domain | Preserves context; cheaper; matches existing shell |
| Graph as its own destination | Graph only in inspector | Decomposition needs space; inspector keeps the mini version for chat |
| Studio tabs (Agents / Workflows) | Three destinations incl. a separate Deterministic mode | One library and one editor with the full block palette; deterministic vs LLM is the block mix, not a third mode — avoids nav sprawl |
| Plugin-contributed settings/commands | Core-owned settings/menus | The brief demands plugin scaling; core edits do not scale |
| Process trust in v1/v2 | Sandbox-first | Existing model; changing it is a security program, not a UI phase. Surface it honestly. |
| Local-first persistence | Cloud multi-tenant now | Matches harness architecture; projects/credentials prepared for later sync |

### 11.2 Assumptions (reversible)

- The server can add task/agent/workflow/usage controllers without breaking the plugin boot order.
- The existing decaf `ModelService` + fs adapter is sufficient for tasks/agents/workflows at v1 volume; CouchDB remains switchable.
- `ngx-decaf-model-renderer` can render plugin settings models; code-based renderers are the fallback.
- Provider cost data is available per request (tokens + model price table); if not, the UI shows estimates and labels them.

### 11.3 Open questions for the CEO / product

1. Is the board scoped per **project** or per **workspace**? (Proposal: project, with workspace as a card attribute.)
2. Are **per-user** credentials required in the local-first build, or only per-project until multi-user sync exists? (Proposal: schema supports both; UI ships project scope first.)
3. Should creator mode be enabled by default for admins only, or always behind an explicit unlock? (Proposal: explicit unlock, as today, plus an admin policy.)
4. Do we expose **agent-to-agent** chat/handoff explicitly, or keep orchestration behind workflows? (Proposal: workflows own handoffs; chat shows the result.)
5. Which integrations are Phase 4 must-haves? (Proposal: Jira + GitHub; others are plugin marketplace entries.)

### 11.4 Risks

- **Scope creep:** nine destinations is a large surface. Mitigation: Phase 0 hides unbuilt destinations behind a flag; each phase has a single journey gate.
- **Plugin contract churn:** adding v2 kinds can break assumptions. Mitigation: additive-only, unknown-kind tolerance, contract tests.
- **Cost telemetry gaps:** provider pricing changes; estimates must be labeled and reconciled.
- **Security:** creator mode and integrations touch secrets; enforce scope, never render values, audit changes.
- **Visual consistency:** more surfaces increases drift; mitigation: token lint + Visual Critic gate per phase.

---

## 12. Acceptance criteria for this deliverable

- [x] Information architecture and navigation model defined.
- [x] Every screen/page/panel/widget catalogued with rationale.
- [x] Plugin/slot extension model specified with additive v2 kinds and code.
- [x] Component and token recommendations.
- [x] Concrete Angular/TypeScript/SCSS snippets (illustrative, not implemented).
- [x] Responsive and accessibility contract with measurable target.
- [x] Phased roadmap mapped to `src/client/app/**`, `app.routes.ts`, `src/client/app/plugins/*`.
- [x] Current harness evaluated honestly against the pinned revision.
- [x] Screenshots: current state (parity evidence) and proposed mockups (light + dark).
- [x] Multi-provider models, limits and routing assignable per agent/workflow block, with fallback + cheap model (§5.12, §8.7).
- [x] Harness runner integration for Codex, Claude Code and opencode (§5.13, §8.9).
- [x] Chat decision cards and rich graphics (§5.14, §8.8).
- [x] Per-plugin Readme / usage page (§5.7.1).
- [x] `dsh`/`ds`/`dsw` → decaf (`dcf`) token rebrand with migration table (§6.1).
- [x] Cost per agent/task/project (§5.8.1, §8.10).
- [x] Multi-project management (§5.3.1).
- [x] Plugin `apiVersion` kept at `2` with no version increment (§7.1, §7.9).
- [x] Jira/GitHub configuration screen (§5.7.2).
- [x] **Rev 3** — workflow and deterministic are **one screen each**, difference stated, old side-by-side comparison screen removed (§5.15).
- [x] **Rev 3** — Evals destination with **management**, **execution** and **results** screens (§5.16).
- [x] **Rev 3** — prompt evaluation (promptmetheus-style) reachable from a prompt input, with promote-back (§5.17).
- [x] **Rev 4** — Studio **Agents** tab documented with its own screen + description (§5.6.1); the redundant “Deterministic” tab/mode removed.
- [x] **Rev 4** — Workflow and deterministic are **one editor**: the block mix decides deterministic vs LLM; the separate deterministic screen/attachment is retired (§5.15).
- [x] No application code implemented, no commit/push/PR.

### Reproduction / evidence commands

```bash
# Current-state evidence (pre-existing parity fixtures at pinned revision)
ls /workspaces/decaf-ts/harness/workdocs/parity/evidence/ui/run-1/surface

# Proposed mockups — re-render (20 PNGs; rev-4 replaces deterministic.png with studio-agents.png)
cd /workspaces/decaf-ts/harness/workdocs/reports/stage-2-mockups
NODE_PATH=/opt/department-tools/ui-ux/node_modules node shoot.cjs
ls shots | wc -l      # 20
```

Rendered and verified in this run: 20/20 screenshots produced (`workspace-light`, `workspace-dark`, `board`, `studio`, `studio-agents`, `extensions`, `usage`, `providers`, `providers-dark`, `runners`, `integrations`, `projects`, `plugin-readme`, `chat-decisions`, `workflow`, `usage-cost`, `evals`, `eval-execution`, `eval-results`, `prompt-eval`).

### Files added by this deliverable (working tree, uncommitted)

```
harness/workdocs/reports/stage-2-ui-ux-proposal.md      # this document (also saved as Paperclip document)
harness/workdocs/reports/stage-2-mockups/mockup.css
harness/workdocs/reports/stage-2-mockups/shell.css        # rev 2
harness/workdocs/reports/stage-2-mockups/workspace.html
harness/workdocs/reports/stage-2-mockups/workspace-dark.html
harness/workdocs/reports/stage-2-mockups/board.html
harness/workdocs/reports/stage-2-mockups/studio.html
harness/workdocs/reports/stage-2-mockups/studio-agents.html      # rev 4 (Agents tab)
harness/workdocs/reports/stage-2-mockups/extensions.html
harness/workdocs/reports/stage-2-mockups/usage.html
harness/workdocs/reports/stage-2-mockups/providers.html        # rev 2
harness/workdocs/reports/stage-2-mockups/runners.html          # rev 2
harness/workdocs/reports/stage-2-mockups/integrations.html     # rev 2
harness/workdocs/reports/stage-2-mockups/projects.html         # rev 2
harness/workdocs/reports/stage-2-mockups/plugin-readme.html    # rev 2
harness/workdocs/reports/stage-2-mockups/chat-decisions.html   # rev 2
harness/workdocs/reports/stage-2-mockups/workflow.html         # one editor (deterministic + LLM blocks)
harness/workdocs/reports/stage-2-mockups/usage-cost.html       # rev 2
harness/workdocs/reports/stage-2-mockups/evals.html            # rev 3 (eval management)
harness/workdocs/reports/stage-2-mockups/eval-execution.html   # rev 3 (eval execution)
harness/workdocs/reports/stage-2-mockups/eval-results.html     # rev 3 (eval results)
harness/workdocs/reports/stage-2-mockups/prompt-eval.html      # rev 3 (prompt evaluation)
harness/workdocs/reports/stage-2-mockups/shoot.cjs
harness/workdocs/reports/stage-2-mockups/shots/*.png           # 20 rendered mockups
```

> Design artifacts only; no `src/**` file was modified. `workdocs/reports/**` is gitignored.

---

## 13. Appendix

### A. Current route → proposed route mapping

| Current | Proposed | Notes |
|:--|:--|:--|
| `/chat`, `/chat/:sessionId` | same | unchanged |
| `/settings` | `/settings/:section` | sectioned; default redirects to `general` |
| `/plugins` | `/extensions` | `/plugins` redirects; installed tab |
| `/terminal`, `/terminal/:sessionId` | dock + `/workspaces` checks | terminal becomes a dock surface; route kept for deep links |
| `/plugin-demo` | `/extensions/contribution-map` dev tab | keep as dev route behind flag |
| `/plugins/pages/:pageId` | same | contributed page host |

### B. Current files that the roadmap touches first

- `src/client/app/shell/app-shell.component.{ts,html,scss}` — rail, sidebar, inspector, top bar.
- `src/client/app/app.routes.ts` — new destinations, `/plugins` redirect.
- `src/client/app/core/shortcuts/*` — extend into a command/shortcut registry.
- `src/client/app/plugins/slot-vocabulary.ts` — add v2 roots minor version.
- `src/client/app/plugins/contribution-registry.ts` — new kinds, settings/commands.
- `src/client/app/pages/settings/*` — sectioned, contributed.
- `src/client/app/pages/plugins/*` — refactor into Extensions; fix card identity/state at the source.
- `src/client/app/pages/chat/*` — inspector integration, graph mini, workspace linkage.
- `src/plugins/types.ts`, `src/plugins/contributions/*` — manifest/contribution kinds.

### C. Token glossary (rebranded; subset used in snippets)

`--dcf-alias-bg-base`, `--dcf-alias-bg-app`, `--dcf-alias-bg-layer-1..3`, `--dcf-alias-bg-hover`, `--dcf-alias-label-primary/secondary/tertiary`, `--dcf-alias-border-l1..l4`, `--dcf-alias-brand-primary`, `--dcf-alias-brand-primary-hover`, `--dcf-alias-state-success/error/warning-primary`, `--dcf-alias-code-diff-added/deleted`, `--dcf-alias-chart-1..6`, `--dcf-alias-shadow-1..3`.

### D. Mockup source

The mockups are static HTML + CSS (no framework) under `workdocs/reports/stage-2-mockups/`, rendered with Playwright at 1440×900. They are illustrative of layout and hierarchy, not pixel-final implementation specs; the design contract and tokens in §6 are the normative part.

Rev-2 mockup files:

| File | Surface |
|:--|:--|
| `providers.html` (+ dark) | multi-provider catalog, model catalog, routing policy |
| `runners.html` | Codex / Claude Code / opencode / native runner registry + assignment |
| `integrations.html` | Jira / GitHub / ticketing configuration, status + field mapping |
| `projects.html` | multi-project portfolio, switcher, cross-project activity |
| `plugin-readme.html` | plugin detail with rendered Readme + permissions |
| `chat-decisions.html` | decision card, plan table, chart, schema graph, comparison |
| `usage-cost.html` | cost per project → task → agent, provider limits, budgets |
| `shell.css` | shared chrome/form primitives for the rev-2 mockups |

Rev-3 mockup files:

| File | Surface |
|:--|:--|
| `workflow.html` | the **single** workflow editor — LLM / agent / human-gate **and** deterministic blocks on one canvas; routing stack in inspector |
| `evals.html` | Evals **management** — suites, datasets, suite definition, run table |
| `eval-execution.html` | Evals **execution** — live case list, per-case trace (input/output/graders/judge), run trace |
| `eval-results.html` | Evals **results** — tiles, model/prompt comparison, trend, distribution, failing cases |
| `prompt-eval.html` | **prompt evaluation** playground (promptmetheus-style) launched from a prompt input; variant diff, A/B comparison, promote-back |

Rev-4 mockup files:

| File | Surface |
|:--|:--|
| `studio-agents.html` | **Studio › Agents** tab — agent library, agent editor (identity, persona, model/fallback, tools, memory, handoff) and live test bench |
| `studio.html` (re-shot) | Studio with only the **Agents / Workflows** tabs (Deterministic tab removed); the workflow canvas shows mixed deterministic + LLM/agent/human blocks |

### E. Screenshot inventory (uploaded to this issue)

Rev-1 / rev-2:

| Attachment | File |
|:--|:--|
| `8cf2b83b…` / `2062189c…` | `providers.png` / `providers-dark.png` |
| `f242a0f0…` | `runners.png` |
| `5a4a008c…` | `integrations.png` |
| `3b677f54…` | `projects.png` |
| `7d5f3ae0…` | `plugin-readme.png` |
| `1a8983f6…` | `chat-decisions.png` |
| `5d3d596c…` | `usage-cost.png` |
| `344c01e2…`, `c7d113a6…`, `d879efac…`, `ddbc0489…`, `c650e221…` | `workspace-light`, `workspace-dark`, `board`, `extensions`, `usage` |

Rev-3 / Rev-4 (uploaded in their runs):

| Attachment | File |
|:--|:--|
| `d1c0a516…` | `workflow.png` (single workflow editor) |
| `ae34a43c…` | `evals.png` |
| `6e6e84d7…` | `eval-execution.png` |
| `699a80f3…` | `eval-results.png` |
| `f379d24b…` | `prompt-eval.png` |
| `adf8b6e7…` | `studio.png` (re-shot: Agents/Workflows tabs, no Deterministic tab) |
| `6088cc3d…` | `studio-agents.png` (Studio › Agents tab) |

> The rev-2 deterministic-vs-workflow comparison attachment (`c421afb6…`) and the rev-3 standalone deterministic screen (`deterministic.html` / `6fcad3d0…`) are **retired**: workflow and deterministic are now one editor whose block mix decides the behaviour.
