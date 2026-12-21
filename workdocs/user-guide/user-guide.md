# with-ai harness — Phase-2 user guide

A guided walkthrough of **every user-visible feature, knob and plugin** in the
final Phase-2 harness UI. The guide is authored as a runnable Decaf storyboard
(`storyboard.scenario.ts`) and this document is its companion.

- **Authoritative click-by-click guide:** [`live/live-guide.md`](./live/live-guide.md)
  — regenerated from a **live run** (real backend + live DeepSeek). It has a
  table of contents, one chapter per story, a generated per-plugin contribution
  catalogue, troubleshooting and known gaps.
- **Live screenshots:** [`live/`](./live/) (`guide-NN-<step>.png`), copied to
  [`images/`](./images/) for the committed style guide.
- **Storyboard definition:** [`storyboard.scenario.ts`](./storyboard.scenario.ts)
  — 121 actioned steps across 15 chapters, consumed by
  `@decaf-ts/for-angular/storyboard`.
- **Live recorder:** [`run-guide-recorder.mts`](./run-guide-recorder.mts).
- **Headless companion:** [`run-guide.mts`](./run-guide.mts) +
  [`run-log.md`](./run-log.md) / [`run-log.json`](./run-log.json).

## Regenerate the guide from a live run

The recorder needs a live harness API and any built client. Point
`GUIDE_BASE_URL` at the client and `GUIDE_API_URL` at the API; the recorder then
seeds the guide state (workspace, project, credentials, agents, hierarchy,
workflow, task DAG), disables the dummy plugin, walks every step, draws
the numbered highlight, performs the exact action, and writes
`live/live-guide.md`.

```bash
cd harness
# 1. build the client
( cd src/client && node ../../node_modules/@angular/cli/bin/ng.js build --configuration production )
# 2. boot the live API (all plugins, live DeepSeek) on :3191 and the static client on :4498
#    with window.HARNESS_API_BASE_URL=http://127.0.0.1:3191 injected into index.html
# 3. record
GUIDE_BASE_URL=http://127.0.0.1:4498 \
GUIDE_API_URL=http://127.0.0.1:3191 \
npx tsx workdocs/user-guide/run-guide-recorder.mts
```

Latest live run: **121/121 steps across 15 chapters, 0 blocking console
errors.** Serving the client on a different origin than the API used to log
benign `HarnessThemeService` cross-origin stylesheet warnings; `ThemeService`
now fetches a cross-origin theme stylesheet with CORS, validates that text
against the host-token policy before attaching it as a `<style>` element, and
never attaches CSS that fails the fetch or policy, so a compliant creator theme
loads without a cross-origin `cssRules` console error.
The assembled guide is **227 steps across 31 chapters** (121 live recorder +
92 UI/flow + 10 residual + 2 Jira intake + 2 SAA-3953 deliverables/prompt-eval).
A full run is reproducible from a clean RAM boot: `guide-seed.mts` provisions
the workspace, project, credentials, integrations, agents, hierarchy, workflow,
task DAG and board before step 1, and screenshots commit only on success. See
the generated guide's Troubleshooting section.

The deterministic fixture mode (`npx tsx workdocs/user-guide/run-guide-recorder.mts`
with no `GUIDE_BASE_URL`) still works for CI, but its images are **not** the
source of the committed guide.

## Run the storyboard guide

```bash
cd harness
npx tsx workdocs/user-guide/run-guide.mts
```

The command walks the scenario through the real
`StoryboardTutorialEngine` imported from the `for-angular` storyboard module,
copies and validates every screenshot, boots the built client through
the deterministic fixture host, and takes a live smoke capture. It exits `0`
when all steps complete, every image is a non-empty PNG, and the live shell
renders; the latest run is recorded in `run-log.md` and `run-log.json`.

To play the same scenario interactively in the browser, mount the published
component with the exported scenario:

```ts
import { StoryboardTutorialComponent } from "@decaf-ts/for-angular/storyboard";
import { GUIDE_SCENARIO } from "./storyboard.scenario";

// template: <ngx-decaf-storyboard-tutorial [scenario]="GUIDE_SCENARIO" [autoStart]="true" />
```

## Evidence and provenance

Every committed screenshot in [`live/`](./live/) comes from a single **live
run**: `run-guide-recorder.mts` drives the built client (`dist/client/browser`)
against the real harness API and a live DeepSeek model. The recorder performs
each interaction itself and captures the result, so a step is never illustrated
by a fixture-only image.

The reset that precedes a run makes the same steps repeatable: it disables the
dummy plugin, removes the agents and hierarchies created by the previous run,
rolls back any applied creator request, patches and publishes the slow workflow
prompt, and guarantees the empty workspace and the project/workspace
integration bindings exist. The live run reseeds the project, workspace,
agents, hierarchy, workflow, scoped credentials and tasks it depends on.

`run-guide.mts` then walks the same scenario through the real storyboard engine,
copies `live/` into `images/`, verifies every PNG, and recaptures
`live-smoke.png` to prove the built client still boots.

---

## Chapter 0 — Initial boot

**Entry:** `npm run start` in `harness/`.

`npm run start` runs the two-process boot: the for-nest API
(`bin/harness.cjs web`) and the Angular client (`ng serve` on `:4210`), with
CORS origins pre-set for `127.0.0.1`/`localhost:4210`.

1. **API and web are up.** `GET /sessions` and `GET /` both answer `200`.
2. **First paint.** The shell (`.harness-shell`) and navigation rail render with
   zero uncaught page errors, zero failed responses and zero console errors.
3. **Navigation.** The rail reaches settings, plugins/extensions and the Phase-2
   destinations; deep links restore selection ids from path params.
