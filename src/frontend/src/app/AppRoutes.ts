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
import { usageGuard } from "./guards/usage.guard";
import { workspaceEntryGuard } from "./guards/workspace-entry.guard";

@uiroutes()
export class AppRoutes {
  @uipage({ path: "", redirectTo: "home", pathMatch: "full" })
  root!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "login",
    model: () => import("./forms/LoginForm").then((m) => m.LoginForm),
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
