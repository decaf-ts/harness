import type { Routes } from "@angular/router";

/**
 * @description Route table for the harness web client
 * @summary Lazily loads the chat page for `/chat` and `/chat/:sessionId`, the
 * settings page for `/settings`, the plugins page for `/plugins`, the
 * contribution outlets demo for `/plugin-demo`, and the contributed page host
 * for `/plugins/pages/:pageId`; the empty path and every unknown path redirect
 * to `/chat`.
 * @type {Routes}
 * @const routes
 * @category Client
 */
export const routes: Routes = [
  {
    path: "",
    pathMatch: "full",
    redirectTo: "chat",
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
    path: "settings",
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
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.ExtensionsPage),
  },
  {
    path: "creator",
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.CreatorPage),
  },
  {
    path: "inbox",
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.InboxPage),
  },
  {
    path: "audit",
    loadComponent: () =>
      import("./pages/plugins/surfaces.page").then((module) => module.AuditPage),
  },
  {
    path: "terminal",
    loadComponent: () =>
      import("./pages/terminal/terminal.page").then((module) => module.TerminalPage),
  },
  {
    path: "terminal/:sessionId",
    loadComponent: () =>
      import("./pages/terminal/terminal.page").then((module) => module.TerminalPage),
  },
  {
    path: "plugin-demo",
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
