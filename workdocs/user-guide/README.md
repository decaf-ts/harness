# Phase-2 live click-by-click storyboard user guide (pre-merge UI reference)

> **Pre-merge UI reference.** The merged refactoring shell
> (`src/frontend/src/app/AppRoutes.ts`) routes only `/login`, `/home`,
> `/workspace`, `/settings`, and `/settings/:plugin`. The pre-merge pages and
> routes referenced here (`/chat`, `/extensions`, `/plugin-demo`, `/graph`, and
> related deep-link pages) were **not ported** into the merged shell and are
> **not planned**; the backend APIs, plugins, and storyboard tooling remain.

Runnable Decaf storyboard + live-run recorder for the pre-merge Phase-2 harness
UI. The guide is not a screenshot gallery: every step names a stable selector,
draws a numbered spotlight on it, says **why** it matters, and performs the
exact `click`/`type`/`select`/`keys` interaction the user would perform. The
authoritative pre-merge click-by-click guide is `live/live-guide.md`, generated
from a **live run** (real harness backend + live DeepSeek) and **not committed**
in this tree; run the recorder commands below to regenerate it.

| File | Purpose |
|:--|:--|
| [`storyboard.scenario.ts`](./storyboard.scenario.ts) | The runnable `StoryboardTutorialScenario` (135 actioned steps, 16 chapters) consumed by `@decaf-ts/for-angular/storyboard`. |
| [`run-guide-recorder.mts`](./run-guide-recorder.mts) | **Live-run recorder.** Playwright walks the scenario against a running client, resolves every selector, draws numbered highlights, performs every action, captures annotated screenshots, and writes the Markdown guide (TOC, chapters, generated plugin catalogue, troubleshooting, known gaps). Fails loudly on a missing target. |
| `live/live-guide.md` | Generated click-by-click guide from the latest live run (not committed in this tree; run the recorder to regenerate). |
| `live/guide-NN-*.png` | Annotated screenshots from the latest live run (generated, not committed; committed copies live under [`images/`](./images/)). |
| [`images/`](./images/) | Copies of the latest annotated screenshots used by the guide and `run-guide.mts`. |
| [`run-guide.mts`](./run-guide.mts) | Headless companion: walks the storyboard engine, validates the image manifest, and smoke-tests the built shell. |
| [`user-guide.md`](./user-guide.md) | Long-form prose companion (user stories, screens, knobs, plugin matrix, decisions D1–D10, known gaps). |
| [`rewind.md`](./rewind.md) | Rewind/retract quick reference: enabling `@decaf-ts/harness-rewind`, the per-message action, confirmation copy, disabled state, HTTP contract, and the `message-action` contribution contract. |
| [`auto-resume.md`](./auto-resume.md) | Auto-resume quick reference: enabling `@decaf-ts/harness-session-auto-resume`, the `resume\|ask\|off` policies and `settleMs` crash-loop protection, the sidebar **Recoverable** group and inline recovery card, disabled behavior, and the HTTP contract. |
| [`latest-reminder-subagent-sdk-preset.md`](./latest-reminder-subagent-sdk-preset.md) | Maintainer reference for the latest-reminder config (`HARNESS__LATEST_REMINDER__LANGUAGE` / `timeZone` / `registerContextLoaders` options), `SubagentService.continue(...)` vs spawn/fork and the `continuable` capability, and selecting an SDK preset (`HarnessSdkRuntimeOptions.preset`, `initialize({preset})`, recorded per session). |
| [`workspace-activity.md`](./workspace-activity.md) | Workspace activity, archive and bounded indexing quick reference: reading `activity` from `GET /workspaces`, the `running`/`waiting`/`idle` states, the 409 → `stopActivity` retry, archive-all, the `indexConcurrency`/`indexLimit` bounds and `index` status, the provider channels, and the no-session-store degradation. |
| [`session-activities.md`](./session-activities.md) | Session panel **Activities** quick reference: the additive `session-activity` contribution kind and why `apiVersion` stays 2, the open `Contribution` envelope (`id`, `title`/`label`, `order`, `data.sessionId`, `data.uncounted`, `data.items[]`, statuses, optional `detail`/`time`/`weight`), ordering and `pluginId:id` dedupe, the empty/disabled no-render behaviour, and the testids. |
| [`verification.md`](./verification.md) | Historical verification log. |

## Recorder command

Record against a **live** backend + client (what produced the committed guide):

```bash
cd harness
# build the client
( cd src/frontend && npx ng build )
# boot the API with all plugins + live DeepSeek, and serve the built client with
# window.HARNESS_API_BASE_URL pointing at the API (see user-guide.md)
GUIDE_BASE_URL=http://127.0.0.1:4498 \
GUIDE_API_URL=http://127.0.0.1:3191 \
npx tsx workdocs/user-guide/run-guide-recorder.mts
```

A full run is reproducible from a clean RAM boot: the recorder imports
`guide-seed.mts` and provisions the workspace, project, credentials,
integrations, agents, hierarchy, workflow, task DAG and board before step 1.
The same seed can be applied on its own (idempotent):

