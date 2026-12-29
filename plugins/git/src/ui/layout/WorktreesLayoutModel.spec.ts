/**
 * @module harness-git/ui/layout/WorktreesLayoutModel.spec
 * @summary The worktrees section drawn for real from its layout model, driven as a user does.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import en from "../i18n/en.json";
import { GitPlugin } from "../plugin";
import { GIT_TRANSPORT, type IGitTransport } from "../transport/git.transport";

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
const rows = (): string[] => all('[data-testid="worktrees-row"]').map((row) => row.getAttribute("data-path")!);
const count = (): string => find("ngx-decaf-card-description")!.textContent!.trim();
/** Picks an option of a library select by its text. */
const pick = async (select: HTMLElement, text: string): Promise<void> => {
  select.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  all('[role="option"]').find((option) => option.textContent!.trim() === text)!.click();
  await settle();
};

const mainEntry = (root: string) => ({
  path: root,
  branch: "main",
  head: "a",
  main: true,
  current: true,
  changes: 0,
  managed: false,
  ownCommits: 0,
});

const worktree = (path: string, over: Record<string, unknown> = {}) => ({
  path,
  branch: `wt/${path.split("/").pop()}`,
  head: "abc1234",
  main: false,
  current: false,
  changes: 0,
  managed: true,
  ownCommits: 0,
  ...over,
});

function makeApi() {
  const api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Record<HarnessApiMethod, Mock>;
  api.workspaceBaseline.mockReturnValue(
    of({
      items: [
        workspaceView({ workspaceId: "alpha", title: "Alpha", path: "/work/alpha" }),
        workspaceView({ workspaceId: "beta", title: "Beta", path: "/work/beta" }),
      ],
      workspaceIds: ["alpha", "beta"],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      unreadSessionIds: [],
    })
  );
  api.sessions.mockReturnValue(of([]));
  return api;
}

function makeTransport() {
  const list: Record<string, unknown[]> = {
    alpha: [
      mainEntry("/work/alpha"),
      worktree("/work/alpha/.harness/worktrees/fix", { changes: 2 }),
      worktree("/work/alpha/.harness/worktrees/feature", { ownCommits: 3 }),
    ],
    beta: [mainEntry("/work/beta"), worktree("/work/beta/.harness/worktrees/other", { changes: 1 })],
  };
  const transport = {
    worktrees: vi.fn(async (workspaceId: string) => ({
      root: workspaceId === "beta" ? "/work/beta" : "/work/alpha",
      worktrees: list[workspaceId] ?? [],
    })),
    removeWorktree: vi.fn(async () => ({ ok: true })),
  };
  return { transport, list };
}

async function open() {
  const api = makeApi();
  const { transport, list } = makeTransport();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
      { provide: GIT_TRANSPORT, useValue: transport as unknown as IGitTransport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const section = new GitPlugin().sections.find((entry) => entry.key === "worktrees")!;
  const Layout = await section.layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(byId("worktrees-row")).not.toBeNull());
  await settle();
  return { api, transport, list };
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("worktrees section of the settings", () => {
  it("draws the title, one filter line over one card (workspace select, count and search) and the rows inside the card", async () => {
    await open();
    const title = find('[role="heading"][aria-level="1"]')!;
    expect(title.textContent).toContain("Worktrees");
    expect(
      all("button").find(
        (button) => (button.textContent!.trim() || button.getAttribute("aria-label")) === "Remove the unused ones"
      )
    ).toBeTruthy();
    expect(count()).toBe("Worktrees 3");
    const select = find("ngx-decaf-select")!;
    expect(select.querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("Workspace");
    expect(select.querySelector("ngx-decaf-label")).toBeNull();
    expect(select.querySelector("button")).toBeNull();
    const description = find("ngx-decaf-card-description")!;
    const search = find<HTMLInputElement>('input[type="search"]')!;
    const follows = (before: Node, after: Node): boolean =>
      !!(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(select, description)).toBe(true);
    expect(follows(description, search)).toBe(true);
    expect(search.getAttribute("placeholder")).toBe("Search by branch or folder");
    expect(search.getAttribute("aria-label")).toBe("Search by branch or folder");
    const frames = all(".dcf-card:not(.bg-transparent)").filter((card) => !card.closest("ngx-decaf-harness-modal"));
    expect(frames).toHaveLength(1);
    expect(frames[0].closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(all("section.border")).toHaveLength(0);
    expect(frames[0].querySelectorAll('ion-list [role="listitem"][data-testid="worktrees-row"]')).toHaveLength(3);
    for (const part of [title, select, search, find("ngx-decaf-card-description")!]) {
      expect(frames[0].contains(part)).toBe(false);
    }
    expect(rows()).toEqual([
      "/work/alpha/.harness/worktrees/fix",
      "/work/alpha/.harness/worktrees/feature",
      "/work/beta/.harness/worktrees/other",
    ]);
    expect(document.body.textContent).not.toContain("harness.git.worktrees");
    expect(document.body.textContent).not.toContain("settings.menu.");
    expect(document.body.textContent).not.toContain("settings.cancel");
    await pick(select, "Beta");
    await until(() => expect(count()).toBe("Worktrees 1"));
    expect(rows()).toEqual(["/work/beta/.harness/worktrees/other"]);
    await pick(select, "Alpha");
    await until(() => expect(count()).toBe("Worktrees 2"));
    expect(rows()).toEqual([
      "/work/alpha/.harness/worktrees/fix",
      "/work/alpha/.harness/worktrees/feature",
    ]);
  });

  it("names the refresh button and reads again when pressed", async () => {
    const { api } = await open();
    await settle();
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    expect(refresh).not.toBeNull();
    expect(refresh.getAttribute("aria-label")).toBe("Refresh worktrees");
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(1);
    refresh.click();
    await until(() => expect(api.workspaceBaseline).toHaveBeenCalledTimes(2));
  });

  it("keeps Remove the unused ones disabled with nothing unused, enables it with one and opens the window when pressed", async () => {
    const { list } = await open();
    await settle();
    const button = (): HTMLButtonElement =>
      all("button").find((entry) => entry.textContent!.trim() === "Remove the unused ones") as HTMLButtonElement;
    expect(button()).toBeTruthy();
    expect(button().disabled).toBe(true);
    list["alpha"] = [mainEntry("/work/alpha"), worktree("/work/alpha/.harness/worktrees/unused")];
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    refresh.click();
    await until(() => expect(button().disabled).toBe(false));
    expect(byId("worktrees-unused-confirm")).toBeNull();
    button().click();
    await until(() => expect(byId("worktrees-unused-confirm")).not.toBeNull());
    expect(find('[role="dialog"]')).not.toBeNull();
    expect(byId("worktrees-unused-list")?.textContent).toContain("/work/alpha/.harness/worktrees/unused");
  });
});
