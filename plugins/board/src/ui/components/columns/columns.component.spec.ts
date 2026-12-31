/**
 * @module harness-board/ui/components/columns/spec
 * @summary The rows of the board columns in Settings, Board, drawn for real over the real API fake.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, ActivatedRoute, convertToParamMap } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { BoardColumn, BoardSourceDescriptor, ProjectView } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import {
  boardColumnRow,
  createFakeHarnessApi,
  projectView,
} from "@harness/testing/harness-ui-testing";
import type { FakeHarnessApi } from "@harness/testing/harness-ui-testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { of, throwError } from "rxjs";
import pluginEn from "../../i18n/en.json";
import { HARNESS_BOARD_COLUMN_CONFIRM } from "../../helpers/confirm";
import { BoardLayoutModel } from "../../layout/BoardLayoutModel";
import { DcfHarnessBoardColumnsService } from "../../services/columns.service";
import { DcfHarnessBoardColumnsComponent } from "./columns.component";

const app = appEn as Record<string, any>;
const pluginBoard = pluginEn.harness.board as Record<string, any>;
const en = {
  ...app,
  harness: {
    ...app["harness"],
    board: { ...app["harness"].board, ...pluginBoard, status: { ...app["harness"].board.status } },
  },
};

const PROJECT: ProjectView = projectView({ id: "p1", name: "Ops", key: "ops" });

const SOURCES: BoardSourceDescriptor[] = [
  { id: "github", title: "GitHub", provider: "github", pluginId: "board-github" },
  { id: "jira", title: "Jira", provider: "jira" },
];

function makeColumns(): BoardColumn[] {
  return [
    boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core", revision: 3 }),
    boardColumnRow({ id: "todo", title: "To do", status: "todo", order: 20, origin: "core", revision: 4 }),
    boardColumnRow({
      id: "own:bugs",
      title: "Bugs",
      status: "todo",
      order: 30,
      origin: "person",
      sourceId: "github",
      projectId: "p1",
      revision: 2,
    }),
    boardColumnRow({
      id: "github:review",
      title: "Review",
      status: "in_review",
      order: 40,
      origin: "plugin",
      pluginId: "board-github",
      revision: 1,
    }),
    boardColumnRow({
      id: "blocked",
      title: "Blocked column",
      status: "blocked",
      order: 50,
      origin: "core",
      hidden: true,
      forced: true,
      revision: 5,
    }),
  ];
}

let fixture: ComponentFixture<DcfHarnessBoardColumnsComponent | DcfRendererComponent>;
let api: FakeHarnessApi;
let confirm: Mock;
let columns: BoardColumn[];

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
  document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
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
const click = async (target: HTMLElement | null | undefined): Promise<void> => {
  (target!.querySelector<HTMLElement>("button, input") ?? target!).click();
  await settle();
};
const type = async (field: HTMLInputElement, value: string): Promise<void> => {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};
const field = (name: string): HTMLInputElement =>
  find<HTMLInputElement>(`[data-testid="board-column-form"] [name="${name}"]`)!;
const row = (id: string): HTMLElement => {
  const found = find<HTMLElement>(`[data-testid="board-column-row"][data-column="${id}"]`);
  expect(found, `row ${id}`).not.toBeNull();
  return found!;
};
const openRowMenu = async (id: string): Promise<void> => {
  await click(row(id).querySelector('[data-testid="board-column-more"]'));
  await until(() => expect(byId("board-column-menu")).not.toBeNull());
};
const pickOption = async (select: HTMLElement, text: string): Promise<void> => {
  select.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  all('[role="option"]').find((option) => option.textContent!.trim() === text)!.click();
  await settle();
};

function configure(query: Record<string, string> = {}): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_BOARD_COLUMN_CONFIRM, useValue: confirm },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
}

async function mount(query: Record<string, string> = {}): Promise<ComponentFixture<DcfHarnessBoardColumnsComponent>> {
  configure(query);
  const component = TestBed.createComponent(DcfHarnessBoardColumnsComponent);
  fixture = component;
  document.body.appendChild(component.nativeElement);
  component.detectChanges();
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    component.detectChanges();
  }
  await until(() => expect(all('[data-testid="board-column-row"]')).toHaveLength(columns.length));
  await settle();
  return component;
}

async function mountLayout(): Promise<ComponentFixture<DcfRendererComponent>> {
  configure();
  const component = TestBed.createComponent(DcfRendererComponent);
  fixture = component;
  component.componentRef.setInput("model", new BoardLayoutModel());
  document.body.appendChild(component.nativeElement);
  component.detectChanges();
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    component.detectChanges();
  }
  await until(() => expect(all('[data-testid="board-column-row"]')).toHaveLength(columns.length));
  await settle();
  return component;
}

beforeEach(() => {
  columns = makeColumns();
  confirm = vi.fn(async () => true);
  api = createFakeHarnessApi();
  api.projects.mockReturnValue(of([PROJECT]));
  api.boardSources.mockReturnValue(of(SOURCES));
  api.boardColumns.mockImplementation(() => of(columns.map((column) => ({ ...column }))));
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessBoardColumnsComponent", () => {
  it("lists the columns and does each action", async () => {
    await mount();
    const rows = all('[data-testid="board-column-row"]');
    expect(rows.map((element) => element.getAttribute("data-column"))).toEqual([
      "backlog",
      "todo",
      "own:bugs",
      "github:review",
      "blocked",
    ]);
    expect(row("backlog").textContent).toContain("Backlog");
    expect(row("backlog").textContent).toContain("Holds: Backlog");
    expect(row("own:bugs").textContent).toContain("Holds: To do · Receives the cards of GitHub · Ops");
    expect(row("backlog").querySelector('[data-testid="board-column-origin-backlog"]')!.textContent!.trim()).toBe("Base");
    expect(row("own:bugs").querySelector('[data-testid="board-column-origin-own:bugs"]')!.textContent!.trim()).toBe("Yours");
    expect(
      row("github:review").querySelector('[data-testid="board-column-origin-github:review"]')!.textContent!.trim()
    ).toBe("Plugin");

    // The switch hides and shows a column, sending the revision it was read with.
    await click(row("backlog").querySelector('[data-testid="board-column-toggle"]'));
    expect(api.changeBoardColumn).toHaveBeenCalledExactlyOnceWith("backlog", {
      hidden: true,
      expectedRevision: 3,
    });
    expect(api.boardColumns).toHaveBeenCalledTimes(2);
    await click(row("blocked").querySelector('[data-testid="board-column-toggle"]'));
    expect(api.changeBoardColumn).toHaveBeenLastCalledWith("blocked", {
      hidden: false,
      expectedRevision: 5,
    });

    // Move up and down send the whole visible list in its new order.
    await openRowMenu("todo");
    await click(byId("board-column-menu-up"));
    expect(api.orderBoardColumns).toHaveBeenLastCalledWith({
      ids: ["todo", "backlog", "own:bugs", "github:review"],
    });
    await openRowMenu("todo");
    await click(byId("board-column-menu-down"));
    expect(api.orderBoardColumns).toHaveBeenLastCalledWith({
      ids: ["backlog", "own:bugs", "todo", "github:review"],
    });

    // A new column: the window opens blank for the project picked, and sends what was typed.
    const state = TestBed.inject(DcfHarnessBoardColumnsService);
    state.setScope("p1");
    await until(() => expect(api.boardColumns).toHaveBeenLastCalledWith("p1"));
    await settle();
    state.openNew();
    await until(() => expect(field("title")).not.toBeNull());
    expect(field("title").value).toBe("");
    expect(all('[data-testid="board-column-form"] ngx-decaf-select')[0].textContent).toContain("Backlog");
    await type(field("title"), "QA");
    await click(byId("board-column-save"));
    expect(api.createBoardColumn).toHaveBeenCalledExactlyOnceWith({
      projectId: "p1",
      title: "QA",
      status: "backlog",
    });
    await until(() => expect(byId("board-column-form")).toBeNull());
    await until(() => expect(all('[data-testid="board-column-row"]')).toHaveLength(5));

    // An edit sends the changed fields with the revision read, and no status.
    await openRowMenu("own:bugs");
    await click(byId("board-column-menu-edit"));
    await until(() => expect(field("title")).not.toBeNull());
    expect(byId("board-column-form")!.querySelector('[name="status"]')).toBeNull();
    expect(field("title").value).toBe("Bugs");
    await type(field("title"), "Bug fixes");
    await click(byId("board-column-save"));
    expect(api.changeBoardColumn).toHaveBeenLastCalledWith("own:bugs", {
      projectId: "p1",
      title: "Bug fixes",
      source: "github",
      expectedRevision: 2,
    });
    await until(() => expect(byId("board-column-form")).toBeNull());
  });

  it("draws the parts of the map in order", async () => {
    await mountLayout();
    expect((BoardLayoutModel as unknown as { ownCard: boolean }).ownCard).toBe(true);
    const title = find('[role="heading"][aria-level="1"]')!;
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    const create = all("button").find((button) => button.textContent!.trim() === "New column")!;
    const scope = find<HTMLElement>('ngx-decaf-select [role="combobox"][aria-label="Project"]')!;
    const count = all("ngx-decaf-card-description").find((text) => text.textContent!.trim() === "5 columns")!;
    const card = all(".dcf-card:not(.bg-transparent)").find((frame) => !frame.closest("ngx-decaf-harness-modal"))!;
    for (const part of [title, refresh, create, scope, count, card]) expect(part).toBeTruthy();
    expect(title.textContent).toContain("Board columns");
    expect(refresh.getAttribute("aria-label")).toBe("Read the columns again");
    const follows = (first: HTMLElement, second: HTMLElement): boolean =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(title, refresh)).toBe(true);
    expect(follows(refresh, create)).toBe(true);
    expect(follows(create, scope)).toBe(true);
    expect(follows(scope, count)).toBe(true);
    expect(follows(count, card)).toBe(true);
    expect(card.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    for (const over of [title, refresh, create, scope, count]) {
      expect(card.contains(over)).toBe(false);
    }
    expect(card.querySelectorAll('[data-testid="board-column-row"]')).toHaveLength(5);
    expect(document.body.textContent).not.toContain("harness.board.settings");

    // The buttons over the card read again and open a blank window; the scope picks the project.
    refresh.click();
    await settle();
    expect(api.boardColumns).toHaveBeenCalledTimes(2);
    await click(create);
    await until(() => expect(byId("board-column-form")).not.toBeNull());
    await click(byId("board-column-cancel"));
    await until(() => expect(byId("board-column-form")).toBeNull());
    await pickOption(find("ngx-decaf-select")!, "Ops");
    expect(api.boardColumns).toHaveBeenLastCalledWith("p1");
  });

  it("a refusal keeps what was typed and says why", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessBoardColumnsService);
    state.openEdit(columns[0]);
    await until(() => expect(field("title")).not.toBeNull());
    api.changeBoardColumn.mockReturnValueOnce(
      throwError(() => ({ status: 409, message: "The column is at revision 9, not 3" }))
    );
    await type(field("title"), "New name");
    await click(byId("board-column-save"));
    await until(() => expect(byId("board-column-form-error")).not.toBeNull());
    expect(byId("board-column-form-error")!.textContent).toContain("The column is at revision 9, not 3");
    expect(field("title").value).toBe("New name");
    expect(byId("board-column-form")).not.toBeNull();
    // A stale write reads the list again.
    expect(api.boardColumns).toHaveBeenCalledTimes(2);
  });

  it("asks before deleting, and offers the original for a base column", async () => {
    await mount();
    confirm.mockResolvedValue(false);
    await openRowMenu("own:bugs");
    expect(byId("board-column-menu-delete")).not.toBeNull();
    expect(byId("board-column-menu-reset")).toBeNull();
    await click(byId("board-column-menu-delete"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][2]).toBe("Bugs");
    expect(api.removeBoardColumn).not.toHaveBeenCalled();
    expect(row("own:bugs")).toBeTruthy();

    confirm.mockResolvedValue(true);
    await openRowMenu("own:bugs");
    await click(byId("board-column-menu-delete"));
    await until(() => expect(api.removeBoardColumn).toHaveBeenCalledWith("own:bugs", null));
    expect(confirm).toHaveBeenCalledTimes(2);

    // A base column is given back as it was, with no question.
    await openRowMenu("backlog");
    expect(byId("board-column-menu-delete")).toBeNull();
    expect(byId("board-column-menu-reset")).not.toBeNull();
    await click(byId("board-column-menu-reset"));
    await until(() => expect(api.removeBoardColumn).toHaveBeenCalledWith("backlog", null));
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("opens the column named by the address", async () => {
    await mount({ projectId: "p1", edit: "own:bugs" });
    expect(api.boardColumns).toHaveBeenCalledWith("p1");
    await until(() => expect(field("title")).not.toBeNull());
    expect(field("title").value).toBe("Bugs");
    expect(document.body.textContent).toContain("Edit Bugs");
    expect(TestBed.inject(DcfHarnessBoardColumnsService).scope()).toBe("p1");
  });

  it("offers every source the server answers, and keeps one whose plugin is off", async () => {
    columns.push(
      boardColumnRow({
        id: "own:gone",
        title: "Old source",
        status: "todo",
        order: 60,
        origin: "person",
        sourceId: "gone",
        revision: 1,
      })
    );
    await mount({ edit: "own:gone" });
    await until(() => expect(field("title")).not.toBeNull());
    const select = find<HTMLElement>('[data-testid="board-column-form"] ngx-decaf-select')!;
    expect(select.textContent).toContain("gone");
    select.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    const options = all('[role="option"]').map((option) => option.textContent!.trim());
    expect(options).toEqual(["Any", "Local", "GitHub", "Jira", "gone"]);
    await click(byId("board-column-cancel"));

    const state = TestBed.inject(DcfHarnessBoardColumnsService);
    state.openNew();
    await until(() => expect(field("title")).not.toBeNull());
    const selects = all('[data-testid="board-column-form"] ngx-decaf-select');
    expect(selects).toHaveLength(2);
    selects[0].querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    expect(all('[role="option"]').map((option) => option.textContent!.trim())).toEqual([
      "Backlog",
      "To do",
      "In progress",
      "In review",
      "Done",
      "Blocked",
      "Cancelled",
    ]);
  });

  it("a column can receive the cards of GitLab", async () => {
    api.boardSources.mockReturnValue(
      of([...SOURCES, { id: "gitlab", title: "GitLab", provider: "gitlab", pluginId: "board-gitlab" }])
    );
    await mount();
    const state = TestBed.inject(DcfHarnessBoardColumnsService);
    state.openNew();
    await until(() => expect(field("title")).not.toBeNull());
    const selects = all('[data-testid="board-column-form"] ngx-decaf-select');
    expect(selects).toHaveLength(2);
    await pickOption(selects[1], "GitLab");
    expect(selects[1].textContent).toContain("GitLab");
    await type(field("title"), "GitLab intake");
    await click(byId("board-column-save"));
    await until(() => expect(api.createBoardColumn).toHaveBeenCalledTimes(1));
    expect(api.createBoardColumn).toHaveBeenCalledWith({
      title: "GitLab intake",
      status: "backlog",
      source: "gitlab",
    });
    await until(() => expect(byId("board-column-form")).toBeNull());
  });

  it("says why a hidden column is shown", async () => {
    await mount();
    const blocked = row("blocked");
    expect(blocked.querySelector('[data-testid="settings-item-helper"]')!.textContent!.trim()).toBe(
      "Shown while no other column holds these cards."
    );
    const toggle = blocked.querySelector<HTMLInputElement>('input[role="switch"]')!;
    expect(toggle.checked).toBe(false);
    expect(row("backlog").querySelector('[data-testid="settings-item-helper"]')).toBeNull();
  });
});
