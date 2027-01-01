/**
 * @module harness-workspaces/ui/components/delete-dialog/delete-dialog.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesDeleteDialogComponent}: the question with the
 * conversation name and the work that stops, Cancel first, the first press without stopActivity, a
 * 409 that shows what runs and makes the next press stop it, a refusal kept inside, and the pending state.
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
import { DcfHarnessWorkspacesDeleteDialogComponent } from "./delete-dialog.component";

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
  imports: [DcfHarnessWorkspacesDeleteDialogComponent],
  template: `<ngx-decaf-harness-workspaces-delete-dialog />`,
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
        uid: signal("dcf-harness-workspaces-delete-dialog-test"),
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

describe("DcfHarnessWorkspacesDeleteDialogComponent", () => {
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

  const normalize = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

  const open = async (fixture: ReturnType<typeof mount>, activity = [{ kind: "turn" }]): Promise<void> => {
    fixture.componentInstance.store.deleteDialog.set({
      sessionId: "s1",
      title: "Deploy pipeline",
      activity: activity as never,
      stopActivity: false,
    });
    await settle(fixture);
  };

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of([])), sessions: vi.fn(() => of([])) });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("names the conversation, lists what stops, and starts on Cancel", async () => {
    const fixture = mount();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    await open(fixture);
    const text = normalize(find(fixture, "sessions-list-delete-dialog")!.textContent);
    expect(text).toContain("harness.sessionsList.delete.confirm.title");
    expect(text).toContain("title=Deploy pipeline");
    expect(text).toContain("harness.sessionsList.archive.confirm.turn");
    const cancel = find(fixture, "sessions-list-delete-cancel")!;
    expect(cancel.hasAttribute("data-dialog-autofocus")).toBe(true);
    expect(document.activeElement).toBe(cancel.querySelector("button"));
  });

  it("sends no stopActivity first, shows what runs on 409, and sends it on the next press", async () => {
    api.deleteSession
      .mockReturnValueOnce(
        throwError(() => ({
          status: 409,
          error: {
            code: "WORKSPACE_SESSION_ACTIVE",
            activity: [{ kind: "job", items: [{ id: "job-1", label: "Build tests" }] }],
          },
        }))
      )
      .mockReturnValueOnce(of({ sessionId: "s1", removed: ["s1", "child-1"] }));
    const fixture = mount();
    await open(fixture, []);
    find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(api.deleteSession).toHaveBeenLastCalledWith("s1", { stopActivity: false });
    expect(fixture.componentInstance.store.deleteDialog()).not.toBeNull();
    const activity = normalize(find(fixture, "sessions-list-delete-activity")!.textContent);
    expect(activity).toContain("harness.sessionsList.archive.confirm.jobs.one");
    expect(activity).toContain("names=Build tests");
    expect(normalize(find(fixture, "sessions-list-delete-error")!.textContent)).toContain(
      "harness.sessionsList.delete.confirm.running"
    );

    find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(api.deleteSession).toHaveBeenLastCalledWith("s1", { stopActivity: true });
    expect(fixture.componentInstance.store.deleteDialog()).toBeNull();
  });

  it("stays open on a refusal with its message and keeps the buttons disabled while busy", async () => {
    api.deleteSession
      .mockReturnValueOnce(throwError(() => ({ status: 500, error: "delete failed" })))
      .mockReturnValueOnce(new Subject<never>().asObservable());
    const fixture = mount();
    await open(fixture);
    find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(normalize(find(fixture, "sessions-list-delete-error")!.textContent)).toBe("delete failed");
    expect(fixture.componentInstance.store.deleteDialog()).not.toBeNull();

    find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(normalize(find(fixture, "sessions-list-delete-pending")?.textContent)).toBe(
      "harness.sessionsList.delete.confirm.pending"
    );
    expect(find(fixture, "sessions-list-delete-cancel")!.querySelector("button")!.disabled).toBe(true);
    expect(find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!.disabled).toBe(true);
    fixture.componentInstance.store.dismissDeleteDialog();
    expect(fixture.componentInstance.store.deleteDialog()).not.toBeNull();
  });

  it("after a 409 asks for a new act: focuses Cancel, ignores the second click of a double click and says it stops the work", async () => {
    const answer = new Subject<{ sessionId: string; removed: string[] }>();
    api.deleteSession
      .mockReturnValueOnce(answer.asObservable())
      .mockReturnValueOnce(of({ sessionId: "s1", removed: ["s1"] }));
    const fixture = mount();
    await open(fixture, []);
    const confirm = find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!;
    confirm.focus();
    confirm.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    fixture.detectChanges();
    expect(api.deleteSession).toHaveBeenCalledTimes(1);
    answer.error({
      status: 409,
      error: { code: "WORKSPACE_SESSION_ACTIVE", activity: [{ kind: "turn" }] },
    });
    fixture.detectChanges();
    await settle(fixture);
    await settle(fixture);
    expect(document.activeElement).toBe(find(fixture, "sessions-list-delete-cancel")!.querySelector("button"));
    expect(normalize(find(fixture, "sessions-list-delete-confirm")!.textContent)).toContain(
      "harness.sessionsList.delete.confirm.actionStop"
    );
    confirm.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 2 }));
    fixture.detectChanges();
    expect(api.deleteSession).toHaveBeenCalledTimes(1);
    confirm.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    fixture.detectChanges();
    expect(api.deleteSession).toHaveBeenLastCalledWith("s1", { stopActivity: true });
  });

  it("gives the focus back inside the question after a refusal dropped it", async () => {
    const pending = new Subject<never>();
    api.deleteSession.mockReturnValueOnce(pending.asObservable());
    const fixture = mount();
    await open(fixture);
    const confirm = find(fixture, "sessions-list-delete-confirm")!.querySelector("button")!;
    confirm.focus();
    confirm.click();
    fixture.detectChanges();
    expect(confirm.disabled).toBe(true);
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      pending.error({ status: 500, error: "delete failed" });
      fixture.detectChanges();
      await settle(fixture);
      await settle(fixture);
      expect(document.activeElement).toBe(confirm);
    } finally {
      outside.remove();
    }
  });
});
