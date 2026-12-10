# Stage 2 — UI/UX Proposal (self-contained)

Self-contained, offline-readable edition of the Stage-2 UI/UX proposal. No
Paperclip API is required: every screenshot is a committed local image.

## Files

| Path | Purpose |
|:--|:--|
| `stage-2-ui-ux-proposal.md` | Full proposal (all sections §1–§13, rationale, plugin model, Angular/TypeScript/SCSS snippets), images referenced as `images/<file>.png`. |
| `index.html` | Self-contained HTML rendering of the same proposal with inline CSS; open directly in a browser, no server. |
| `images/` | 26 committed PNGs — 20 proposed mockups + 6 current-state captures. |
| `mockups/` | Reproducible mockup sources: 19 `.html`, `mockup.css`, `shell.css`, `shoot.cjs`. |

**Image count: 26** (20 proposed + 6 current).

## Screen index

### Current state (6)

| Image | Screen |
|:--|:--|
| `images/current-chat.png` | Current chat surface |
| `images/current-workspace.png` | Current workspace/files surface |
| `images/current-settings.png` | Current settings drawer |
| `images/current-terminal.png` | Current terminal/approvals |
| `images/current-workflow-inspector.png` | Current workflow inspector |
| `images/current-plugin-card.png` | Current plugin card |

### Proposed target (20)

| Image | Screen | Section |
|:--|:--|:--|
| `images/workspace-light.png` | Workspace + inspector (light) | §5.2 |
| `images/workspace-dark.png` | Workspace + inspector (dark) | §5.2 |
| `images/board.png` | Board + decomposition drawer | §5.4 |
| `images/studio.png` | Studio › Workflows tab | §5.6 |
| `images/studio-agents.png` | Studio › Agents tab | §5.6 |
| `images/extensions.png` | Extensions + contribution map | §5.7 |
| `images/plugin-readme.png` | Plugin detail with Readme | §5.7 |
| `images/projects.png` | Multi-project management | §5.3 |
| `images/integrations.png` | Jira/GitHub integration configuration | §5.7 |
| `images/providers.png` | Multi-provider models and routing | §5.12 |
| `images/providers-dark.png` | Multi-provider routing (dark) | §5.12 |
| `images/runners.png` | Harness runners: Codex, Claude Code, opencode | §5.13 |
| `images/chat-decisions.png` | Chat decisions and rich graphics | §5.14 |
| `images/usage.png` | Usage, budgets and creator mode | §5.8 |
| `images/usage-cost.png` | Cost per project, task and agent | §5.8 |
| `images/workflow.png` | Workflow editor — one canvas, any block type | §5.15 |
| `images/evals.png` | Evals — suite management | §5.16 |
| `images/eval-execution.png` | Evals — run execution | §5.16 |
| `images/eval-results.png` | Evals — results and comparison | §5.16 |
| `images/prompt-eval.png` | Prompt evaluation — variants from a prompt input | §5.17 |

## Provenance

- Source document: `workdocs/reports/stage-2-ui-ux-proposal.md` (internally labelled **rev 4**; tracked by this issue as **rev 5**, dated 2026-12-09). The `workdocs/reports/**` tree is gitignored, so this committed copy is the durable edition.
- Proposed mockups copied byte-for-byte from `workdocs/reports/stage-2-mockups/shots/`.
- Current-state captures: 5 from the parity UI evidence, 1 (`current-plugin-card.png`) from the referenced Paperclip attachment; the Paperclip-served images were byte-identical to the parity evidence.
