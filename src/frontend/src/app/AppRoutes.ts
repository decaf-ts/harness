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
      import("./pages/onboarding/OnboardingPageModel").then(
        (m) => m.OnboardingPageModel
      ),
    isCrud: false,
    showMenu: false,
    showHeader: false,
    page: { fullscreen: true, card: "blank" },
  })
  onboarding!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "home",
    model: () =>
      import("./pages/home/HomePageModel").then((m) => m.HomePageModel),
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
      import("./pages/workspace/WorkspacePageModel").then(
        (m) => m.WorkspacePageModel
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
      import("./pages/usage/UsagePageModel").then((m) => m.UsagePageModel),
    isCrud: false,
    title: "harness.ai.usage.title",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(usageGuard)
  usage!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/team-run",
    model: () =>
      import("./pages/team-run/TeamRunPageModel").then(
        (m) => m.TeamRunPageModel
      ),
    isCrud: false,
    title: "agents.run.title",
    page: { fullscreen: true, card: "blank" },
  })
  teamRun!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "studio/team-run/:runId",
    model: () =>
      import("./pages/team-run/TeamRunPageModel").then(
        (m) => m.TeamRunPageModel
      ),
    isCrud: false,
    title: "agents.run.title",
    page: { fullscreen: true, card: "blank" },
  })
  teamRunById!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "settings",
    model: () =>
      import("./pages/settings/SettingsPageModel").then(
        (m) => m.SettingsPageModel
      ),
    isCrud: false,
    title: "menu.settings",
    page: { fullscreen: true, card: "blank" },
  })
  settings!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "settings/:plugin",
    model: () =>
      import("./pages/settings/SettingsPageModel").then(
        (m) => m.SettingsPageModel
      ),
    isCrud: false,
    title: "menu.settings",
    page: { fullscreen: true, card: "blank" },
  })
  settingsPlugin!: IDcfUiRouteConfig;
}