4. **Command palette.** `⌘K`/`Ctrl+K` opens the global palette, which unifies
   navigation and plugin-contributed commands.
5. **Theme switch.** Light/dark is a body attribute
   (`body[data-ds-dark-theme]`); a system-preference mode follows
   `prefers-color-scheme`.
6. **Disabled optional plugins stay silent.** With terminal/files disabled,
   `/chat` issues no request to their endpoints and logs no 404 or placeholder
   banner.

### First-open flow (no provider configured)

Opening `/` with the `providers` plugin enabled and no configured provider
shows the **Configure your first provider** gate (step 1 of 4) with an inline
`pdm.ai` setup form:

1. **Configure `pdm.ai`.** The form is prefilled with id/label `pdm.ai` and
   base URL `https://router.example.com/v1`; paste the provider's API key
   (accepted once, encrypted server-side and never shown again). Invalid fields
   show inline errors (`aria-invalid`, `role="alert"`). Saving creates the
   provider, sets its default model, and lands on the new-session chat with the
   provider/model chips and a configured notice.
2. **Create a project.** The gate links to `/projects`; **New project** captures
   name, key, description, default branch, and visibility.
3. **Create a workspace folder.** The gate links to `/workspaces`; **New
   workspace** records a real folder path (type it or use the folder browser /
   create-folder controls, which start at the first allowed root and reject
   protected, outside-root, or symlink-escaping paths with `403` errors), a
   title, and an optional project to assign.
4. **Open a session and reference a file with `@`.** Select the workspace, use
   **New session** (or open one from the explorer) to reach `/chat` scoped to
   that workspace, expand the file explorer, preview files in place (markdown,
   code/plain text, and raster images; SVG is shown as code/text), and type `@`
   in the composer to pick a workspace file for the prompt. Session-bound tools
   are confined to that workspace folder and fail closed if its binding is
   invalid.

With a provider configured, opening `/` skips the gate and goes straight to a
new-session chat prefilled with the default provider/model.

| Step | Screenshot |
|:--|:--|
| Install / configured boot | ![Configured boot](images/boot-published.png) |
| API + web up | ![API and web up](images/boot-api-web-up.png) |
| First paint | ![First paint](images/boot-first-paint.png) |
| Navigation | ![Navigation](images/boot-navigation.png) |
| Command palette | ![Command palette](images/boot-palette.png) |
| Chat with optional plugins disabled | ![Chat, disabled plugins](images/boot-chat-disabled-plugins.png) |

> **Gap — published-registry boot (D-P5 is still open).** `npm run start` boots
> the configured workspace checkout, and the start gate is workspace-aware:
> `npm run check:deps` reports `27 workspace link(s) allowed; one physical copy
> each of 50 @decaf-ts runtime package(s); ignored 2 dev-only nested copy(ies)
> under @decaf-ts/cli` — no duplicate runtime package. The strict
> published-install check (`npm run check:deps:strict`) still requires a
> registry install with no workspace links, and a clean boot from **published
> registry** packages still depends on the ordered CI release plan in SAA-4286
> (stale registry artifacts and the unpublished `harness-evals`). The boot
> chapter is therefore "configured-system boot", not "published-packages boot",
> until those releases land.

---

## Chapter 1 — Chat, navigation and theme

The chat surface is the calm single-column transcript plus a persistent
inspector.

- **Top bar and sessions sidebar:** breadcrumb, the chat-only sessions context
  sidebar toggle (with truthful `aria-expanded`/`aria-controls`), live cost when
  the cost plugin is active, the always-visible EN/PT language toggle
  (`#harness-language-toggle`), and the command-palette trigger. The sessions
  sidebar opens by mouse or keyboard (`[`), closes via its close button,
  backdrop click, or Escape, and is hidden off `/chat`; on narrow viewports it
  is an overlay drawer that starts closed.
- **Session header:** inline-editable title, model badge, branch chip, status
  pill, Share, and the **Session context** selector (`No context`, `Project`,
  `Workspace`) that updates the session scope on the server.
- **Transcript:** user/assistant messages, reasoning blocks, tool cards
  (read/edit/search/run/approval), diff cards, artifact cards, citation cards
  and an inline run-graph summary linking to `/graph/:rootTaskId`.
- **Composer:** multiline, `Shift+Enter` newline, `/` commands, `@` file
  mentions resolved against the session's workspace folder (absolute, traversal,
  and symlink-escape tokens are left as plain text), attachment drop,
  provider/model chips prefilled from the default provider, model selector,
  agent-mode toggle, token/cost estimate, send/stop.
- **Skills bar:** searchable skills; selecting inserts an invocation.
- **Workspace page:** the footer under the composer shows the folder, branch, turns and
  input/output tokens. On a narrow composer the counters and the approval selector show icons
  and values only. Turn marks appear beside the chat after the number of turns set in
  **Settings → Workspace → Turn rail after** (default 5; 0 always). The collapsed sidebar rail
  keeps the logo. A resizable region's border turns primary while you hover, focus or drag its
  handle. The right panel stays at least 300 px wide, and its top bar is as high as the main one.
- **Deliverables strip:** files produced in the session.
- **Inspector tabs:** **Run** (default), **Graph**, Files, Usage and Decisions.
  The **Graph** tab, and the toolbar workflow panel and graph link, appear only
  when the session involves workflows or agent teams; a normal conversation
  shows none of them.

![Chat transcript and composer](images/chat-conversation.png)

![Dark theme](images/workspace-dark.png)

---

## Chapter 2 — Workspaces

`/workspaces` is the coding surface: file tree, editor, diff review, checks and
branches.

