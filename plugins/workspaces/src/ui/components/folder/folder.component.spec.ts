/**
 * @module harness-workspaces/ui/components/folder/folder.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesFolderComponent}: the scoped folder title
 * and selector (search by name and path, empty text, focus, Enter and Escape) and the group fold
 * button of all-workspaces mode.
 */
import { Component, computed, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, sessionSummary, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessWorkspaceOption } from "../../services/session-list.store";
import { DcfHarnessWorkspacesFolderComponent } from "./folder.component";

function createFakeHarnessApi(overrides: Partial<Record<HarnessApiMethod, ReturnType<typeof vi.fn>>> = {}) {
  const base = createHarnessApi<ReturnType<typeof vi.fn>>((implementation) => vi.fn(implementation));
  for (const [method, override] of Object.entries(overrides)) {
    if (override) (base as unknown as Record<string, unknown>)[method] = override;
  }
  return base;
}

function translateStub(): Record<string, unknown> {
  return {
    instant: vi.fn((key: string) => key),
    get: vi.fn((key: string) => of(key)),
    getCurrentLang: () => "en",
    getFallbackLang: () => "en",
    onLangChange: of({ lang: "en" }),
    onTranslationChange: of({}),
    onDefaultLangChange: of({}),
    onFallbackLangChange: of({}),
  };
}

const NOW = Date.now();
const HOUR = 3_600_000;

const WORKSPACES = [
  workspaceView({ workspaceId: "ws-1", title: "Angular", sessionIds: ["s1"] }),
  workspaceView({ workspaceId: "ws-2", title: "Other", sessionIds: ["s2"] }),
];
const SESSIONS = [
  sessionSummary({ sessionId: "s1", title: "Deploy pipeline", workspaceId: "ws-1", updatedAt: NOW - 60_000 }),
  sessionSummary({ sessionId: "s2", title: "Other task", workspaceId: "ws-2", updatedAt: NOW - HOUR }),
];

const OPTIONS: IHarnessWorkspaceOption[] = [
  { workspaceId: "ws-1", label: "Angular", path: "/home/user/angular" },
  { workspaceId: "ws-2", label: "Other", path: "/srv/Clients/other" },
  { workspaceId: "ws-3", label: "Third" },
];

@Component({
  imports: [DcfHarnessWorkspacesFolderComponent],
  template: `@if (group(); as group) { <ngx-decaf-harness-workspaces-folder [sessionGroup]="group" /> }`,
})
class FolderHostComponent {
  readonly workspaceId = signal<string | null>("ws-1");
  readonly workspaceOptions = signal<IHarnessWorkspaceOption[]>(OPTIONS);
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly store = inject(DcfHarnessWorkspacesListStore);
  readonly group = computed(() =>
    this.store.scoped() ? this.store.scopedGroup() : (this.store.groups()[0] ?? null)
  );

  constructor() {
    this.store.connect(
      {
        workspaceId: this.workspaceId,
        workspaceOptions: this.workspaceOptions,
        activeSessionId: signal<string | null>(null),
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-folder-test"),
      },
      {
        sessionSelected: this.sessionSelected,
        newSession: this.newSession,
        workspaceSelected: this.workspaceSelected,
        orchestrationClick: this.orchestrationClick,
        refreshDone: this.refreshDone,
        sessionArchived: this.sessionArchived,
        sessionUnarchived: this.sessionUnarchived,
      }
    );
  }
}

