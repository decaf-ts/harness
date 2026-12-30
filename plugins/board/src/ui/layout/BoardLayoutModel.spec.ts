/**
 * @module harness-board/ui/layout/BoardLayoutModel.spec
 * @summary The Board section drawn for real from its layout: the heading, the project line and the rows.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import {
  boardColumnRow,
  createFakeHarnessApi,
  projectView,
} from "@harness/testing/harness-ui-testing";
import type { FakeHarnessApi } from "@harness/testing/harness-ui-testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { of } from "rxjs";
import pluginEn from "../i18n/en.json";
import { HARNESS_BOARD_COLUMN_CONFIRM } from "../helpers/confirm";
import { BoardPlugin } from "../plugin";
import { BoardLayoutModel } from "./BoardLayoutModel";

const app = appEn as Record<string, any>;
const pluginBoard = pluginEn.harness.board as Record<string, any>;
const en = {
  ...app,
  harness: {
    ...app["harness"],
    board: { ...app["harness"].board, ...pluginBoard, status: { ...app["harness"].board.status } },
  },
};

let fixture: ComponentFixture<DcfRendererComponent>;
let api: FakeHarnessApi;
let confirm: Mock;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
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
      { provide: HARNESS_BOARD_COLUMN_CONFIRM, useValue: confirm },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  const Layout = await new BoardPlugin().layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
  await settle();
  await until(() => expect(all('[data-testid="board-column-row"]')).toHaveLength(2));
  await settle();
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("board section of the settings", () => {
  it("draws the title, the project line and the rows in one card of its own", async () => {
    confirm = vi.fn(async () => true);
    api = createFakeHarnessApi();
    api.projects.mockReturnValue(of([projectView({ id: "p1", name: "Ops", key: "ops" })]));
    api.boardSources.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(
      of([
        boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core", revision: 1 }),
        boardColumnRow({ id: "todo", title: "To do", status: "todo", order: 20, origin: "core", revision: 1 }),
      ])
    );
    await open();
    expect((BoardLayoutModel as unknown as { ownCard: boolean }).ownCard).toBe(true);
    expect(BoardLayoutModel.ngxProviders).toHaveLength(4);
    const frames = all(".dcf-card:not(.bg-transparent)").filter((card) => !card.closest("ngx-decaf-harness-modal"));
    expect(frames).toHaveLength(1);
    expect(frames[0].closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(frames[0].querySelectorAll('[data-testid="board-column-row"]')).toHaveLength(2);
    const heading = find('[role="heading"][aria-level="1"]')!;
    expect(heading.textContent).toContain("Board columns");
    expect(frames[0].contains(heading)).toBe(false);
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    expect(refresh.getAttribute("aria-label")).toBe("Read the columns again");
    refresh.click();
    await settle();
    expect(api.boardColumns).toHaveBeenCalledTimes(2);

    const scope = find<HTMLElement>('ngx-decaf-select [role="combobox"][aria-label="Project"]')!;
    expect(find("ngx-decaf-select")!.textContent).toContain("All projects");
    scope.click();
    await settle();
    all('[role="option"]').find((option) => option.textContent!.trim() === "Ops")!.click();
    await settle();
    await until(() => expect(api.boardColumns).toHaveBeenLastCalledWith("p1"));
    expect(find("ngx-decaf-select")!.textContent).toContain("Ops");
    expect(all("ngx-decaf-card-description").some((text) => text.textContent!.trim() === "2 columns")).toBe(true);
  });
});
