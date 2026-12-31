/**
 * @module harness-board/ui/components/sources/spec
 * @summary The board sources settings drawn for real from their layout over the real API fake.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { BoardSourceSettingsView } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import {
  boardColumnRow,
  boardSourceConfig,
  boardSourceLogRow,
  boardSourceSettingsView,
  createFakeHarnessApi,
  projectView,
} from "@harness/testing/harness-ui-testing";
import type { FakeHarnessApi } from "@harness/testing/harness-ui-testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { of, throwError } from "rxjs";
import pluginEn from "../../i18n/en.json";
import { HARNESS_BOARD_CONFIRM } from "../../helpers/confirm";
import { BoardSourcesLayoutModel } from "../../layout/BoardSourcesLayoutModel";
import { DcfHarnessBoardSourcesService } from "../../services/sources.service";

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

function jira(overrides: Partial<BoardSourceSettingsView> = {}): BoardSourceSettingsView {
  return boardSourceSettingsView({
    sourceId: "jira",
    title: "Jira",
    on: true,
    binding: {
      id: "b-jira",
      enabled: true,
      keySaved: true,
      config: boardSourceConfig({
        baseUrl: "https://orbit.atlassian.net",
        username: "mara@orbit.dev",
        projectKeys: ["SAA", "OPS"],
        jql: "project in (SAA, OPS)",
        writeStatus: true,
        statusBack: [{ columnId: "done", to: "Done" }],
        writeEvidence: false,
      }),
    },
    last: { at: Date.now() - 120_000, ok: true },
    statuses: ["To Do", "In Progress", "Done"],
    ...overrides,
  });
}

function github(overrides: Partial<BoardSourceSettingsView> = {}): BoardSourceSettingsView {
  return boardSourceSettingsView({
    sourceId: "github",
    title: "GitHub",
    group: "code",
    on: true,
    binding: {
      id: "b-gh",
      enabled: true,
      keySaved: true,
      config: boardSourceConfig({ owner: "decaf-ts", repo: "harness" }),
    },
    statuses: [],
    ...overrides,
  });
}

function gitlab(overrides: Partial<BoardSourceSettingsView> = {}): BoardSourceSettingsView {
  return boardSourceSettingsView({
    sourceId: "gitlab",
    title: "GitLab",
    group: "code",
    on: true,
    binding: {
      id: "b-gl",
      enabled: true,
      keySaved: true,
      config: boardSourceConfig({
        projectPath: "orbit-labs/harness",
        baseUrl: "",
        labels: [],
        direction: "both",
        writeStatus: true,
        statusBack: [],
      }),
    },
    statuses: [],
    ...overrides,
  });
}

function linear(overrides: Partial<BoardSourceSettingsView> = {}): BoardSourceSettingsView {
  return boardSourceSettingsView({
    sourceId: "linear",
    title: "Linear",
    group: "tickets",
    on: true,
    binding: {
      id: "b-linear",
      enabled: true,
      keySaved: true,
      config: boardSourceConfig({
        teamKeys: ["ENG", "OPS"],
        direction: "both",
        writeStatus: true,
        statusBack: [],
      }),
    },
    statuses: [],
    ...overrides,
  });
}

function zendesk(overrides: Partial<BoardSourceSettingsView> = {}): BoardSourceSettingsView {
  return boardSourceSettingsView({
    sourceId: "zendesk",
    title: "Zendesk",
    group: "tickets",
    on: true,
    binding: {
      id: "b-zd",
      enabled: true,
      keySaved: true,
      config: boardSourceConfig({
        baseUrl: "https://orbit.zendesk.com",
        username: "mara@orbit.dev",
        query: "bug",
        direction: "both",
        writeStatus: true,
        statusBack: [],
      }),
    },
    statuses: [],
    ...overrides,
  });
}

let fixture: ComponentFixture<DcfRendererComponent>;
let api: FakeHarnessApi;
let confirm: Mock;
let notices: { setPluginEnabled: Mock };
let sources: BoardSourceSettingsView[];

const all = <T extends HTMLElement = HTMLElement>(selector: string): T[] => [
  ...document.querySelectorAll<T>(selector),
];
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
  expect(target, "element to click").toBeTruthy();
  (target!.querySelector<HTMLElement>("button, input") ?? target!).click();
  await settle();
};
const type = async (field: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};
const buttonByText = (text: string): HTMLElement | undefined =>
  all("button").find((button) => button.textContent!.trim() === text);
const sourceRow = (id: string): HTMLElement | null => byId("board-source-row-" + id);

async function mount(): Promise<void> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_BOARD_CONFIRM, useValue: confirm },
      { provide: DcfHarnessNoticesService, useValue: notices },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new BoardSourcesLayoutModel());
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
  await until(() => expect(byId("board-source-panel")).not.toBeNull());
  await settle();
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessBoardSourcesComponent", () => {
  it("draws the parts of the map for each source", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira(), github(), gitlab(), linear(), zendesk()];
    api.projects.mockReturnValue(of([projectView({ id: "p1", name: "Ops", key: "ops" })]));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.boardColumns.mockReturnValue(
      of([boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" })])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    await mount();

    // First line over the cards: title, last sync, Test, Save; second line: the project.
    expect(find('[role="heading"][aria-level="1"]')!.textContent).toContain("Board sources");
    expect(all("ngx-decaf-card-description").some((text) => text.textContent!.includes("Last sync"))).toBe(true);
    expect(buttonByText("Test connection")).toBeTruthy();
    expect(buttonByText("Save changes")).toBeTruthy();
    expect(find("ngx-decaf-select")!.textContent).toContain("All projects");

    // The list by group, with the first connected source chosen, and the cards of Jira.
    expect(all('[data-testid="board-source-group"]').map((group) => group.getAttribute("data-group"))).toEqual([
      "tickets",
      "code",
    ]);
    expect(all('[data-testid="board-source-group"]')[0].textContent).toContain("Tickets");
    expect(all('[data-testid="board-source-group"]')[1].textContent).toContain("Code");
    expect(sourceRow("jira")!.querySelector('[aria-current="true"]')).toBeTruthy();
    expect(sourceRow("github")!.querySelector('[aria-current="true"]')).toBeNull();
    expect(byId("board-sources-first")).toBeTruthy();
    expect(byId("board-source-state")!.textContent!.trim()).toBe("Connected");
    expect(byId("board-source-key-saved")!.textContent).toContain("A key is saved.");
    expect(byId("board-source-connection")!.querySelector('input[name="baseUrl"]')).toBeTruthy();
    expect(byId("board-source-connection")!.querySelector('input[name="username"]')).toBeTruthy();
    expect(byId("board-source-rules-form")!.querySelector('input[name="projectKeys"]')).toBeTruthy();
    expect(byId("board-source-rules-form")!.querySelector('input[name="jql"]')).toBeTruthy();
    expect(byId("board-source-status-map")).toBeTruthy();
    expect(byId("board-source-status-help")!.textContent).toContain("column is guessed");
    const suggestions = byId("board-source-status-suggestions")!;
    expect(
      [...suggestions.querySelectorAll('[data-testid="board-source-status-suggestion"]')].map((button) =>
        button.textContent!.trim()
      )
    ).toEqual(["To Do", "In Progress", "Done"]);
    expect(byId("board-source-field-map")).toBeTruthy();
    expect(byId("board-source-log-empty")).toBeTruthy();

    // GitHub: no field mapping and no Jira-only rules.
    await click(sourceRow("github"));
    await until(() => expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("github"));
    await settle();
    expect(byId("board-source-field-map")).toBeNull();
    expect(byId("board-source-rules-form")!.querySelector('input[name="projectKeys"]')).toBeNull();
    expect(byId("board-source-rules-form")!.querySelector('input[name="onlyLabels"]')).toBeTruthy();
    expect(byId("board-source-connection")!.querySelector('input[name="owner"]')).toBeTruthy();
    expect(byId("board-source-connection")!.querySelector('input[name="network"]')).toBeTruthy();

    // GitLab: its own connection, label filter and open/closed states of the write-back.
    await click(sourceRow("gitlab"));
    await until(() => expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("gitlab"));
    await settle();
    expect(byId("board-source-field-map")).toBeNull();
    expect(byId("board-source-connection")!.querySelector('input[name="projectPath"]')).toBeTruthy();
    expect(byId("board-source-connection")!.querySelector('input[name="baseUrl"]')).toBeTruthy();
    expect(byId("board-source-connection")!.querySelector('input[name="network"]')).toBeTruthy();
    expect(byId("board-source-rules-form")!.querySelector('input[name="onlyLabels"]')).toBeTruthy();
    const backRow = byId("board-source-status-back-row")!;
    backRow.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    expect(all('[role="option"]').map((option) => option.textContent!.trim())).toEqual([
      "Do nothing",
      "Open",
      "Closed",
    ]);

    // Linear: teams by their keys, no address, no field mapping and the text field of the write-back.
    await click(sourceRow("linear"));
    await until(() => expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("linear"));
    await settle();
    expect(byId("board-source-field-map")).toBeNull();
    const linearConnection = byId("board-source-connection")!;
    expect(linearConnection.querySelector('input[name="teamKeys"]')).toBeTruthy();
    expect(linearConnection.querySelector('input[name="baseUrl"]')).toBeNull();
    expect(linearConnection.querySelector('input[name="network"]')).toBeNull();
    expect(byId("board-source-rules-form")!.querySelector('input[name="projectKeys"]')).toBeNull();
    expect(byId("board-source-rules-form")!.querySelector('input[name="onlyLabels"]')).toBeNull();
    expect(byId("board-source-rules-form")!.querySelector('input[name="query"]')).toBeNull();
    const linearBack = byId("board-source-status-back-row")!;
    expect(linearBack.querySelector('input[type="text"]')).toBeTruthy();
    expect(linearBack.querySelector("ngx-decaf-select")).toBeNull();

    // Zendesk: address, account, search filter, four states of the write-back and the note of the comment.
    await click(sourceRow("zendesk"));
    await until(() => expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("zendesk"));
    await settle();
    expect(byId("board-source-field-map")).toBeNull();
    const zendeskConnection = byId("board-source-connection")!;
    expect(zendeskConnection.querySelector('input[name="baseUrl"]')).toBeTruthy();
    expect(zendeskConnection.querySelector('input[name="username"]')).toBeTruthy();
    expect(zendeskConnection.querySelector('input[name="network"]')).toBeNull();
    const zendeskRules = byId("board-source-rules-form")!;
    expect(zendeskRules.querySelector('input[name="query"]')).toBeTruthy();
    expect(zendeskRules.querySelector('input[name="projectKeys"]')).toBeNull();
    expect(zendeskRules.querySelector('input[name="onlyLabels"]')).toBeNull();
    expect(zendeskRules.textContent).toContain("A note of the team");
    const zendeskBack = byId("board-source-status-back-row")!;
    zendeskBack.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    expect(all('[role="option"]').map((option) => option.textContent!.trim())).toEqual([
      "Do nothing",
      "Open",
      "Pending",
      "On hold",
      "Solved",
    ]);
    expect(document.body.textContent).not.toContain("harness.board.");
  });

  it("lists the sources by group, with the state of each, and finds one", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [
      jira({
        on: false,
        binding: undefined,
        group: "tickets",
        plugin: "@decaf-ts/harness-board-jira",
      }),
      github(),
      gitlab({
        on: true,
        binding: undefined,
        plugin: "@decaf-ts/harness-board-gitlab",
      }),
      boardSourceSettingsView({
        sourceId: "custom",
        title: "Custom",
        group: "other",
        on: true,
        binding: { id: "b-custom", enabled: true, keySaved: true, config: boardSourceConfig() },
        last: { at: Date.now(), ok: false, why: "expired" },
      }),
    ];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();

    expect(sourceRow("jira")!.textContent).toContain("Jira");
    expect(sourceRow("jira")!.textContent).toContain("Off");
    expect(sourceRow("jira")!.textContent).toContain("not connected");
    expect(sourceRow("github")!.textContent).toContain("Connected");
    expect(sourceRow("github")!.textContent).toContain("decaf-ts/harness");
    expect(sourceRow("gitlab")!.textContent).toContain("not connected");
    expect(sourceRow("custom")!.textContent).toContain("Failing");
    expect(all('[data-testid="board-source-group"]').map((group) => group.getAttribute("data-group"))).toEqual([
      "tickets",
      "code",
      "other",
    ]);
    expect(find('[data-testid="board-source-group"][data-group="code"]')!.textContent).toContain("Code");
    expect(find('[data-testid="board-source-group"][data-group="other"]')!.textContent).toContain("Others");
    // The first connected source (GitHub) is chosen, not the first of the list.
    expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("github");
    expect(sourceRow("github")!.querySelector('[aria-current="true"]')).toBeTruthy();
    expect(sourceRow("jira")!.querySelector('[aria-current="true"]')).toBeNull();

    // The search keeps the names on screen, by group, and says when none matches.
    const search = byId("board-source-search")!.querySelector("input")!;
    await type(search, "Lab");
    expect(sourceRow("gitlab")).toBeTruthy();
    expect(sourceRow("github")).toBeNull();
    expect(sourceRow("jira")).toBeNull();
    expect(sourceRow("custom")).toBeNull();
    expect(all('[data-testid="board-source-group"]').map((group) => group.getAttribute("data-group"))).toEqual([
      "code",
    ]);
    await type(search, "zzz");
    expect(byId("board-source-search-none")!.textContent).toContain("None with this name.");
    expect(all('[data-testid="board-source-row-jira"]')).toHaveLength(0);
    await type(search, "");
    expect(all('[data-testid="board-source-group"]')).toHaveLength(3);
  });

  it("asks before it leaves something not saved", async () => {
    confirm = vi.fn(async () => false);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira(), github()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();
    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "https://orbit.example.com");
    await click(sourceRow("github"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][2]).toMatchObject({
      messageKey: "harness.board.sources.unsavedQuestion",
      params: { name: "Jira" },
    });
    expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("jira");
    expect(base.value).toBe("https://orbit.example.com");

    confirm.mockResolvedValue(true);
    await click(sourceRow("github"));
    await until(() => expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("github"));
    await settle();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(DcfHarnessBoardSourcesService).drafts()["jira"]!.connection.baseUrl).toBe(
      "https://orbit.example.com"
    );
  });

  it("never shows the key", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { key?: string }) =>
      of(jira({ binding: { ...jira().binding!, config: { ...jira().binding!.config, ...body } } }))
    );
    await mount();
    expect(byId("board-source-key")).toBeNull();
    expect(find('input[type="password"]')).toBeNull();
    expect(byId("board-source-key-saved")).toBeTruthy();

    await click(byId("board-source-key-replace"));
    await until(() => expect(byId("board-source-key")).not.toBeNull());
    const secret = "super-secret-key-1234";
    await type(byId("board-source-key")!.querySelector("input")!, secret);
    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    expect(api.saveBoardSource.mock.calls[0][1].key).toBe(secret);
    await settle();
    // After the answer the key is gone from the screen and from the draft.
    expect(document.body.textContent).not.toContain(secret);
    expect(byId("board-source-key")).toBeNull();
    expect(TestBed.inject(DcfHarnessBoardSourcesService).draft()?.key).toBe("");
  });

  it("a source whose plugin is off can be turned on", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => ({ name: "@decaf-ts/harness-board-jira", enabled: true })) };
    api = createFakeHarnessApi();
    sources = [jira({ on: false, binding: undefined })];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();
    expect(byId("board-source-state")!.textContent!.trim()).toBe("Off");
    expect(byId("board-source-plugin-off")!.textContent).toContain("This source is turned off.");
    expect(byId("board-source-rules")).toBeNull();
    expect(byId("board-source-status-map")).toBeNull();
    expect(byId("board-source-log")).toBeNull();
    const toggle = byId("board-source-enabled")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    expect(notices.setPluginEnabled).toHaveBeenCalledExactlyOnceWith("@decaf-ts/harness-board-jira", true);
  });

  it("one save sends the whole config and keeps the fields it does not draw", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(
      of([
        boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" }),
        boardColumnRow({ id: "done", title: "Done", status: "done", order: 20, origin: "core" }),
      ])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { config: unknown }) =>
      of(jira({ binding: { ...jira().binding!, config: body.config as never } }))
    );
    await mount();
    const save = buttonByText("Save changes")! as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "https://orbit.example.com");
    await until(() => expect((buttonByText("Save changes")! as HTMLButtonElement).disabled).toBe(false));
    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    const [sourceId, body] = api.saveBoardSource.mock.calls[0];
    expect(sourceId).toBe("jira");
    expect(body.enabled).toBe(true);
    expect(body.projectId).toBeUndefined();
    expect(body.config).toMatchObject({
      baseUrl: "https://orbit.example.com",
      username: "mara@orbit.dev",
      projectKeys: ["SAA", "OPS"],
      jql: "project in (SAA, OPS)",
      direction: "pull",
      everyMinutes: 0,
      createTasks: true,
      statusMap: [],
      fieldMap: {},
      // Fields this screen does not draw are kept.
      writeStatus: true,
      statusBack: [{ columnId: "done", to: "Done" }],
      writeEvidence: false,
    });
    expect(byId("board-sources-notice")!.textContent).toContain("Saved.");
  });

  it("a refused save keeps what was typed", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockReturnValueOnce(
      throwError(() => ({ status: 400, message: 'config field "baseUrl" must use https' }))
    );
    await mount();
    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "http://orbit.example.com");
    await click(buttonByText("Save changes"));
    await until(() =>
      expect(byId("board-source-connection")!.textContent).toContain('config field "baseUrl" must use https')
    );
    expect(byId("board-sources-alert")).toBeNull();
    const kept = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    expect(kept.value).toBe("http://orbit.example.com");
    expect((buttonByText("Save changes")! as HTMLButtonElement).disabled).toBe(false);

    // A refusal of a limited device is not a field one: it reads in the alert over the cards.
    api.saveBoardSource.mockReturnValueOnce(
      throwError(() => ({ status: 403, message: "This device may not change the sources" }))
    );
    await type(base, "http://orbit.example.com/changed");
    await click(buttonByText("Save changes"));
    await until(() => expect(byId("board-sources-alert")).not.toBeNull());
    expect(byId("board-sources-alert")!.textContent).toContain("This device may not change the sources");
  });

  it("a field map refusal sits on its control only, not twice", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockReturnValueOnce(
      throwError(() => ({ status: 400, message: 'config field "fieldMap.title" must be text' }))
    );
    await mount();
    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "https://orbit2.atlassian.net");
    await click(buttonByText("Save changes"));
    await until(() =>
      expect(byId("board-source-field-map")!.textContent).toContain('config field "fieldMap.title" must be text')
    );
    expect(all('[data-testid="board-source-field-error"]')).toHaveLength(0);
  });

  it("a placed field refusal leaves with the tab it belonged to", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira(), github()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockReturnValueOnce(
      throwError(() => ({ status: 400, message: "Give the key first" }))
    );
    await mount();
    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "https://orbit2.atlassian.net");
    await click(buttonByText("Save changes"));
    await until(() => expect(byId("board-source-field-error")!.textContent).toContain("Give the key first"));
    await click(sourceRow("github"));
    await settle();
    expect(byId("board-source-field-error")).toBeNull();
  });

  it("a mapped status can be added, changed and removed", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(
      of([
        boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" }),
        boardColumnRow({ id: "done", title: "Done", status: "done", order: 20, origin: "core" }),
      ])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { config: unknown }) =>
      of(jira({ binding: { ...jira().binding!, config: body.config as never } }))
    );
    await mount();
    const state = TestBed.inject(DcfHarnessBoardSourcesService);
    await type(byId("board-source-status-input")!.querySelector("input")!, "Blocked");
    await click(byId("board-source-status-add"));
    await until(() => expect(all('[data-testid="board-source-status-row"]')).toHaveLength(1));
    expect(state.draft()!.statusMap).toEqual([{ from: "Blocked", columnId: "backlog", action: "none" }]);

    // The column and the action change through their selects.
    const row = byId("board-source-status-row")!;
    const [columnSelect, actionSelect] = [...row.querySelectorAll<HTMLElement>("ngx-decaf-select")];
    columnSelect.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    all('[role="option"]').find((option) => option.textContent!.trim() === "Done")!.click();
    await settle();
    expect(state.draft()!.statusMap[0].columnId).toBe("done");
    actionSelect.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    all('[role="option"]').find((option) => option.textContent!.trim() === "Start")!.click();
    await settle();
    expect(state.draft()!.statusMap[0].action).toBe("run");

    // The row menu removes the line.
    await click(byId("board-source-status-more"));
    await until(() => expect(byId("board-source-status-menu-remove")).not.toBeNull());
    await click(byId("board-source-status-menu-remove"));
    await until(() => expect(all('[data-testid="board-source-status-row"]')).toHaveLength(0));
    expect(state.draft()!.statusMap).toEqual([]);

    // Save sends the empty mapping.
    await click(byId("board-source-status-add"));
    await until(() => expect(all('[data-testid="board-source-status-row"]')).toHaveLength(0));
    await type(byId("board-source-status-input")!.querySelector("input")!, "In Progress");
    await click(byId("board-source-status-add"));
    await until(() => expect(all('[data-testid="board-source-status-row"]')).toHaveLength(1));
    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    expect(api.saveBoardSource.mock.calls[0][1].config.statusMap).toEqual([
      { from: "In Progress", columnId: "backlog", action: "none" },
    ]);
  });

  it("the log asks its next page", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.boardSourceLog
      .mockReturnValueOnce(
        of({
          rows: [boardSourceLogRow({ id: "r1", outcome: "created", text: "SAA-1 imported" })],
          total: 2,
        })
      )
      .mockReturnValueOnce(
        of({
          rows: [boardSourceLogRow({ id: "r2", outcome: "skipped", text: "SAA-2 left out" })],
          total: 2,
        })
      );
    await mount();
    await until(() => expect(all('[data-testid="board-source-log-row"]').length).toBeGreaterThan(0));
    expect(api.boardSourceLog).toHaveBeenCalledWith("jira", { projectId: undefined, page: 1, limit: 60 });
    const state = TestBed.inject(DcfHarnessBoardSourcesService);
    await state.moreLog();
    await settle();
    await until(() => expect(api.boardSourceLog).toHaveBeenCalledTimes(2));
    expect(api.boardSourceLog).toHaveBeenLastCalledWith("jira", { projectId: undefined, page: 2, limit: 60 });
    expect(state.logRows().map((row) => row.id)).toEqual(["r1", "r2"]);
    expect(state.logRows()[1].outcome).toBe("skipped");
  });

  it("the log reads the next page again after a failed one", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.boardSourceLog
      .mockReturnValueOnce(
        of({
          rows: [boardSourceLogRow({ id: "r1", outcome: "created", text: "SAA-1 imported" })],
          total: 2,
        })
      )
      .mockReturnValueOnce(throwError(() => ({ status: 500, message: "log unavailable" })))
      .mockReturnValueOnce(
        of({
          rows: [boardSourceLogRow({ id: "r2", outcome: "updated", text: "SAA-2 changed" })],
          total: 2,
        })
      );
    await mount();
    await until(() => expect(byId("settings-rows-retry")).not.toBeNull());
    const state = TestBed.inject(DcfHarnessBoardSourcesService);
    expect(state.logMoreError()).toContain("log unavailable");
    expect(api.boardSourceLog).toHaveBeenCalledTimes(2);
    await click(byId("settings-rows-retry"));
    await until(() => expect(api.boardSourceLog).toHaveBeenCalledTimes(3));
    expect(api.boardSourceLog).toHaveBeenLastCalledWith("jira", { projectId: undefined, page: 2, limit: 60 });
    expect(state.logRows().map((row) => row.id)).toEqual(["r1", "r2"]);
    expect(state.logMoreError()).toBeNull();
  });

  it("a quiet read keeps what was typed in another tab", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira(), github()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();
    const state = TestBed.inject(DcfHarnessBoardSourcesService);
    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "https://orbit.example.com");
    await click(sourceRow("github"));
    await until(() => expect(byId("board-source-panel")!.getAttribute("data-source")).toBe("github"));
    await state.load(true);
    await settle();
    expect(state.drafts()["jira"]!.connection.baseUrl).toBe("https://orbit.example.com");
  });

  it("direction options follow the language of the window", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("pt", {
      harness: {
        board: {
          sources: {
            both: "Ler e escrever",
            pull: "Só ler",
            push: "Só escrever",
          },
        },
      },
    });
    translate.use("pt");
    await settle();
    await settle();
    const direction = byId("board-source-rules-form")!.querySelector<HTMLElement>("ngx-decaf-select [role=combobox]");
    expect(direction).toBeTruthy();
    direction!.click();
    await settle();
    const labels = all('[role="option"]').map((option) => option.textContent!.trim());
    expect(labels).toEqual(expect.arrayContaining(["Ler e escrever", "Só ler", "Só escrever"]));
  });

  it("offers the writing only with a direction that writes", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    const base = jira();
    sources = [
      jira({
        binding: {
          ...base.binding!,
          config: boardSourceConfig({
            ...base.binding!.config,
            direction: "pull",
            writeStatus: true,
            writeEvidence: true,
            statusBack: [],
          }),
        },
      }),
    ];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(
      of([boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" })])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();
    const rules = byId("board-source-rules-form")!;
    const writeStatus = rules.querySelector<HTMLInputElement>('input[name="writeStatus"]')!;
    const writeEvidence = rules.querySelector<HTMLInputElement>('input[name="writeEvidence"]')!;
    expect(writeStatus).toBeTruthy();
    expect(writeEvidence).toBeTruthy();
    expect(writeStatus.disabled).toBe(true);
    expect(writeEvidence.disabled).toBe(true);
    expect(byId("board-source-write-off")!.textContent).toContain("Choose a direction that writes.");

    rules.querySelector<HTMLElement>("ngx-decaf-select [role=combobox]")!.click();
    await settle();
    all('[role="option"]').find((option) => option.textContent!.trim() === "Read and write")!.click();
    await settle();
    await settle();
    expect(writeStatus.disabled).toBe(false);
    expect(writeEvidence.disabled).toBe(false);
    expect(byId("board-source-write-off")).toBeNull();
  });

  it("sends the names of the columns", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    const base = jira();
    sources = [
      jira({
        binding: {
          ...base.binding!,
          config: boardSourceConfig({
            ...base.binding!.config,
            direction: "both",
            writeStatus: true,
            writeEvidence: false,
            statusBack: [{ columnId: "done", to: "Done" }],
          }),
        },
      }),
    ];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(
      of([
        boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" }),
        boardColumnRow({ id: "done", title: "Done", status: "done", order: 20, origin: "core" }),
        boardColumnRow({
          id: "plugin:review",
          title: "Review",
          status: "in_review",
          order: 30,
          origin: "plugin",
          pluginId: "acme",
        }),
        boardColumnRow({ id: "hidden", title: "Hidden", status: "blocked", order: 40, origin: "core", hidden: true }),
      ])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { config: unknown }) =>
      of(jira({ binding: { ...jira().binding!, config: body.config as never } }))
    );
    await mount();
    await until(() => expect(all('[data-testid="board-source-status-back-row"]').length).toBe(3));
    const rows = all('[data-testid="board-source-status-back-row"]');
    expect(rows.map((row) => row.getAttribute("data-column"))).toEqual(["backlog", "done", "plugin:review"]);
    expect(rows.map((row) => row.textContent!.trim())).toEqual(["Intake", "Done", "Review"]);
    expect(byId("board-source-status-back-help")!.textContent).toContain("An empty one writes nothing.");
    const inputs = rows.map((row) => row.querySelector<HTMLInputElement>('[data-testid="board-source-status-back"] input')!);
    expect(inputs.map((input) => input.name)).toEqual([
      "statusBack-backlog",
      "statusBack-done",
      "statusBack-plugin:review",
    ]);
    expect(inputs[1].value).toBe("Done");
    expect(inputs[0].placeholder).toBe("Name in the source for each column");

    await type(inputs[0], " To Do ");
    await type(inputs[1], "");
    await type(inputs[2], "In Review");
    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    const config = api.saveBoardSource.mock.calls[0][1].config;
    expect(config.writeStatus).toBe(true);
    expect([...config.statusBack].sort((left: { columnId: string }, right: { columnId: string }) =>
      left.columnId.localeCompare(right.columnId)
    )).toEqual([
      { columnId: "backlog", to: "To Do" },
      { columnId: "plugin:review", to: "In Review" },
    ]);
  });

  it("keeps the saved fields of another registered source on save", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    const custom = boardSourceSettingsView({
      sourceId: "custom",
      title: "Custom",
      group: "other",
      on: true,
      binding: {
        id: "b-custom",
        enabled: true,
        keySaved: true,
        config: boardSourceConfig({ baseUrl: "https://custom.example", jql: "saved filter" }),
      },
      statuses: [],
    });
    sources = [custom];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { config: unknown }) =>
      of({ ...custom, binding: { ...custom.binding!, config: body.config as never } })
    );
    await mount();
    const base = byId("board-source-connection")!.querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
    await type(base, "https://linear-2.example");
    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    const config = api.saveBoardSource.mock.calls[0][1].config;
    expect(config.baseUrl).toBe("https://linear-2.example");
    expect(config.jql).toBe("saved filter");
  });

  it("removing asks first", async () => {
    confirm = vi.fn(async () => false);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    sources = [jira()];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    await mount();
    await click(byId("board-source-forget"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][2]).toMatchObject({
      titleKey: "harness.board.sources.forget",
      messageKey: "harness.board.sources.forgetQuestion",
      params: { name: "Jira" },
    });
    expect(api.forgetBoardSource).not.toHaveBeenCalled();

    confirm.mockResolvedValue(true);
    await click(byId("board-source-forget"));
    await until(() => expect(api.forgetBoardSource).toHaveBeenCalledWith("jira", undefined));
  });


  it("offers the states of GitHub for each column", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    const base = github();
    sources = [
      github({
        binding: {
          ...base.binding!,
          config: boardSourceConfig({
            ...base.binding!.config,
            direction: "both",
            writeStatus: true,
            writeEvidence: false,
            statusBack: [{ columnId: "done", to: "closed" }],
          }),
        },
      }),
    ];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(
      of([
        boardColumnRow({ id: "backlog", title: "Backlog", status: "backlog", order: 10, origin: "core" }),
        boardColumnRow({ id: "done", title: "Done", status: "done", order: 20, origin: "core" }),
      ])
    );
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { config: unknown }) =>
      of(github({ binding: { ...base.binding!, config: body.config as never } }))
    );
    await mount();
    await until(() => expect(all('[data-testid="board-source-status-back-row"]').length).toBe(2));
    const rows = all('[data-testid="board-source-status-back-row"]');
    expect(rows.map((row) => row.querySelector("ngx-decaf-select"))).toHaveLength(2);
    expect(rows[0].querySelector<HTMLInputElement>('input[type="text"]')).toBeNull();

    rows[0].querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    const labels = all('[role="option"]').map((option) => option.textContent!.trim());
    expect(labels).toEqual(["Do nothing", "Open", "Closed", "Not planned"]);
    all('[role="option"]').find((option) => option.textContent!.trim() === "Not planned")!.click();
    await settle();

    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    const config = api.saveBoardSource.mock.calls[0][1].config;
    expect(config.writeStatus).toBe(true);
    expect(
      [...config.statusBack].sort((left: { columnId: string }, right: { columnId: string }) =>
        left.columnId.localeCompare(right.columnId)
      )
    ).toEqual([
      { columnId: "backlog", to: "not planned" },
      { columnId: "done", to: "closed" },
    ]);
  });

  it("the change needs the comment to be on", async () => {
    confirm = vi.fn(async () => true);
    notices = { setPluginEnabled: vi.fn(async () => undefined) };
    api = createFakeHarnessApi();
    const base = github();
    sources = [
      github({
        binding: {
          ...base.binding!,
          config: boardSourceConfig({
            ...base.binding!.config,
            direction: "both",
            writeEvidence: false,
            writeChange: false,
          }),
        },
      }),
    ];
    api.projects.mockReturnValue(of([]));
    api.boardColumns.mockReturnValue(of([]));
    api.boardSourceLog.mockReturnValue(of({ rows: [], total: 0 }));
    api.boardSourceSettings.mockImplementation(() => of(sources.map((row) => ({ ...row }))));
    api.saveBoardSource.mockImplementation((_id: string, body: { config: unknown }) =>
      of(github({ binding: { ...base.binding!, config: body.config as never } }))
    );
    await mount();
    const rules = byId("board-source-rules-form")!;
    const writeEvidence = rules.querySelector<HTMLInputElement>('input[name="writeEvidence"]')!;
    const writeChange = rules.querySelector<HTMLInputElement>('input[name="writeChange"]')!;
    expect(writeEvidence).toBeTruthy();
    expect(writeChange).toBeTruthy();
    expect(writeChange.disabled).toBe(true);

    writeEvidence.checked = true;
    writeEvidence.dispatchEvent(new Event("change", { bubbles: true }));
    writeEvidence.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    const enabled = rules.querySelector<HTMLInputElement>('input[name="writeChange"]')!;
    expect(enabled.disabled).toBe(false);

    enabled.checked = true;
    enabled.dispatchEvent(new Event("change", { bubbles: true }));
    enabled.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    await click(buttonByText("Save changes"));
    await until(() => expect(api.saveBoardSource).toHaveBeenCalledTimes(1));
    const config = api.saveBoardSource.mock.calls[0][1].config;
    expect(config.writeEvidence).toBe(true);
    expect(config.writeChange).toBe(true);
  });
});
