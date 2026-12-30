/**
 * @module harness-workspaces/ui/components/rename-dialog/rename-dialog.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesRenameDialogComponent}: the present title
 * selected, Enter saves, Escape and Cancel leave, a refusal shows beside the field, and the busy guard.
 */
import { Component, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of, Subject, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import { DcfHarnessWorkspacesRenameDialogComponent } from "./rename-dialog.component";

function createFakeHarnessApi(overrides: Partial<Record<HarnessApiMethod, ReturnType<typeof vi.fn>>> = {}) {
  const base = createHarnessApi<ReturnType<typeof vi.fn>>((implementation) => vi.fn(implementation));
  for (const [method, override] of Object.entries(overrides)) {
    if (override) (base as unknown as Record<string, unknown>)[method] = override;
  }
  return base;
}

function translateStub(): Record<string, unknown> {
  return {
    instant: vi.fn((key: string, params?: Record<string, unknown>) => {
      if (!params) return key;
      const rendered = Object.keys(params)
        .sort()
        .map((name) => `${name}=${String(params[name])}`)
        .join(" ");
      return rendered ? `${key} ${rendered}` : key;
    }),
    get: vi.fn((key: string) => of(key)),
    getCurrentLang: () => "en",
    getFallbackLang: () => "en",
    onLangChange: of({ lang: "en" }),
    onTranslationChange: of({}),
    onDefaultLangChange: of({}),
    onFallbackLangChange: of({}),
  };
}

@Component({
  imports: [DcfHarnessWorkspacesRenameDialogComponent],
  template: `<ngx-decaf-harness-workspaces-rename-dialog />`,
})
class DialogHostComponent {
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly store = inject(DcfHarnessWorkspacesListStore);

  constructor() {
    this.store.connect(
      {
        workspaceId: signal<string | null>("ws-1"),
        workspaceOptions: signal([]),
        activeSessionId: signal<string | null>(null),
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-rename-dialog-test"),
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

describe("DcfHarnessWorkspacesRenameDialogComponent", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

  const mount = () => {
    TestBed.configureTestingModule({
      imports: [DialogHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(DialogHostComponent);
    fixture.detectChanges();
    return fixture;
  };

  const settle = async (fixture: ReturnType<typeof mount>): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  const find = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  const open = async (fixture: ReturnType<typeof mount>): Promise<HTMLInputElement> => {
    fixture.componentInstance.store.renameDialog.set({ sessionId: "s1", title: "Deploy pipeline" });
    await settle(fixture);
    return find(fixture, "sessions-list-rename-input")!.querySelector("input") as HTMLInputElement;
  };

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of([])), sessions: vi.fn(() => of([])) });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("stays closed without a request, and open selects the present title", async () => {
    const fixture = mount();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    const input = await open(fixture);
    expect(input.value).toBe("Deploy pipeline");
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("Deploy pipeline".length);
  });

  it("saves with Enter and leaves with Escape and Cancel", async () => {
    api.renameSession.mockReturnValue(of({ sessionId: "s1", title: "Renamed" }));
    const fixture = mount();
    const input = await open(fixture);
    input.value = "Renamed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(api.renameSession).toHaveBeenCalledExactlyOnceWith("s1", "Renamed");
    expect(fixture.componentInstance.store.renameDialog()).toBeNull();

    const second = await open(fixture);
    second.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(fixture);
    expect(fixture.componentInstance.store.renameDialog()).toBeNull();

    await open(fixture);
    find(fixture, "sessions-list-rename-cancel")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.store.renameDialog()).toBeNull();
  });

  it("shows a refusal beside the field and keeps the question open", async () => {
    api.renameSession.mockReturnValueOnce(throwError(() => ({ status: 400, error: "Title cannot be empty" })));
    const fixture = mount();
    const input = await open(fixture);
    input.value = "   ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const error = find(fixture, "sessions-list-rename-error")!;
    expect(error.textContent).toContain("Title cannot be empty");
    expect(error.getAttribute("role")).toBe("alert");
    expect(input.getAttribute("aria-describedby")).toBe(error.id);
    expect(fixture.componentInstance.store.renameDialog()).not.toBeNull();
  });

  it("shows the pending state while saving and ignores a second press", async () => {
    const pending = new Subject<{ sessionId: string; title: string }>();
    api.renameSession.mockReturnValueOnce(pending.asObservable());
    const fixture = mount();
    const input = await open(fixture);
    input.value = "New title";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(api.renameSession).toHaveBeenCalledTimes(1);
    expect(find(fixture, "sessions-list-rename-pending")?.textContent).toContain(
      "harness.sessionsList.rename.pending"
    );
    expect(input.disabled).toBe(true);
    fixture.componentInstance.store.confirmRenameDialog("Again");
    expect(api.renameSession).toHaveBeenCalledTimes(1);
    pending.next({ sessionId: "s1", title: "New title" });
    pending.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.store.renameDialog()).toBeNull();
  });

  it("gives the focus back to the field after a refusal dropped it", async () => {
    const pending = new Subject<{ sessionId: string; title: string }>();
    api.renameSession.mockReturnValueOnce(pending.asObservable());
    const fixture = mount();
    const input = await open(fixture);
    input.value = "New title";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(input.disabled).toBe(true);
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      pending.error({ status: 500, error: "nope" });
      fixture.detectChanges();
      await settle(fixture);
      await settle(fixture);
      expect(document.activeElement).toBe(input);
    } finally {
      outside.remove();
    }
  });
});
