/**
 * @module harness-workspaces/ui/layout/ProjectsLayoutModel.spec
 * @summary The projects section drawn for real from its layout model, driven as a user does.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessUiApi, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import en from "../i18n/en.json";
import { WorkspacesPlugin } from "../plugin";

let fixture: ComponentFixture<DcfRendererComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const rows = (): string[] =>
  all('[data-testid^="projects-row-"]').map((row) => row.getAttribute("data-testid")!.replace("projects-row-", ""));
const count = (): string => find("ngx-decaf-card-description")!.textContent!.trim();
/** Picks an option of a library select by its text. */
const pick = async (select: HTMLElement, text: string): Promise<void> => {
  select.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  all('[role="option"]').find((option) => option.textContent!.trim() === text)!.click();
  await settle();
};

function makeApi() {
  const api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Record<HarnessApiMethod, Mock>;
  api.workspaceBranch.mockImplementation((workspaceId: string) => of({ branch: `branch-${workspaceId}` }));
  api.workspaceBaseline.mockReturnValue(
    of({
      items: [
        workspaceView({ workspaceId: "a", title: "Alpha", path: "/work/alpha", sessionIds: ["s1", "s2"], updatedAt: "2026-12-20T10:00:00.000Z" }),
        workspaceView({ workspaceId: "b", title: "Beta", path: "/work/beta", sessionIds: ["s3"], updatedAt: "2026-12-27T10:00:00.000Z" }),
      ],
      workspaceIds: ["a", "b"],
      archivedSessionIds: ["s2"],
      pinnedSessionIds: [],
      unreadSessionIds: [],
    })
  );
  return api;
}

async function open() {
  const api = makeApi();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const section = new WorkspacesPlugin().sections.find((entry) => entry.key === "projects")!;
  const Layout = await section.layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(byId("projects-row-b")).not.toBeNull());
  await settle();
  return api;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
  setActivePlugins(null);
});

describe("projects section of the settings", () => {
  it("draws the title, one filter line over one card (order select, count and search) and the rows inside the card", async () => {
    await open();
    const title = find('[role="heading"][aria-level="1"]')!;
    expect(title.textContent).toContain("Projects");
    expect(
      all("button").find((button) => (button.textContent!.trim() || button.getAttribute("aria-label")) === "New workspace")
    ).toBeTruthy();
    expect(count()).toBe("Projects 2");
    const select = find("ngx-decaf-select")!;
    expect(select.querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("Order");
    expect(select.querySelector("ngx-decaf-label")).toBeNull();
    expect(select.querySelector("button")).toBeNull();
    const description = find("ngx-decaf-card-description")!;
    const search = find<HTMLInputElement>('input[type="search"]')!;
    const follows = (before: Node, after: Node): boolean =>
      !!(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(select, description)).toBe(true);
    expect(follows(description, search)).toBe(true);
    expect(search.getAttribute("placeholder")).toBe("Search by name or folder");
    expect(search.getAttribute("aria-label")).toBe("Search by name or folder");
    const frames = all(".dcf-card:not(.bg-transparent)").filter((card) => !card.closest("ngx-decaf-harness-modal"));
    expect(frames).toHaveLength(1);
    expect(frames[0].closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(all("section.border")).toHaveLength(0);
    expect(frames[0].querySelectorAll('ion-list [role="listitem"][data-testid^="projects-row-"]')).toHaveLength(2);
    for (const part of [title, select, search, find("ngx-decaf-card-description")!]) {
      expect(frames[0].contains(part)).toBe(false);
    }
    expect(rows()).toEqual(["b", "a"]);
    expect(document.body.textContent).not.toContain("harness.workspaces.projects");
    expect(document.body.textContent).not.toContain("settings.");
    await until(() => expect(byId("projects-branch-a")?.textContent).toContain("branch-a"));
  });

  it("filters from the search and orders by name; the count follows and no results stays inside the card", async () => {
    await open();
    const search = find<HTMLInputElement>('input[type="search"]')!;
    search.value = "beta";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => expect(rows()).toEqual(["b"]));
    expect(count()).toBe("Projects 1");
    search.value = "zzz";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => expect(rows()).toEqual([]));
    expect(count()).toBe("Projects 0");
    expect(byId("projects-no-results")!.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await until(() => expect(rows()).toEqual(["b", "a"]));
    const select = find("ngx-decaf-select")!;
    await pick(select, "Name");
    await until(() => expect(rows()).toEqual(["a", "b"]));
    expect(count()).toBe("Projects 2");
  });

  it("names the refresh button and reads the workspaces again when pressed", async () => {
    const api = await open();
    await settle();
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    expect(refresh).not.toBeNull();
    expect(refresh.getAttribute("aria-label")).toBe("Refresh workspaces");
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(1);
    refresh.click();
    await until(() => expect(api.workspaceBaseline).toHaveBeenCalledTimes(2));
  });
});
