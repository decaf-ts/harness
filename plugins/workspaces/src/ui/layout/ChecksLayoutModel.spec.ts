/**
 * @module harness-workspaces/ui/layout/ChecksLayoutModel.spec
 * @summary The checks section drawn for real from its layout model, driven as a user does.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { HarnessUiApi, setActivePlugins, type ChecksView } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { createHarnessApi, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import en from "../i18n/en.json";
import { WorkspacesPlugin } from "../plugin";

let fixture: ComponentFixture<DcfRendererComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const text = (element: Element | null): string => (element?.textContent ?? "").replace(/\s+/g, " ").trim();
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 6; turn += 1) {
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
const button = (label: string): HTMLButtonElement | null =>
  all("button").find((entry) => text(entry) === label) as HTMLButtonElement | null;
const count = (): string => text(find("ngx-decaf-card-description"));
const check = (name: string) => ({ name, run: `npm run ${name}`, minutes: 10 });
const view = (partial: Partial<ChecksView> = {}): ChecksView => ({
  workspaceId: "a",
  ownerWorkspaceId: "a",
  source: "stored",
  setupMinutes: 30,
  checks: [],
  ...partial,
});

async function open(checks: ChecksView) {
  const api = createHarnessApi<Mock>((implementation) => vi.fn(implementation)) as Record<HarnessApiMethod, Mock>;
  api.workspaceBaseline.mockReturnValue(
    of({
      items: [
        workspaceView({ workspaceId: "a", title: "Alpha", path: "/work/alpha" }),
        workspaceView({ workspaceId: "b", title: "Beta", path: "/work/beta" }),
      ],
      workspaceIds: ["a", "b"],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      unreadSessionIds: [],
      activeWorkspaceId: "a",
    })
  );
  api.workspaceChecks.mockReturnValue(of(checks));
  api.lastWorkspaceChecks.mockReturnValue(of([]));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const section = new WorkspacesPlugin().sections.find((entry) => entry.key === "checks")!;
  const Layout = await section.layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(byId("checks-card")).not.toBeNull());
  await settle();
  return api;
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  setActivePlugins(null);
});

describe("checks section of the settings", () => {
  it("draws the title, the three buttons, one filter line (workspace select and count) and the cards, each part once", async () => {
    const api = await open(view({ checks: [check("lint"), check("test")] }));
    await until(() => expect(all('[data-testid="checks-row"]')).toHaveLength(2));
    const title = find('[role="heading"][aria-level="1"]')!;
    expect(text(title)).toContain("Checks");
    const suggest = button("Suggest")!;
    const add = button("Add check")!;
    expect(suggest).toBeTruthy();
    expect(add).toBeTruthy();
    expect(suggest.disabled).toBe(false);
    expect(add.disabled).toBe(false);
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    expect(refresh.getAttribute("aria-label")).toBe("Refresh the checks");
    expect(count()).toBe("Checks 2");
    const select = find("ngx-decaf-select")!;
    expect(select.querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("Workspace");
    expect(select.querySelector("ngx-decaf-label")).toBeNull();
    expect(select.querySelector("button")).toBeNull();
    expect(find('input[type="search"]')).toBeNull();
    const description = find("ngx-decaf-card-description")!;
    const follows = (before: Node, after: Node): boolean =>
      !!(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(title, select)).toBe(true);
    expect(follows(select, description)).toBe(true);
    expect(all('[role="heading"][aria-level="1"]')).toHaveLength(1);
    expect(all("ngx-decaf-select")).toHaveLength(1);
    expect(all("ngx-decaf-card-description")).toHaveLength(1);
    expect(all("button").filter((entry) => text(entry) === "Suggest")).toHaveLength(1);
    expect(all("button").filter((entry) => text(entry) === "Add check")).toHaveLength(1);
    expect(all("button").filter((entry) => entry === refresh)).toHaveLength(1);
    const cards = all(".dcf-card:not(.bg-transparent)").filter((card) => !card.closest("ngx-decaf-harness-modal"));
    expect(cards.length).toBeGreaterThan(1);
    for (const card of cards) {
      for (const part of [title, select, description, suggest, add]) {
        expect(card.contains(part)).toBe(false);
      }
    }
    const checksCard = byId("checks-card")!;
    expect(checksCard.closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(checksCard.parentElement!.querySelectorAll("ngx-decaf-harness-settings-card")).toHaveLength(3);
    const rows = all('[data-testid="checks-row"]');
    for (const row of rows) expect(checksCard.contains(row)).toBe(true);
    expect(document.body.textContent).not.toContain("harness.workspaces.checks");
    expect(document.body.textContent).not.toContain("settings.menu.checks");

    select.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    const options = all('[role="option"]').map((option) => text(option));
    expect(options).toEqual(expect.arrayContaining(["Alpha", "Beta"]));
    document.body.click();
    await settle();

    const reads = api.workspaceChecks.mock.calls.length;
    refresh.click();
    await until(() => expect(api.workspaceChecks.mock.calls.length).toBeGreaterThan(reads));
  });

  it("Suggest and Add are off while the file rules", async () => {
    await open(view({ checks: [check("lint")] }));
    await until(() => expect(button("Suggest")!.disabled).toBe(false));
    expect(button("Add check")!.disabled).toBe(false);
    fixture.destroy();
    document.body.replaceChildren();

    await open(
      view({
        source: "file",
        checks: [],
        file: { hash: "h", approved: false, setup: "npm ci", checks: [check("lint")] },
      })
    );
    await until(() => expect(button("Suggest")!.disabled).toBe(true));
    expect(button("Add check")!.disabled).toBe(true);
    await until(() => expect(byId("checks-file-approve")).not.toBeNull());
  });

  it("ten checks turn Add off and say so, while Suggest stays on", async () => {
    const ten = Array.from({ length: 10 }, (_, index) => check(`c${index}`));
    await open(view({ checks: ten }));
    await until(() => expect(all('[data-testid="checks-row"]')).toHaveLength(10));
    expect(button("Add check")!.disabled).toBe(true);
    expect(button("Suggest")!.disabled).toBe(false);
    expect(text(byId("checks-full"))).toContain("There are 10 checks, the most allowed.");
  });
});