- **Create workspace:** **New workspace** records an absolute folder path (typed
  or chosen through the folder browser, which starts at the first allowed root
  and can create a folder), a title, and an optional project to assign; the
  persistent workspace points at that real folder on disk. Protected locations
  and paths outside the configured allowed roots (including symlink escapes) are
  rejected with `403` errors.
- **Sidebar:** workspace switcher (repo/branch), folder explorer with search,
  changed-files filter, bookmarks.
- **Main:** tabs (file, diff, preview, checks), in-harness previews (rendered
  markdown with unsafe link targets rejected, code/plain text, and raster
  images; SVG is shown as code/text and the raw endpoint rejects non-raster
  types with `415`), breadcrumb path, save/revert, blame link; **New session**
  opens a workspace-scoped chat.
- **Chat sidebar explorer:** opens the session's workspace by default unless you
  closed it before (the preference is remembered per workspace), and previews
  markdown, text, code, and raster images inline; switching or clearing the
  session's workspace detaches the previous workspace attachment. The file tree
  exposes `role="tree"`/`role="treeitem"` semantics (row `aria-level`,
  `aria-expanded`, `aria-selected`) with Arrow/Enter/Space keyboard navigation
  and 24×24 px labelled action targets.
- **Right inspector:** Diff (one file or all), Checks, Related session/task,
  Comments.
- **Bottom dock:** reuses the terminal tabs.
- **File view:** bounded UTF-8 read, line numbers, search-in-file, `@` reference
  insertion.
- **Diff review:** unified/split toggle, accept/reject per file, staged vs
  unstaged, "ask agent to fix" per hunk.
- **Branch/commit:** commit author comes from local Git config only — never
  agent attribution; no auto-commit without approval.

![Workspaces — light](images/workspace-light.png)

![Workspaces — dark](images/workspace-dark.png)

---

## Chapter 3 — Projects

`/projects` is the isolation and billing unit.

- **Portfolio overview:** KPI strip (active projects, open tasks, spend MTD,
  budget left), project grid, cross-project activity table.
- **New project form:** captures name, key, description, default branch, and
  visibility (`private`, `team`, or `public`).
- **Project card:** workspaces, open tasks, spend/budget, health, paused state.
- **Switcher:** pinned projects first; switching is URL state
  (`/projects/:id/<destination>`) so the current destination survives.
- **Isolation:** workspaces, sessions, tasks, agents, credentials, integrations,
  budgets and board columns are project-scoped.
- **Bulk operations:** pause/resume all runs, archive, export usage, rotate
  project-scoped secrets.
- **Cross-project views:** portfolio spend, all open tasks, needs-attention.
- **Paused projects:** stop new runs but keep history/diffs inspectable;
  resuming is audited.

![Projects portfolio](images/projects.png)

---

## Chapter 4 — Board and Graph

### Board

- **Top bar:** project, sprint/filter, assignee agent, source (Jira/GitHub/local),
  cost today, Sync, New task.
- **Columns:** Intake → Planned → In progress → Review → Done (configurable;
  plugins may add source columns).
- **Card:** identifier, priority, source badge, title, agent avatar, elapsed,
  step progress, cost, state pill, blocker count.
- **Drawer:** description, acceptance criteria, assigned agent, decomposed task
  graph, activity timeline, token/cost budget, evidence links,
  approve/retry/cancel.
- **Interaction:** drag-and-drop plus keyboard move for accessibility.
- **Bulk intake:** paste ticket URLs, Jira sync, GitHub import, "Decompose".
  A project-scoped intake (Jira/GitHub) attributes the imported tickets to that
  project, so they appear on the project board instead of arriving unscoped.
- **States:** empty, loading skeleton, error with retry, offline, permission
  denied.

![Board](images/board.png)

### Graph

`/graph` is a rail destination; `/graph/:rootTaskId` scopes the canvas to a
task's subtree. Both mount the real `ngx-decaf-graph-canvas`
(`GraphCanvas` from `@decaf-ts/for-angular/harness-ui` through the
`pages/graph/graph.page.ts` host), fed by `GET /graph` and cycle-checked through
`POST /graph/validate`. The screen draws the layered task DAG — nodes coloured
by status, solid **decomposes** edges and dashed **depends-on** edges — with an
inspector that opens on node selection and follows an edge to a neighbour, a
**Validate graph** action, and zoom out/reset/in controls. The conversation
run-graph summary's **Open full graph** action lands here too.

![Graph — the live task DAG](images/graph.png)

---

## Chapter 5 — Studio: agents and workflows

### Agents

- **Library:** reusable agents with avatar, name, one-line role; clone-from-role
  presets.
- **Identity:** name, role, description.
- **Persona/system prompt:** rich text with `{{project}}`, `{{workspace}}`,
  `{{task}}`, `{{plan}}` variables.
- **Model & budget:** primary model, cheap/fallback chain, temperature, max
  tokens, cost cap, on-cap behaviour.
- **Tools & permissions:** per-tool allowlist with per-scope restrictions.
- **Memory scope:** none/session/project/cross-session and context-source policy.
- **Handoff rules:** reviewer, approver, escalation, repeated-failure behaviour.
- **Editor header:** shows the working revision and the published revision
  (`v2 / published v1`) so the draft and the live version are never confused.
- **Test bench:** enter a prompt, run it, and read the resolved provider/model,
  cost, token count and output from the same agent you are editing.
- **Publish:** create/save an agent, optionally exercise it in the bench, then
  **Publish**. A never-published agent reads `draft` in the library; publishing
  creates an immutable revision and the library card plus editor header move to
  `published · vN`. The version list records every published revision with its
  content hash, and workflows pin a version. The publish control is contributed
  by the `harness-studio-agents` plugin and disappears with it.

