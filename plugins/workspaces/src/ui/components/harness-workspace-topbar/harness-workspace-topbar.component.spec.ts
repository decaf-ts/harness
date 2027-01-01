/**
 * @module harness-workspaces/ui/components/harness-workspace-topbar/harness-workspace-topbar.component.spec
 * @description Coverage for {@link HarnessWorkspaceTopbarComponent}: one tab per open conversation, the
 * active tab, opening a tab, starting a new conversation and the projected actions after the `+`.
 */
import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceService } from "../../services/workspace.service";
import { HarnessWorkspaceTopbarComponent } from "./harness-workspace-topbar.component";

const TRANSLATIONS = {
  harness: {
    workspace: {
      sidebar: { untitled: "Untitled" },
      topbar: { newSession: "New conversation" },
    },
  },
};

@Component({
  imports: [HarnessWorkspaceTopbarComponent],
  template: `<ngx-decaf-harness-workspace-topbar><span data-testid="topbar-action">action</span></ngx-decaf-harness-workspace-topbar>`,
})
class TopbarHostComponent {}

describe("HarnessWorkspaceTopbarComponent", () => {
  const page = {
    openTabs: signal<{ sessionId: string; title: string }[]>([]),
    activeSessionId: signal<string | null>(null),
    openSession: vi.fn(async () => undefined),
    newSession: vi.fn(async () => undefined),
  };
  let fixture: ComponentFixture<TopbarHostComponent>;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = (testId: string): HTMLElement | null =>
    root().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const clickable = (testId: string): HTMLButtonElement => {
    const host = find(testId);
    expect(host, `missing ${testId}`).not.toBeNull();
    return (host!.matches("button") ? host : host!.querySelector("button")) as HTMLButtonElement;
  };
  const tabs = (): HTMLElement[] => Array.from(root().querySelectorAll<HTMLElement>('[role="tab"]'));

  let ownScroll: PropertyDescriptor | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    ownScroll = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
    Element.prototype.scrollIntoView = vi.fn();
    page.openTabs.set([]);
    page.activeSessionId.set(null);
    await TestBed.configureTestingModule({
      imports: [TopbarHostComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: WorkspaceService, useValue: page },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", TRANSLATIONS);
    translate.setDefaultLang("en");
    translate.use("en");
    fixture = TestBed.createComponent(TopbarHostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    if (ownScroll) Object.defineProperty(Element.prototype, "scrollIntoView", ownScroll);
    else Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    fixture?.destroy();
  });

  it("draws a tab for each open conversation and the untitled text for an empty title", () => {
    expect(tabs()).toHaveLength(0);
    page.openTabs.set([
      { sessionId: "s1", title: "First" },
      { sessionId: "s2", title: "" },
    ]);
    fixture.detectChanges();
    const items = tabs();
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("First");
    expect(items[1].textContent).toContain("Untitled");
  });

  it("marks the tab of the active conversation and opens the tab clicked", () => {
    page.openTabs.set([
      { sessionId: "s1", title: "First" },
      { sessionId: "s2", title: "Second" },
    ]);
    page.activeSessionId.set("s2");
    fixture.detectChanges();
    const items = tabs();
    expect(items[1].getAttribute("aria-selected")).toBe("true");
    expect(items[0].getAttribute("aria-selected")).toBe("false");

    items[0].click();
    fixture.detectChanges();
    expect(page.openSession).toHaveBeenCalledWith("s1", "First");
  });

  it("starts a new conversation from the plus button", () => {
    const plus = clickable("workspace-topbar-new");
    expect(plus.getAttribute("aria-label")).toBe("New conversation");
    plus.click();
    expect(page.newSession).toHaveBeenCalledOnce();
  });

  it("projects the page actions after the plus button", () => {
    const action = find("topbar-action")!;
    const plus = find("workspace-topbar-new")!;
    expect(action.textContent).toBe("action");
    expect(plus.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
