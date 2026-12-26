import { Component, input, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { setActivePlugins, HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, WorkspaceService } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DcfHarnessWorkspacesInfoComponent } from "./info.component";
import { registerInfoEntry } from "./info.registry";

@Component({ selector: "ngx-test-group", template: `<p data-testid="group">{{ sessionId() }} {{ data() }}</p><button>inside</button>` })
class GroupComponent {
  static answers: Array<(text: string) => void> = [];
  readonly sessionId = input<string>();
  readonly data = signal("waiting");
  constructor() {
    GroupComponent.answers.push((text) => this.data.set(text));
  }
}

describe("DcfHarnessWorkspacesInfoComponent", () => {
  const activeSessionId = signal<string | null>("s1");
  const draftSessionId = signal<string | null>(null);
  let dispose: Array<() => void> = [];
  let fixture: ComponentFixture<DcfHarnessWorkspacesInfoComponent>;

  beforeEach(() => {
    activeSessionId.set("s1");
    draftSessionId.set(null);
    GroupComponent.answers = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => "token" },
        {
          provide: WorkspaceService,
          useValue: { activeSessionId, draftSessionId, activeWorkspaceId: signal("w1"), activeSession: signal(undefined) },
        },
      ],
    });
  });

  afterEach(() => {
    for (const remove of dispose) remove();
    dispose = [];
    setActivePlugins(null);
    fixture.nativeElement.remove();
  });

  const entry = (id: string, more: object = {}) =>
    dispose.push(
      registerInfoEntry("group", {
        id,
        order: 1,
        labelKey: `${id}.label`,
        pluginId: id,
        hostInputs: ["sessionId"],
        loadComponent: async () => GroupComponent,
        ...more,
      })
    );

  async function settle(): Promise<void> {
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessWorkspacesInfoComponent);
    document.body.appendChild(fixture.nativeElement);
    await settle();
  }

  const icon = (): HTMLButtonElement => fixture.nativeElement.querySelector("button");
  const dialog = (): HTMLElement | null => fixture.nativeElement.querySelector('[role="dialog"]');
  async function open(): Promise<void> {
    icon().click();
    await settle();
  }

  it("C17 is off without a conversation and says why", async () => {
    activeSessionId.set(null);
    draftSessionId.set("draft");
    await mount();
    expect(icon().getAttribute("aria-disabled")).toBe("true");
    expect(icon().disabled).toBe(false);
    expect(icon().getAttribute("aria-label")).toBe("harness.workspace.info.labelOff");
    icon().focus();
    expect(document.activeElement).toBe(icon());
    await open();
    expect(dialog()).toBeNull();
  });

  it("C18 opens with the focus inside", async () => {
    await mount();
    await open();
    expect(dialog()!.getAttribute("aria-label")).toBe("harness.workspace.info.label");
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    expect(icon().getAttribute("aria-expanded")).toBe("true");
    expect(icon().getAttribute("aria-controls")).toBe(dialog()!.id);
  });

  it("C19 closes and gives the focus back", async () => {
    await mount();
    await open();
    let heard = 0;
    const listener = (): void => void heard++;
    document.addEventListener("keydown", listener);
    dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    document.removeEventListener("keydown", listener);
    await settle();
    expect(dialog()).toBeNull();
    expect(heard).toBe(0);
    expect(document.activeElement).toBe(icon());
    await open();
    icon().click();
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(icon());
  });

  it("C20 closes when the person leaves", async () => {
    const outside = document.body.appendChild(document.createElement("button"));
    await mount();
    await open();
    outside.focus();
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(outside);
    await open();
    document.body.click();
    await settle();
    expect(dialog()).toBeNull();
    outside.remove();
  });

  it("C21 follows the conversation", async () => {
    entry("one");
    await mount();
    await open();
    activeSessionId.set("s2");
    await settle();
    const [late, current] = GroupComponent.answers;
    current!("new");
    late!("old");
    await settle();
    expect(fixture.nativeElement.querySelector('[data-testid="group"]').textContent).toBe("s2 new");
    activeSessionId.set(null);
    await settle();
    expect(dialog()).toBeNull();
  });

  it("C24 an entry that is off", async () => {
    setActivePlugins([]);
    entry("kept", { settingsKey: "kept-settings", loadComponent: undefined });
    entry("gone", { order: 2 });
    await mount();
    await open();
    const link = fixture.nativeElement.querySelector('a[href="/settings/kept-settings"]');
    expect(link.textContent.trim()).toBe("harness.workspace.info.off");
    expect(fixture.nativeElement.textContent).toContain("kept.label");
    expect(fixture.nativeElement.textContent).not.toContain("gone.label");
    expect(fixture.nativeElement.querySelector('[data-testid="group"]')).toBeNull();
    setActivePlugins(["kept", "gone"]);
    await settle();
    expect(fixture.nativeElement.querySelector('[data-testid="group"]')).not.toBeNull();
    expect(link.textContent.trim()).toBe("harness.workspace.info.on");
  });
});
