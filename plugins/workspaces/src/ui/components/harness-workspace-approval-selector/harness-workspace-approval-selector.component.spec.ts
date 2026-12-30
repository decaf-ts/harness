/**
 * @module harness-workspaces/ui/components/harness-workspace-approval-selector/harness-workspace-approval-selector.component.spec
 * @description Coverage for {@link HarnessWorkspaceApprovalSelectorComponent}: the current mode on the trigger,
 * the four choices of the menu, applying a choice, the unenforced note and the disabled trigger.
 */
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessConversationService } from "../../services/conversation.service";
import { HarnessWorkspaceApprovalSelectorComponent } from "./harness-workspace-approval-selector.component";

type ApprovalMode = "agent" | "edits" | "auto" | "full";

const TRANSLATIONS = {
  harness: {
    workspace: {
      approval: {
        label: "Approval mode",
        unenforced: "No sandbox confines the commands of this server.",
        mode: { agent: "Ask", edits: "Edits", auto: "Auto", full: "Bypass permissions (YOLO mode)" },
        trigger: { full: "Bypass permissions" },
        description: { agent: "Ask first", edits: "Edit files", auto: "Approve automatically", full: "Run anything" },
      },
    },
  },
};

describe("HarnessWorkspaceApprovalSelectorComponent", () => {
  const page = {
    approvalMode: signal<ApprovalMode>("edits"),
    sandboxEnforced: signal(false),
    selectApprovalMode: vi.fn((mode: ApprovalMode) => page.approvalMode.set(mode)),
  };
  let fixture: ComponentFixture<HarnessWorkspaceApprovalSelectorComponent>;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = (testId: string): HTMLElement | null =>
    root().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const clickable = (testId: string): HTMLButtonElement => {
    const host = find(testId);
    expect(host, `missing ${testId}`).not.toBeNull();
    return (host!.matches("button") ? host : host!.querySelector("button")) as HTMLButtonElement;
  };
  const open = (): void => {
    clickable("workspace-approval-trigger").click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    page.approvalMode.set("edits");
    page.sandboxEnforced.set(false);
    await TestBed.configureTestingModule({
      imports: [HarnessWorkspaceApprovalSelectorComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: DcfHarnessConversationService, useValue: page },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", TRANSLATIONS);
    translate.setDefaultLang("en");
    translate.use("en");
    fixture = TestBed.createComponent(HarnessWorkspaceApprovalSelectorComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture?.destroy());

  it("shows the current mode on the trigger and opens the four choices checked on it", () => {
    const trigger = clickable("workspace-approval-trigger");
    expect(trigger.getAttribute("aria-label")).toBe("Edits");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    open();
    expect(clickable("workspace-approval-trigger").getAttribute("aria-expanded")).toBe("true");
    const rows = Array.from(root().querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      "Ask",
      "Edits",
      "Auto",
      "Bypass permissions (YOLO mode)",
    ]);
    expect(clickable("workspace-approval-mode-edits").getAttribute("aria-checked")).toBe("true");
    for (const mode of ["agent", "auto", "full"]) {
      expect(clickable(`workspace-approval-mode-${mode}`).getAttribute("aria-checked")).toBe("false");
    }
    expect(clickable("workspace-approval-mode-full").textContent).toContain("Run anything");
  });

  it("keeps the short name of the full mode on the trigger and shows the long one in the menu", () => {
    page.approvalMode.set("full");
    fixture.detectChanges();
    const trigger = clickable("workspace-approval-trigger");
    expect(trigger.getAttribute("aria-label")).toBe("Bypass permissions");
    expect(trigger.textContent).toContain("Bypass permissions");
    expect(trigger.textContent).not.toContain("YOLO mode");

    open();
    expect(clickable("workspace-approval-mode-full").textContent).toContain("Bypass permissions (YOLO mode)");
  });

  it("applies the chosen mode to the page and closes the menu", () => {
    open();
    clickable("workspace-approval-mode-auto").click();
    fixture.detectChanges();
    expect(page.selectApprovalMode).toHaveBeenCalledWith("auto");
    expect(clickable("workspace-approval-trigger").getAttribute("aria-label")).toBe("Auto");
    expect(clickable("workspace-approval-trigger").getAttribute("aria-expanded")).toBe("false");
    expect(find("workspace-approval-mode-auto")).toBeNull();
  });

  it("says when no sandbox confines the commands and hides the note when one does", () => {
    open();
    expect(find("workspace-approval-unenforced")!.textContent).toContain(
      "No sandbox confines the commands of this server."
    );
    page.sandboxEnforced.set(true);
    fixture.detectChanges();
    expect(find("workspace-approval-unenforced")).toBeNull();
  });

  it("stays closed while disabled", () => {
    fixture.componentRef.setInput("disabled", true);
    fixture.detectChanges();
    expect(clickable("workspace-approval-trigger").disabled).toBe(true);
    open();
    expect(clickable("workspace-approval-trigger").getAttribute("aria-expanded")).toBe("false");
    expect(find("workspace-approval-mode-edits")).toBeNull();
  });
});
