/**
 * @module harness-workspaces/ui/components/harness-workspaces-list/harness-workspaces-card.component.spec
 * @description Coverage for {@link HarnessWorkspaceCardComponent}: the workspace shown from `item` or `model`,
 * the formatted date, the bookmark persisted in storage, and the start and delete events.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import { HarnessWorkspaceCardComponent } from "./harness-workspaces-card.component";

const TRANSLATIONS = {
  harness: {
    workspaces: {
      list: {
        kind: { code: "Workspace" },
        delete: "Delete",
        startSession: "Start session",
        pin: { pin: "Pin workspace", unpin: "Unpin workspace" },
      },
    },
  },
};

const WORKSPACE = {
  workspaceId: "ws-1",
  title: "Angular",
  path: "/home/user/angular",
  updatedAt: "2026-12-26T09:05:00",
} as unknown as WorkspaceView;

describe("HarnessWorkspaceCardComponent", () => {
  let fixture: ComponentFixture<HarnessWorkspaceCardComponent>;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = (testId: string): HTMLElement | null =>
    root().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const bookmark = (): HTMLButtonElement =>
    root().querySelector<HTMLButtonElement>('[data-slot="card-head"] button')!;

  const mount = (workspace: WorkspaceView | undefined, input: "item" | "model" = "item"): void => {
    fixture = TestBed.createComponent(HarnessWorkspaceCardComponent);
    fixture.componentRef.setInput(input, workspace);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [HarnessWorkspaceCardComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", TRANSLATIONS);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  it("draws the workspace passed as item or as model and nothing without one", () => {
    mount(WORKSPACE);
    const card = find("workspaces-list-card")!;
    expect(card.getAttribute("data-workspace-id")).toBe("ws-1");
    expect(card.textContent).toContain("Angular");
    expect(card.textContent).toContain("/home/user/angular");
    expect(card.textContent).toContain("2026-12-26 09:05");
    fixture.destroy();

    mount(WORKSPACE, "model");
    expect(find("workspaces-list-card")!.textContent).toContain("Angular");
    fixture.destroy();

    mount(undefined);
    expect(find("workspaces-list-card")).toBeNull();
  });

  it("toggles the bookmark, saves it in storage and emits pinEvent", () => {
    mount(WORKSPACE);
    const events: { workspaceId: string; pinned: boolean }[] = [];
    fixture.componentInstance.pinEvent.subscribe((event) => events.push(event));
    expect(bookmark().getAttribute("aria-label")).toBe("Pin workspace");

    bookmark().click();
    fixture.detectChanges();
    expect(events).toEqual([{ workspaceId: "ws-1", pinned: true }]);
    expect(bookmark().getAttribute("aria-label")).toBe("Unpin workspace");
    expect(JSON.parse(localStorage.getItem("dcfh.workspace-favorites")!)).toEqual(["ws-1"]);
    fixture.destroy();

    mount(WORKSPACE);
    expect(bookmark().getAttribute("aria-label")).toBe("Unpin workspace");
    bookmark().click();
    fixture.detectChanges();
    expect(JSON.parse(localStorage.getItem("dcfh.workspace-favorites")!)).toEqual([]);
  });

  it("emits startEvent and deleteEvent from the card buttons", () => {
    mount(WORKSPACE);
    const starts: { workspaceId: string }[] = [];
    const deletes: { workspaceId: string }[] = [];
    fixture.componentInstance.startEvent.subscribe((event) => starts.push(event));
    fixture.componentInstance.deleteEvent.subscribe((event) => deletes.push(event));

    const start = find("workspaces-list-start-ws-1")!;
    (start.matches("button") ? start : start.querySelector("button")!).click();
    const remove = find("workspaces-list-delete-ws-1")!;
    (remove.matches("button") ? remove : remove.querySelector("button")!).click();
    expect(starts).toEqual([{ workspaceId: "ws-1" }]);
    expect(deletes).toEqual([{ workspaceId: "ws-1" }]);
  });

  it("keeps an unreadable date as written", () => {
    mount({ ...WORKSPACE, updatedAt: "soon" } as unknown as WorkspaceView);
    expect(root().querySelector('[data-slot="card-date"]')!.textContent).toBe("soon");
  });
});
