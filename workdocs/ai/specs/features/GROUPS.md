# Grouping plan — remaining queue (planner, 2026-12-21)

All remaining items of the queue are grouped by the files they touch into 6 spec-lean specs.
The already-analysed lane folders are folded into the new specs and are NOT removed or moved:
`workdocs/ai/specs/features/TICKET-21-12-2026-02-rename-gen-ui-dsh-naming-to-decaf-valida-lane2/`,
`workdocs/ai/tasks/BUG-21-12-2026-03-04-lane3-workspace-scope-and-custom-catalogue/` and
`workdocs/ai/tasks/TICKET-21-12-2026-03-04-lane4-stop-and-request-header/` stay in place for now.

**Spec `workspace-settings-branding` is in review: its files may still change.** Files it touched
(among them `src/frontend/src/app/components/settings-menu/settings-menu.component.ts`,
`src/frontend/src/app/components/main/main.component.*`, `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`,
`src/frontend/src/app/services/harness-api.client.ts`, `src/frontend/src/assets/i18n/en.json`/`pt.json`,
`src/ui/harness/workspaces/harness-workspace-chat/*` and the shell/branding files) are shared with
Groups 1, 3 and 4; re-read them at the start of each wave and keep the review changes intact.

## Run order (waves = groups that share no file and can run at the same time in one worktree)

| Wave | Groups (lanes, max 4) | Shared files inside wave |
| --- | --- | --- |
| 1 | `group-1-genui-naming-and-blocks` | none |
| 2 | `group-2-session-runtime-and-turn-panel` | none |
| 3 | `group-3-workspace-chat-session-and-actions` | none |
| 4 | `group-4-settings-and-visual-polish`, `group-5-file-components-and-test-setup` | none |
| 5 | `group-6-tooling-and-docs-stability` | none |

Wave 4 runs Group 4 and Group 5 in parallel (disjoint files). All other waves are single-lane because
the groups share at least one file across the queue (`en.json`/`pt.json`, `PARITY.md`, `README.md`,
`harness-api.client.ts`, `harness-agent-chat.transport.ts`, `sessions.controller.ts`/`SessionsApiService.ts`,
`AGENTS.md`, `.env.template`, `package.json` or `workdocs/5-HowToUse.md`). Group 6 runs LAST by the
owner's instruction.

## `group-1-genui-naming-and-blocks`

**Items**

- TICKET-21-12-2026-02 (rename GenUI dsh naming to decaf; lane2 analysis folded)
- BUG-21-12-2026-07 (gen-ui blocks of one fence part share one identity)
- BUG-21-12-2026-09 (gen-ui table rows have no hover background)

**Complete file list**

