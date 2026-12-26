/**
 * What moves, by part. `[from, to, entry]`: `from` and `to` are files or folders of the repository; `entry` is the
 * entry of the plugin that another package imports the names from ("" is `/ui`). The first match wins, so a file
 * comes before its folder. `undrawn/` holds what no route, slot or template draws today, in the plugins whose `/ui` is in the
 * first load or beside something heavy: its `package.json` says `sideEffects: false`, as the root one did for `src/ui`,
 * so the build leaves it out. Paths of a later part are the ones the part before it left.
 */
const H = "src/ui/harness";
const W = `${H}/workspaces`;
const CORE = "plugins/core/src/ui";
const WS = "plugins/workspaces/src/ui";
const APP = "src/frontend/src/app/components";

export const PARTS = {
  // 0. the test support, with an alias of its own: until now the specs read it by path, and no entry may export it.
  "0": [
    [`${W}/fallback-pipe.spec.ts`, "src/ui/testing/fallback-pipe.spec.ts", "@testing"],
    [`${H}/testing`, "src/ui/testing", "@testing"],
  ],
  // 1. the side menu of the Workspace. The split into sections follows by hand.
  "1": [
    [`${APP}/shell-menu-actions/menu-actions.registry.ts`, `${WS}/components/actions/actions.registry.ts`, "menu"],
    [`${APP}/shell-menu-actions/shell-menu-actions.component.ts`, `${WS}/components/actions/actions.component.ts`, "menu"],
    [`${APP}/shell-menu-actions/shell-menu-actions.component.html`, `${WS}/components/actions/actions.component.html`, "menu"],
    [`${APP}/shell-menu-actions/shell-menu-actions.component.spec.ts`, `${WS}/components/actions/actions.component.spec.ts`, "menu"],
    [`${APP}/shell-menu-actions`, `${WS}/components/actions`, "menu"],
    [`${APP}/workspace-sidebar-host`, `${WS}/components/workspace-sidebar-host`, ""],
    [`${W}/harness-workspace-sidebar`, `${WS}/components/harness-workspace-sidebar`, ""],
    [`${W}/harness-workspace-sessions-list`, `${WS}/components/harness-workspace-sessions-list`, ""],
    [`${W}/workspace-session-notices.ts`, `${WS}/helpers/workspace-session-notices.ts`, ""],
  ],
  // 2. the rest of the Workspace. What other plugins read of it stays until 3a.
  "2": [
    [`${W}/workspace.service.ts`, `${WS}/services/workspace.service.ts`, "shell"],
    [`${W}/workspace.service.spec.ts`, `${WS}/services/workspace.service.spec.ts`, "shell"],
    [`${W}/leave-workspace.guard.ts`, `${WS}/services/leave-workspace.guard.ts`, "shell"],
    [`${W}/leave-workspace.guard.spec.ts`, `${WS}/services/leave-workspace.guard.spec.ts`, "shell"],
    ...["model-choice", "harness-session-transcript", "harness-session-transcript.spec", "workspace-activity-model", "workspace-activity-model.spec",
      "workspace-conversation-state", "workspace-draft-state", "workspace-fast-state", "workspace-queue-state", "workspace-session-model",
      "workspace-session-model.spec"].map((name) => [`${W}/${name}.ts`, `${WS}/helpers/${name}.ts`, "shell"]),
    ...["workspace-branch", "workspace-worktree"].map((name) => [`${W}/${name}.registry.ts`, `${WS}/services/${name}.registry.ts`, "shell"]),
    [`${W}/bottom`, `${WS}/components/bottom`, ""],
    [`${W}/harness-new-workspace-dialog`, `${WS}/components/harness-new-workspace-dialog`, ""],
    [`${W}/harness-workspace-approval-selector`, `${WS}/components/harness-workspace-approval-selector`, ""],
    [`${W}/harness-workspace-topbar-host`, `${WS}/components/harness-workspace-topbar-host`, ""],
    [`${W}/harness-workspace-topbar`, `${WS}/components/harness-workspace-topbar`, ""],
    [`${W}/harness-workspaces-list`, `${WS}/components/harness-workspaces-list`, ""],
    [`${W}/harness-workspaces-page`, `${WS}/undrawn/harness-workspaces-page`, ""],
    ...["page.ts", "page.html", "page.scss", "page.spec.ts"].map((end) => [`${W}/harness-workspace-session.${end}`, `${WS}/undrawn/harness-workspace-session/harness-workspace-session.${end}`, ""]),
    ...["stories.ts", "stories.spec.ts"].map((end) => [`${W}/harness-workspace-session-page.${end}`, `${WS}/undrawn/harness-workspace-session/harness-workspace-session-page.${end}`, ""]),
    [`${W}/theme.ts`, `${WS}/undrawn/harness-workspace-session/theme.ts`, ""],
  ],
  // 3a. what many plugins use: the base of `plugins/core` and two contracts of the chat.
  "3a": [
    [`${W}/chat-engine.ts`, "plugins/chat/src/ui/services/chat-engine.ts", "shell"],
    [`${W}/workspace-composer.ts`, "plugins/chat/src/ui/services/workspace-composer.ts", "shell"],
    [`${H}/attachments`, `${CORE}/attachments`, "common"],
    [`${H}/evals/types.ts`, `${CORE}/api/eval-types.ts`, "common"],
    [`${H}/memory/harness-memory.types.ts`, `${CORE}/api/harness-memory.types.ts`, "common"],
    [`${H}/memory/harness-memory.types.spec.ts`, `${CORE}/api/harness-memory.types.spec.ts`, "common"],
    [`${H}/ai/types.ts`, `${CORE}/api/cost-types.ts`, "common"],
    [`${H}/ai/types.spec.ts`, `${CORE}/api/cost-types.spec.ts`, "common"],
    [`${H}/live`, `${CORE}/live`, "common"],
    [`${H}/api`, `${CORE}/api`, "common"],
    [`${H}/types.ts`, `${CORE}/undrawn/shell-types.ts`, ""],
    [`${H}/plugins`, `${CORE}/plugin`, "common"],
    [`${H}/settings`, `${CORE}/preferences`, "common"],
    [`${H}/theme/harness-theme-mode`, `${CORE}/components/harness-theme-mode`, "common"],
    [`${H}/theme`, `${CORE}/theme`, "common"],
    [`${H}/modal/harness-modal-section`, `${CORE}/components/harness-modal-section`, "common"],
    [`${H}/modal/harness-modal`, `${CORE}/components/harness-modal`, "common"],
    [`${H}/path-input/harness-path-input`, `${CORE}/undrawn/harness-path-input`, ""],
    [`${H}/shell/harness-rail/harness-inner-aria.directive.ts`, `${CORE}/directives/harness-inner-aria.directive.ts`, "common"],
    [`${H}/shell/harness-resize-handle`, `${CORE}/components/harness-resize-handle`, "common"],
    [`${H}/shell/harness-shell`, `${CORE}/undrawn/harness-shell`, ""],
    [`${H}/shell/harness-rail`, `${CORE}/undrawn/harness-rail`, ""],
    [`${H}/shell/harness-breadcrumb`, `${CORE}/undrawn/harness-breadcrumb`, ""],
    [`${H}/shell`, `${CORE}/undrawn`, ""],
    [`${H}/command-palette`, `${CORE}/undrawn/harness-command-palette`, ""],
    ...["composer-insert.service", "composer-mic.registry", "genui-action-events", "session-follower", "workspace-api", "workspace-new-session.registry",
      "workspace-notices", "workspace-page", "workspace-turn-state"].map((name) => [`${W}/${name}.ts`, `${CORE}/workspace/${name}.ts`, "common"]),
    [`${W}/harness-file-preview/mermaid-renderer.token.ts`, `${CORE}/components/harness-file-preview/mermaid-renderer.token.ts`, "common"],
    [`${W}/harness-file-preview`, `${CORE}/components/harness-file-preview`, ""],
    [`${H}/projects/harness-scoped-credentials`, `${CORE}/undrawn/harness-scoped-credentials`, ""],
    [`${H}/projects/harness-scoped-integrations`, `${CORE}/undrawn/harness-scoped-integrations`, ""],
    [`${H}/projects/harness-scoped-panel-contrast.spec.ts`, `${CORE}/undrawn/harness-scoped-credentials/harness-scoped-panel-contrast.spec.ts`, ""],
    [`${H}/projects/scoping-validation.ts`, `${CORE}/undrawn/scoping-validation.ts`, ""],
    [`${H}/projects/scoping-validation.spec.ts`, `${CORE}/undrawn/scoping-validation.spec.ts`, ""],
    [`${H}/graph/run-graph-mini`, `${CORE}/undrawn/run-graph-mini`, ""],
    [`${H}/graph/graph-layout.ts`, `${CORE}/undrawn/graph-layout.ts`, ""],
    ["src/ui/files/utils.ts", `${CORE}/mentions/utils.ts`, "common"],
    ["src/ui/files/utils.spec.ts", `${CORE}/mentions/utils.spec.ts`, "common"],
    ["src/ui/files/types.ts", `${CORE}/mentions/types.ts`, "common"],
    [`${H}/styles`, `${CORE}/styles`, ""],
    // Served as they are: the application keeps them, and `angular.json` copies `src/assets` whole.
    [`${H}/assets/icons`, "src/frontend/src/assets/harness/icons", ""],
  ],
  // 3b. each screen to its plugin.
  "3b": [
    [`${H}/evals/eval-fixtures.ts`, "src/ui/testing/eval-fixtures.ts", "@testing"],
    [`${H}/chat`, `${CORE}/undrawn`, ""],
    ["src/ui/files/components", "plugins/files/src/ui/undrawn", ""],
    ["src/ui/files/services", "plugins/files/src/ui/undrawn", ""],
    ["src/ui/files/locales.ts", "plugins/files/src/ui/undrawn/at-file-locales.ts", ""],
    [`${H}/ai`, "plugins/usage/src/ui/transport", ""],
    [`${H}/memory`, "plugins/memory/src/ui/components", ""],
    [`${H}/runners`, "plugins/runners/src/ui/components/harness-runners", ""],
    [`${H}/projects`, "plugins/projects/src/ui/components", ""],
    [`${H}/integrations`, "plugins/projects/src/ui/components/harness-integrations", ""],
    [`${H}/graph`, "plugins/projects/src/ui/components", ""],
    [`${H}/board`, "plugins/board/src/ui/components", ""],
    [`${H}/evals`, "plugins/evals/src/ui/components/harness-evals", ""],
    [`${H}/studio`, "plugins/studio-agents/src/ui/components", ""],
    [`${H}/workflow`, "plugins/studio-workflows/src/ui/components", ""],
    [`${H}/recovery`, "plugins/session-auto-resume/src/ui/components", ""],
  ],
};