![Studio — Agents](images/studio-agents.png)

![Studio — Agent create, test bench and publish](images/studio-agent-publish.png)

### Workflows

One canvas; the block mix decides deterministic vs LLM — there is no separate
mode switch.

- **Palette:** Trigger, LLM, Agent, Human approval gate, Deterministic command,
  Branch, Parallel, Merge, Notify.
- **Inspector:** inputs/outputs, model/budget, timeout, retries, exit condition,
  on-failure route; deterministic blocks show `0 tokens · byte-for-byte ·
  audit = command + exit + logs`.
- **Derived badge:** `deterministic · $0 tokens` when no LLM/agent block exists,
  `workflow · per-block budget` otherwise.
- **Validation:** unreachable blocks, missing exits, unbounded loops, missing
  approval before destructive actions. **Save** persists the draft and
  **Publish** creates the version a run pins.
- **Run:** enter an input and **Run**, or open `/studio/workflows/:id` to select
  a workflow and open a run from its history. Each run shows overall status,
  total cost, tokens and start/finish timestamps.
- **Live block states:** the block table marks each node `succeeded`,
  `running`, `awaiting_human`, `failed` or `cancelled` with its tokens and cost;
  the log stream shows per-block output/error and timings.
- **Human gate:** a human-approval block pauses the run as `awaiting_human` and
  offers resume options; choosing one resumes the run from that gate.
- **Pause/cancel caveat:** the pinned workflow contract exposes
  `run`/`runs`/`get`/`resume` only. The view renders `awaiting_human` and
  `cancelled` states and drives resume, but it does not expose standalone
  pause/cancel mutation buttons.
- **Prompt blocks** link to prompt evaluation.

![Studio — Workflows](images/studio-workflows.png)

![Studio — Workflow run, block states, logs and resume](images/studio-workflow-run.png)

---

## Chapter 6 — Extensions, plugin detail and Integrations

### Extensions

Tabs: **Installed**, **Marketplace**, **Contribution map**, **Integrations**,
**Secrets**, **Skills & tools**.

- Plugin cards own name (visible, not an editable CRUD input), version, state,
  trust model, capability chips, contributed slots, and Configure /
  Enable-Disable / Uninstall / View logs.
- Marketplace adds search, trust/signature badges, versions, changelog and
  requested permissions.
- The contribution map is a live tree of slots and what occupies them.

![Extensions — Marketplace](images/extensions.png)

### Plugin detail (`/extensions/:extensionId`)

Tabs: **Readme**, **Configuration**, **Contributions**, **Permissions**,
**Changelog**, **Versions**, **Logs**.

![Plugin detail — Readme](images/plugin-readme.png)

![Plugin detail — Contributions](images/plugin-contributions.png)

![Plugin detail — Info/versions](images/plugin-info.png)

### Integrations

- **Connection:** site URL, account, masked token (scoped secret),
  test-connection health.
- **Scope:** user vs project (project wins for shared boards).
- **Sync rules:** project keys, JQL, direction (two-way/pull/push),
  create-on-new-issue, write-status-back, push evidence as comment.
- **Status mapping:** Jira status → board column → agent action
  (run/pause/stop/archive); unmapped statuses are surfaced.
- **Field mapping:** task field ← provider field.
- **Recent sync:** pull/push/skip rows with reasons.

![Integrations — Jira/GitHub](images/integrations.png)

---

## Chapter 7 — Providers and runners

### Providers

- **Provider cards:** connection health, model count, key fingerprint (never the
  key), spend vs provider cap, rate utilization; local providers show VRAM/queue.
- **Model table:** context window, input/output price per 1M tokens, p50 latency,
  usage-limit meter, tags (`cheap`, `fast`, `reasoning`).
- **Routing:** global → agent → block/card, most specific wins; primary + cheap +
  fallback chain; fallback triggers (rate limit, 5xx, timeout, budget, capability)
  recorded on the run.

![Providers — light](images/providers.png)

![Providers — dark](images/providers-dark.png)

### Runners

- **Registry cards:** Native (in-app), opencode, Claude Code, Codex CLI.
- **Card:** version, binary path, workspace, concurrency, approval mode,
  capability chips (`stream`, `tools`, `MCP`, `subagents`, `sandbox`, `hooks`,
  `skills`, `workflows`, `creator`).
- **Health/auth:** "needs auth / sign in required" is a first-class state with a
  fix action.
- **Register runner:** declarative adapter (binary, version command, stream
  parser, capability flags).
- **Routing:** per session/task/block; re-run a task on another runner and compare
  cost/transcript/evidence.

![Runners](images/runners.png)

---

## Chapter 8 — Chat decisions and Usage/cost

### Decisions and rich content

- **Decision card:** question, 2–4 options with consequences and cost/time
  estimates, recommendation, Approve/Discuss/pick; typed record with id, chosen
  option, who and when.
- **Blocking:** human gate or proceed-on-timeout.
- **Rich blocks:** comparison, data table, chart, mini schema/flow graph,
  artifact preview, diff card, timeline, check matrix — each a `chatCard`
  contribution with a text/table fallback.
- **Composer sidecar:** runner + model + approval mode + cost estimate.

![Chat decisions](images/chat-decisions.png)

### Usage and cost

- **Overview:** KPIs (today, month, tokens, cache savings), daily spend with
  budget line, breakdown by project/model/agent, top sessions.
- **Cost attribution:** drill-down project → task → agent → model/runner/provider;
  tokens, retries, cost-per-success, budget.
