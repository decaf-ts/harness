import type { Routes } from "@angular/router";
import { pluginRouteGuard } from "./plugins/plugin-route.guard";

/**
 * @description Route table for the harness web client
 * @summary Lazily loads the chat page for `/chat` and `/chat/:sessionId`,
 * settings, plugins, extensions, the plugin page host, and the Phase-2
 * destinations (workspaces, projects, board, studio, usage, providers, runners,
 * evals, integrations) from the `@decaf-ts/for-angular/harness-ui` page
 * components. `/graph` and `/graph/:rootTaskId` mount the same graph canvas
 * used by the task-DAG projection instead of the board fallback. Every plugin-contributed destination is gated by
 * {@link pluginRouteGuard} so disabling its owning plugin removes the route
 * (redirect to `/chat`) instead of leaving a placeholder. Selection ids are
 * path params so deep links restore full context; the empty path opens the
 * first-open/provider-setup screen and every unknown path redirects to `/chat`.
 * @type {Routes}
 * @const routes
 * @category Client
 */
export const routes: Routes = [
  {
    path: "",
    pathMatch: "full",
    loadComponent: () =>
      import("./pages/providers/first-provider.page").then(
        (module) => module.FirstProviderPage,
      ),
  },
  {
    path: "chat",
    loadComponent: () =>
      import("./pages/chat/chat.page").then((module) => module.ChatPage),
  },
  {
    path: "chat/:sessionId",
    loadComponent: () =>
      import("./pages/chat/chat.page").then((module) => module.ChatPage),
  },
  {
    path: "workspaces",
    canActivate: [pluginRouteGuard(["harness-workspaces"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessWorkspacesPage,
      ),
  },
  {
    path: "workspaces/:workspaceId",
    canActivate: [pluginRouteGuard(["harness-workspaces"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessWorkspaceSessionPage,
      ),
  },
  {
    path: "projects",
    canActivate: [pluginRouteGuard(["harness-projects"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessProjectsPage,
      ),
  },
  {
    path: "projects/:projectId",
    canActivate: [pluginRouteGuard(["harness-projects"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessProjectsPage,
      ),
  },
  {
    path: "board",
    canActivate: [pluginRouteGuard(["harness-board"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessBoardPage,
      ),
  },
  {
    path: "board/:taskId",
    canActivate: [pluginRouteGuard(["harness-board"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessBoardPage,
      ),
  },
  {
    path: "graph",
    canActivate: [pluginRouteGuard(["harness-board"])],
    loadComponent: () =>
      import("./pages/graph/graph.page").then((module) => module.GraphPage),
  },
  {
    path: "graph/:rootTaskId",
    canActivate: [pluginRouteGuard(["harness-board"])],
    loadComponent: () =>
      import("./pages/graph/graph.page").then((module) => module.GraphPage),
  },
  {
    path: "studio",
    canActivate: [pluginRouteGuard(["harness-studio-agents", "harness-studio-workflows"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgentLibrary,
      ),
  },
  {
    path: "studio/agents",
    canActivate: [pluginRouteGuard(["harness-studio-agents"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgentLibrary,
      ),
  },
  {
    path: "studio/agents/:agentId",
    canActivate: [pluginRouteGuard(["harness-studio-agents"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgentLibrary,
      ),
  },
  {
    path: "studio/hierarchy",
    canActivate: [pluginRouteGuard(["harness-studio-agents"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgentHierarchyPage,
      ),
  },
  {
    path: "studio/hierarchy/:hierarchyId",
    canActivate: [pluginRouteGuard(["harness-studio-agents"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgentHierarchyPage,
      ),
  },
  {
    path: "studio/team-run",
    canActivate: [pluginRouteGuard(["harness-studio-agents"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgenticRunPage,
      ),
  },
  {
    path: "studio/team-run/:runId",
    canActivate: [pluginRouteGuard(["harness-studio-agents"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessAgenticRunPage,
      ),
  },
  {
    path: "studio/workflows",
    canActivate: [pluginRouteGuard(["harness-studio-workflows"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessWorkflowCanvas,
      ),
  },
  {
    path: "studio/workflows/:workflowId",
    canActivate: [pluginRouteGuard(["harness-studio-workflows"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessWorkflowCanvas,
      ),
  },
  {
    path: "providers",
    canActivate: [pluginRouteGuard(["harness-providers"])],
    loadComponent: () =>
      import("./pages/providers/providers.page").then(
        (module) => module.ProvidersPage,
      ),
  },
  {
    path: "runners",
    canActivate: [pluginRouteGuard(["harness-runners"])],
    loadComponent: () =>
      import("./pages/runners/runners.page").then(
        (module) => module.RunnersPage,
      ),
  },
  {
    path: "routing",
    loadComponent: () =>
      import("./pages/routing/routing.page").then(
        (module) => module.RoutingPage,
      ),
  },
  {
    path: "usage",
    canActivate: [pluginRouteGuard(["harness-cost"])],
    loadComponent: () =>
      import("./pages/usage/usage.page").then((module) => module.UsagePage),
  },
  {
    path: "integrations",
    canActivate: [pluginRouteGuard(["harness-extensions-marketplace", "harness-board-jira"])],
    loadComponent: () =>
      import("@decaf-ts/for-angular/harness-ui").then(
        (module) => module.HarnessIntegrationsPage,
      ),
  },
  {
    path: "evals",
    canActivate: [pluginRouteGuard(["harness-evals"])],
    loadComponent: () =>
      import("./pages/evals/evals.page").then((module) => module.EvalsPage),
  },
  {
    path: "evals/prompt",
    canActivate: [pluginRouteGuard(["harness-evals"])],
    loadComponent: () =>
      import("./pages/evals/prompt-eval.page").then(
        (module) => module.PromptEvalPage,
      ),
  },
  {
    path: "evals/runs/:runId/results",
    canActivate: [pluginRouteGuard(["harness-evals"])],
    loadComponent: () =>
      import("./pages/evals/eval-results.page").then(
        (module) => module.EvalResultsPage,
      ),
  },
  {
    path: "evals/runs/:runId",
    canActivate: [pluginRouteGuard(["harness-evals"])],
    loadComponent: () =>
      import("./pages/evals/eval-run.page").then(
        (module) => module.EvalRunPage,
      ),
  },
  {
    path: "evals/:suiteId",
    canActivate: [pluginRouteGuard(["harness-evals"])],
    loadComponent: () =>
      import("./pages/evals/evals.page").then((module) => module.EvalsPage),
  },
  {
    path: "settings",
    loadComponent: () =>
      import("./pages/settings/settings.page").then((module) => module.SettingsPage),
  },
  {
    path: "settings/:section",
    loadComponent: () =>
      import("./pages/settings/settings.page").then((module) => module.SettingsPage),
  },
  {
    path: "plugins",
    loadComponent: () =>
      import("./pages/plugins/plugins.page").then((module) => module.PluginsPage),
  },
  {
    path: "extensions",
    canActivate: [pluginRouteGuard(["harness-extensions-marketplace"])],
    loadComponent: () =>
      import("./pages/plugins/plugins.page").then((module) => module.PluginsPage),
  },
  {
    path: "extensions/:extensionId",
    canActivate: [pluginRouteGuard(["harness-extensions-marketplace"])],
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.ExtensionDetailPage),
  },
  {
    path: "creator",
    canActivate: [pluginRouteGuard(["harness-creator"])],
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.CreatorPage),
  },
  {
    path: "inbox",
    canActivate: [pluginRouteGuard(["harness-inbox"])],
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.InboxPage),
  },
  {
    path: "audit",
    canActivate: [pluginRouteGuard(["harness-audit"])],
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.AuditPage),
  },
  {
    path: "terminal",
    canActivate: [pluginRouteGuard(["harness-terminal"])],
    loadComponent: () =>
      import("./pages/terminal/terminal.page").then((module) => module.TerminalPage),
  },
  {
    path: "terminal/:sessionId",
    canActivate: [pluginRouteGuard(["harness-terminal"])],
    loadComponent: () =>
      import("./pages/terminal/terminal.page").then((module) => module.TerminalPage),
  },
  {
    path: "plugin-demo",
    canActivate: [pluginRouteGuard(["harness-dummy"])],
    loadComponent: () =>
      import("./pages/plugin-demo/plugin-demo.page").then(
        (module) => module.PluginDemoPage,
      ),
  },
  {
    path: "plugins/pages/:pageId",
    loadComponent: () =>
      import("./pages/plugin-demo/plugin-page-host.component").then(
        (module) => module.PluginPageHostComponent,
      ),
  },
  {
    path: "**",
    redirectTo: "chat",
  },
];
