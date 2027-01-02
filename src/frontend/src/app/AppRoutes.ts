/**
 * @module app/AppRoutes
 * @description Route declarations of the harness client.
 * @summary Every page is lazy: the route loads its model and the default page renders it.
 */
import type {
  DcfPageComponent,
  IDcfUiRouteConfig,
} from "@decaf-ts/for-angular";
import {
  uicanactivate,
  uicandeactivate,
  uipage,
  uiroutes,
} from "@decaf-ts/for-angular";
import { leaveWorkspaceGuard } from "@decaf-ts/harness-workspaces/ui/shell";
import { onboardingGuard } from "./guards/onboarding.guard";
import { orchestrationEntryGuard, orchestrationGuard } from "./guards/orchestration.guard";
import { projectsGuard } from "./guards/projects.guard";
import { usageGuard } from "./guards/usage.guard";
import { promptStudioGuard } from "./guards/prompt-studio.guard";
import { leavePromptStudioGuard } from "@decaf-ts/harness-prompt-studio/ui/shell";
import { workflowsGuard } from "./guards/workflows.guard";
import { workspaceEntryGuard } from "./guards/workspace-entry.guard";

@uiroutes()
export class AppRoutes {
  @uipage({ path: "", redirectTo: "home", pathMatch: "full" })
  root!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "login",
    loadComponent: () =>
      import("./pages/login/login.page").then(
        (m) => m.DcfHarnessLoginPageComponent
      ),
    isCrud: false,
    showMenu: false,
    showHeader: false,
  })
  login!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "onboarding",
    model: () =>
      import("./pages/onboarding/OnboardingPage").then(
        (m) => m.OnboardingPage
      ),
    isCrud: false,
    showMenu: false,
    showHeader: false,
    page: { fullscreen: true, card: "blank" },
  })
  onboarding!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "desktop/panel",
    model: () =>
      import("./pages/desktop-panel/DesktopPanelPage").then(
        (m) => m.DesktopPanelPage
      ),
    isCrud: false,
    showMenu: false,
    showHeader: false,
    page: { fullscreen: true, card: "blank" },
  })
  desktopPanel!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "home",
    model: () =>
      import("./pages/home/HomePage").then((m) => m.HomePage),
    isCrud: false,
    title: "menu.home",
    page: { fullscreen: true, card: "blank" },
    menu: { label: "menu.home", icon: "ti-home" },
  })
  @uicanactivate(onboardingGuard)
  home!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "workspace",
    pathMatch: "full",
  })
  @uicanactivate(workspaceEntryGuard)
  workspaceEntry!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "workspace/:workspaceId",
    runGuardsAndResolvers: "paramsChange",
    model: () =>
      import("./pages/workspace/WorkspacePage").then(
        (m) => m.WorkspacePage
      ),
    isCrud: false,
    title: "menu.workspace",
    page: { fullscreen: true, card: "blank" },
  })
  @uicandeactivate(leaveWorkspaceGuard)
  workspace!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "orchestration",
    pathMatch: "full",
    menu: { label: "menu.orchestration", icon: "ti-sitemap" },
    model: () =>
      import("./pages/orchestration/FirstWorkspacePage").then((m) => m.FirstWorkspacePage),
    isCrud: false,
    title: "menu.orchestration",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(orchestrationEntryGuard)
  orchestrationEntry!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "orchestration/:workspaceId",
    runGuardsAndResolvers: "paramsChange",
    model: () =>
      import("./pages/orchestration/OrchestrationPage").then((m) => m.OrchestrationPage),
    isCrud: false,
    title: "menu.orchestration",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(orchestrationGuard)
  orchestration!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "projects",
    model: () =>
      import("./pages/projects/ProjectsPage").then((m) => m.ProjectsPage),
    isCrud: false,
    title: "menu.projects",
    menu: { label: "menu.projects", icon: "ti-folders" },
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(projectsGuard)
  projects!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "projects/:projectId",
    model: () =>
      import("./pages/projects/ProjectsPage").then((m) => m.ProjectsPage),
    isCrud: false,
    title: "menu.projects",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(projectsGuard)
  project!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/workflows",
    model: () =>
      import("./pages/workflows/WorkflowsPage").then(
        (m) => m.WorkflowsPage
      ),
    isCrud: false,
    title: "menu.workflows",
    page: { fullscreen: true, card: "blank" },
    menu: { label: "menu.workflows", icon: "ti-route" },
  })
  @uicanactivate(workflowsGuard)
  workflows!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/prompts",
    model: () =>
      import("./pages/prompt-studio/PromptStudioPage").then(
        (m) => m.PromptStudioPage
      ),
    // One page for every prompt of the address: the children only match it, so the workspace
    // stays mounted between `/studio/prompts` and `/studio/prompts/:promptId` and follows the
    // address itself. A second route for the prompt would mount another workspace per navigation.
    loadComponent: () =>
      import("@decaf-ts/for-angular").then((m) => m.DcfPageComponent),
    isCrud: false,
    title: "menu.promptStudio",
    data: { fullscreen: true, card: "blank", route: "/studio/prompts" },
    menu: { label: "menu.promptStudio", icon: "ti-prompt" },
    children: [
      { path: "", pathMatch: "full" },
      { path: "datasets/:datasetId" },
      {
        path: ":promptId",
        runGuardsAndResolvers: "paramsChange",
        canDeactivate: [leavePromptStudioGuard],
      },
    ],
  })
  @uicanactivate(promptStudioGuard)
  @uicandeactivate(leavePromptStudioGuard)
  promptStudio!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/workflows/:workflowId",
    model: () =>
      import("./pages/workflows/WorkflowsPage").then(
        (m) => m.WorkflowsPage
      ),
    isCrud: false,
    title: "menu.workflows",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(workflowsGuard)
  workflow!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "usage",
    model: () =>
      import("./pages/usage/UsagePage").then((m) => m.UsagePage),
    isCrud: false,
    title: "harness.ai.usage.title",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(usageGuard)
  usage!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/team-run",
    model: () =>
      import("./pages/team-run/TeamRunPage").then(
        (m) => m.TeamRunPage
      ),
    isCrud: false,
    title: "agents.run.title",
    page: { fullscreen: true, card: "blank" },
  })
  teamRun!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/team-run/:runId",
    model: () =>
      import("./pages/team-run/TeamRunPage").then(
        (m) => m.TeamRunPage
      ),
    isCrud: false,
    title: "agents.run.title",
    page: { fullscreen: true, card: "blank" },
  })
  teamRunById!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "settings",
    model: () =>
      import("./pages/settings/SettingsPage").then(
        (m) => m.SettingsPage
      ),
    // The page itself: a parent that only groups children draws nothing, and the library's default
    // loader would make it an empty group. The children only match the address, so the one page
    // stays mounted across sections and returning to Settings.
    loadComponent: () =>
      import("@decaf-ts/for-angular").then((m) => m.DcfPageComponent),
    isCrud: false,
    title: "menu.settings",
    data: { fullscreen: true, card: "blank", route: "/settings" },
    children: [{ path: "", pathMatch: "full" }, { path: ":plugin" }],
  })
  settings!: IDcfUiRouteConfig;
}
