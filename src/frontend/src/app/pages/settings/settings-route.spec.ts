/**
 * @module app/pages/settings/settings-route.spec
 * @description The Settings route: one page for every section, one page after leaving and returning.
 */
import { Location, PlatformLocation } from "@angular/common";
import { MockPlatformLocation } from "@angular/common/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  Router,
  RouterOutlet,
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
} from "@angular/router";
import { IonicRouteStrategy } from "@ionic/angular";
import { DcfPageComponent, toAngularRoutes } from "@decaf-ts/for-angular";
import type { IDcfRouteOptions } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { of, Subject } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import { HarnessApiClient } from "../../services/harness-api.client";
import { MenuService } from "../../services/menu.service";
import { PageService } from "../../services/page.service";
import { AppRoutes } from "../../AppRoutes";
import { PLUGIN_SETTINGS } from "./plugin-settings.registry";
import type { PluginSettingsEntry } from "./plugin-settings.registry";
import { SettingsMenuService } from "../../components/settings-menu/settings-menu.component";

/** Stands for the settings page the parent route draws, counting how many are created and mounted. */
@Component({ selector: "settings-route-blank", standalone: true, template: "" })
class BlankStub {}

@Component({
  selector: "settings-route-page",
  standalone: true,
  template: `<div data-testid="settings-page"></div>`,
})
class SettingsPageStub {
  static created = 0;

  constructor() {
    SettingsPageStub.created++;
  }
}

@Component({
  selector: "settings-route-host",
  standalone: true,
  imports: [RouterOutlet],
  template: `<router-outlet></router-outlet>`,
})
class HostComponent {}

const entries: PluginSettingsEntry[] = [
  { key: "general", label: "General", group: "basics", order: 0 } as PluginSettingsEntry,
  { key: "providers", label: "Providers", group: "agents", order: 0 } as PluginSettingsEntry,
  { key: "agents", label: "Agents", group: "agents", order: 1 } as PluginSettingsEntry,
  { key: "git", label: "Git", group: "tools", order: 0 } as PluginSettingsEntry,
  { key: "remote", label: "Remote", group: "basics", order: 1 } as PluginSettingsEntry,
];

/** The application routes with the settings page swapped for the stand-in, so the test runs without the renderer. */
function testRoutes(): IDcfRouteOptions[] {
  const routes = toAngularRoutes(AppRoutes);
  const settings = routes.find((route) => route.path === "settings")!;
  settings.loadComponent = () => Promise.resolve(SettingsPageStub);
  delete settings.resolve;
  for (const route of routes) {
    if (route.path === "home") {
      route.loadComponent = () => Promise.resolve(BlankStub);
      delete route.resolve;
    }
  }
  return routes;
}