```bash
cd harness
GUIDE_API_URL=http://127.0.0.1:3595 npx tsx workdocs/user-guide/guide-seed.mts
```

### Clean-boot reproduction (exact commands)

```bash
cd harness
# 1. build the client (final UI)
( cd src/frontend && npx ng build )

# 2. boot the real compiled API (RAM, 23 plugins, live DeepSeek) + static client
rm -rf /tmp/guide-e2e-home /tmp/guide-ws && mkdir -p /tmp/guide-ws
HARNESS_REAL_PORT=3595 HARNESS_STATIC_PORT=4718 \
  P9V_HARNESS_HOME=/tmp/guide-e2e-home P9V_CONTROL_PORT=3596 \
  P9V_WORKSPACE_ROOT=/tmp/guide-ws HARNESS__WORKSPACES__ROOTS=/tmp/guide-ws \
  node tests/e2e/harness-p9v-server.mjs &
HARNESS_STATIC_PORT=4718 HARNESS_CLIENT_ROOT=dist/client2 \
  node tests/e2e/harness-client-static-server.mjs &

# 3. record from the clean boot (auto-seeds; GUIDE_SEED=1 forces it)
GUIDE_BASE_URL=http://127.0.0.1:4718 GUIDE_API_URL=http://127.0.0.1:3595 \
  GUIDE_SEED=1 npx tsx workdocs/user-guide/run-guide-recorder.mts
```

`HARNESS__WORKSPACES__ROOTS` must include the seed's workspace roots
(`/tmp/guide-ws` by default). The workspace registry otherwise trusts only
`process.cwd()`, `$HOME` and `process.env.TMPDIR`, which can be a run-scoped
temp dir in CI, and `POST /workspaces` then returns `403`.

Set `GUIDE_SEED=1` to force seeding, or `GUIDE_SKIP_SEED=1` to record against
state you prepared yourself. Screenshots are staged and only committed when the
run succeeds; a failed partial run writes `live/recorder-partial-guide.md` and
leaves the last good `live/live-guide.md` untouched.

Record against the deterministic fixture host over the built client (CI only;
its images are not the committed guide):

```bash
cd harness
npx tsx workdocs/user-guide/run-guide-recorder.mts
```

`GUIDE_BASE_URL` skips the REST fixture and records against whatever backend is
running. `GUIDE_API_URL` lets the recorder read `GET /plugins/:id/detail` to
build the generated per-plugin contribution catalogue, and to reset the dummy
plugin and the guide reviewer before a run. `GUIDE_START_AT=N` resumes at step
N for iteration. `GUIDE_ONLY_CHAPTER=ch13-with-ai` re-records just one
chapter (steps keep their full-guide numbers); `GUIDE_OUT=live/chapter-NN.md`
writes the partial chapter so `merge-chapter.mjs` can fold it into the full guide.

The recorder:

1. navigates to each step's route (only when the route changes, so
   create → save → publish flows keep their state),
2. waits for the step's stable selector, failing with the step id, route and
   selector when it is missing or has no visible box,
3. scrolls the target into view, draws a numbered rectangle, pointer and
   `Click here` / `Type here` / `Choose here` / `Press …` hint, then screenshots,
4. performs the declared interaction, waits for live model output where needed
   (`waitMs`), and
5. appends a Markdown section.

Latest live run: **133 steps across 16 chapters, 0 blocking console errors.** (The 12-step `ch15-control` chapter was added by SAA-6359 through the storyboard scenario; SAA-6395 extended it to 14 steps with automatic plugin surfaces/UI targets, form/action control and voice-resolver wiring, so the scenario now has 135 steps. Its annotated screenshots are generated by the next live recorder run and are not faked into `images/`.)
The assembled guide is **227 steps across 31 chapters**: the 121-step live
recorder run plus 92 UI/flow steps, 10 residual-repair steps, 2 Jira-intake
steps and 2 SAA-3953 deliverables/prompt-eval steps. The with-ai chapter proves
the guard live: locked **76** installed skills → unlock **194** → lock **76**
again (118 decrypted skills), key never logged. A cross-origin theme stylesheet
(for example the creator theme when the client and API are served from
different origins) is fetched once with CORS and validated against the
host-token policy before `ThemeService` attaches it as a `<style>` element, so
a compliant theme loads without a cross-origin `cssRules` console error. Steps 140/195 stay as coverage-matrix
anchors for UI-27/UI-130 and point at the detailed captures in steps 226/227;
UI-85 is an explicit out-of-scope note (SAA-3954) and has no live step.

## Story coverage

