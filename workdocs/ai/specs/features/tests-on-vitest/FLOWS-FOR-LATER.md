# Flows worth proving again on the new screens

User journeys the removed Playwright suites proved, mapped to the screens the
merged client still has (`/login`, `/home`, `/workspace`, `/workspace/:id`,
`/usage`, `/settings`, `/settings/:plugin`). Screens that are gone for good
(board, graph, studio, projects, evals, marketplace/plugins page, inbox, audit,
runners, integrations, old `/chat`, `/terminal`) are left out. Each line names
the old suite and the last commit that still has it (`git show <commit>:<file>`).

- App boot and login render the first paint with zero console and page errors. `tests/e2e/client-core-boot.e2e.ts` (`78d173a9`).
- First open: register a provider with a one-time API key, create a project and workspace, open the workspace chat and get a reply, preview a file in the explorer, and an `@` reference resolved by the agent. `tests/e2e/saa-4622-first-open-flow.e2e.ts` (`c49420dd`).
- Chat round-trip: a message typed in the composer reaches the API, the reply renders, and no request fails or returns >= 400. `tests/e2e/message-roundtrip.e2e.ts` (`58ca7c22`).
- Workspace chat `@` picker: open on `@`, keyboard navigation, insertion, and loading, empty, truncated and error states. `tests/e2e/at-file-composer.e2e.ts` (`ef23ae8a`), `tests/e2e/p9v-ui-live-chat.e2e.ts` (`50f9e096`).
- Composer slash palette and skills bar: list only enabled plugin commands, filter, insert, and the non-array catalogue guard. `tests/e2e/board-routing-chat-commands.e2e.ts` (`d9ef4461`), `tests/e2e/chat-command-catalogue.e2e.ts` (`d377deef`), `tests/e2e/p9v-ui-live-chat.e2e.ts` (`50f9e096`).
- Chat composer attachment upload through the real API. `tests/e2e/p9v-ui-live-chat.e2e.ts` (`50f9e096`).
- Chat decision cards and approvals, and the deliverables list with preview. `tests/e2e/p9v-ui-live-chat-advanced.e2e.ts` (`78d173a9`), `tests/e2e/phase2-p6-user-tasks.e2e.ts` (`1c4c7322`).
- Rewind: retract a user message (idle and running turn), open the archived-source child, and hide the action when the plugin is off. `tests/e2e/saa-4385-rewind.e2e.ts` (`63c742e9`).
- Auto-resume recovery card and Recoverable group: resume, dismiss, acknowledge, and silence when disabled. `tests/e2e/saa-4390-recovery-card.e2e.ts` (`63c742e9`).
- Session panel: stats, virtualized trajectory and live status from a real turn, plus Activities contributions and collapse. `tests/e2e/session-panel-journey.e2e.ts` (`63c742e9`), `tests/e2e/session-activities.e2e.ts` (`63c742e9`).
- Session sidebar and shell: session search and recency groups, breadcrumb, inspector, sidebar toggle with truthful aria state, and the 390px responsive drawer. `tests/e2e/p9v-ui-live-shell.e2e.ts` (`40571cde`), `tests/e2e/m0-shell-fixes.e2e.ts` (`941c0944`).
- Workspace file explorer: tree expand and keyboard navigation, file preview, read-only editor, `@` insert from the tree, path/parent/back, and workspace picker create/adopt. `tests/e2e/workspace-sidebar-journey.e2e.ts` (`63c742e9`), `tests/e2e/p9v-ui-live-workspaces.e2e.ts` (`50f9e096`).
- Workspace terminal dock: pending question/approval answer, approve, deny and cancel, and PTY tab create/switch/input/close without leaks. `tests/e2e/terminal.e2e.ts` (`ecb07dad`), `tests/e2e/terminal-tabs-journey.e2e.ts` (`ba6d578c`).
- Home workspaces list: create, rename, reorder and two-step delete a workspace, picker round-trip, and empty state. `tests/e2e/p9v-ui-live-workspaces.e2e.ts` (`50f9e096`).
- Settings: save model, guard, theme, language and self-update; provider model selector; secrets never echoed; save/cancel lifecycle; plugin enable/disable and catalog error/retry; no overflow at 390x844. `tests/e2e/settings-plugins-ui.e2e.ts` (`ef23ae8a`), `tests/e2e/p9v-ui-live-settings.e2e.ts` (`ef23ae8a`).
- Theme and language: light/dark persists across reload and the EN/PT toggle applies. `tests/e2e/m0-shell-fixes.e2e.ts` (`941c0944`), `tests/e2e/p9v-ui-live-shell.e2e.ts` (`40571cde`).
- Plugin settings (`/settings/:plugin`): plugin configuration cards render decorated model fields, and an empty section is omitted when its settings route is missing. `tests/e2e/plugin-config-cards.e2e.ts` (`030d6288`).
- Creator unlock and lock: masked key field, JSON-body only submission, skills reload without restart, wrong key stays locked, and the key is never persisted or logged. `tests/e2e/creator-unlock.e2e.ts` (`5af15930`), `tests/e2e/creator-unlock.real-backend.e2e.ts` (`5af15930`).
- Usage page: cost rows, attribution, provider limits, budget edit persisted and reflected in the meter, and CSV/JSON export neutralizing spreadsheet formulas. `tests/e2e/p9v-ui-live-studio.e2e.ts` (`556fcc4d`), `tests/e2e/phase2-r1-r3-controls.e2e.ts` (`1c4c7322`), `tests/e2e/p9v-ui-live-residual.e2e.ts` (`579bc230`).
