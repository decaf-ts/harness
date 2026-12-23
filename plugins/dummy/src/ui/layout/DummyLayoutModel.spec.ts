/**
 * @module harness-dummy/ui/layout/DummyLayoutModel.spec
 * @summary Form B drawn for real from its layout model, on a fake server.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsStateService } from "@decaf-ts/harness-core/ui";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { getPluginContributions, type PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import { HARNESS_UI_API_BASE, setActivePlugins } from "@harness/ui";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import pt from "../i18n/pt.json";
import { DEFAULT_DUMMY_SETTINGS } from "../../shared/models/DummySettings";
import { DummySettings } from "../models";
import { DummyPlugin } from "../plugin";
import { DummyLayoutModel } from "./DummyLayoutModel";

let fixture: ComponentFixture<DcfRendererComponent> | undefined;
const all = (selector: string, root: ParentNode = document): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(selector)];
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture!.detectChanges();
    check();
  }, 4000);

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  setActivePlugins(null);
  vi.unstubAllGlobals();
});

it.each([
  ["en", en, ["General", "Notes"], ["Answer", "Card of another plugin", "Saved notes"]],
  ["pt", pt, ["Geral", "Notas"], ["Resposta", "Cartão de outro plugin", "Notas guardadas"]],
])("draws tabs over cards as General does: %s", async (language, texts, tabs, cards) => {
  const request = vi.fn(async (url: string) =>
    Response.json(url.endsWith("/notes") ? [{ id: "1", text: "kept", order: 1 }] : { ...DEFAULT_DUMMY_SETTINGS })
  );
  vi.stubGlobal("fetch", request);
  setActivePlugins(["dummy"]);
  const plugin = new DummyPlugin();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      provideHarnessPlugins([plugin]),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation(language, texts);
  translate.use(language);
  TestBed.tick();
  const Layout = await plugin.layout();
  // The engine keeps the injector of the first screen it drew: a later one needs a live one.
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(all('[data-testid="settings-card-title"]').map((title) => title.textContent!.trim())).toEqual(cards));
  await until(() => expect(all('input[name="reply"], [data-testid="dummy-note"]')).toHaveLength(2));

  expect(all('[role="tab"]').map((tab) => tab.textContent!.trim())).toEqual(tabs);
  const [title] = all('[role="heading"][aria-level="1"]');
  expect(title.classList).toContain("sr-only");
  expect(title.closest('[role="tabpanel"]')).toBeNull();
  // The tabs are outside every card, and each card is in one tab.
  expect(all('.dcf-card [role="tab"]')).toEqual([]);
  const [general, notes] = all('[role="tabpanel"]');
  expect(all(".dcf-card", general)).toHaveLength(2);
  expect(all(".dcf-card", notes)).toHaveLength(1);
  expect(all("section.border")).toEqual([]);
  // The space of General between two cards: each one in a row of its own, with the gap of the library.
  const rows = all("ngx-decaf-harness-settings-group, ngx-decaf-harness-dummy-guest").map((card) => card.closest("ngx-decaf-grid")!);
  expect(rows[0].nextElementSibling).toBe(rows[1]);
  for (const row of rows) expect(row.classList).toContain("dcf-grid-medium");
  // And none over the tabs, which the title only for screen readers would leave.
  expect(all('[role="tablist"]')[0].closest("ngx-decaf-grid")!.classList).toContain("dcf-grid-collapse");
  expect(document.body.textContent).not.toMatch(/dummy\.(?!settings\b)/);
  expect(request.mock.calls.map(([url]) => url).sort()).toEqual(["http://x/dummy/notes", "http://x/dummy/settings"]);
});

it("draws every card disabled while the plugin is off, after the row of the application, and asks nothing", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideRouter([]), DcfHarnessSettingsStateService],
  });
  const state = TestBed.inject(DcfHarnessSettingsStateService);
  state.on.set(false);
  state.switch.set({ busy: false, toggle: () => undefined });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new DummyLayoutModel());
  document.body.appendChild(fixture.nativeElement);
  const controls = () => all('input, [role="combobox"], .dcf-card button').filter((control) => control.getAttribute("name") !== "enabled");
  await until(() => expect(all('input[name="reply"], input[name="dummy-note"]')).toHaveLength(2));
  await until(() =>
    expect(controls().filter((control) => !control.matches(":disabled") && control.getAttribute("aria-disabled") !== "true")).toEqual([])
  );
  expect(controls().length).toBeGreaterThan(5);
  // One row, the first of the first card.
  expect(all('[data-testid="settings-active"]')).toHaveLength(1);
  expect(all('[data-testid="settings-item"]')[0].closest('[data-testid="settings-active"]')).not.toBeNull();
  expect(all('[data-testid="dummy-notes-empty"]')).toHaveLength(1);
  expect(request).not.toHaveBeenCalled();
});

it("has both forms of the settings page, and the layout has its own title and order", async () => {
  const plugin = new DummyPlugin();
  expect(plugin.settings).toBe(DummySettings);
  expect(await plugin.layout()).toBe(DummyLayoutModel);
  const [ofLayout] = getPluginContributions(DummyPlugin, "panel") as PanelContribution[];
  const [ofModel] = getPluginContributions(DummySettings, "panel") as PanelContribution[];
  for (const panel of [ofLayout, ofModel]) expect(panel).toMatchObject({ id: "dummy.settings", title: "dummy.settings.title", order: 200 });
});
