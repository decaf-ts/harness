/**
 * @module harness-board/ui/layout/BoardSourcesLayoutModel.spec
 * @summary The Board sources section drawn for real from its layout: the heading, the project line and the cards.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import {
  boardColumnRow,
  boardSourceConfig,
  boardSourceSettingsView,
  createFakeHarnessApi,
  projectView,
} from "@harness/testing/harness-ui-testing";
import type { FakeHarnessApi } from "@harness/testing/harness-ui-testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { of } from "rxjs";
import pluginEn from "../i18n/en.json";
import { HARNESS_BOARD_CONFIRM } from "../helpers/confirm";
import { BoardPlugin } from "../plugin";
import { BoardSourcesLayoutModel } from "./BoardSourcesLayoutModel";

const app = appEn as Record<string, any>;
const pluginBoard = pluginEn.harness.board as Record<string, any>;
const en = {
  ...app,
  harness: {
    ...app["harness"],
    board: {
      ...(app["harness"]?.board ?? {}),
      ...pluginBoard,
      column: { ...(app["harness"]?.board?.column ?? {}) },
    },
  },
};

let fixture: ComponentFixture<DcfRendererComponent>;
let api: FakeHarnessApi;
let confirm: Mock;

const all = <T extends HTMLElement = HTMLElement>(selector: string): T[] => [
  ...document.querySelectorAll<T>(selector),
];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
  document.querySelector<T>(selector);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};

async function open(): Promise<void> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_BOARD_CONFIRM, useValue: confirm },
      {
        provide: DcfHarnessNoticesService,
        useValue: { setPluginEnabled: vi.fn(async () => undefined) },
      },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  const Layout = await new BoardPlugin().sections[0].layout();
  expect(Layout).toBe(BoardSourcesLayoutModel);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
  await settle();
  await until(() => expect(find('[data-testid="board-source-panel"]')).not.toBeNull());
  await settle();
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("board sources section of the settings", () => {
  it("draws the title, the last sync, the buttons, the project line and the cards", async () => {
    confirm = vi.fn(async () => true);
    api = createFakeHarnessApi();
    api.projects.mockReturnValue(of([projectView({ id: "p1", name: "Ops", key: "ops" })]));
    api.boardColumns.mockReturnValue(
      of([boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" })])
    );
    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: "jira",
          title: "Jira",
          on: true,
          binding: {
            id: "b-jira",
            enabled: true,
            keySaved: true,
            config: boardSourceConfig({ baseUrl: "https://orbit.atlassian.net" }),
          },
          last: { at: Date.now() - 120_000, ok: true },
        }),
      ])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    await open();

    expect((BoardSourcesLayoutModel as unknown as { ownCard: boolean }).ownCard).toBe(true);
    expect(BoardSourcesLayoutModel.ngxProviders).toHaveLength(3);
    const heading = find('[role="heading"][aria-level="1"]')!;
    expect(heading.textContent).toContain("Board sources");
    const description = all("ngx-decaf-card-description").find((text) =>
      text.textContent!.includes("Last sync")
    );
    expect(description).toBeTruthy();
    const test = all<HTMLButtonElement>("button").find((button) => button.textContent!.trim() === "Test connection")!;
    const save = all<HTMLButtonElement>("button").find((button) => button.textContent!.trim() === "Save changes")!;
    expect(test).toBeTruthy();
    expect(save).toBeTruthy();
    expect(save.disabled).toBe(true);
    expect(find<HTMLElement>('ngx-decaf-select [role="combobox"][aria-label="Project"]')).toBeTruthy();
    expect(find("ngx-decaf-select")!.textContent).toContain("All projects");
    const cards = all(".dcf-card:not(.bg-transparent)").filter(
      (card) => !card.closest("ngx-decaf-harness-modal")
    );
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0].contains(heading)).toBe(false);

    // The project picked reads the sources of the project again.
    const scope = find<HTMLElement>('ngx-decaf-select [role="combobox"][aria-label="Project"]')!;
    scope.click();
    await settle();
    all('[role="option"]').find((option) => option.textContent!.trim() === "Ops")!.click();
    await settle();
    await until(() => expect(api.boardSourceSettings).toHaveBeenLastCalledWith("p1"));
    expect(find("ngx-decaf-select")!.textContent).toContain("Ops");
  });
});