- **Provider limits** sit beside project spend.
- **Budgets:** the `/usage` page loads the persisted company/project budget
  from `GET /ai/budget` and feeds the budget meter, warning/hard-stop amounts,
  and per-provider limits from it. The **Budgets & caps** editor edits the spend
  limit, currency, warning and hard-stop thresholds (percent of the limit), and
  per-provider caps, saves through `PUT /ai/budget`, and re-populates the editor
  and meter from the server's recomputed view. The state badge reports
  `No limit set`, `Within budget`, `Warning threshold reached`, or
  `Hard stop reached` from persisted spend; it is a reporting signal, not a
  model-call gate.
- **Model fallback:** editing the primary/cheap/fallback chain is not duplicated
  on `/usage`; the editor's **Open routing editor** action navigates to
  `/routing`, the UI-119 routing/fallback editor.
- **Export:** the accessible export group beside the KPIs downloads the same
  attributed `GET /ai/cost` rows the page aggregates, with billing codes
  preserved.
  - **CSV** (`harness-usage-<timestamp>.csv`): one row per model call with a
    stable header (`provider`, `model`, tokens, cost and attribution ids).
    Cells are formula-neutralized: a value starting with `=`, `+`, `-`, `@`,
    a tab, or a carriage return is prefixed with an apostrophe (and quoted
    when it contains a comma, quote, or newline), so an attribution value
    cannot execute as a spreadsheet formula.
  - **JSON** (`harness-usage-<timestamp>.json`): `rows` plus per-currency
    `totals` and an `exportedAt` timestamp.
  - Export is disabled when there are no rows. The control is contributed by the
    `harness-cost` plugin and disappears with it.

![Usage and cost](images/usage-cost.png)

![Usage — CSV/JSON export](images/usage-export.png)

### UI-124 — Budgets and caps (`/usage`)

The `/usage` route composes the cost attribution surface with a **Budgets &
caps** editor. On load it reads cost rows from `GET /ai/cost` and the effective
budget from `GET /ai/budget`; the page's budget meter, warning/hard-stop
amounts, and per-provider limits are fed from that persisted view rather than a
fixture or hard-coded value. Editing the spend limit, currency, warning and
hard-stop thresholds (percent of the limit), or per-provider caps and choosing
**Save budget** sends `PUT /ai/budget`. The editor disables while saving,
re-populates from the server's recomputed view, and shows **Budget saved**.
Invalid input (limit not positive, currency not three letters, warning above
hard stop, negative cap) shows inline validation and never fires the save. A
load failure shows the error with **Retry**; a save failure shows a save error
instead of a false success. **Open routing editor** navigates to `/routing` (the
UI-119 editor) for the model fallback chain rather than duplicating it here.

| Surface | `data-testid` |
|:--|:--|
| Editor root | `usage-budget-editor` |
| State badge | `usage-budget-state` |
| Threshold summary | `usage-budget-thresholds` |
| Spend limit / currency | `usage-budget-limit`, `usage-budget-currency` |
| Warning / hard-stop percent | `usage-budget-warning`, `usage-budget-hardstop` |
| Per-provider cap row | `usage-budget-cap-<provider>` |
| New provider cap | `usage-budget-new-provider`, `usage-budget-new-cap`, `usage-budget-add-provider` |
| Validation / save error | `usage-budget-validation`, `usage-budget-save-error` |
| Saved / save / reset | `usage-budget-saved`, `usage-budget-save`, `usage-budget-reset` |
| Load error / retry / loading | `usage-budget-error`, `usage-budget-retry`, `usage-budget-loading` |
| Fallback | `usage-fallback-link` |

UI-124 is driven. The live run renders the budget editor with spend limit,
currency, warning/hard-stop thresholds and per-provider caps; the live guide
captures it at steps 192/193 (`guide-192-ui-124-budget-controls.png`,
`guide-193-ui-124-budget-missing.png`), and step 225 shows the persisted budget
feeding the cost meter. `workdocs/screenshots/saa-3803/ui-live-coverage.json`
records the row as `driven` with `saa-3803/UI-124-budget-controls.png`.

![Usage — budget editor](images/usage-budget-editor.png)

![Usage — persisted budget feeds the cost meter](images/usage-budget-meter.png)

---

## Chapter 9 — Evals and prompt evaluation

### Suite management (`/evals`, `/evals/:suiteId`)

- Suite = target (agent / workflow LLM node / plain prompt) + frozen dataset +
  graders + regression gate.
- Datasets are versioned and frozen; a run pins the revision.
- Server-enforced limits: at most 500 cases per dataset/run, a case's
  input/expected/output capped at 20,000 characters and tags at 50×120, and a
  prompt comparison of at most 20 variants × 5 models under 2,000 provider calls
  and a 2-minute budget. Regex graders cap the pattern at 2,048 characters and
  the tested output at 4,096 characters; unsafe or over-complex patterns are
  rejected, and every test runs in a bounded worker with a 50 ms timeout and is
  graded unsafe if it expires. Over-limit requests are rejected before any model
  call.
- Regression gate: e.g. "block publish if pass-rate drops > 3% vs baseline".
- Triggers: on prompt change and nightly.
- Detail tabs: Overview, Cases, Runs, Datasets, Graders, Settings.

![Evals — suites](images/evals-suites.png)

### Run execution (`/evals/runs/:runId`)

- Live case list (pass/fail/running/queued), per-case trace (input → output →
  grader scores → judge note), run bar (progress, pass counts, spend, model/runner).
- Controls: stop, re-run failed, open the exact model call; budget warning.

![Evals — run](images/evals-run.png)

### Results (`/evals/runs/:runId/results`)

- Headline tiles: pass rate, weighted score, gate PASS/FAIL, cost/run.
- Model/prompt comparison on the same frozen dataset; score trend;
  failures-by-grader; failing cases table.
