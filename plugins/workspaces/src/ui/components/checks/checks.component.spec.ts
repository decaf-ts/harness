/**
 * @module harness-workspaces/ui/components/checks/checks.component.spec
 * @summary The Checks section: the rows of the checks, the windows of a check, the suggestion, the checks file,
 * the runs, the log, the updates and the approval question.
 */
import { signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { DcfButtonComponent, I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { Observable, Subject, of, throwError } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import {
  HarnessUiApi,
  setActivePlugins,
  type CheckRunLog,
  type CheckRunResult,
  type CheckRunView,
  type CheckRunsPage,
  type ChecksSuggestion,
  type ChecksView,
  type TaskView,
  type WorkspaceCheck,
  type WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { createHarnessApi, taskView, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { stubInView } from "@harness/testing/in-view";
import en from "../../i18n/en.json";
import { ChecksSectionHandler } from "../../handlers/checks-section.handler";

import {
  DcfHarnessWorkspacesChecksComponent,
  HARNESS_WORKSPACES_CHECKS_CONFIRM,
  workspacesChecksResultColors,
} from "./checks.component";

type Api = Record<HarnessApiMethod, Mock>;
type Confirm = Mock<(translate: TranslateService, injector: unknown, name: string) => Promise<boolean>>;

let fixture: ComponentFixture<DcfHarnessWorkspacesChecksComponent>;
let api: Api;
let updates: { observe: Mock };
let confirm: Confirm;

const STARTED = Date.parse("2026-12-29T10:00:00.000Z");

const check = (name: string, run = `npm run ${name}`, minutes = 10): WorkspaceCheck => ({ name, run, minutes });

const run = (name: string, result: CheckRunResult, extra: Partial<CheckRunView> = {}): CheckRunView => ({
  id: `run-${name}-${result}`,
  workspaceId: "a",
  place: "workspace",
  name,
  command: `npm run ${name}`,
  result,
  startedAt: STARTED,
  seconds: 4,
  ...extra,
});

const checksView = (partial: Partial<ChecksView> = {}): ChecksView => ({
  workspaceId: "a",
  ownerWorkspaceId: "a",
  source: "stored",
  setupMinutes: 30,
  checks: [],
  ...partial,
});

const workspaces = (): WorkspaceView[] => [
  workspaceView({ workspaceId: "a", title: "Alpha", path: "/work/alpha" }),
  workspaceView({ workspaceId: "b", title: "Beta", path: "/work/beta" }),
];

/** One page of runs asked by the history. */
type RunsQuery = { page: number; limit: number };

interface IMount {
  query?: Record<string, string>;
  items?: WorkspaceView[];
  activeWorkspaceId?: string;
  checks?: Record<string, ChecksView | (() => Observable<ChecksView>)>;
  last?: Record<string, readonly CheckRunView[]> | readonly CheckRunView[];
  runs?:
    | CheckRunsPage
    | Record<string, CheckRunsPage | ((query: RunsQuery) => Observable<CheckRunsPage>)>;
  tasks?: TaskView[];
  workspaceId?: string;
  /** `"default"` leaves the `place` input unset, as the right panel host does. */
  place?: "settings" | "panel" | "default";
  confirm?: Confirm;
  approvalAccess?: unknown;
  observe?: (name: string, id: string, changed: (data?: unknown) => void) => () => void;
}

async function mount(options: IMount = {}): Promise<void> {
  api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Api;
  const items = options.items ?? workspaces();
  api.workspaceBaseline.mockReturnValue(
    of({
      items,
      workspaceIds: items.map((item) => item.workspaceId),
      archivedSessionIds: [],
      pinnedSessionIds: [],
      unreadSessionIds: [],
      activeWorkspaceId: options.activeWorkspaceId ?? "a",
    })
  );
  api.workspaceChecks.mockImplementation((id: string) => {
    const entry = options.checks?.[id];
    if (typeof entry === "function") return entry();
    return of(entry ?? checksView({ workspaceId: id }));
  });
  api.lastWorkspaceChecks.mockImplementation((id: string) => {
    if (options.last && !Array.isArray(options.last)) return of((options.last as Record<string, readonly CheckRunView[]>)[id] ?? []);
    return of((options.last as readonly CheckRunView[] | undefined) ?? []);
  });
  api.workspaceCheckRuns.mockImplementation((id: string, query: RunsQuery) => {
    const entry = options.runs;
    if (!entry) return of({ rows: [], total: 0 });
    if ("rows" in entry) return of(entry);
    const one = entry[id];
    if (typeof one === "function") return one(query);
    return of(one ?? { rows: [], total: 0 });
  });
  if (options.tasks) api.tasks.mockReturnValue(of(options.tasks));
  if (options.approvalAccess !== undefined) api.approvalAccess.mockReturnValue(of(options.approvalAccess));
  updates = {
    observe: vi.fn(options.observe ?? (() => () => undefined)),
  };
  confirm = (options.confirm ?? vi.fn(async () => true)) as Confirm;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessWorkspacesChecksComponent],
    providers: [
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_UPDATES, useValue: updates },
      { provide: HARNESS_WORKSPACES_CHECKS_CONFIRM, useValue: confirm },
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessWorkspacesChecksComponent);
  if (options.workspaceId !== undefined) fixture.componentRef.setInput("workspaceId", options.workspaceId);
  // The section of the settings is the place the layout gives; the panel is its own tests.
  // `"default"` skips the input so the panel's default-`place` path is exercised.
  if (options.place !== "default") fixture.componentRef.setInput("place", options.place ?? "settings");
  fixture.detectChanges();
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  setActivePlugins(null);
  ChecksSectionHandler.list.set(undefined);
  ChecksSectionHandler.suggestButton.set(undefined);
  ChecksSectionHandler.addButton.set(undefined);
});

const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
const byId = (id: string): HTMLElement | null => root().querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (selector: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(selector)];
const rows = (): HTMLElement[] => all('[data-testid="checks-row"]');
const rowOf = (name: string): HTMLElement | null =>
  root().querySelector<HTMLElement>(`[data-testid="checks-row"][data-name="${name}"]`);
const text = (element: Element | null): string => (element?.textContent ?? "").replace(/\s+/g, " ").trim();
const until = (condition: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    condition();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 4; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const click = (element: HTMLElement | null): void => {
  expect(element).not.toBeNull();
  (element!.querySelector<HTMLButtonElement>("button") ?? (element as HTMLButtonElement)).click();
  fixture.detectChanges();
};
const type = (testId: string, value: string): void => {
  const input = byId(testId)!.querySelector<HTMLInputElement>("input")!;
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  fixture.detectChanges();
};
const openMenu = async (name: string): Promise<void> => {
  click(byId(`checks-menu-button-${name}`));
  await until(() => expect(document.querySelector(`[data-testid="checks-menu-${name}-run"], [data-testid="checks-menu-${name}-log"], [data-testid="checks-menu-${name}-edit"]`)).not.toBeNull());
};
const menuItem = (name: string, item: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="checks-menu-${name}-${item}"]`);
const choose = async (name: string, item: string): Promise<void> => {
  await openMenu(name);
  click(menuItem(name, item));
  await settle();
};
const hasClass = (element: Element, token: string): boolean => {
  if (element.classList.contains(token)) return true;
  return [...element.querySelectorAll("*")].some((child) => child.classList.contains(token));
};
const errorOf = (status: number, message: string): { status: number; error: string } => ({ status, error: message });

describe("DcfHarnessWorkspacesChecksComponent", () => {
  it("the parts are in the order of the map", async () => {
    await mount({
      checks: { a: checksView({ checks: [check("lint")], setup: "npm ci" }) },
      last: [run("lint", "pass")],
    });
    await until(() => expect(rows()).toHaveLength(1));
    const about = byId("checks-about")!;
    const card = byId("checks-card")!;
    const setupCard = byId("checks-setup")!;
    const fileCard = byId("checks-file")!;
    const follows = (before: Node, after: Node): boolean =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(about, card)).toBe(true);
    expect(follows(card, setupCard)).toBe(true);
    expect(follows(setupCard, fileCard)).toBe(true);
    const row = rowOf("lint")!;
    const actions = byId("checks-actions")!;
    expect(follows(row, actions)).toBe(true);
    expect(text(about)).toBe(en.harness.workspaces.checks.about);
    expect(text(byId("checks-minutes"))).toBe("at most 10 min");
    expect(text(byId("checks-result"))).toBe("Passed");
    expect(text(setupCard)).toContain("Prepare the folder");
    expect(byId("checks-setup-command")!.textContent!.trim()).toBe("npm ci");
    expect(text(fileCard)).toContain(".harness/checks.json");
    expect(root().textContent).not.toContain("harness.workspaces.checks");
  });

  it.each([
    ["running", "Running", "bg-primary-50"],
    ["pass", "Passed", "bg-success-50"],
    ["fail", "Failed", "bg-error-50"],
    ["timeout", "Out of time", "bg-warning-50"],
    ["stopped", "Stopped", "bg-gray-100"],
  ] as const)("shows each check with its command, its time and its last result (%s)", async (result, label, colorClass) => {
    await mount({
      checks: { a: checksView({ checks: [check("lint", "npm run lint", 7)] }) },
      last: [run("lint", result, { seconds: 9 })],
    });
    await until(() => expect(byId("checks-result")).not.toBeNull());
    const row = rowOf("lint")!;
    expect(text(row)).toContain("lint");
    expect(text(row)).toContain("npm run lint");
    expect(text(byId("checks-minutes"))).toBe("at most 7 min");
    expect(text(byId("checks-ran"))).toContain(", 9 s");
    const badge = byId("checks-result")!;
    expect(badge.getAttribute("role")).toBe("status");
    expect(text(badge)).toBe(label);
    expect(workspacesChecksResultColors[result]).toBeTruthy();
    expect(hasClass(badge, colorClass)).toBe(true);
    expect(root().textContent).not.toContain("harness.workspaces.checks");
  });

  it("says never ran here for a check that did not run and shows no result badge", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")] }) } });
    await until(() => expect(rows()).toHaveLength(1));
    expect(text(byId("checks-never"))).toBe("Never ran here");
    expect(byId("checks-result")).toBeNull();
  });

  it("no check leads to the suggestion, and no workspace says so", async () => {
    await mount({ checks: { a: checksView({ checks: [] }) } });
    await until(() => expect(byId("checks-empty")).not.toBeNull());
    const empty = byId("checks-empty")!;
    expect(text(empty)).toContain("No checks yet");
    expect(text(empty)).toContain("Use Suggest to start from the scripts of the project.");
    expect(empty.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    fixture.destroy();

    await mount({ items: [], checks: {} });
    await until(() => expect(byId("checks-empty")).not.toBeNull());
    const none = byId("checks-empty")!;
    expect(text(none)).toContain("No workspace yet");
    expect(text(none)).not.toContain("Use Suggest");
    expect(byId("checks-setup")).toBeNull();
    expect(byId("checks-file")).toBeNull();
  });

  it("a failure is said, and Retry reads again", async () => {
    await mount({ checks: { a: () => of(checksView({ checks: [check("lint")] })) } });
    await until(() => expect(rows()).toHaveLength(1));
    api.workspaceChecks.mockReturnValueOnce(throwError(() => new Error("offline")));
    (fixture.componentInstance as unknown as { refresh(): void }).refresh();
    await until(() => expect(byId("settings-card-error")).not.toBeNull());
    expect(byId("settings-card-error")!.textContent).toContain("offline");
    api.workspaceChecks.mockReturnValue(of(checksView({ checks: [check("lint")] })));
    click(byId("settings-card-retry"));
    await until(() => expect(byId("settings-card-error")).toBeNull());
    await until(() => expect(rows()).toHaveLength(1));
  });

  it("saves a new check, and says what is wrong beside its field and saves nothing", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")], updatedAt: 100 }) } });
    await until(() => expect(rows()).toHaveLength(1));
    const instance = fixture.componentInstance as unknown as { openAdd(): void };
    instance.openAdd();
    fixture.detectChanges();
    expect(byId("checks-edit")).not.toBeNull();
    expect(byId("checks-name-help")!.textContent).toContain("Small letters, digits and hyphens.");

    const attempt = async (name: string, command: string, time: string, errorId: string, message: string) => {
      type("checks-edit-name", name);
      type("checks-edit-command", command);
      type("checks-edit-time", time);
      click(byId("checks-edit-save"));
      await settle();
      expect(text(byId(errorId))).toContain(message);
      expect(api.saveWorkspaceChecks).not.toHaveBeenCalled();
    };
    await attempt("Bad Name", "npm test", "10", "checks-edit-name-error", "Use 1 to 40 small letters");
    await attempt("lint", "npm test", "10", "checks-edit-name-error", "There is already a check with this name.");
    await attempt("e2e", "", "10", "checks-edit-command-error", "Write a command of up to 2,000 characters.");
    await attempt("e2e", "x".repeat(2001), "10", "checks-edit-command-error", "Write a command of up to 2,000 characters.");
    await attempt("e2e", "npm run e2e", "0", "checks-edit-time-error", "From 1 to 60 minutes.");
    await attempt("e2e", "npm run e2e", "61", "checks-edit-time-error", "From 1 to 60 minutes.");
    await attempt("e2e", "npm run e2e", "1.5", "checks-edit-time-error", "From 1 to 60 minutes.");

    const saved = checksView({ checks: [check("lint"), check("e2e", "npm run e2e", 5)], updatedAt: 101 });
    api.saveWorkspaceChecks.mockReturnValue(of(saved));
    type("checks-edit-name", "e2e");
    type("checks-edit-command", "npm run e2e");
    type("checks-edit-time", "5");
    click(byId("checks-edit-save"));
    await until(() => expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.saveWorkspaceChecks).toHaveBeenCalledWith(
      "a",
      { setupMinutes: 30, checks: [check("lint"), check("e2e", "npm run e2e", 5)], updatedAt: 100 },
      undefined
    );
    await until(() => expect(byId("checks-edit")).toBeNull());
    await until(() => expect(rows()).toHaveLength(2));
  });

  it("edits the setup with its own limits and allows an empty command", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")], setup: "npm ci", setupMinutes: 30 }) } });
    await until(() => expect(rows()).toHaveLength(1));
    click(byId("checks-setup-edit"));
    await until(() => expect(byId("checks-edit")).not.toBeNull());
    expect(text(byId("checks-edit")!.querySelector("h2"))).toContain("Prepare the folder");
    expect(byId("checks-edit-name")).toBeNull();
    type("checks-edit-command", "");
    type("checks-edit-time", "121");
    click(byId("checks-edit-save"));
    await settle();
    expect(text(byId("checks-edit-time-error"))).toContain("From 1 to 120 minutes.");
    expect(api.saveWorkspaceChecks).not.toHaveBeenCalled();

    api.saveWorkspaceChecks.mockReturnValue(of(checksView({ checks: [check("lint")], setupMinutes: 45 })));
    type("checks-edit-command", "");
    type("checks-edit-time", "45");
    click(byId("checks-edit-save"));
    await until(() => expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.saveWorkspaceChecks.mock.calls[0][1]).toEqual({
      setupMinutes: 45,
      checks: [check("lint")],
    });
  });

  it("says what a 400 of the server names beside its field", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")] }) } });
    await until(() => expect(rows()).toHaveLength(1));
    const instance = fixture.componentInstance as unknown as { openAdd(): void };
    instance.openAdd();
    fixture.detectChanges();
    type("checks-edit-name", "e2e");
    type("checks-edit-command", "npm run e2e");
    api.saveWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(400, "checks[1].run must be between 1 and 2000 characters")));
    click(byId("checks-edit-save"));
    await until(() => expect(byId("checks-edit-command-error")).not.toBeNull());
    expect(text(byId("checks-edit-command-error"))).toContain("checks[1].run");
    api.saveWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(400, "The checks have an unknown field \"x\"")));
    click(byId("checks-edit-save"));
    await until(() => expect(byId("checks-edit-error")).not.toBeNull());
    expect(text(byId("checks-edit-error"))).toContain("unknown field");
  });

  it("says a server 400 about setupMinutes beside the time field", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")], setup: "npm ci" }) } });
    await until(() => expect(rows()).toHaveLength(1));
    click(byId("checks-setup-edit"));
    await until(() => expect(byId("checks-edit")).not.toBeNull());
    type("checks-edit-time", "45");
    api.saveWorkspaceChecks.mockReturnValueOnce(
      throwError(() => errorOf(400, "setupMinutes must be an integer from 1 to 120"))
    );
    click(byId("checks-edit-save"));
    await until(() => expect(byId("checks-edit-time-error")).not.toBeNull());
    expect(text(byId("checks-edit-time-error"))).toContain("setupMinutes must be an integer from 1 to 120");
    expect(byId("checks-edit-error")).toBeNull();
  });

  it("ten checks turn Add off", async () => {
    const ten = Array.from({ length: 10 }, (_, index) => check(`c${index}`));
    await mount({ checks: { a: checksView({ checks: ten }) } });
    await until(() => expect(rows()).toHaveLength(10));
    expect(byId("checks-full")!.textContent).toContain("There are 10 checks, the most allowed.");
    const add = { disabled: signal(false) } as unknown as DcfButtonComponent;
    const suggest = { disabled: signal(false) } as unknown as DcfButtonComponent;
    ChecksSectionHandler.addButton.set(add);
    ChecksSectionHandler.suggestButton.set(suggest);
    fixture.detectChanges();
    await until(() => expect(add.disabled()).toBe(true));
    expect(suggest.disabled()).toBe(false);
    (fixture.componentInstance as unknown as { openAdd(): void }).openAdd();
    fixture.detectChanges();
    expect(byId("checks-edit")).toBeNull();
  });

  it("removes only after the question", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint"), check("test")], updatedAt: 5 }) } });
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await until(() => expect(rows()).toHaveLength(2));
    api.saveWorkspaceChecks.mockReturnValue(of(checksView({ checks: [check("test")], updatedAt: 6 })));
    await choose("lint", "remove");
    expect(confirm).toHaveBeenCalledWith(expect.anything(), expect.anything(), "lint");
    expect(api.saveWorkspaceChecks).not.toHaveBeenCalled();
    await choose("lint", "remove");
    await until(() => expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.saveWorkspaceChecks.mock.calls[0][1]).toMatchObject({ checks: [check("test")], updatedAt: 5 });
    await until(() => expect(rows()).toHaveLength(1));
  });

  it("a suggestion is stored only when it is confirmed, and says that it replaces", async () => {
    const suggestion: ChecksSuggestion = { setup: "pnpm install --frozen-lockfile", setupMinutes: 30, checks: [check("test", "pnpm test")] };
    await mount({ checks: { a: checksView({ checks: [check("lint")], updatedAt: 10 }) } });
    await until(() => expect(rows()).toHaveLength(1));
    api.suggestWorkspaceChecks.mockReturnValue(of(suggestion));
    const instance = fixture.componentInstance as unknown as { openSuggest(): Promise<void> };
    await instance.openSuggest();
    await until(() => expect(byId("checks-suggest")).not.toBeNull());
    expect(text(byId("checks-suggest-replace"))).toContain("They replace the ones you have now.");
    expect(text(byId("checks-suggest-setup"))).toContain("pnpm install --frozen-lockfile");
    expect(text(byId("checks-suggest-check"))).toContain("pnpm test");
    click(byId("checks-suggest-cancel"));
    await until(() => expect(byId("checks-suggest")).toBeNull());
    expect(api.saveWorkspaceChecks).not.toHaveBeenCalled();

    api.saveWorkspaceChecks.mockReturnValue(of(checksView({ checks: suggestion.checks, setup: suggestion.setup, updatedAt: 11 })));
    await instance.openSuggest();
    await until(() => expect(byId("checks-suggest")).not.toBeNull());
    click(byId("checks-suggest-use"));
    await until(() => expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.saveWorkspaceChecks.mock.calls[0][1]).toEqual({
      setup: suggestion.setup,
      setupMinutes: 30,
      checks: suggestion.checks,
      updatedAt: 10,
    });
    await until(() => expect(byId("checks-suggest")).toBeNull());
  });

  it("a suggestion with nothing found says so and offers only Cancel", async () => {
    await mount({ checks: { a: checksView({ checks: [] }) } });
    await until(() => expect(byId("checks-empty")).not.toBeNull());
    api.suggestWorkspaceChecks.mockReturnValue(of({ setupMinutes: 30, checks: [] }));
    await (fixture.componentInstance as unknown as { openSuggest(): Promise<void> }).openSuggest();
    await until(() => expect(byId("checks-suggest")).not.toBeNull());
    expect(text(byId("checks-suggest-empty"))).toContain("Nothing was found");
    expect(byId("checks-suggest-use")).toBeNull();
    expect(byId("checks-suggest-cancel")).not.toBeNull();
  });

  it("with the file, the checks are only read", async () => {
    const lint = check("lint");
    await mount({
      checks: {
        a: checksView({
          source: "file",
          setup: "npm ci",
          checks: [lint],
          file: { hash: "h1", approved: true, setup: "npm ci", checks: [lint] },
        }),
      },
      last: [run("lint", "pass")],
    });
    await until(() => expect(rows()).toHaveLength(1));
    expect(text(byId("checks-from-file"))).toBe(en.harness.workspaces.checks.fromFile);
    expect(byId("checks-setup-edit")).toBeNull();
    await openMenu("lint");
    expect(menuItem("lint", "run")).not.toBeNull();
    expect(menuItem("lint", "log")).not.toBeNull();
    expect(menuItem("lint", "edit")).toBeNull();
    expect(menuItem("lint", "remove")).toBeNull();
    const instance = fixture.componentInstance as unknown as { openAdd(): void };
    instance.openAdd();
    fixture.detectChanges();
    expect(byId("checks-edit")).toBeNull();
    expect(api.saveWorkspaceChecks).not.toHaveBeenCalled();
  });

  it("a file that waits shows its commands and is approved with its hash", async () => {
    await mount({
      checks: {
        a: checksView({
          source: "file",
          checks: [],
          file: {
            hash: "h-pending",
            approved: false,
            setup: "npm ci",
            checks: [check("types", "npx tsc --noEmit"), check("lint", "npm run lint")],
          },
        }),
      },
    });
    await until(() => expect(byId("checks-file-approve")).not.toBeNull());
    expect(text(byId("checks-file"))).toContain("It waits for your approval.");
    const lines = all('[data-testid="checks-file-commands"] code').map((code) => code.textContent!.trim());
    expect(lines).toEqual(["npm ci", "npx tsc --noEmit", "npm run lint"]);
    api.approveWorkspaceChecks.mockReturnValue(
      of(
        checksView({
          source: "file",
          setup: "npm ci",
          checks: [check("types", "npx tsc --noEmit"), check("lint", "npm run lint")],
          file: { hash: "h-pending", approved: true, setup: "npm ci", checks: [check("types", "npx tsc --noEmit"), check("lint", "npm run lint")] },
        })
      )
    );
    click(byId("checks-file-approve"));
    await until(() => expect(api.approveWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.approveWorkspaceChecks).toHaveBeenCalledWith("a", "h-pending", undefined);
    await until(() => expect(byId("checks-from-file")).not.toBeNull());
  });

  it("a file that changed is shown again and not approved", async () => {
    const pending = (hash: string, checks: WorkspaceCheck[]) =>
      checksView({
        source: "file",
        checks: [],
        file: { hash, approved: false, setup: "npm ci", checks },
      });
    await mount({
      checks: {
        a: () => of(pending("old-hash", [check("types", "old tsc")])),
      },
    });
    await until(() => expect(byId("checks-file-approve")).not.toBeNull());
    api.approveWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(409, "The file of the checks changed. Look at it again.")));
    api.workspaceChecks.mockImplementation(() => of(pending("new-hash", [check("types", "new tsc")])));
    click(byId("checks-file-approve"));
    await until(() => expect(api.workspaceChecks.mock.calls.length).toBeGreaterThan(1));
    await until(() => expect(text(byId("checks-action-error"))).toContain("The file changed. Look at it again and approve."));
    expect(text(byId("checks-file"))).toContain("new tsc");
    expect(api.approveWorkspaceChecks).toHaveBeenCalledTimes(1);
    expect(api.approveWorkspaceChecks).toHaveBeenCalledWith("a", "old-hash", undefined);
    expect(byId("checks-file-approve")).not.toBeNull();
  });

  it("writes the file, and is off while nothing is stored", async () => {
    await mount({ checks: { a: checksView({ source: "none", checks: [] }) } });
    await until(() => expect(byId("checks-empty")).not.toBeNull());
    expect(byId("checks-file-write")).not.toBeNull();
    expect((byId("checks-file-write")!.querySelector("button") as HTMLButtonElement).disabled).toBe(true);
    fixture.destroy();

    await mount({ checks: { a: checksView({ source: "stored", checks: [check("lint")] }) } });
    await until(() => expect((byId("checks-file-write")?.querySelector("button") as HTMLButtonElement)?.disabled).toBe(false));
    api.writeWorkspaceChecks.mockReturnValue(
      of(
        checksView({
          source: "file",
          setup: "npm ci",
          checks: [check("lint")],
          file: { hash: "written", approved: true, setup: "npm ci", checks: [check("lint")] },
        })
      )
    );
    click(byId("checks-file-write"));
    await until(() => expect(api.writeWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.writeWorkspaceChecks).toHaveBeenCalledWith("a", undefined);
    await until(() => expect(byId("checks-from-file")).not.toBeNull());
  });

  it("runs one, runs all, and shows Stop while they run", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint"), check("test")] }) } });
    await until(() => expect(rows()).toHaveLength(2));
    api.runWorkspaceChecks.mockReturnValue(of({ names: ["lint"] }));
    await choose("lint", "run");
    await until(() => expect(api.runWorkspaceChecks).toHaveBeenCalledTimes(1));
    expect(api.runWorkspaceChecks.mock.calls[0]).toEqual(["a", ["lint"], undefined]);

    api.workspaceChecks.mockReturnValue(
      of(
        checksView({
          checks: [check("lint"), check("test")],
          running: { names: ["lint", "test"], current: "lint" },
        })
      )
    );
    api.lastWorkspaceChecks.mockReturnValue(of([run("lint", "running", { seconds: undefined })]));
    api.runWorkspaceChecks.mockReturnValue(of({ names: ["lint", "test"] }));
    click(byId("checks-run-all"));
    await until(() => expect(api.runWorkspaceChecks).toHaveBeenCalledTimes(2));
    expect(api.runWorkspaceChecks.mock.calls[1]).toEqual(["a", undefined, undefined]);
    await until(() => expect(byId("checks-stop")).not.toBeNull());
    expect(byId("checks-run-all")).toBeNull();
    await openMenu("lint");
    expect(menuItem("lint", "run")).toBeNull();

    api.stopWorkspaceChecks.mockReturnValue(of({ stopped: 1 }));
    api.workspaceChecks.mockReturnValue(of(checksView({ checks: [check("lint"), check("test")] })));
    click(byId("checks-stop"));
    await until(() => expect(api.stopWorkspaceChecks).toHaveBeenCalledWith("a", undefined));
    await until(() => expect(byId("checks-run-all")).not.toBeNull());
  });

  it("a check that ends is shown with no action of the person", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")] }) }, last: [] });
    await until(() => expect(rows()).toHaveLength(1));
    const observe = updates.observe.mock.calls[0];
    expect(observe[0]).toBe("WorkspaceChecks");
    expect(observe[1]).toBe("a");
    expect(typeof observe[2]).toBe("function");
    expect(byId("checks-result")).toBeNull();
    api.lastWorkspaceChecks.mockReturnValue(of([run("lint", "pass", { seconds: 3 })]));
    api.workspaceChecks.mockReturnValue(of(checksView({ checks: [check("lint")] })));
    (observe[2] as () => void)();
    await until(() => expect(text(byId("checks-result"))).toBe("Passed"));
    expect(text(byId("checks-ran"))).toContain(", 3 s");
  });

  it("the log is whole, says that it was cut, and says when it is empty", async () => {
    const last = run("lint", "fail", { id: "run-1", command: "npm run lint" });
    await mount({ checks: { a: checksView({ checks: [check("lint")] }) }, last: [last] });
    await until(() => expect(rows()).toHaveLength(1));
    api.workspaceCheckLog.mockReturnValueOnce(of({ log: "line one\nline two\n", cut: false }));
    await choose("lint", "log");
    await until(() => expect(byId("checks-log")).not.toBeNull());
    expect(byId("checks-log")!.textContent).toBe("line one\nline two\n");
    expect(text(byId("dialog-header"))).toContain("Log of lint");
    expect(text(byId("dialog-header"))).toContain("npm run lint");
    click(byId("checks-log-close"));
    await until(() => expect(byId("checks-log")).toBeNull());

    api.workspaceCheckLog.mockReturnValueOnce(of({ log: "tail only", cut: true }));
    await choose("lint", "log");
    await until(() => expect(byId("checks-log")).not.toBeNull());
    expect(byId("checks-log")!.textContent).toBe("tail only");
    expect(text(byId("dialog-header"))).toContain("The beginning was cut: only the last part is kept.");
    click(byId("checks-log-close"));
    await until(() => expect(byId("checks-log")).toBeNull());

    api.workspaceCheckLog.mockReturnValueOnce(of({ log: "", cut: false }));
    await choose("lint", "log");
    await until(() => expect(byId("checks-log")).not.toBeNull());
    expect(byId("checks-log")!.textContent).toBe("It printed nothing.");
  });

  it("a window keeps what was typed when the checks change", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")] }) } });
    await until(() => expect(rows()).toHaveLength(1));
    const instance = fixture.componentInstance as unknown as { openAdd(): void };
    instance.openAdd();
    fixture.detectChanges();
    type("checks-edit-name", "e2e");
    const observe = updates.observe.mock.calls[0];
    api.workspaceChecks.mockReturnValue(of(checksView({ checks: [check("lint"), check("other", "npm run other")], updatedAt: 50 })));
    (observe[2] as () => void)();
    await until(() => expect(rows()).toHaveLength(2));
    expect(byId("checks-edit")).not.toBeNull();
    expect(byId("checks-edit-name")!.querySelector<HTMLInputElement>("input")!.value).toBe("e2e");
  });

  it("a saving over a list that changed is refused, and saved again over the new one", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint", "npm run lint")], updatedAt: 100 }) } });
    await until(() => expect(rows()).toHaveLength(1));
    await choose("lint", "edit");
    await until(() => expect(byId("checks-edit")).not.toBeNull());
    type("checks-edit-command", "npm run lint -- --fix");
    api.saveWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(409, "The checks changed meanwhile")));
    api.workspaceChecks.mockReturnValue(of(checksView({ checks: [check("lint", "npm run lint"), check("test", "npm test")], updatedAt: 200 })));
    click(byId("checks-edit-save"));
    await until(() => expect(byId("checks-edit-conflict")).not.toBeNull());
    expect(text(byId("checks-edit-conflict"))).toBe("The checks changed in another place. Look at them and save again.");
    expect(byId("checks-edit")).not.toBeNull();
    expect(byId("checks-edit-command")!.querySelector<HTMLInputElement>("input")!.value).toBe("npm run lint -- --fix");
    expect(api.saveWorkspaceChecks.mock.calls[0][1]).toMatchObject({ updatedAt: 100 });

    api.saveWorkspaceChecks.mockReturnValueOnce(
      of(checksView({ checks: [check("lint", "npm run lint -- --fix"), check("test", "npm test")], updatedAt: 201 }))
    );
    click(byId("checks-edit-save"));
    await until(() => expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(2));
    expect(api.saveWorkspaceChecks.mock.calls[1][1]).toEqual({
      setupMinutes: 30,
      checks: [check("lint", "npm run lint -- --fix"), check("test", "npm test")],
      updatedAt: 200,
    });
    await until(() => expect(byId("checks-edit")).toBeNull());
  });

  it("another workspace drops the late answer", async () => {
    const events: string[] = [];
    const pendingA = new Subject<ChecksView>();
    const viewB = checksView({ workspaceId: "b", ownerWorkspaceId: "b", checks: [check("beta")] });
    const observed = new Map<string, string>();
    await mount({
      checks: { a: () => pendingA.asObservable(), b: () => of(viewB) },
      observe: (name, id) => {
        events.push(`observe:${id}`);
        observed.set(id, name);
        return () => events.push(`stop:${id}`);
      },
    });
    await settle();
    expect(observed.get("a")).toBe("WorkspaceChecks");
    (fixture.componentInstance as unknown as { selectWorkspace(id: string): void }).selectWorkspace("b");
    await until(() => expect(rows()).toHaveLength(1));
    expect(events).toEqual(["observe:a", "observe:b", "stop:a"]);
    expect(text(rowOf("beta")!)).toContain("beta");
    pendingA.next(checksView({ checks: [check("alpha")] }));
    pendingA.complete();
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rowOf("beta")).not.toBeNull();
    expect(rowOf("alpha")).toBeNull();
  });

  it("a 401 asks the credential and repeats the order", async () => {
    await mount({
      checks: { a: checksView({ checks: [check("lint")] }) },
      approvalAccess: { secret: "token" },
    });
    await until(() => expect(rows()).toHaveLength(1));
    api.runWorkspaceChecks
      .mockReturnValueOnce(throwError(() => errorOf(401, "approval required")))
      .mockReturnValue(of({ names: ["lint"] }));
    click(byId("checks-run-all"));
    await until(() => expect(byId("checks-approval")).not.toBeNull());
    expect(byId("checks-action-error")).toBeNull();
    const input = byId("checks-approval-token")!.querySelector<HTMLInputElement>("input")!;
    input.value = "the-token";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    click(byId("checks-approval-submit"));
    await until(() => expect(api.runWorkspaceChecks).toHaveBeenCalledTimes(2));
    expect(api.runWorkspaceChecks.mock.calls[1]).toEqual(["a", undefined, { token: "the-token" }]);
    await until(() => expect(byId("checks-approval")).toBeNull());
  });

  it("a 401 on Stop asks the credential and repeats it with the header", async () => {
    await mount({
      checks: {
        a: checksView({
          checks: [check("lint")],
          running: { names: ["lint"], current: "lint" },
        }),
      },
      approvalAccess: { secret: "token" },
    });
    await until(() => expect(byId("checks-stop")).not.toBeNull());
    api.stopWorkspaceChecks
      .mockReturnValueOnce(throwError(() => errorOf(401, "approval required")))
      .mockReturnValue(of({ stopped: 1 }));
    click(byId("checks-stop"));
    await until(() => expect(byId("checks-approval")).not.toBeNull());
    const input = byId("checks-approval-token")!.querySelector<HTMLInputElement>("input")!;
    input.value = "the-token";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    click(byId("checks-approval-submit"));
    await until(() => expect(api.stopWorkspaceChecks).toHaveBeenCalledTimes(2));
    expect(api.stopWorkspaceChecks.mock.calls[1]).toEqual(["a", { token: "the-token" }]);
    await until(() => expect(byId("checks-approval")).toBeNull());
  });

  it("the approval question of a save in the edit window opens in a dialog above it", async () => {
    await mount({
      checks: { a: checksView({ checks: [check("lint")] }) },
      approvalAccess: { secret: "token" },
    });
    await until(() => expect(rows()).toHaveLength(1));
    const instance = fixture.componentInstance as unknown as { openAdd(): void };
    instance.openAdd();
    fixture.detectChanges();
    type("checks-edit-name", "e2e");
    type("checks-edit-command", "npm run e2e");
    type("checks-edit-time", "5");
    api.saveWorkspaceChecks
      .mockReturnValueOnce(throwError(() => errorOf(401, "approval required")))
      .mockReturnValue(of(checksView({ checks: [check("lint"), check("e2e", "npm run e2e", 5)] })));
    click(byId("checks-edit-save"));
    await until(() => expect(byId("checks-approval")).not.toBeNull());
    const question = byId("checks-approval")!;
    const approvalOverlay = question.closest("[popover]");
    const editHost = byId("checks-edit")!;
    const editOverlay = editHost.querySelector("[popover]");
    expect(editOverlay).not.toBeNull();
    expect(approvalOverlay).not.toBeNull();
    expect(approvalOverlay).not.toBe(editOverlay);
    expect(Boolean(editOverlay!.compareDocumentPosition(approvalOverlay!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    const approvalDialog = question.closest('[role="dialog"]');
    expect(approvalDialog).not.toBeNull();
    expect(approvalDialog).not.toBe(editHost.querySelector('[role="dialog"]'));
    expect(approvalDialog!.getAttribute("aria-label")).toBe(en.harness.workspaces.checks.approvalTitle);
    expect(byId("checks-edit")).not.toBeNull();
    const input = byId("checks-approval-token")!.querySelector<HTMLInputElement>("input")!;
    input.value = "the-token";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    click(byId("checks-approval-submit"));
    await until(() => expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(2));
    expect(api.saveWorkspaceChecks.mock.calls[1][1]).toMatchObject({ checks: [check("lint"), check("e2e", "npm run e2e", 5)] });
    expect(api.saveWorkspaceChecks.mock.calls[1][2]).toEqual({ token: "the-token" });
    await until(() => expect(byId("checks-approval")).toBeNull());
    await until(() => expect(byId("checks-edit")).toBeNull());
  });

  it("cancelling the approval question leaves the edit and suggestion windows usable", async () => {
    await mount({
      checks: { a: checksView({ checks: [check("lint")] }) },
      approvalAccess: { secret: "token" },
    });
    await until(() => expect(rows()).toHaveLength(1));
    const instance = fixture.componentInstance as unknown as { openAdd(): void; openSuggest(): Promise<void> };
    instance.openAdd();
    fixture.detectChanges();
    type("checks-edit-name", "e2e");
    type("checks-edit-command", "npm run e2e");
    type("checks-edit-time", "5");
    api.saveWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(401, "approval required")));
    click(byId("checks-edit-save"));
    await until(() => expect(byId("checks-approval")).not.toBeNull());
    click(byId("checks-approval-cancel"));
    await until(() => expect(byId("checks-approval")).toBeNull());
    expect(byId("checks-edit")).not.toBeNull();
    expect((byId("checks-edit-save")!.querySelector("button") as HTMLButtonElement).disabled).toBe(false);
    expect((byId("checks-edit-cancel")!.querySelector("button") as HTMLButtonElement).disabled).toBe(false);
    click(byId("checks-edit-cancel"));
    await until(() => expect(byId("checks-edit")).toBeNull());
    expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(1);

    api.suggestWorkspaceChecks.mockReturnValue(of({ setupMinutes: 30, checks: [check("test")] }));
    await instance.openSuggest();
    fixture.detectChanges();
    await until(() => expect(byId("checks-suggest")).not.toBeNull());
    api.saveWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(401, "approval required")));
    click(byId("checks-suggest-use"));
    await until(() => expect(byId("checks-approval")).not.toBeNull());
    click(byId("checks-approval-cancel"));
    await until(() => expect(byId("checks-approval")).toBeNull());
    expect(byId("checks-suggest")).not.toBeNull();
    expect((byId("checks-suggest-use")!.querySelector("button") as HTMLButtonElement).disabled).toBe(false);
    click(byId("checks-suggest-cancel"));
    await until(() => expect(byId("checks-suggest")).toBeNull());
    expect(api.saveWorkspaceChecks).toHaveBeenCalledTimes(2);
  });

  it("a refusal is said with its reason, and goes away at the next order", async () => {
    await mount({ checks: { a: checksView({ checks: [check("lint")] }) } });
    await until(() => expect(rows()).toHaveLength(1));
    api.runWorkspaceChecks.mockReturnValueOnce(throwError(() => errorOf(409, "The checks of this workspace are running")));
    click(byId("checks-run-all"));
    await until(() => expect(byId("checks-action-error")).not.toBeNull());
    expect(text(byId("checks-action-error"))).toContain("It was not done: The checks of this workspace are running");
    api.runWorkspaceChecks.mockReturnValueOnce(of({ names: ["lint"] }));
    click(byId("checks-run-all"));
    await until(() => expect(byId("checks-action-error")).toBeNull());
  });

  it("opens the workspace of the address", async () => {
    const viewB = checksView({ workspaceId: "b", ownerWorkspaceId: "b", checks: [check("beta")] });
    await mount({ query: { workspace: "b" }, checks: { a: checksView({ checks: [check("alpha")] }), b: viewB } });
    await until(() => expect(rows()).toHaveLength(1));
    expect(text(rowOf("beta")!)).toContain("beta");
    expect(api.workspaceChecks.mock.calls.every(([id]) => id === "b")).toBe(true);
  });

  it("opens the active workspace when the address names none, over the first one", async () => {
    await mount({
      activeWorkspaceId: "b",
      checks: {
        a: checksView({ checks: [check("alpha")] }),
        b: checksView({ workspaceId: "b", ownerWorkspaceId: "b", checks: [check("beta")] }),
      },
    });
    await until(() => expect(rows()).toHaveLength(1));
    expect(rowOf("beta")).not.toBeNull();
    expect(rowOf("alpha")).toBeNull();
    expect(api.workspaceChecks.mock.calls.every(([id]) => id === "b")).toBe(true);
  });

  it("reads the workspace of the input over the address and the active one", async () => {
    await mount({
      query: { workspace: "b" },
      activeWorkspaceId: "a",
      workspaceId: "a",
      checks: { a: checksView({ checks: [check("alpha")] }), b: checksView({ workspaceId: "b", checks: [check("beta")] }) },
    });
    await until(() => expect(rows()).toHaveLength(1));
    expect(rowOf("alpha")).not.toBeNull();
    expect(api.workspaceChecks.mock.calls.every(([id]) => id === "a")).toBe(true);
  });

  describe("the right panel tab", () => {
    const pageOf = (from: number, count: number, total = 70): CheckRunsPage => ({
      rows: Array.from({ length: count }, (_, at) => run(`c${from + at}`, "pass", { id: `r${from + at}` })),
      total,
    });
    const historyRows = (): HTMLElement[] => all('[data-testid="checks-history-row"]');
    const follows = (before: Node, after: Node): boolean =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

    it("in the panel it draws the results and the runs, and nothing of the page", async () => {
      await mount({
        place: "default",
        workspaceId: "a",
        checks: { a: checksView({ checks: [check("lint")] }) },
        last: [run("lint", "pass")],
        runs: { rows: [run("lint", "pass", { id: "h1" })], total: 1 },
      });
      await until(() => expect(historyRows()).toHaveLength(1));
      expect(rows()).toHaveLength(1);
      expect(text(byId("checks-result"))).toBe("Passed");
      expect(text(byId("checks-history"))).toContain("Runs of before");
      expect(text(byId("checks-history-row"))).toContain("lint");
      expect(text(byId("checks-history-ran"))).toContain(", 4 s");
      expect(text(byId("checks-history-owner"))).toBe("Run by you");
      expect(text(byId("checks-history-result"))).toBe("Passed");
      expect(byId("checks-about")).toBeNull();
      expect(byId("checks-setup")).toBeNull();
      expect(byId("checks-file")).toBeNull();
      expect(byId("checks-from-main")).toBeNull();
      expect(byId("checks-full")).toBeNull();
      expect(byId("checks-edit-link")).not.toBeNull();
      expect(byId("checks-run-all")).not.toBeNull();
      expect(api.workspaceBaseline).not.toHaveBeenCalled();
      await openMenu("lint");
      expect(menuItem("lint", "run")).not.toBeNull();
      expect(menuItem("lint", "log")).not.toBeNull();
      expect(menuItem("lint", "edit")).toBeNull();
      expect(menuItem("lint", "remove")).toBeNull();
    });

    it("the parts of the panel are in the order of the map", async () => {
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: {
          a: checksView({
            source: "file",
            checks: [],
            file: { hash: "h", approved: false, setup: "npm ci", checks: [check("lint")] },
          }),
        },
        runs: { rows: [run("lint", "pass", { id: "h1" })], total: 1 },
      });
      await until(() => expect(historyRows()).toHaveLength(1));
      const card = byId("checks-card")!;
      const blocked = byId("checks-blocked")!;
      const link = byId("checks-edit-link")!;
      const history = byId("checks-history")!;
      expect(follows(card, blocked)).toBe(true);
      expect(follows(blocked, link)).toBe(true);
      expect(follows(link, history)).toBe(true);
      expect(blocked.getAttribute("role")).toBe("status");
      expect(text(blocked)).toBe("It waits for your approval. Nothing of it runs before that.");
    });

    it("10 runs first, then Show more, then the next pages, and a page that fails keeps the rows", async () => {
      const bringIntoView = stubInView();
      const queries: RunsQuery[] = [];
      let failNext = false;
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: { a: checksView({ checks: [check("lint")] }) },
        runs: {
          a: (query) => {
            queries.push({ ...query });
            if (query.page === 2 && failNext) return throwError(() => new Error("offline"));
            if (query.limit <= 10) return of(pageOf(0, 10));
            if (query.page === 1) return of(pageOf(0, 60));
            return of(pageOf(60, 10));
          },
        },
      });
      await until(() => expect(historyRows()).toHaveLength(10));
      expect(queries[0]).toEqual({ page: 1, limit: 10 });
      expect(byId("checks-more")).not.toBeNull();
      click(byId("checks-more"));
      await until(() => expect(historyRows()).toHaveLength(60));
      expect(queries[1]).toEqual({ page: 1, limit: 60 });
      expect(byId("checks-more-loading")).not.toBeNull();
      failNext = true;
      bringIntoView(byId("checks-more-loading"));
      await until(() => expect(byId("checks-more-error")).not.toBeNull());
      expect(queries).toContainEqual({ page: 2, limit: 60 });
      expect(historyRows()).toHaveLength(60);
      expect(text(byId("checks-more-error"))).toContain("offline");
      failNext = false;
      click(byId("checks-more-retry"));
      await until(() => expect(historyRows()).toHaveLength(70));
      expect(byId("checks-more")).toBeNull();
      expect(byId("checks-more-loading")).toBeNull();
      expect(byId("checks-more-error")).toBeNull();
    });

    it("a change with more than 60 runs on screen reads them all again in one request", async () => {
      const bringIntoView = stubInView();
      const queries: RunsQuery[] = [];
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: { a: checksView({ checks: [check("lint")] }) },
        runs: {
          a: (query) => {
            queries.push({ ...query });
            if (query.limit <= 10) return of(pageOf(0, 10));
            if (query.page === 1) return of(pageOf(0, Math.min(query.limit, 70)));
            return of(pageOf(60, 10));
          },
        },
      });
      await until(() => expect(historyRows()).toHaveLength(10));
      click(byId("checks-more"));
      await until(() => expect(historyRows()).toHaveLength(60));
      bringIntoView(byId("checks-more-loading"));
      await until(() => expect(historyRows()).toHaveLength(70));
      expect(queries.at(-1)).toEqual({ page: 2, limit: 60 });
      const changed = updates.observe.mock.calls[0][2] as () => void;
      const before = queries.length;
      changed();
      await until(() => expect(queries.length).toBe(before + 1));
      expect(queries.at(-1)).toEqual({ page: 1, limit: 120 });
      await until(() => expect(historyRows()).toHaveLength(70));
    });

    it("a run of a task has its title, and one of the person says so", async () => {
      setActivePlugins(["workspaces", "board"]);
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: { a: checksView({ checks: [check("lint")] }) },
        runs: {
          rows: [
            run("lint", "pass", { id: "r1", place: "task", taskId: "task-123456789" }),
            run("test", "fail", { id: "r2", place: "workspace" }),
            run("build", "pass", { id: "r3", place: "task", taskId: "abcdefghijkl" }),
          ],
          total: 3,
        },
        tasks: [taskView({ id: "task-123456789", title: "Ship the checks", status: "in_progress" })],
      });
      await until(() => expect(historyRows()).toHaveLength(3));
      await until(() =>
        expect(text(all('[data-testid="checks-history-owner"]')[0])).toBe("Task: Ship the checks")
      );
      expect(all('[data-testid="checks-history-owner"]').map((row) => text(row))).toEqual([
        "Task: Ship the checks",
        "Run by you",
        "Task: abcdefgh",
      ]);
      expect(api.tasks).toHaveBeenCalledWith({ workspaceId: "a" });
      expect(api.tasks).toHaveBeenCalledTimes(1);
    });

    it("with no check it leads to the page with the workspace chosen", async () => {
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: { a: checksView({ checks: [], ownerWorkspaceId: "main" }) },
      });
      await until(() => expect(byId("checks-empty")).not.toBeNull());
      expect(text(byId("checks-empty"))).toContain("No checks yet");
      expect(byId("checks-edit-link")!.getAttribute("href")).toBe("/settings/checks?workspace=main");
      fixture.destroy();

      await mount({ place: "panel", checks: { a: checksView({ checks: [check("lint")] }) } });
      await until(() => expect(byId("checks-empty")).not.toBeNull());
      expect(text(byId("checks-empty"))).toContain("No workspace yet");
      expect(byId("checks-edit-link")).toBeNull();
      expect(api.workspaceChecks).not.toHaveBeenCalled();
    });

    it("a file that waits says why nothing runs", async () => {
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: {
          a: checksView({
            source: "file",
            checks: [],
            file: { hash: "h", approved: false, setup: "npm ci", checks: [check("lint")] },
          }),
        },
      });
      await until(() => expect(byId("checks-blocked")).not.toBeNull());
      expect(text(byId("checks-blocked"))).toBe("It waits for your approval. Nothing of it runs before that.");
      fixture.destroy();

      await mount({
        place: "panel",
        workspaceId: "a",
        checks: {
          a: checksView({
            source: "file",
            checks: [],
            file: { hash: "h", approved: false, error: "bad json", setup: "npm ci", checks: [] },
          }),
        },
      });
      await until(() => expect(byId("checks-blocked")).not.toBeNull());
      expect(text(byId("checks-blocked"))).toBe("The file is wrong: bad json");
    });

    it("another conversation shows its own checks and drops the late answer", async () => {
      const pendingA = new Subject<ChecksView>();
      const pendingLog = new Subject<CheckRunLog>();
      const events: string[] = [];
      const viewB = checksView({ workspaceId: "b", ownerWorkspaceId: "b", checks: [check("beta")] });
      await mount({
        place: "panel",
        workspaceId: "a",
        checks: { a: () => pendingA.asObservable(), b: () => of(viewB) },
        last: [],
        runs: {
          a: { rows: [run("alpha", "fail", { id: "run-a" })], total: 1 },
          b: { rows: [run("beta", "pass", { id: "run-b" })], total: 1 },
        },
        observe: (_name, id) => {
          events.push(`observe:${id}`);
          return () => events.push(`stop:${id}`);
        },
      });
      await until(() => expect(historyRows()).toHaveLength(1));
      expect(text(historyRows()[0])).toContain("alpha");
      api.workspaceCheckLog.mockReturnValue(pendingLog.asObservable());
      click(byId("checks-history-log"));
      await settle();
      expect(byId("checks-log")).toBeNull();
      fixture.componentRef.setInput("workspaceId", "b");
      fixture.detectChanges();
      await until(() => expect(rowOf("beta")).not.toBeNull());
      await until(() => expect(historyRows()).toHaveLength(1));
      expect(text(historyRows()[0])).toContain("beta");
      pendingA.next(checksView({ checks: [check("alpha")] }));
      pendingA.complete();
      pendingLog.next({ log: "late", cut: false });
      pendingLog.complete();
      await settle();
      expect(rowOf("alpha")).toBeNull();
      expect(byId("checks-log")).toBeNull();
      expect(events).toEqual(["observe:a", "observe:b", "stop:a"]);
    });
  });
});