```
AGENTS.md
PARITY.md
README.md
plugins/extensions-marketplace/src/catalog.ts
plugins/gen-ui/AGENTS.md
plugins/gen-ui/README.md
plugins/gen-ui/package.json
plugins/gen-ui/skills/genui/SKILL.md
plugins/gen-ui/src/backend/bundle.ts
plugins/gen-ui/src/backend/fences/feedback.ts
plugins/gen-ui/src/backend/prompts.ts
plugins/gen-ui/src/backend/skill/GenuiSkillProvider.ts
plugins/gen-ui/src/backend/tools/genui.tools.ts
plugins/gen-ui/src/shared/config.ts
plugins/gen-ui/src/shared/fence-language.ts
plugins/gen-ui/src/shared/fence-repair.ts
plugins/gen-ui/src/shared/fence-resolve.ts
plugins/gen-ui/src/shared/genui/guard.ts
plugins/gen-ui/src/shared/genui/i18n/en.ts
plugins/gen-ui/src/shared/genui/i18n/zh.ts
plugins/gen-ui/src/shared/genui/parse-partial.ts
plugins/gen-ui/src/shared/genui/runtime/schema.ts
plugins/gen-ui/src/shared/genui/spec.ts
plugins/gen-ui/workdocs/1-Header.md
plugins/gen-ui/workdocs/4-Description.md
plugins/gen-ui/workdocs/jsdocs.json
src/frontend/src/assets/i18n/en.json
src/frontend/src/assets/i18n/pt.json
src/ui/agent/README.md
src/ui/agent/components/chat-message/chat-message.component.spec.ts
src/ui/agent/components/chat-message/chat-message.component.ts
src/ui/gen-ui/README.md
src/ui/gen-ui/components/genui-fence/README.md
src/ui/gen-ui/components/genui-fence/genui-fence.component.spec.ts
src/ui/gen-ui/components/genui-fence/genui-fence.component.html
src/ui/gen-ui/components/genui-fence/genui-fence.component.ts
src/ui/gen-ui/components/genui-node/genui-node.component.html
src/ui/gen-ui/components/genui-node/theme.ts
src/ui/gen-ui/fence.spec.ts
src/ui/gen-ui/fence.ts
src/ui/gen-ui/index.ts
src/ui/gen-ui/render-context.ts (new)
tests/fixtures/for-angular/agent/components/chat-message/chat-message.component.ts
tests/integration/server/fixtures/p9v-plug-rows.ts
tests/integration/server/genui-fence-feedback.test.ts
tests/integration/server/genui-plugin-boot.test.ts
tests/integration/server/genui-plugin-default.test.ts
tests/integration/server/genui-plugin-inactive.test.ts
tests/integration/server/saa-3804-background-flows.test.ts
tests/unit/frontend/gen-ui/genui-contract.test.ts
tests/unit/frontend/gen-ui/genui-node-hover.test.ts (new)
tests/unit/plugins/gen-ui/decaf-naming.test.ts (new)
tests/unit/plugins/gen-ui/fence-feedback-service.test.ts
tests/unit/plugins/gen-ui/fence-feedback.test.ts
tests/unit/plugins/gen-ui/fence-json.test.ts
tests/unit/plugins/gen-ui/skill-provider.test.ts
tests/unit/plugins/gen-ui/tools.test.ts
tests/unit/plugins/gen-ui/visual-kind.test.ts
workdocs/5-HowToUse.md
workdocs/ai/specs/STATE.md
workdocs/plugin-catalog.md
workdocs/ui-ux-proposal/mockups/extensions.html
workdocs/user-guide/storyboard.scenario.ts
workdocs/ai/specs/features/group-1-genui-naming-and-blocks/{plan.md,checks.md,IMPLEMENTER-PROMPT.md,REVIEWER-PROMPT.md,REPORT.md}
```

(64 file paths + spec folder files)

## `group-2-session-runtime-and-turn-panel`

**Items**

- TICKET-21-12-2026-03 (server endpoint to stop a running session turn; lane4 analysis folded)
- TICKET-21-12-2026-04 (record tool schemas and the final request in the session log; lane4 analysis folded)
- TICKET-21-12-2026-05 (per-turn timer and its panel; residual gap after chat-screen-adjustments, placement A)

**Complete file list**

```
PARITY.md
README.md
jest.config.cjs
src/core/AGENTS.md
src/core/agent/AgentLoopService.ts
src/core/agent/requestSnapshot.ts (new)
src/core/llm/redaction.ts
src/core/tools/Tool.ts
src/core/tools/ToolRegistry.ts
src/frontend/src/app/services/harness-api.client.ts
src/frontend/src/app/transport/harness-agent-chat.transport.ts
src/server/AGENTS.md
src/server/controllers/sessions.controller.ts
src/server/services/SessionsApiService.ts
src/shared/session/projections.ts
src/ui/agent/components/chat-telemetry/README.md
src/ui/agent/components/chat-telemetry/chat-telemetry.component.html
src/ui/agent/components/chat-telemetry/chat-telemetry.component.spec.ts
src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts
src/ui/agent/components/chat-telemetry/theme.ts
tests/integration/core/agent-loop.test.ts
tests/integration/core/tool-cancel.test.ts (new)
tests/integration/frontend/harness-agent-chat-transport.test.ts
tests/integration/frontend/harness-loopback-server.ts
tests/integration/server/session-request-header.test.ts (new)
tests/integration/server/session-turn-cancel.test.ts (new)
tests/unit/core/agent/request-snapshot.test.ts (new)
tests/unit/core/agent/turn-activity.test.ts
tests/unit/core/llm/redaction-security.test.ts
tests/unit/core/session/projection-turns.test.ts
tests/unit/core/session/projections.test.ts
workdocs/5-HowToUse.md
workdocs/ai/specs/features/group-2-session-runtime-and-turn-panel/{plan.md,checks.md,IMPLEMENTER-PROMPT.md,REVIEWER-PROMPT.md,REPORT.md}
```