- Export report; promote a winning configuration.

![Evals — results](images/evals-results.png)

### Prompt evaluation (`/evals/prompt`)

- Entry from the composer "Evaluate" action and from an LLM block inspector, with
  the prompt pre-filled.
- Variants side-by-side with a diff; variant×model table (pass, score, cost/run,
  p50, verdict).
- "Case fixed" and "Where B regressed" panels.
- Promote the winner back to the target and re-run the gating suite.

![Prompt evaluation](images/evals-prompt.png)

> **Fixture note — evals chapter.** The run, results and prompt-evaluation
> captures use the deterministic seeded fixtures (`evals-suite-fixture`,
> `eval-run-fixture`), not a live provider run, so the screens are reproducible
> without spend. The live execution path is guarded by the P6 e2e suite; this
> guide asserts the UI contract, not a live model result.

---

## Chapter 10 — Settings, Terminal, Inbox and Audit

### Settings (`/settings`, `/settings/:section`)

Settings is a standalone page (not a drawer) with a header, a back link to
`/chat`, and Save/Cancel actions.

- **Models:** the model selector. It reads persisted settings first and falls
  back to the persisted default provider (`GET /providers/default`, then the
  first enabled custom provider) before the catalog default, so with no stale
  settings override it matches the provider/model used by new chat sessions
  (N1).
- **Account and Secrets:** current provider base URL, credential status, last
  updated timestamp, and masked environment/stored secret entries (never raw
  values).
- **General:** permission guard mode, colour scheme, language, and self-update.
- **Plugin-contributed sections:** enabled plugins' settings-section
  contributions mount below the core sections.

![Settings](images/settings.png)

### Terminal (`/terminal`, `/terminal/:sessionId`)

- Terminal tabs/sessions, pending approval cards with approve/reject, agent
  questions answered in place, approval timeout and per-tool permissions.

![Terminal — approval](images/terminal-approval.png)

![Terminal — question](images/terminal-question.png)

### Inbox and Audit

- **Inbox (`/inbox`):** approvals, failures, completed runs and mentions; rail
  unread badge; mark read.
- **Audit (`/audit`):** who changed what and when across tasks, budgets,
  credentials and plugins; filter by actor/entity.

![Inbox](images/inbox.png)

![Audit](images/audit.png)

### Sessions sidebar and session panel

- **Sessions context sidebar:** shown only on `/chat` routes (hidden on other
  pages) and toggled from the topbar button or the `[` shortcut; the toggle
  reports truthful `aria-expanded`/`aria-controls`, and the panel closes with
  its close button, the backdrop, or Escape. On narrow viewports it is an
  overlay drawer that starts closed. It lists sessions grouped by recency with
  search, a New session action, the Recoverable group when the auto-resume
  plugin is enabled, and a Plugins link in the footer.
- **Session panel:** the chat toolbar's session panel toggle appears only when
  the session is running or has session state (activity sections or session
  settings), so no idle session panel is shown (N4). When expanded it shows the
  trajectory/statistics, plugin activity sections, and a **Session settings**
  section (`data-testid="session-settings"`) whenever the session has
  project/workspace/task scope or explicit session settings. Only allowlisted
  scalar settings (`label`, `model`, `priority`) and non-secret scope values
  render; secret-bearing keys (including camelCase/embedded-segment matches) and
  secret-like values (PEM blocks, `sk-` prefixes, `KEY=value`, bearer tokens)
  are filtered out, never masked or shown as unknown keys, and the section is
  omitted when the session has none.

![Session panel](images/session-panel.png)

---

## Chapter 11 — Every plugin

Each plugin is toggled through the **real `/plugins` switch**. Enabling shows
exactly its surfaces and contributions; disabling removes its route/tab/panel and
its backend endpoint **with no placeholder** or "not enabled" banner, and leaves
other plugins untouched.