/** Runs a real router over the application routes, with the catalogue of sections given. */
async function setup() {
  const saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
  SettingsPageStub.created = 0;
  (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(...entries);
  const menu = { set: vi.fn(), setTop: vi.fn(), clear: vi.fn(), setMain: vi.fn(), setResizableMenu: vi.fn() };
  const sections = signal(
    entries.map((entry) => ({ pluginId: entry.key, id: entry.key, title: entry.label, order: entry.order ?? 0, enabled: true }))
  );
  const notices = {
    settingsSections: sections.asReadonly(),
    readSettingsSections: vi.fn(async () => undefined),
    pluginStatuses: vi.fn(async () => []),
    statuses: signal([]).asReadonly(),
    ready: Promise.resolve(),
    start: vi.fn(),
    pageEntered: vi.fn(async () => undefined),
    setPluginEnabled: vi.fn(),
    onNotice: vi.fn(() => () => undefined),
    onConnected: vi.fn(() => () => undefined),
  };
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [
      provideRouter(testRoutes(), withComponentInputBinding()),
      { provide: PlatformLocation, useClass: MockPlatformLocation },
      { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
      { provide: MenuService, useValue: menu },
      { provide: TranslateService, useValue: { instant: (key: string) => key, get: (key: string) => of(key), onLangChange: new Subject(), stream: () => of({}) } },
      { provide: HarnessApiClient, useValue: { baseUrl: "http://harness.test" } },
      { provide: DcfHarnessNoticesService, useValue: notices },
    ],
  });
  const fixture = TestBed.createComponent(HostComponent);
  const router = TestBed.inject(Router);
  const location = TestBed.inject(Location);
  TestBed.inject(SettingsMenuService);
  fixture.detectChanges();
  router.initialNavigation();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await router.navigateByUrl("/home").catch(() => undefined);
  fixture.detectChanges();
  return {
    fixture,
    router,
    location,
    menu,
    pages: TestBed.inject(PageService),
    restore: () => {
      (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    },
  };
}

/** How many settings page stand-ins are mounted in the document. */
function mountedPages(): number {
  return document.querySelectorAll('[data-testid="settings-page"]').length;
}

describe("settings route", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("declares one settings parent route whose children only match the address", async () => {
    const routes = toAngularRoutes(AppRoutes);
    const settings = routes.filter((route) => route.path === "settings");
    expect(settings).toHaveLength(1);
    expect(routes.some((route) => route.path === "settings/:plugin")).toBe(false);
    expect(settings[0].data).toMatchObject({ fullscreen: true, card: "blank", route: "/settings" });
    expect(settings[0].loadComponent).toBeTypeOf("function");
    expect(settings[0].children?.map((child) => child.path)).toEqual(["", ":plugin"]);
    expect(await settings[0].loadComponent!()).toBe(DcfPageComponent);
  });

  it("four sections keep one page", async () => {
    const context = await setup();
    try {
      for (const key of ["", "general", "providers", "agents"]) {
        await context.router.navigateByUrl(`/settings${key ? `/${key}` : ""}`);
        context.fixture.detectChanges();
        expect(mountedPages()).toBe(1);
        expect(SettingsPageStub.created).toBe(1);
      }
    } finally {
      context.restore();
    }
  });

  it("leaving and returning keeps one page", async () => {
    const context = await setup();
    try {
      await context.router.navigateByUrl("/settings/agents");
      context.fixture.detectChanges();
      expect(mountedPages()).toBe(1);
      await context.router.navigateByUrl("/home");
      context.fixture.detectChanges();
      expect(mountedPages()).toBe(0);
      await context.router.navigateByUrl("/settings/git");
      context.fixture.detectChanges();
      expect(mountedPages()).toBe(1);
    } finally {
      context.restore();
    }
  });

  it("back and forward follow the address", async () => {
    const context = await setup();
    try {
      await context.router.navigateByUrl("/settings/general");
      context.fixture.detectChanges();
      await context.router.navigateByUrl("/settings/providers");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.pages.select("settings", "section")()).toBe("providers"));
      context.location.back();
      await vi.waitFor(() => expect(context.router.url).toBe("/settings/general"));
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.pages.select("settings", "section")()).toBe("general"));
      context.location.forward();
      await vi.waitFor(() => expect(context.router.url).toBe("/settings/providers"));
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.pages.select("settings", "section")()).toBe("providers"));
    } finally {
      context.restore();
    }
  });

  it("direct addresses", async () => {
    const context = await setup();
    try {
      await context.router.navigateByUrl("/settings");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.pages.select("settings", "section")()).toBe("general"));
      await context.router.navigateByUrl("/settings/remote");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.pages.select("settings", "section")()).toBe("remote"));
      await context.router.navigateByUrl("/settings/providers#usage");
      await vi.waitFor(() => expect(context.router.url).toBe("/settings/usage"));
      await context.router.navigateByUrl("/settings/unknown");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.pages.select("settings", "state")()).toBe("notFound"));
    } finally {
      context.restore();
    }
  });

  it("scroll on section and on tab", async () => {
    const context = await setup();
    try {
      // The rendered chain: main > .outlet > page.ion-page > ion-content (the real page scroller).
      const main = document.createElement("div");
      main.setAttribute("data-testid", "root-shell-main");
      const outlet = document.createElement("div");
      outlet.className = "outlet";
      const page = document.createElement("ngx-decaf-page");
      page.classList.add("ion-page");
      const content = document.createElement("ion-content");
      const inner = document.createElement("div");
      inner.className = "inner-scroll";
      content.appendChild(inner);
      Object.defineProperty(content, "getScrollElement", { value: () => Promise.resolve(inner) });
      page.appendChild(content);
      outlet.appendChild(page);
      main.appendChild(outlet);
      document.body.appendChild(main);
      try {
        inner.scrollTop = 300;
        await context.router.navigateByUrl("/settings/general");
        context.fixture.detectChanges();
        await vi.waitFor(() => expect(inner.scrollTop).toBe(0));
        inner.scrollTop = 200;
        await context.router.navigateByUrl("/settings/general#theme");
        context.fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(inner.scrollTop).toBe(200);
        await context.router.navigateByUrl("/settings/providers");
        context.fixture.detectChanges();
        await vi.waitFor(() => expect(inner.scrollTop).toBe(0));
      } finally {
        main.remove();
      }
    } finally {
      context.restore();
    }
  });

  it("scroll resets the cached settings page returning from another route", async () => {
    const context = await setup();
    try {
      // The Settings page cached by Ionic: hidden at NavigationEnd (Ionic reveals it after the
      // router event), hosting the settings content `app-main`. Home is the active page.
      const main = document.createElement("div");
      main.setAttribute("data-testid", "root-shell-main");
      const outlet = document.createElement("div");
      outlet.className = "outlet";
      const settings = document.createElement("ngx-decaf-page");
      settings.classList.add("ion-page", "ion-page-hidden");
      const settingsContent = document.createElement("ion-content");
      const settingsInner = document.createElement("div");
      settingsInner.className = "inner-scroll";
      settingsInner.scrollTop = 300;
      settingsContent.appendChild(settingsInner);
      settingsContent.appendChild(document.createElement("app-main"));
      Object.defineProperty(settingsContent, "getScrollElement", { value: () => Promise.resolve(settingsInner) });
      settings.appendChild(settingsContent);
      const home = document.createElement("ngx-decaf-page");
      home.classList.add("ion-page");
      const homeContent = document.createElement("ion-content");
      const homeInner = document.createElement("div");
      homeInner.className = "inner-scroll";
      homeInner.scrollTop = 50;
      homeContent.appendChild(homeInner);
      Object.defineProperty(homeContent, "getScrollElement", { value: () => Promise.resolve(homeInner) });
      home.appendChild(homeContent);
      outlet.appendChild(settings);
      outlet.appendChild(home);
      main.appendChild(outlet);
      document.body.appendChild(main);
      try {
        await context.router.navigateByUrl("/settings/providers");
        context.fixture.detectChanges();
        await vi.waitFor(() => expect(settingsInner.scrollTop).toBe(0));
        expect(homeInner.scrollTop).toBe(50);
      } finally {
        main.remove();
      }
    } finally {
      context.restore();
    }
  });

  it("menu slot across sections", async () => {
    const context = await setup();
    try {
      await context.router.navigateByUrl("/settings/general");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.menu.set).toHaveBeenCalled());
      const calls = context.menu.set.mock.calls.length;
      await context.router.navigateByUrl("/settings/remote");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.menu.set.mock.calls.length).toBeGreaterThan(calls));
      expect(context.menu.clear).not.toHaveBeenCalled();
      await context.router.navigateByUrl("/home");
      context.fixture.detectChanges();
      await vi.waitFor(() => expect(context.menu.clear).toHaveBeenCalled());
    } finally {
      context.restore();
    }
  });
});