(33 file paths + spec folder files)

## `group-3-workspace-chat-session-and-actions`

**Items**

- BUG-21-12-2026-03 (workspace chat session is created without its workspace; lane3 analysis folded)
- BUG-21-12-2026-04 (custom provider offers catalogue models; lane3 analysis folded)
- BUG-21-12-2026-08 (gen-ui action reply is not rendered live in the workspace chat)
- TICKET-21-12-2026-06 (approval dock in the workspace chat)
- TICKET-21-12-2026-07 (Roll back to here and Fork actions; default: add both actions)
- TICKET-21-12-2026-08 (queued composer messages are lost on reload; default: client persistence)

**Complete file list**

```
.env.template
PARITY.md
README.md
workdocs/5-HowToUse.md
workdocs/ai/specs/STATE.md
src/shared/llm/decorators.ts
src/shared/llm/models.ts
src/core/llm/LlmService.ts
src/core/llm/LlmSelector.ts
src/server/controllers/sessions.controller.ts
src/server/services/SessionsApiService.ts
src/frontend/src/app/services/harness-api.client.ts
src/frontend/src/app/transport/harness-agent-chat.transport.ts
src/frontend/src/assets/i18n/en.json
src/frontend/src/assets/i18n/pt.json
src/ui/harness/workspaces/workspace.service.ts
src/ui/harness/workspaces/workspace-api.ts
src/ui/harness/workspaces/workspace-queue-state.ts (new)
src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts
src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts
src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html
src/ui/harness/workspaces/harness-workspace-chat/theme.ts
src/ui/harness/workspaces/harness-workspace-chat/README.md
src/ui/gen-ui/genui-action.service.ts
src/ui/gen-ui/genui-action-events.ts (new)
src/ui/gen-ui/index.ts
src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts
src/ui/agent/components/chat-message-actions/chat-message-actions.component.html
src/ui/agent/components/chat-message-actions/chat-message-actions.component.spec.ts
src/ui/agent/components/chat-message-actions/theme.ts
src/ui/agent/components/chat-message-actions/README.md
src/ui/agent/components/chat-approval/chat-approval.component.ts
src/ui/agent/components/chat-approval/chat-approval.component.html
src/ui/agent/components/chat-approval/README.md
src/ui/agent/components/chat-icon/theme.ts
tests/unit/core/llm/selector.test.ts
tests/unit/frontend/harness-ui/workspace-queue-state.test.ts (new)
tests/integration/server/session-fork.test.ts (new)
workdocs/ai/specs/features/group-3-workspace-chat-session-and-actions/{plan.md,checks.md,IMPLEMENTER-PROMPT.md,REVIEWER-PROMPT.md,REPORT.md}
```

(39 file paths + spec folder files)

## `group-4-settings-and-visual-polish`

**Items**

- BUG-21-12-2026-05 (settings pages show raw i18n keys and hang on Loading for unknown sections)
- BUG-21-12-2026-06 (global visual polish - primary button contrast, toggles, label offset, sidebar aria-label)

**Complete file list**

```
src/frontend/src/app/pages/settings/plugin-settings.registry.ts
src/frontend/src/app/components/settings-menu/settings-menu.component.ts
src/frontend/src/app/components/main/main.component.ts
src/frontend/src/app/components/main/main.component.html
src/frontend/src/app/components/main/main.theme.ts
src/frontend/src/app/services/page.service.ts
src/frontend/src/app/services/harness-api.client.ts
src/frontend/src/assets/i18n/en.json
src/frontend/src/assets/i18n/pt.json
src/frontend/src/global.scss
src/frontend/src/app/components/shell/header/header.component.html
src/frontend/src/app/components/shell/header/header.component.ts
src/ui/harness/workspaces/harness-workspaces-list/theme.ts
workdocs/ai/specs/features/group-4-settings-and-visual-polish/{plan.md,checks.md,IMPLEMENTER-PROMPT.md,REVIEWER-PROMPT.md,REPORT.md}
```