| # | Plugin | Adds to the UI | Backend | Enabled capture |
|--:|:--|:--|:--|:--|
| 1 | `@decaf-ts/harness-board` | Board page, `local` source, `todo` column | `/board`, `/board/sources`, `/tasks` | ![board](images/plugin-board.png) |
| 2 | `@decaf-ts/harness-board-github` | GitHub board source | `/board/sources` | ![board-github](images/plugin-board-github.png) |
| 3 | `@decaf-ts/harness-board-jira` | Jira board source + status mapping | `/board/sources`, `/integrations` | ![board-jira](images/plugin-board-jira.png) |
| 4 | `@decaf-ts/harness-cost` | Usage page + `by-model`/`by-agent` widgets | `/ai/cost` | ![cost](images/plugin-cost.png) |
| 5 | `@decaf-ts/harness-creator` | Creator console + theme | `/creator/requests`, `/creator/status` | ![creator](images/plugin-creator.png) |
| 6 | `@decaf-ts/harness-dummy` | Dummy page + `dummy.ping` dock panel (rendered on `/plugin-demo` only) | `/dummy/ping` | ![dummy](images/plugin-dummy.png) |
| 7 | `@decaf-ts/harness-evals` | Evals page + prompt evaluation | `/evals` | ![evals](images/plugin-evals.png) |
| 8 | `@decaf-ts/harness-extensions-marketplace` | Extensions/Marketplace tab | `/marketplace/catalog` | ![marketplace](images/plugin-extensions-marketplace.png) |
| 9 | `@decaf-ts/harness-files` | Files settings panel (`files.settings`) | `/files/settings` | ![files](images/plugin-files.png) |
| 10 | `@decaf-ts/harness-genui` | Gen UI settings panel (`genui.settings`) | `/gen-ui/*` | ![gen-ui](images/plugin-gen-ui.png) |
| 11 | `@decaf-ts/harness-inbox` | Inbox page + unread badge | `/inbox`, `/inbox/badge` | ![inbox](images/plugin-inbox.png) |
| 12 | `@decaf-ts/harness-audit` | Audit page + count badge | `/audit`, `/audit/count` | ![audit](images/plugin-audit.png) |
| 13 | `@decaf-ts/harness-memory` | Memory settings panel (`memory.settings`) | `/memory/*` | ![memory](images/plugin-memory.png) |
| 14 | `@decaf-ts/harness-modlens` | Modlens settings panel (`modlens.settings`) | `/modlens/*` | ![modlens](images/plugin-modlens.png) |
| 15 | `@decaf-ts/harness-office` | Office document handlers (no separate surface) | `/office/*` | ![office](images/plugin-office.png) |
| 16 | `@decaf-ts/harness-projects` | Projects page + settings section | `/projects` | ![projects](images/plugin-projects.png) |
| 17 | `@decaf-ts/harness-providers` | Providers page + OpenAI provider | `/ai/providers`, `/ai/routing` | ![providers](images/plugin-providers.png) |
| 18 | `@decaf-ts/harness-runners` | Runners page + 4 runners | `/runners` | ![runners](images/plugin-runners.png) |
| 19 | `@decaf-ts/harness-studio-agents` | Agent library + inspector tab | `/agents` | ![studio-agents](images/plugin-studio-agents.png) |
| 20 | `@decaf-ts/harness-studio-workflows` | Workflow canvas + block inspector | `/workflows` | ![studio-workflows](images/plugin-studio-workflows.png) |
| 21 | `@decaf-ts/harness-terminal` | Terminal page + settings panel | `/terminal/interactions` | ![terminal](images/plugin-terminal.png) |
| 22 | `@decaf-ts/harness-workflow` | Workflow settings panel (`workflow.settings`) | `/workflow/settings` | ![workflow](images/plugin-workflow.png) |
| 23 | `@decaf-ts/harness-workspaces` | Workspaces page + files inspector tab | `/workspaces`, `/workspaces/:id/files/*` | ![workspaces](images/plugin-workspaces.png) |

**Enable / disable procedure**

1. Open `/plugins`.
2. Find the plugin card (`article[data-plugin-name="<package>"]`).
3. Toggle the switch (`button[role="switch"]`); the state persists across reload
   and requires no restart.
4. Confirm its route/tab/panel appears, and its backend endpoint answers.
5. Disable and confirm the route redirects to `/chat`, the tab disappears, the
   panel unmounts, the endpoint answers `404`, and **no placeholder text leaks**.

### Plugin behaviour classes (generated from the live run)

The generated guide's [plugin catalogue](./live/live-guide.md#plugin-catalogue--every-contribution-from-the-live-run)
classifies every plugin from the surfaces it reported during the run, so a reader
can tell what a plugin is responsible for before enabling it:

- **backend-only** — controllers, models, event handlers, tools, prompts, skills
  or board sources with no UI surface: `harness-board-github`,
  `harness-board-jira`, `harness-office`.
- **frontend-only** — pages, panels, board columns, inspector tabs, settings
  sections or widgets with no backend surface: `harness-cost`, `harness-evals`,
  `harness-projects`, `harness-providers`, `harness-studio-agents`,
  `harness-studio-workflows`, `harness-workspaces`.
- **combined** — both, e.g. `harness-board`, `harness-audit`, `harness-creator`,
  `harness-dummy`, `harness-files`, `harness-genui`, `harness-inbox`,
  `harness-memory`, `harness-modlens`, `harness-runners`, `harness-terminal`,
  `harness-workflow`, `harness-extensions-marketplace`.

A disabled plugin reports no contributions, so it belongs to none of these
classes and contributes no row outside `/plugins`.

---

## Chapter 12 — Dummy plugin: discover → install → enable → use → disable

This is the reference lifecycle every plugin follows.

1. **Discover** the Dummy card in the curated Marketplace (`/extensions`).
2. **Install** hands off to the creator console pre-filled with
   `action=install` and `target=@decaf-ts/harness-dummy`.
3. **Enable** the plugin from `/plugins` and reload; the persisted switch stays on.
4. **Use** the `dummy.ping` dock panel on `/plugin-demo` (the shell renders no
   global dock, so this is the only place the dock slot mounts) — "Click me"
   calls `/dummy/ping` and renders `DUMMY PLUGIN OK`.
5. **Disable** — the panel unmounts, the catalog drops `dummy.ping`, and
   `/dummy/ping` returns `404` immediately (no restart, no placeholder).

![Dummy — marketplace](images/dummy-marketplace.png)

![Dummy — install handoff](images/dummy-install.png)

![Dummy — enabled](images/dummy-enabled.png)

![Dummy — ping](images/dummy-ping.png)

![Dummy — disabled](images/dummy-disabled.png)

---

## Chapter 13 — Creator mode: add a feature live

Creator mode lets the running program change itself safely: request → plan →
sandboxed build → diff review → approval → apply → rollback.

1. **Console** (`/creator`): enter a natural-language request.
2. **Plan** the files/capabilities/permissions to change.
3. **Build preview** in an isolated sandbox.
4. **Diff review**, then **Approve**.
5. **Apply** to the running app.
6. **Enable** the new plugin from `/plugins`.
7. The new **backend route** and **UI panel** mount live (no full reload) and
   return `DUMMY PLUGIN OK`.
8. **Roll back** in one click; the plugin card, panel and route are removed and
   the route `404`s.

