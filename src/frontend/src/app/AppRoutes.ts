/**
 * @module app/AppRoutes
 * @description Route declarations of the harness client.
 * @summary Every page is lazy: the route loads its model and the default page renders it.
 */
import type { DcfPageComponent, IDcfUiRouteConfig } from '@decaf-ts/for-angular';
import { uipage, uiroutes } from '@decaf-ts/for-angular';

@uiroutes()
export class AppRoutes {
  @uipage({ path: '', redirectTo: 'login', pathMatch: 'full' })
  root!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: 'login',
    model: () => import('./forms/LoginForm').then((m) => m.LoginForm),
    isCrud: false,
    showMenu: false,
    showHeader: false,
  })
  login!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: 'home',
    model: () => import('./pages/home/HomePageModel').then((m) => m.HomePageModel),
    isCrud: false,
    title: 'menu.home',
    menu: { label: 'menu.home', icon: 'ti-home' },
  })
  home!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: 'workspaces',
    model: () => import('./models/WorkspacesPageModel').then((m) => m.WorkspacesPageModel),
    isCrud: false,
    title: 'menu.workspaces',
    menu: { label: 'menu.workspaces', icon: 'ti-folders' },
  })
  workspaces!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: 'settings',
    model: () => import('./models/SettingsPageModel').then((m) => m.SettingsPageModel),
    isCrud: false,
    title: 'menu.settings',
    menu: { label: 'menu.settings', icon: 'ti-settings' },
  })
  settings!: IDcfUiRouteConfig;
}
