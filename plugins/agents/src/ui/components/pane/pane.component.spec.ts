/**
 * @module harness-agents/ui/components/pane/spec
 * @summary The agents section drawn for real from its layout: the form of the selected agent saves each change for the agent it was made for, says which version runs and asks before it deletes.
 */
import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { AgentsLayoutModel } from "../../layout/AgentsLayoutModel";
import { fakeAgentsTransport } from "../../testing/fake-transport";
import { leaveEditor, patchRanges, typeInto } from "../../testing/editor";

patchRanges();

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
const typeEditor = async (testId: string, value: string): Promise<void> => {
  await until(() => expect(byId(testId)?.querySelector(".cm-editor")).not.toBeNull());
  typeInto(testId, value);
  await settle();
};
const leaveEditorField = async (testId: string): Promise<void> => {
  leaveEditor(testId);
  await settle();
};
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
  const teams: { id: string; name?: string; nodes?: { agentProfileId?: string }[] }[] = [];
  transport = fakeAgentsTransport(rows, { teams });
  listTeams = (next) => teams.splice(0, teams.length, ...next);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: AGENTS_TRANSPORT, useValue: transport },
      {
        provide: HARNESS_PROVIDERS_API,
        useValue: {
          aiProviders: async () => [
            { id: "openai", label: "OpenAI", models: ["gpt-5", "gpt-5-mini"], active: true, defaultModel: "gpt-5" },
            { id: "anthropic", label: "Anthropic", models: ["claude-sonnet"] },
          ],
          providerDefault: async () => null,
          setProviderDefault: async () => ({ provider: "", model: "" }),
        },
      },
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
    byId("agents-save-error")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(byId("agents-save-error")).toBeNull());

    // A save on its way lands in the agent it was made for, also after another agent is selected.
    let answer!: (row: AgentProfileView) => void;
    transport['update'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve as never)));
    await typeEditor("agents-persona-input", "You review work.");
    await leaveEditorField("agents-persona-input");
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
    await until(() => expect(byId("agents-persona-input-error")).not.toBeNull());
    expect(byId("agents-persona-input-error")!.textContent).toContain("cannot be published");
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

  it("C48 saves a whole provider and model pair in one change, from empty and from a stored pair", async () => {
    await mount([agent("a", "Alpha", { provider: "", model: "" })]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(byId("agents-main-provider")).not.toBeNull());
    await until(() => expect(state.providers()?.length).toBe(2));

    // From the empty pair: the two choices go in one patch, so the server accepts the pair.
    await pick("agents-main-provider", "OpenAI");
    await pick("agents-main-model", "gpt-5");
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(1));
    expect(transport['update']).toHaveBeenCalledWith("a", { provider: "openai", model: "gpt-5" }, {});
    await until(() => expect(state.current()!.provider).toBe("openai"));
    expect(state.current()!.model).toBe("gpt-5");
    expect(byId("agents-save-error")).toBeNull();

    // From a stored pair to another: still one patch with both fields.
    await pick("agents-main-provider", "Anthropic");
    await pick("agents-main-model", "claude-sonnet");
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(2));
    expect(transport['update']).toHaveBeenLastCalledWith("a", { provider: "anthropic", model: "claude-sonnet" }, {});
    await until(() => expect(state.current()!.provider).toBe("anthropic"));
    expect(state.current()!.model).toBe("claude-sonnet");

    // Back to the default of the application: one change with both fields empty.
    await pick("agents-main-provider", "Default (gpt-5)");
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(3));
    expect(transport['update']).toHaveBeenLastCalledWith("a", { provider: "", model: "" }, {});
    await until(() => expect(state.current()!.provider).toBe(""));
    expect(state.current()!.model).toBe("");
    expect(byId("agents-save-error")).toBeNull();
  });

  it("C48 keeps a change the server refused with its error and Retry when the approval question is cancelled", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    transport['approvalAccess'].mockResolvedValue({ secret: "pin", pinLength: 6 });
    transport['update'].mockRejectedValueOnce(
      new HarnessError("approval is required for full access", "ApprovalRequiredError", 401)
    );
    await pick("agents-approval-select", "Full access");
    await until(() => expect(byId("agents-approval")).not.toBeNull());
    click("agents-approval-cancel");
    await settle();
    // Cancelling never shows the refused change as saved: the error and Retry stay.
    expect(byId("agents-approval")).toBeNull();
    await until(() => expect(byId("agents-save-error")).not.toBeNull());
    expect(byId("agents-save-error")!.textContent).toContain("approval is required for full access");
    expect(byId("agents-save-error")!.querySelector("button")).not.toBeNull();
    expect(state.saveOf("a").saving).toBe(false);
  });
});
