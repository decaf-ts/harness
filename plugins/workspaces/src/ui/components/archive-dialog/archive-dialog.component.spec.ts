/**
 * @module harness-workspaces/ui/components/archive-dialog/archive-dialog.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesArchiveDialogComponent}: the question shown
 * for a running conversation (title, description, activity lines), Cancel, Confirm with the
 * pending state and the error inside the dialog, and the busy guard.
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
import { DcfHarnessWorkspacesArchiveDialogComponent } from "./archive-dialog.component";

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
  imports: [DcfHarnessWorkspacesArchiveDialogComponent],
  template: `<ngx-decaf-harness-workspaces-archive-dialog />`,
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
        uid: signal("dcf-harness-workspaces-archive-dialog-test"),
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

describe("DcfHarnessWorkspacesArchiveDialogComponent", () => {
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

  const find = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  const open = (fixture: ReturnType<typeof mount>): void => {
    fixture.componentInstance.store.archiveDialog.set({
      sessionId: "s1",
      title: "Deploy pipeline",
      activity: [
        { kind: "turn" } as never,
        { kind: "job", items: [{ id: "job-1", label: "Build tests" }] } as never,
      ],
    });
    fixture.detectChanges();
  };

  const normalize = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of([])), sessions: vi.fn(() => of([])) });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("puts the focus on Cancel when the question opens", async () => {
    const fixture = mount();
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      open(fixture);
      const cancel = find(fixture, "sessions-list-archive-cancel")!.querySelector<HTMLButtonElement>("button")!;
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(document.activeElement).toBe(cancel);
      });
    } finally {
      fixture.destroy();
      host.remove();
    }
  });

  it("stays closed without a request, and open draws the title, the description and the activity lines", () => {
    const fixture = mount();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();

    open(fixture);
    const dialog = find(fixture, "sessions-list-archive-dialog")!.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("harness.sessionsList.archive.confirm.title");
    const text = normalize(find(fixture, "sessions-list-archive-dialog")!.textContent);
    expect(text).toContain("harness.sessionsList.archive.confirm.description title=Deploy pipeline");
    const activity = normalize(find(fixture, "sessions-list-archive-activity")!.textContent);
    expect(activity).toContain("harness.sessionsList.archive.confirm.turn");
    expect(activity).toContain("harness.sessionsList.archive.confirm.jobs.one");
    expect(activity).toContain("names=Build tests");
    expect(find(fixture, "sessions-list-archive-cancel")!.hasAttribute("data-dialog-autofocus")).toBe(true);
  });

  it("cancels without a request and confirms the stop and archive through the store", () => {
    const fixture = mount();
    const archived: { sessionId: string }[] = [];
    fixture.componentInstance.sessionArchived.subscribe((event) => archived.push(event));
    open(fixture);

    find(fixture, "sessions-list-archive-cancel")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(api.archiveWorkspaceSession).not.toHaveBeenCalled();
    expect(find(fixture, "sessions-list-archive-dialog")!.querySelector('[role="dialog"]')).toBeNull();

    api.archiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: ["s1"] }));
    open(fixture);
    find(fixture, "sessions-list-archive-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(api.archiveWorkspaceSession).toHaveBeenCalledExactlyOnceWith("s1", { stopActivity: true });
    expect(archived).toEqual([{ sessionId: "s1" }]);
    expect(find(fixture, "sessions-list-archive-dialog")!.querySelector('[role="dialog"]')).toBeNull();
  });

  it("shows the pending state while stopping and keeps the dialog open when dismissed while busy", () => {
    const pending = new Subject<{ archivedSessionIds: string[] }>();
    api.archiveWorkspaceSession.mockReturnValueOnce(pending.asObservable());
    const fixture = mount();
    open(fixture);
    find(fixture, "sessions-list-archive-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();

    expect(normalize(find(fixture, "sessions-list-archive-pending")?.textContent)).toBe(
      "harness.sessionsList.archive.confirm.pending"
    );
    expect(find(fixture, "sessions-list-archive-cancel")!.querySelector("button")!.disabled).toBe(true);
    expect(find(fixture, "sessions-list-archive-confirm")!.querySelector("button")!.disabled).toBe(true);

    fixture.componentInstance.store.dismissArchiveDialog();
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-archive-dialog")!.querySelector('[role="dialog"]')).not.toBeNull();

    pending.next({ archivedSessionIds: ["s1"] });
    pending.complete();
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-archive-dialog")!.querySelector('[role="dialog"]')).toBeNull();
  });

  it("shows the server error inside the dialog when the stop-and-archive request fails", () => {
    api.archiveWorkspaceSession.mockReturnValueOnce(throwError(() => ({ status: 500, error: "stop failed" })));
    const fixture = mount();
    open(fixture);
    find(fixture, "sessions-list-archive-confirm")!.querySelector("button")!.click();
    fixture.detectChanges();

    expect(normalize(find(fixture, "sessions-list-archive-error")?.textContent)).toBe("stop failed");
    expect(find(fixture, "sessions-list-archive-dialog")!.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
