/**
 * @module nav-performance/evidence/rereview-cached-page-probe
 * @description Re-review probe: returning from Home to a Settings section while Ionic still
 * keeps the cached Settings page `.ion-page-hidden` (the class is removed asynchronously by
 * Ionic's transition write task, after Angular emits `NavigationEnd`). The active Home page
 * is first in the outlet and also renders an `ion-content`. The Settings page scroller must
 * still be reset on the section change.
 */
import { TestBed } from "@angular/core/testing";
import { NavigationEnd, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { Subject } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import { SettingsMenuService } from "../../../../../src/frontend/src/app/components/settings-menu/settings-menu.component";
import { HarnessApiClient } from "../../../../../src/frontend/src/app/services/harness-api.client";
import { MenuService } from "../../../../../src/frontend/src/app/services/menu.service";
import { PLUGIN_SETTINGS } from "../../../../../src/frontend/src/app/pages/settings/plugin-settings.registry";
import type { PluginSettingsEntry } from "../../../../../src/frontend/src/app/pages/settings/plugin-settings.registry";

function page(hidden: boolean, scrollTop: number) {
  const el = document.createElement("ngx-decaf-page");
  el.classList.add("ion-page");
  if (hidden) el.classList.add("ion-page-hidden");
  const content = document.createElement("ion-content");
  const inner = document.createElement("div");
  inner.className = "inner-scroll";
  inner.scrollTop = scrollTop;
  content.appendChild(inner);
  Object.defineProperty(content, "getScrollElement", { value: () => Promise.resolve(inner) });
  el.appendChild(content);
  return { el, inner };
}

describe("rereview probe: cached settings page hidden at NavigationEnd", () => {
  let saved: PluginSettingsEntry[] = [];

  beforeEach(() => {
    saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(
      { key: "general", label: "General", group: "basics" } as PluginSettingsEntry,
      { key: "providers", label: "Providers", group: "agents" } as PluginSettingsEntry
    );
  });

  afterEach(() => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    TestBed.resetTestingModule();
    document.body.innerHTML = "";
  });

  it("resets the cached settings scroller when returning to another section", async () => {
    const router = {
      url: "/",
      events: new Subject<unknown>(),
      navigateByUrl: vi.fn(async () => true),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: MenuService, useValue: { set: vi.fn(), setTop: vi.fn(), clear: vi.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, onLangChange: new Subject() } },
        { provide: HarnessApiClient, useValue: { baseUrl: "http://harness.test" } },
        {
          provide: DcfHarnessNoticesService,
          useValue: {
            settingsSections: () => [],
            readSettingsSections: vi.fn(async () => undefined),
            pluginStatuses: vi.fn(async () => []),
            statuses: () => [],
          },
        },
      ],
    });
    const main = document.createElement("main");
    main.setAttribute("data-testid", "root-shell-main");
    const outlet = document.createElement("div");
    outlet.className = "outlet";
    // Ionic keeps the cached Settings page first and hidden; Home is active.
    const settings = page(true, 300);
    const home = page(false, 50);
    outlet.appendChild(settings.el);
    outlet.appendChild(home.el);
    main.appendChild(outlet);
    document.body.appendChild(main);

    TestBed.inject(SettingsMenuService);
    await new Promise((resolve) => setTimeout(resolve, 10));
    router.url = "/settings/providers";
    router.events.next(new NavigationEnd(1, "/settings/providers", "/settings/providers"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settings.inner.scrollTop).toBe(0);
  });
});
