/**
 * @module harness-workspaces/ui/layout/ArchivedLayoutModel.spec
 * @summary The archived section drawn for real from its layout model, driven as a user does.
 */
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, getNgxToast } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HARNESS_PREFERENCES_API, HARNESS_UI_API_BASE, HarnessPreferencesService, HarnessUiApi, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { stubInView } from "@harness/testing/in-view";
import { en as application } from "@harness/testing/catalogs";
import en from "../i18n/en.json";
import { ArchivedSectionHandler } from "../handlers/archived-section.handler";
import { WorkspacesPlugin } from "../plugin";
import { workspaceSettingsValues } from "../../shared/settings";

let fixture: ComponentFixture<DcfRendererComponent>;
const allowed = signal<Record<string, unknown>>({ deleteConversations: true });
let saveWorkspace: Mock;
let see: (element: Element | null) => void;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const rows = (): string[] => all('[data-testid="archived-row"]').map((row) => row.dataset["sessionId"]!);
/** The workspace select of the filter line; the first one of the page is of the settings. */
const scope = (): HTMLElement => all("ngx-decaf-select").find((select) => !select.closest("ngx-decaf-harness-settings-card"))!;
const count = (): string => find("ngx-decaf-card-description")!.textContent!.trim();
const button = (name: string): HTMLButtonElement =>
  all("button").find((entry) => (entry.textContent!.trim() || entry.getAttribute("aria-label")) === name) as HTMLButtonElement;

const STORED = [
  { sessionId: "s1", title: "First talk", workspaceId: "a", createdAt: 3, updatedAt: 3 },
  { sessionId: "s2", title: "Second talk", workspaceId: "b", createdAt: 2, updatedAt: 2 },
];