| Chapter id | Title | What it walks |
|:--|:--|:--|
| `ch0-boot` | Boot, navigation and the command palette | Shell, first paint, command palette + keyboard exit, theme |
| `ch1-conversation` | A live conversation | Type and send a prompt to a live DeepSeek model |
| `ch2-plugins` | Plugin story | Enable dummy, panel + route use, generated README catalogue, contribution search |
| `ch3-graph` | The task graph | Live DAG, select/follow a node, validate for cycles, open the run graph |
| `ch4-studio` | Studio agents | Create, name, persona, save, publish an agent |
| `ch5-hierarchy` | Agent hierarchy | Open and resolve the persisted tree; create, name, staff, describe, save and run a new team; read the delegation tree and the child conversation |
| `ch6-agentic` | Live agentic delegation | Pick orchestrator, run, read delegation tree, open child conversation |
| `ch7-creator` | Creator mode | Request → plan → build preview → approve → apply (installed disabled) → use the new plugin → roll back |
| `ch8-workflows` | Workflows | Select the workflow, run it live (LLM block), stream and cancel a run, read block status and run history |
| `ch9-scoping` | Workspaces, projects, scoping | Save project settings, assign a workspace, edit scoped credentials and integrations, read effective bindings, and see the empty-workspace fallback |
| `ch10-board` | Board routing | Open a task drawer, route it to an agent, route it to a workflow, and open a task chat |
| `ch11-slash` | Plugin slash commands | New session, open `/` palette, run `dummy.echo`, disable the plugin |
| `ch12-features` | Remaining feature screens | Providers, runners, usage export, evals, prompt eval, integrations, settings, terminal, inbox, audit, with-ai |
| `ch13-with-ai` | with-ai: unlock, decrypt and lock | Locked catalogue → enter the repo `.with-ai` key → 76 → 194 decrypted skills → lock → 76, key never logged |
| `ch15-control` | First-grade control plugin | What control is (OpenSky-independent), automatic plugin surfaces and `ui.targets` enumeration, form fill/submit and action trigger over the real UI, `/` menu and `/control <surface> <op> [json]`, `/costs`, `/pending`, `/new`, `/setting`, natural-language meta-tools, allow/deny + protected settings, the four board journeys, deterministic voice resolver wiring (resolved op executes under policy/approval, unresolved stays dictation and never auto-sends), storyboard adapter (engine/service, schemaVersion, CAS patch, control actions, semantic refs, explicit fallback), and the OpenSky local-only desktop/OS boundary |

## Generated guide contents

`live/live-guide.md` contains, in order: a table of contents, the chaptered
click-by-click steps with numbered screenshots, a **generated plugin catalogue**
(every surface, description and location read from the live API, plus a
backend-only / frontend-only / combined classification per plugin), a
Troubleshooting section (with the real console errors from the run), and a
Known gaps section that points at P9-V (SAA-3632) for the exhaustive matrix.

## Assembling the full guide

Run in this order; every script is deterministic and re-runnable:

```bash
cd harness
npx tsx workdocs/user-guide/run-guide.mts                 # 121-step run-log + image manifest + smoke
GUIDE_BASE_URL=http://127.0.0.1:4718 \
GUIDE_API_URL=http://127.0.0.1:3595 \
npx tsx workdocs/user-guide/run-guide-recorder.mts       # live guide + 121 screenshots
npx tsx workdocs/user-guide/build-ui-live-guide.mts      # steps 122-213
npx tsx workdocs/user-guide/apply-ui-live-guide.mts
npx tsx workdocs/user-guide/update-ui-live-runlog.mts
npx tsx workdocs/user-guide/build-ui-live-residual.mts   # residual repairs, steps 216-225
npx tsx workdocs/user-guide/build-ui-live-jira.mts       # steps 214-215
npx tsx workdocs/user-guide/build-ui-live-g24c.mts       # steps 226-227
npx tsx workdocs/user-guide/reconcile-guide.mts          # rewrite superseded/out-of-scope rows
```

`apply-ui-live-guide.mts` must run before `build-ui-live-residual.mts`; otherwise
the residual builder's rewrites are overwritten by the stale UI chapter file.

## Notes and gaps

- The dummy plugin must start **disabled** for the plugin story; `guide-seed.mts`
  disables it before a run, and chapter 11 disables it again after the
  slash-command proof. The contribution chapter re-enables it through the real
  API before the pre-merge `/plugin-demo` route (not ported into the merged
  shell), because that route was guarded by the dummy plugin.
- The live chapters need seeded projects, workspaces, credentials, tasks,
  agents and a workflow; `guide-seed.mts` provisions them and the generated
  guide's Known gaps records what is still covered only by P9-E rather than by a
  guide step.
- Hierarchy runs must be asked to delegate explicitly (the guide prompt names
  the `Guide Researcher` child); live models otherwise answer a trivial task
  directly and produce no depth-1 delegation node.
- `/graph` is the dedicated DAG canvas (not the old board fallback in
  `user-guide.md` history).
- The `ch15-control` chapter was authored through `storyboard.scenario.ts`
  (`StoryboardTutorialScenario`) against the merged shell selectors. Its
  `guide-NN-*.png` images are generated on the next live recorder run; the
  chapter deliberately references no invented screenshot files.