describe("DcfHarnessWorkspacesFolderComponent", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  const attached: HTMLElement[] = [];

  const mount = () => {
    TestBed.configureTestingModule({
      imports: [FolderHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(FolderHostComponent);
    fixture.detectChanges();
    return fixture;
  };

  const find = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  const clickable = (fixture: ReturnType<typeof mount>, testId: string): HTMLButtonElement => {
    const host = find(fixture, testId);
    expect(host, `missing ${testId}`).not.toBeNull();
    return (host!.matches("button") ? host : host!.querySelector("button")) as HTMLButtonElement;
  };

  const openMenu = async (fixture: ReturnType<typeof mount>): Promise<void> => {
    const root = fixture.nativeElement as HTMLElement;
    attached.push(root);
    document.body.appendChild(root);
    clickable(fixture, "sessions-list-workspace-trigger").focus();
    clickable(fixture, "sessions-list-workspace-trigger").click();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  const field = (fixture: ReturnType<typeof mount>): HTMLInputElement =>
    find(fixture, "sessions-list-workspace-search")!.querySelector("input")!;

  const type = (fixture: ReturnType<typeof mount>, value: string): void => {
    field(fixture).value = value;
    field(fixture).dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
  };

  const labels = (fixture: ReturnType<typeof mount>): (string | null)[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="menuitemradio"]')).map((item) =>
      item.getAttribute("aria-label")
    );

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of(WORKSPACES)), sessions: vi.fn(() => of(SESSIONS)) });
  });

  afterEach(() => {
    for (const root of attached.splice(0)) root.remove();
    TestBed.resetTestingModule();
  });

  it("keeps the title plain with a single workspace option", () => {
    const fixture = mount();
    fixture.componentInstance.workspaceOptions.set([OPTIONS[0]]);
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-workspace-trigger")).toBeNull();
    expect(find(fixture, "sessions-list-workspace-title")!.textContent).toContain("Angular");
  });

  it("turns the scoped folder into a selector that emits workspaceSelected", () => {
    const fixture = mount();
    const selected: { workspaceId?: string }[] = [];
    fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));

    const trigger = clickable(fixture, "sessions-list-workspace-trigger");
    expect(trigger.getAttribute("aria-label")).toBe("harness.sessionsList.workspace.selector.aria");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    trigger.click();
    fixture.detectChanges();
    expect(clickable(fixture, "sessions-list-workspace-trigger").getAttribute("aria-expanded")).toBe("true");
    expect(clickable(fixture, "sessions-list-workspace-option-ws-1").getAttribute("aria-checked")).toBe("true");
    expect(clickable(fixture, "sessions-list-workspace-option-ws-2").getAttribute("aria-checked")).toBe("false");

    clickable(fixture, "sessions-list-workspace-option-ws-2").click();
    fixture.detectChanges();
    expect(selected).toEqual([{ workspaceId: "ws-2" }]);
    expect(find(fixture, "sessions-list-workspace-option-ws-1")).toBeNull();
    expect(clickable(fixture, "sessions-list-workspace-trigger").getAttribute("aria-expanded")).toBe("false");
  });

  it("filters the choices by name and by path ignoring case and shows the empty line", async () => {
    const fixture = mount();
    await openMenu(fixture);
    expect(labels(fixture)).toEqual(["Angular", "Other", "Third"]);

    type(fixture, " THIRD ");
    expect(labels(fixture)).toEqual(["Third"]);

    type(fixture, "clients");
    expect(labels(fixture)).toEqual(["Other"]);

    type(fixture, "zzz");
    expect(labels(fixture)).toEqual([]);
    expect(find(fixture, "sessions-list-workspace-empty")!.textContent).toContain(
      "harness.workspaces.list.emptyFiltered"
    );
  });

  it("focuses the field on open, empties it on every opening and picks the first match with Enter", async () => {
    const fixture = mount();
    const selected: { workspaceId?: string }[] = [];
    fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));
    await openMenu(fixture);
    expect(document.activeElement).toBe(field(fixture));

    type(fixture, "third");
    clickable(fixture, "sessions-list-workspace-trigger").click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(find(fixture, "sessions-list-workspace-search")).toBeNull();

    clickable(fixture, "sessions-list-workspace-trigger").click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(field(fixture).value).toBe("");

    type(fixture, "oth");
    field(fixture).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(selected).toEqual([{ workspaceId: "ws-2" }]);
    expect(find(fixture, "sessions-list-workspace-search")).toBeNull();
  });

  it("closes on Escape with the focus back on the trigger", async () => {
    const fixture = mount();
    await openMenu(fixture);
    field(fixture).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(find(fixture, "sessions-list-workspace-search")).toBeNull();
    expect(document.activeElement).toBe(clickable(fixture, "sessions-list-workspace-trigger"));
  });

  it("in all-workspaces mode draws the group fold button and folds the group", () => {
    const fixture = mount();
    fixture.componentInstance.workspaceId.set(null);
    fixture.detectChanges();
    const selected: { workspaceId?: string }[] = [];
    fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));

    expect(find(fixture, "sessions-list-workspace-trigger")).toBeNull();
    const toggle = clickable(fixture, "sessions-list-group-toggle-ws-1");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(find(fixture, "sessions-list-group-title-ws-1")!.textContent).toContain("Angular");

    toggle.click();
    fixture.detectChanges();
    expect(clickable(fixture, "sessions-list-group-toggle-ws-1").getAttribute("aria-expanded")).toBe("false");
    expect(fixture.componentInstance.store.isGroupFolded(fixture.componentInstance.store.groups()[0])).toBe(true);
    expect(selected).toEqual([{ workspaceId: "ws-1" }]);
  });
});
