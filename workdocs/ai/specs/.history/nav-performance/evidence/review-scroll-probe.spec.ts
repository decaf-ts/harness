/**
 * @module nav-performance/evidence/review-scroll-probe
 * @description Review probe for C5 (AC5): the settings page scrolls inside the `ion-content` of
 * `DcfPageComponent` (the scroller `DcfHarnessSettingsRowsComponent` resolves through
 * `closest("ion-content")` + `getScrollElement()`), not inside the shell `<main>`. The DOM here
 * mirrors the rendered chain: `main[data-testid="root-shell-main"] > div.outlet >
 * ngx-decaf-page.ion-page > ion-content`. A section change must reset the page scroller.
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

describe("review probe: settings scroll scroller", () => {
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

  it("puts a section change at the top of the page ion-content scroller", async () => {
    const router = {
      url: "/settings/general",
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
    inner.scrollTop = 300;

    TestBed.inject(SettingsMenuService);
    await new Promise((resolve) => setTimeout(resolve, 10));
    router.url = "/settings/providers";
    router.events.next(new NavigationEnd(1, "/settings/providers", "/settings/providers"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(inner.scrollTop).toBe(0);
  });
});
