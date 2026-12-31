/**
 * The size limit of a TypeScript source file, for the whole repository. It has a configuration of its own, run by
 * `npm run lint`, because each plugin has its own `eslint.config.js` and the one of the root never reaches it.
 */
import tseslint from "typescript-eslint";

/**
 * Files already over the `max-lines` limit when the rule arrived. The list only shrinks: a file leaves it when it is
 * split, and a new one never enters.
 */
const LONG_FILES = [
  "plugins/browser/src/backend/dom/service.ts",
  "plugins/core/src/ui/api/harness-api.service.ts",
  "plugins/core/src/ui/api/types.ts",
  "plugins/creator/src/backend/console/CreatorPipelineService.ts",
  "plugins/files/src/ui/components/tab/tab.component.ts",
  "plugins/gen-ui/src/shared/genui/guard.ts",
  "plugins/gen-ui/src/ui/components/node/node.component.ts",
  "plugins/gen-ui/src/ui/helpers/types.ts",
  // The two git files were written while the rule arrived.
  "plugins/git/src/backend/services/GitRepositoryService.ts",
  "plugins/git/src/ui/components/changes/changes.component.ts",
  "plugins/providers/src/backend/services/ProvidersService.ts",
  "plugins/remote/src/backend/services/RemoteService.ts",
  "plugins/terminal/src/backend/services/TerminalLiveService.ts",
  "plugins/workspaces/src/ui/services/conversation.service.ts",
  "plugins/workspaces/src/ui/services/session-list.store.ts",
  "src/backend/core/agent/AgentLoopService.ts",
  "src/backend/core/agentic/AgenticRunService.ts",
  "src/backend/core/home/harnessHome.ts",
  "src/backend/core/llm/LlmService.ts",
  "src/backend/core/schedule/ScheduleService.ts",
  "src/backend/core/session/SessionLogService.ts",
  "src/backend/core/session/SessionQueryService.ts",
  "src/backend/core/studio/AgentProfileService.ts",
  "src/backend/core/workflow/WorkflowService.ts",
  "src/backend/core/workspace/WorkspaceRegistry.ts",
  "src/backend/plugins/PluginLoaderService.ts",
  "src/backend/server/bootstrap.ts",
  "src/backend/server/services/SessionsApiService.ts",
  "src/frontend/src/app/services/harness-api.client.ts",
  "src/shared/session/projections.ts",
  // Files that came with the teams branch over the limit when the rule arrived.
  "plugins/board/src/ui/components/harness-board-page/harness-board-page.component.ts",
  "plugins/git/src/backend/services/GitTaskDeliveryService.ts",
  "plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.ts",
  "plugins/studio-workflows/src/ui/components/harness-workflow-canvas/harness-workflow-canvas.component.ts",
  "plugins/usage/src/ui/components/screens/screens.component.ts",
  "src/backend/core/board/BoardSyncService.ts",
  "src/backend/core/hierarchy/AgentHierarchyService.ts",
  "src/backend/core/task/TaskFlowService.ts",
  "src/backend/core/task/TaskService.ts",
  "src/backend/core/task/checks/TaskChecksService.ts",
  "src/backend/core/workflow/WorkflowTriggerService.ts",
  "src/backend/core/workflow/executor.ts",
  "src/backend/server/services/BudgetService.ts",
];

export default [
  { ignores: ["**/{dist,lib,build,coverage,docs,workdocs,upstream,angular-lib,vendor,.vendor,.angular}/**", "!src/**/lib/**"] },
  {
    files: ["**/*.ts"],
    ignores: ["**/*.{spec,test,d,generated}.ts", "**/{tests,stories,testing,skills}/**", ...LONG_FILES],
    languageOptions: { parser: tseslint.parser },
    // No comment in a file turns the limit off, and the comments about other rules are not read here.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    rules: { "max-lines": ["error", 1500] },
  },
];