Worked example from the verified run: `add a plugin called
@decaf-ts/harness-runtime-feature` registers `/runtime-feature/ping` and the
`runtime-feature.ping` panel.

![Creator — console](images/creator-console.png)

![Creator — new feature](images/creator-new-feature.png)

![Creator — live runtime panel](images/creator-runtime-panel.png)

![Creator — rolled back](images/creator-rolled-back.png)

---

## Chapter 14 — with-ai skills: import and navigation

- The **with-ai skill catalogue** is gated: skills from `with-ai://` are marked
  with the `with-ai` tag and stay locked until the decryption key is entered.
- The key is kept in memory only and is **never stored**.
- **Unlock** at runtime from the plugins page; the imported skills appear in the
  catalogue and can be selected/navigated like any other skill.
- **Lock** again wipes the key and returns to the locked catalogue.

![with-ai skills — locked](images/with-ai-locked.png)

![with-ai skills — unlocked](images/with-ai-unlocked.png)

---

## Chapter 15 — User-visible tasks you can perform

Grouped by surface; every task is exercised by the P6 e2e matrix or the guide
runner.

**Boot and shell**

- Start the app, confirm first paint, navigate every destination, open the
  command palette, switch light/dark, deep-link into a selection.

**Chat**

- Start/rename/pin/search a session; send prompts; use `/` commands and `@` file
  mentions; attach files; switch model/agent mode; read reasoning/tool/diff/
  artifact cards; answer a decision; open the run graph; inspect usage/checks/
  activity; export a transcript.

**Workspaces**

- Switch workspace/branch; browse/search the tree; open and read a file; review a
  diff; accept/reject a hunk; run checks; open the terminal dock; inspect related
  sessions/tasks.

**Projects**

- Create/open a project; switch project while keeping the destination; pause/
  resume; archive; export usage; rotate a project secret; read cross-project
  health.

**Board / Graph**

- Create a task; open the drawer; move a task between columns (drag or keyboard);
  bulk-import tickets; decompose a ticket; approve/retry/cancel a run; inspect
  evidence. Open the `/graph` destination to read the live task DAG with nodes,
  dependency edges, an inspector and zoom.

**Studio**

- Create/clone an agent; edit persona, model/budget, tools, memory, handoffs; run
  it in the test bench; publish a version and read `published · vN`. Compose a
  workflow from the palette; inspect blocks; validate; save and publish; run it,
  read per-block state/cost/logs, and resume a human gate.

**Extensions / plugins**

- Install, configure, enable/disable, uninstall and log any plugin; read its
  Readme/Contributions/Permissions/Changelog/Versions; connect Jira/GitHub and
  map statuses/fields; manage skills/tools/MCP/secrets; unlock with-ai skills.

**Providers / runners**

- Add a provider; inspect models and caps; set routing/fallback; register a
  runner; check auth; re-run a task on another runner.

**Usage / evals**

- Read spend and attribution; set budgets; export the attributed rows as CSV or
  JSON. Create/duplicate an eval suite; freeze a dataset; set a gate;
  run/stop/re-run; compare models/prompts; export results; promote a winner;
  evaluate a prompt from the composer.

**Settings / terminal / inbox / audit**

- Change appearance/language/motion/density; manage members/credentials/
  integrations/budgets; approve/reject in the terminal; answer an agent question;
  clear the inbox; filter the audit trail.

**Creator / dummy**

- Install and enable the dummy plugin and call its panel; add a new feature via
  the creator console, see it live, and roll it back.

---

## Verification

| Check | Result |
|:--|:--|
| Storyboard engine walk | ✅ `completed`, 121/121 steps; assembled guide 227/227 |
| Images | ✅ 121 live PNGs copied into `images/` (227 guide screenshots), all non-empty |
| Live shell smoke (built client + fixture host) | ✅ `/chat` shell + composer |
| Residual-control journey (P8) | ✅ 6/6 R1–R3 + plugin-absence tests |
| Chapter coverage | 15 scenario chapters (boot → with-ai); 31 assembled guide chapters |
| Plugin coverage | 23/23 first-party plugins |
| Reproduction | `cd harness && GUIDE_API_URL=http://127.0.0.1:3595 npx tsx workdocs/user-guide/guide-seed.mts` then the recorder + builders in README order |

Full log: [`verification.md`](./verification.md) and
[`run-log.md`](./run-log.md).

## Known gaps

1. **Creator apply/rollback is now recorded.** The live guide walks request →
   plan → build preview → approve → apply; apply installs the scaffolded plugin
   **disabled** (no approval key is required), the guide enables and uses it,
   then rolls it back and shows the plugin and its contributions are gone.
2. **Board workflow routing is now recorded.** The live guide routes a task to
   an agent, routes it to a configured workflow, and opens a task chat from the
   board.
3. **Exhaustive matrix rows.** The 143 UI rows, 229 routes and 132 plugin
   contributions are enumerated in the P9-V `feature-matrix` (SAA-3632). This
   guide covers the required stories end to end; P9-V maps the remaining rows to
   chapters and will drive any that are still missing.
4. **Published-registry boot (P9-H).** The tree is symlink-free (`npm run
   check:deps`: 0 package symlinks, one physical copy of each of 44 `@decaf-ts`
   packages), but a clean boot from published registry packages still waits on
   the ordered release plan in SAA-4286; this guide ran on the configured
   working tree. The former `/terminal`
   `TypeError: Cannot read properties of undefined (reading 'filter')` was fixed
   by SAA-3819 and no longer appears in the live run-log.

Full log: [`verification.md`](./verification.md), [`run-log.md`](./run-log.md)
and the generated [`live/live-guide.md`](./live/live-guide.md).