(14 file paths + spec folder files)

## `group-5-file-components-and-test-setup`

**Items**

- TICKET-21-12-2026-09 (deduplicate the chat markdown parser and the file preview parser)
- TICKET-21-12-2026-12 (moved at-file components still import @decaf-ts/for-angular/agent)
- BUG-21-12-2026-11 (e2e suites still drive ngx-decaf-at-file-composer)
- BUG-21-12-2026-10 (full integration suite fails without all plugin workspaces built)

**Complete file list**

```
README.md
package.json
src/ui/agent/utils/markdown.ts
src/ui/harness/workspaces/harness-file-preview/README.md
src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.html
src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.scss
src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.spec.ts
src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.ts
src/ui/harness/workspaces/harness-file-preview/theme.ts
src/ui/files/components/at-file-composer/README.md
src/ui/files/components/at-file-composer/at-file-composer.component.html
src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts
src/ui/files/components/at-file-composer/at-file-composer.component.ts
src/ui/files/components/at-file-dock/README.md
src/ui/files/components/at-file-dock/at-file-dock.component.spec.ts
src/ui/files/components/at-file-dock/at-file-dock.component.ts
src/ui/files/components/at-file-picker/README.md
src/ui/files/components/at-file-picker/at-file-picker.component.spec.ts
src/ui/files/components/at-file-picker/at-file-picker.component.ts
src/ui/files/components/at-file-settings/README.md
src/ui/files/components/at-file-settings/at-file-settings.component.spec.ts
src/ui/files/components/at-file-settings/at-file-settings.component.ts
tests/e2e/at-file-composer.e2e.ts
tests/e2e/p9v-ui-live-chat.e2e.ts
tests/e2e/phase2-plugin-matrix.e2e.ts
tests/e2e/saa-4622-first-open-flow.e2e.ts
tests/unit/frontend/harness-ui/file-preview-markdown.test.ts (new)
tests/unit/frontend/harness-ui/at-file-migration.test.ts (new)
tests/unit/structure/integration-setup.test.ts (new)
workdocs/ai/artifacts/BUG-*.md (new files only if the integration triage finds unrecorded failures)
workdocs/ai/specs/features/group-5-file-components-and-test-setup/{plan.md,checks.md,IMPLEMENTER-PROMPT.md,REVIEWER-PROMPT.md,REPORT.md}
```

(30 file paths + spec folder files)

## `group-6-tooling-and-docs-stability`

**Items**

- BUG-17-12-2026-04 (frontend vitest cannot resolve echarts)
- BUG-17-12-2026-05 (frontend specs fail with NG0203 on every TestBed.createComponent)
- BUG-17-12-2026-06 (frontend dev server build fails missing chart deps)
- BUG-18-12-2026-01 (AGENTS.md module map drifts from the actual tree)
- BUG-20-12-2026-01 (tokens-css test invariants stale after the chat pixel-parity tokens)
- BUG-20-12-2026-02 (npm run lint crashes because angular-eslint is not installed)

**Complete file list**

```
.env.template
AGENTS.md
README.md
src/frontend/angular.json
src/frontend/eslint.config.mjs
src/frontend/src/vitest.config.ts
src/ui/harness/styles/TOKEN-MAP.md (new live copy)
src/ui/harness/styles/README.md
src/ui/harness/styles/TOKENS.md
src/ui/harness/styles/variables.css
tests/unit/frontend/harness-ui/tokens-css.test.ts
tests/unit/structure/frontend-tooling-config.test.ts (new)
tests/unit/structure/agents-module-map.test.ts (new)
workdocs/ai/specs/features/group-6-tooling-and-docs-stability/{plan.md,checks.md,IMPLEMENTER-PROMPT.md,REVIEWER-PROMPT.md,REPORT.md}
```

(14 file paths + spec folder files)

## Planners/rules common to all prompts

- Reuse existing components/services; needed README updates; never write the reference application's name or path in any file;
  never commit screenshots, data directories or `environment.ts`; commit only own paths with `git commit -- <paths>` (`DECAF-895`);
  heavy commands one at a time; a gate failing in another group's files may be its half-done code; never edit/move source artifacts
  (the orchestrator archives them after reviewer approval); no push.

PLANNER: DONE