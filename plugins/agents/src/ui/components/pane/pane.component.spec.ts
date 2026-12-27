/**
 * @module harness-agents/ui/components/pane/spec
 * @summary The agents section drawn for real from its layout: the form of the selected agent saves each change for the agent it was made for, says which version runs and asks before it deletes.
 */
import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { AgentsLayoutModel } from "../../layout/AgentsLayoutModel";

const app = appEn as any;
const en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };

@Component({
  standalone: true,
  imports: [DcfRendererComponent],
  template: '<ngx-decaf-renderer [model]="layout" />',
})
class HostComponent {
  readonly layout = new AgentsLayoutModel();
}

const agent = (id: string, name: string, more: Partial<AgentProfileView> = {}): AgentProfileView => ({
  id,
  name,
  persona: "",
  model: "",
  tools: [],
  revision: 1,
  createdAt: 0,
  updatedAt: 0,
  ...more,
});

let fixture: ComponentFixture<HostComponent>;
let rows: AgentProfileView[];
let transport: Record<string, ReturnType<typeof vi.fn>>;
let listTeams: (next: { id: string; name?: string; nodes?: { agentProfileId?: string }[] }[]) => void;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const button = (id: string): HTMLButtonElement => byId(id)!.querySelector<HTMLButtonElement>("button")!;
const row = (id: string): HTMLButtonElement | null => find<HTMLButtonElement>(`[data-testid="agents-row-${id}"] button`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const click = async (id: string): Promise<void> => {
  button(id).click();
  await settle();
};
const field = (testId: string): HTMLInputElement | HTMLTextAreaElement =>
  byId(testId)!.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")!;
const type = async (target: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
};
const leave = async (target: HTMLInputElement | HTMLTextAreaElement): Promise<void> => {
  target.dispatchEvent(new Event("change", { bubbles: true }));
  target.dispatchEvent(new Event("blur"));
  await settle();
};
async function pick(testId: string, text: string): Promise<void> {
  byId(testId)!.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  const option = all('[role="option"]').find((entry) => entry.textContent!.trim() === text);
  expect(option, text).toBeTruthy();
  option!.click();
  await settle();
}

async function mount(initial: AgentProfileView[] = [agent("a", "Alpha"), agent("b", "Beta")]): Promise<void> {
  rows = initial.map((entry) => ({ ...entry }));
  let teams: { id: string; name?: string; nodes?: { agentProfileId?: string }[] }[] = [];
  transport = {
    list: vi.fn(async () => rows.map((entry) => ({ ...entry }))),
    update: vi.fn(async (id: string, body: Partial<AgentProfileView>) => {
      rows = rows.map((entry) => (entry.id === id ? { ...entry, ...body } : entry));
      return { ...rows.find((entry) => entry.id === id)! };
    }),
    create: vi.fn(),
    remove: vi.fn(async (id: string) => {
      rows = rows.filter((entry) => entry.id !== id);
      return { id, removed: true };
    }),
    publish: vi.fn(async (id: string) => {
      const current = rows.find((entry) => entry.id === id)!;
      const revision = Math.max(current.revision ?? 0, current.publishedRevision ?? 0) + 1;
      rows = rows.map((entry) =>
        entry.id === id ? { ...entry, revision, publishedRevision: revision, state: "published" } : entry
      );
      return { id: `v${revision}`, agentProfileId: id, revision, contentHash: "h", snapshot: { name: current.name, persona: current.persona, model: current.model, tools: [] }, createdAt: 1 };
    }),
    versions: vi.fn(async () => []),
    restore: vi.fn(),
    test: vi.fn(),
    tools: vi.fn(async () => []),
    teams: vi.fn(async () => teams),
    settings: vi.fn(),
    saveSettings: vi.fn(),
    approvalAccess: vi.fn(async () => ({ secret: null })),
  };
  listTeams = (next) => (teams = next);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(HostComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  await until(() => expect(row("a")).not.toBeNull());
  await settle();
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the agent pane", () => {
  it("C47 saves each change in the agent it was made for", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    expect(row("a")!.getAttribute("aria-selected")).toBe("true");

    // A choice saves at once, one request.
    await pick("agents-approval-select", "Full access");
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(1));
    expect(transport['update']).toHaveBeenCalledWith("a", { approvalMode: "full" }, {});
    await settle();

    // A text saves on leaving, or on Enter, one request each time.
    const role = field("agents-role-input");
    await type(role, "Lead");
    await leave(role);
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(2));
    expect(transport['update']).toHaveBeenLastCalledWith("a", { role: "Lead" }, {});
    const department = field("agents-department-input");
    await type(department, "Core");
    department.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(3));
    expect(transport['update']).toHaveBeenLastCalledWith("a", { department: "Core" }, {});
    await leave(department);
    expect(transport['update']).toHaveBeenCalledTimes(3);

    // A failure keeps what was typed and offers Retry.
    transport['update'].mockRejectedValueOnce(new HarnessError("role must be at most 80 characters", "AgentProfileValidationError", 400));
    const longRole = field("agents-role-input");
    await type(longRole, "A role that is far too long for the limit of the field");
    await leave(longRole);
    await until(() => expect(byId("agents-save-error")).not.toBeNull());
    expect(byId("agents-save-error")!.textContent).toContain("role must be at most 80 characters");
    expect(byId("agents-field-error-role")!.textContent).toContain("role must be at most 80 characters");
    expect(field("agents-role-input").value).toBe("A role that is far too long for the limit of the field");
    await click("agents-save-retry");
    await until(() => expect(byId("agents-save-error")).toBeNull());

    // A save on its way lands in the agent it was made for, also after another agent is selected.
    let answer!: (row: AgentProfileView) => void;
    transport['update'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve as never)));
    const persona = field("agents-persona-input");
    await type(persona, "You review work.");
    await leave(persona);
    await until(() => expect(transport['update']).toHaveBeenLastCalledWith("a", { persona: "You review work." }, {}));
    row("b")!.click();
    await settle();
    await until(() => expect(state.selectedId()).toBe("b"));
    expect(state.current()!.persona).not.toBe("You review work.");
    answer({ ...rows.find((entry) => entry.id === "a")!, persona: "You review work." });
    await settle();
    expect(state.agents().find((entry) => entry.id === "a")!.persona).toBe("You review work.");
    expect(state.current()!.id).toBe("b");
  });

  it("C49 says which version runs", async () => {
    await mount([
      agent("a", "Alpha", { state: "draft", persona: "" }),
      agent("b", "Beta", { state: "changed", revision: 3, publishedRevision: 2 }),
      agent("c", "Gamma", { state: "published", revision: 2, publishedRevision: 2 }),
    ]);
    await until(() => expect(byId("agents-state")).not.toBeNull());
    expect(byId("agents-state")!.textContent).toContain("Not published: runs use what is on the screen");
    expect(button("agents-publish").disabled).toBe(false);

    row("b")!.click();
    await settle();
    await until(() => expect(byId("agents-state")!.textContent).toContain("Changes to publish: runs still use version 2"));
    expect(button("agents-publish").disabled).toBe(false);

    row("c")!.click();
    await settle();
    await until(() => expect(byId("agents-state")!.textContent).toContain("Version 2 is in use"));
    expect(button("agents-publish").disabled).toBe(true);

    // An empty persona shows the refusal of a publish in that field.
    row("a")!.click();
    await settle();
    transport['publish'].mockRejectedValueOnce(new HarnessError('Agent "a" is invalid and cannot be published', "AgentProfileValidationError", 422));
    await click("agents-publish");
    await until(() => expect(byId("agents-field-error-persona")).not.toBeNull());
    expect(byId("agents-field-error-persona")!.textContent).toContain("cannot be published");
  });

  it("C50 asks before it deletes", async () => {
    await mount([agent("a", "Alpha"), agent("b", "Beta")]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    listTeams([{ id: "t1", name: "Core team", nodes: [{ agentProfileId: "b" }] }]);

    await click("agents-menu");
    await until(() => expect(byId("agents-delete")).not.toBeNull());
    find<HTMLElement>('[data-testid="agents-delete"]')!.click();
    await settle();
    await until(() => expect(byId("settings-delete-dialog")!.querySelector('[role="dialog"]')).not.toBeNull());
    const dialog = byId("settings-delete-dialog")!;
    expect(dialog.textContent).toContain("Alpha");
    expect(dialog.textContent).toContain("versions");
    find<HTMLElement>('[data-testid="settings-delete-dialog-confirm"] button')!.click();
    await until(() => expect(transport['remove']).toHaveBeenCalledExactlyOnceWith("a"));
    await until(() => expect(row("a")).toBeNull());
    await until(() => expect(row("b")!.getAttribute("aria-selected")).toBe("true"));
    await until(() => expect(document.activeElement).toBe(row("b")));

    // In a team: the refusal says in which one and nothing is deleted.
    await click("agents-menu");
    await until(() => expect(byId("agents-delete")).not.toBeNull());
    find<HTMLElement>('[data-testid="agents-delete"]')!.click();
    await settle();
    await until(() => expect(byId("agents-action-error")).not.toBeNull());
    expect(byId("agents-action-error")!.textContent).toContain("Core team");
    expect(byId("settings-delete-dialog")!.querySelector('[role="dialog"]')).toBeNull();
    expect(transport['remove']).toHaveBeenCalledTimes(1);
  });
});
