# Plugin catalog

This is the descriptive index of every first-party plugin package under
`plugins/*`: what it adds, why it exists, and what a person or agent can do
with it once it is enabled. It complements the machine-generated catalogue on
`GET /plugins/:id/detail` (see
[Plugin detail and the generated contribution catalogue](./plugin-development.md#plugin-detail-and-the-generated-contribution-catalogue)):
this page explains intent and usage, while the generated section enumerates the
live contribution ids.

For how the loader finds and activates these packages, read
[Plugin loading modes](./plugin-loading-modes.md). The short version:

- Every package declares a `decaf.plugin` v2 manifest and activates only when
  its package name is in `PLUGINS__ENABLED__<n>` (with `plugins.disabled`
  winning over the allowlist).
- `PLUGINS__MODE=source` (the default through `auto`) imports the built package
  from `plugins/<name>` in place; `PLUGINS__MODE=npm` imports npm-installed
  modules instead.
- `npm run build && npm run build:plugins` builds the workspace;
  `npm run mmpm` boots every built plugin from source with a clean data
  directory.
- Enabling a plugin grants it full process trust. `harness_plugins` gates
  install, enable, and removal behind approval.

## Capability ports

These six packages port the audited capability surface of the upstream
DeepSeek harness and are the heaviest plugins in the tree.

| Package | What it adds |
|:--|:--|
| `plugins/terminal` | The terminal front door: an interactive tool-approval handler that preserves harness guard modes, the `/terminal/interactions` surface for approvals and legacy question rows, and the PTY panel; agent questions live in the core (`ask_user`, `/interactions`). |
| `plugins/workflow` | Rigorous agent workflows: three read-only bundled skill filesystems (generated pstack, vendored cursor-team-kit, authored), a model-route catalogue, role manifests with configurable routes, subagent delegation with depth limits, three child presets, a real read-only tool guard, and the session-scoped poteto mode with checkpoint reminders. |
| `plugins/files` | Codex-style `@path` workspace references: bounded workspace path search that sends only a path and kind to the model, never file content, with persisted settings for ignore rules and paste handling. |
| `plugins/gen-ui` | Declarative inline UI through the ` ```decaf-ui ` fence: guarded rendering of interactive components, `render_ui`/`validate_decaf_ui` tools, the action loop back to the model, lazy engine assets, and the genui skill. |
| `plugins/memory` | Composable layered memory: working, project, and cross-session layers, a provider registry, View/Route/Action receipts, prompt assembly, and memory-backed skills. |
| `plugins/modlens` | The vision bridge: typed image evidence from local files and SSRF-guarded remote URLs through inline API providers or agent CLIs, provider failover, and the modlens skill. |
| `plugins/hooks` | Claude Code and Codex command hooks: lifecycle bridge on the core agent/tool seams, sandboxed runner, sha256 project-file trust, local-only `/hooks` routes and the Hooks settings section. |
| `plugins/webhook` | Signed GitHub webhook ingress: raw-body HMAC verification on `POST /webhooks/github/<segment>`, fire-and-forget session-creating rules, local-only `/webhooks/settings` and the webhooks tab of the Git settings page. |

## Creator and document tooling

| Package | What it adds |
|:--|:--|
| `plugins/creator` | Creator mode: the five first-party creator skills (`harness-ui-contrib`, `harness-provider`, `harness-theme`, `harness-plugin-publish`, `creator-mode`), the creator theme, and an optional gated decaf-ts skill subset. Loading-mode independent: the plugin activates in `source`, `npm`, and `auto`; local `source` proposals are confined to the configured source roots. |
| `plugins/office` | Sandboxed Office document tools: `office_render`, `office_convert`, and `office_recalculate` for Word, Excel, PowerPoint, and OpenDocument files. Absent-safe and built outside `build:plugins`. |

## Extension surfaces

| Package | What it adds |
|:--|:--|
| `plugins/audit` | An append-only activity trail: meaningful core events become durable audit rows, surfaced through an Audit page, a rail badge, and a read-only controller. |
| `plugins/inbox` | One attention list for questions, approvals, finished or failed runs, and team task changes, surfaced through an Inbox page and rail badge. |
| `plugins/extensions-marketplace` | The Extensions page and read-only catalog controller listing installable first-party plugins with their live installed/enabled state. Not a public registry browser. |
| `plugins/projects` | Project creation, review, and workspace association, plus the Projects section in settings. |
| `plugins/workspaces` | Browsing and switching project workspaces, plus the workspace file tree in the session inspector. |
| `plugins/usage` | The Usage & Cost page and widgets that break token usage and spend down by model and by agent, and `GET /usage/accounts` with what is left at each provider (one reader by host). |
| `plugins/runners` | The Runners page and descriptors for seeing and selecting how agent turns are executed. |
| `plugins/agents` | The agents plugin, on and locked (`DEFAULT_ENABLED_PLUGINS`, `LOCKED_PLUGINS`): the `/agents` routes (profiles, versions, publish, restore, test bench, tool roster), and the one `AgentsSettings` row at `/agents/settings` for the limits of team runs and the test bench. The agent record, versions, hierarchy and run engine stay in core. |
| `plugins/studio-workflows` | The Studio workflow canvas for composing, inspecting, and running mixed-block workflows, plus the block inspector tab. |
| `plugins/evals` | Eval management and prompt-evaluation pages for running suites, inspecting results, and comparing prompt variants. |
| `plugins/board` | The agent board: a kanban surface with canonical columns and a local board source for turning intake into delegated agent work. |
| `plugins/board-github` | A GitHub board source plus the server-side provider that imports GitHub issues as board tasks. |
| `plugins/board-jira` | A Jira board source plus the server-side provider that imports Jira issues as board tasks. |

## AI plane and session continuity

| Package | What it adds |
|:--|:--|
| `plugins/browser` | The browser plugin (dsh `skt-browser` port, round 1): shared browser contracts (settings model, defaults/validator, URL policy, permissions, frame/event protocol) and the live `BrowserPanelComponent` registered as `browser.panel` (`order: 100`) in the Workspace right-panel registry (`plugins/browser/src/ui/panels.ts`) plus the Browser settings entry; no Chromium backend yet. |
| `plugins/side-panel` | The side panel of the Workspace, on and locked (`DEFAULT_ENABLED_PLUGINS`, `LOCKED_PLUGINS`): tabs, launcher, split panes and the three settings (`closedTabs`, `openInNewConversation`, `closeWithLastTab`) at `/side-panel/settings`; the page gives its session, workspace and folder with `registerRightPanelPage`. |
| `plugins/commands` | Custom slash commands, on by default: the command files of the user and of each workspace, their switches, the import from Claude Code, Codex and OpenCode, the `/custom-commands` routes and the Commands section of the settings. |
| `plugins/providers` | User-managed OpenAI-compatible LLM providers: a settings layout, persisted provider catalog, REST controller, lifecycle service, and an SSRF-guarded connection test — plus the CLIs installed on this computer (`claude` today) as providers, with their profiles, models and quota. |
| `plugins/voice` | Voice dictation, off by default: the chat microphone records on the machine of the server, transcribes with a local model or a remote endpoint and puts the text at the caret, never sending it. At most 29 seconds, only from the machine itself. |
| `plugins/rewind` | Conversation rewind: `POST /sessions/:id/rewind` retracts a user message, forks the completed-turn prefix into a child session, archives the source, and records a `session/rewind` event without losing the old conversation. |
| `plugins/session-auto-resume` | Restart/crash recovery: durably marks sessions whose turn is open, then sends exactly one logged continuation turn on the next start, or lists the session in a recovery card when the policy is `ask`. Includes crash-loop protection and durable per-run reports. |
| `plugins/sandbox-bwrap` | A Bubblewrap (`bwrap`) OS sandbox runner that turns the harness logical policy (`read-only`, `workspace-write`, `danger-full-access`) into a real filesystem boundary for shell and subprocess tools. |

## Reference

| Package | What it adds |
|:--|:--|
| `plugins/dummy` | The plugin to copy for a new one: `GET /dummy/ping`, a Click me tab in the right panel of the Workspace page, the `dummy.echo` command, a list of notes (`/dummy/notes`) and a settings page in its two forms, a model and a layout. Reference only (`decaf.plugin.reference`): the server and the application do not find it. |

## Package READMEs

Each package README covers its own purpose, contributions, configuration,
exact enable command, prerequisites, and troubleshooting. Package READMEs
deliberately do **not** hand-maintain a contribution id list; the loader's
generated `## What this plugin adds` section is authoritative. Use this catalog
for the cross-plugin view and the package README for the package-specific view.
