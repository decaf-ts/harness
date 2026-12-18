/**
 * @module app/AppRoutes
 * @description Route declarations of the harness client.
 * @summary Every page is lazy: the route loads its model and the default page renders it.
 */
import type {
  DcfPageComponent,
  IDcfUiRouteConfig,
} from "@decaf-ts/for-angular";
import { uicanactivate, uipage, uiroutes } from "@decaf-ts/for-angular";
import { workspaceEntryGuard } from "./guards/workspace-entry.guard";

@uiroutes()
export class AppRoutes {
  @uipage({ path: "", redirectTo: "login", pathMatch: "full" })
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
    path: "home",
    model: () =>
      import("./pages/home/HomePageModel").then((m) => m.HomePageModel),
    isCrud: false,
    title: "menu.home",
    page: { fullscreen: true, card: "blank" },
    menu: { label: "menu.home", icon: "ti-home" },
  })
  home!: IDcfUiRouteConfig;

  @uicanactivate(workspaceEntryGuard)
  @uipage<DcfPageComponent>({
    path: "workspace",
    pathMatch: "full",
  })
  workspaceEntry!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "workspace/:workspaceId",
    model: () =>
      import("./pages/workspace/WorkspacePageModel").then(
        (m) => m.WorkspacePageModel
      ),
    isCrud: false,
    title: "menu.workspace",
    page: { fullscreen: true, card: "blank" },
  })
  workspace!: IDcfUiRouteConfig;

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