async function open(): Promise<Record<HarnessApiMethod, Mock>> {
  const api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Record<HarnessApiMethod, Mock>;
  const found = (workspace?: string, search = "") =>
    STORED.filter((row) => (!workspace || row.workspaceId === workspace) && row.title.toLowerCase().includes(search.toLowerCase()));
  api.archivedGroups.mockImplementation((search?: string) =>
    of([
      { workspace: "a", title: "Alpha", total: found("a", search).length },
      { workspace: "b", title: "Beta", total: found("b", search).length },
    ])
  );
  api.archivedSessions.mockImplementation(({ workspace, search }: { workspace?: string; search?: string }) => {
    const rows = found(workspace, search);
    return of({ rows, total: rows.length });
  });
  api.archivedSessionIds.mockReturnValue(of({ ids: ["s1", "s2"] }));
  saveWorkspace = vi.fn(async (values: Record<string, unknown>) => {
    allowed.update((stored) => ({ ...stored, ...values }));
    return allowed();
  });
  see = stubInView();
  vi.spyOn(getNgxToast(), "success").mockResolvedValue(undefined as never);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
      { provide: HarnessPreferencesService, useValue: { workspace: allowed, saveWorkspace } },
      { provide: HARNESS_PREFERENCES_API, useValue: { workspaceSettings: async () => ({ ...workspaceSettingsValues(), ...allowed() }) } },
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", application);
  translate.setTranslation("en", en, true);
  translate.use("en");
  const Layout = await new WorkspacesPlugin().sections.find((entry) => entry.key === "archived")!.layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(all('[data-testid^="archived-group-"]')).toHaveLength(2));
  await until(() => expect(find('[role="switch"]')).not.toBeNull());
  return api;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
  allowed.set({ deleteConversations: true });
  setActivePlugins(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("archived section of the settings", () => {
  it("draws the title, the settings, one filter line (workspace, count, search) and the groups, in this order", async () => {
    await open();
    expect(find('[role="heading"][aria-level="1"]')!.textContent).toContain("Archived");
    await until(() => expect(count()).toMatch(/ 2$/));
    const parts = [
      find('[role="heading"][aria-level="1"]')!,
      find('[role="switch"]')!,
      scope(),
      find("ngx-decaf-card-description")!,
      find('input[type="search"]')!,
      find('[data-testid="archived-group-a"]')!,
    ];
    parts.slice(1).forEach((part, index) =>
      expect(parts[index].compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    );
    const [, , select, , search] = parts;
    expect(select.querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("Workspace");
    expect(select.querySelector("ngx-decaf-label")).toBeNull();
    expect(select.querySelector("button")).toBeNull();
    expect(search.getAttribute("aria-label")).toBe("Search by title");
    for (const part of parts.slice(2, 5)) expect(part.closest("ngx-decaf-harness-settings-card")).toBeNull();
    expect(document.body.textContent).not.toMatch(/harness\.workspaces|settings\./);
  });

  it("asks the server for the chosen workspace and for the search, and the count is its total", async () => {
    const api = await open();
    scope().querySelector<HTMLElement>('[role="combobox"]')!.click();
    await until(() => expect(all('[role="option"]').map((option) => option.textContent!.trim())).toContain("Beta"));
    all('[role="option"]').find((option) => option.textContent!.trim() === "Beta")!.click();
    await until(() => expect(count()).toMatch(/ 1$/));
    see(document.body);
    await until(() => expect(rows()).toEqual(["s2"]));
    expect(api.archivedSessions).toHaveBeenLastCalledWith({ page: 1, limit: 10, workspace: "b", search: "" });
    const search = find<HTMLInputElement>('input[type="search"]')!;
    search.value = "first";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => expect(api.archivedGroups).toHaveBeenLastCalledWith("first"));
    await until(() => expect(count()).toMatch(/ 0$/));
    expect(rows()).toEqual([]);
  });

  it("reads again on Refresh", async () => {
    const api = await open();
    await until(() => expect(button("Refresh archived conversations")).toBeTruthy());
    const before = api.archivedGroups.mock.calls.length;
    button("Refresh archived conversations").click();
    await until(() => expect(api.archivedGroups).toHaveBeenCalledTimes(before + 1));
  });

  it("asks on Delete all, which is hidden and off while deleting is not allowed", async () => {
    await open();
    await until(() => expect(button("Delete all").disabled).toBe(false));
    // The question itself is proved by the spec of the component; here, that the button reaches it.
    const ask = vi.spyOn(ArchivedSectionHandler.list()!, "deleteAll").mockResolvedValue();
    button("Delete all").click();
    await until(() => expect(ask).toHaveBeenCalledOnce());
    expect(button("Delete all").closest("section:has([data-delete-off])")).toBeNull();
    allowed.set({ deleteConversations: false });
    await until(() => expect(button("Delete all").disabled).toBe(true));
    // What the class of the button reads: the section around it holds the mark of the list.
    expect(button("Delete all").className).toContain("in-[section:has([data-delete-off])]:hidden!");
    expect(button("Delete all").closest("section:has([data-delete-off])")).not.toBeNull();
  });

  it("turns deleting for good on and off here, saving only that field", async () => {
    allowed.set({ deleteConversations: false });
    await open();
    expect(all('[data-testid="settings-item-label"]')[0].textContent).toContain("Delete conversations for good");
    find('[role="switch"]')!.click();
    await until(() => expect(saveWorkspace).toHaveBeenCalledExactlyOnceWith({ deleteConversations: true }));
    await until(() => expect(button("Delete all").disabled).toBe(false));
  });
  it("keeps the retention disabled, with its value, until the auto-archive is on, and saves the days", async () => {
    await open();
    const labels = all('[data-testid="settings-item-label"]').slice(0, 3).map((label) => label.textContent!.trim().replace(/\s*\*$/, ""));
    expect(labels).toEqual(["Delete conversations for good", "Auto-archive old sessions", "Archive retention"]);
    const retention = (): HTMLElement =>
      all('[data-testid="settings-item"]').find((item) => item.textContent!.includes("Archive retention"))!.querySelector<HTMLElement>('[role="combobox"]')!;
    await until(() => expect(retention().getAttribute("aria-disabled")).toBe("true"));
    expect(retention().textContent).toContain("Archive after 14 days");
    all('[role="switch"]')[1].click();
    await until(() => expect(saveWorkspace).toHaveBeenLastCalledWith({ autoArchive: true }));
    await until(() => expect(retention().getAttribute("aria-disabled")).not.toBe("true"));
    retention().click();
    await until(() => expect(all('[role="option"]').map((option) => option.textContent!.trim())).toContain("Archive after 30 days"));
    all('[role="option"]').find((option) => option.textContent!.trim() === "Archive after 30 days")!.click();
    await until(() => expect(saveWorkspace).toHaveBeenLastCalledWith({ archiveRetention: "30" }));
    all('[role="switch"]')[1].click();
    await until(() => expect(retention().getAttribute("aria-disabled")).toBe("true"));
    expect(retention().textContent).toContain("Archive after 30 days");
    expect(saveWorkspace).toHaveBeenCalledTimes(3);
  });
});
