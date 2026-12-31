/**
 * @module harness-agents/ui/components/pane/spec
 * @summary The agents section drawn for real from its layout: the form of the selected agent saves each change for the agent it was made for, says which version runs and asks before it deletes.
 */
import { Component, EnvironmentInjector, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_PAGE, HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { AGENT_ASK_USER_RULE_ID, AGENT_ASK_USER_RULE_TEXT } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHarnessApi, sessionSummary } from "@harness/testing/harness-fixtures";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { AgentsLayoutModel } from "../../layout/AgentsLayoutModel";
import { fakeAgentsTransport } from "../../testing/fake-transport";
import { editorOf, editorText, leaveEditor, patchRanges, typeInto } from "../../testing/editor";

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
let api: Record<string, ReturnType<typeof vi.fn>>;
let transport: Record<string, ReturnType<typeof vi.fn>>;
type SpecTeam = {
  id: string;
  name?: string;
  nodes?: { id?: string; agentProfileId?: string; parentNodeId?: string }[];
};
let listTeams: (next: SpecTeam[]) => void;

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

async function mount(
  initial: AgentProfileView[] = [agent("a", "Alpha"), agent("b", "Beta")],
  workspaceId: string | null = null,
  initialTeams: SpecTeam[] = [],
  options: { rules?: { id: string; name: string; text: string; on: boolean; global: boolean; builtin: boolean }[] } = {}
): Promise<void> {
  rows = initial.map((entry) => ({ ...entry }));
  api = createHarnessApi<ReturnType<typeof vi.fn>>((implementation) => vi.fn(implementation));
  api["approvalAccess"].mockReturnValue(of({ secret: "pin", pinLength: 6 }));
  api["openAgentConversation"].mockReturnValue(
    of(sessionSummary({ sessionId: "main-1", workspaceId: "ws-1", agentMain: true, agentProfileId: "a" }))
  );
  const page: HarnessWorkspacePage = {
    workspaces: signal([]),
    sessions: signal([]),
    activeWorkspaceId: signal(workspaceId),
    activeSessionId: signal(null),
    draftSessionId: signal(null),
    newSessionIsolationAvailable: signal(false),
    newSessionIsolate: signal(false),
    newSessionIsolating: signal(false),
    setNewSessionIsolate: () => undefined,
    refresh: async () => undefined,
    selectWorkspace: async () => undefined,
    newSession: async () => undefined,
  };
  const teams: SpecTeam[] = [...initialTeams];
  transport = fakeAgentsTransport(rows, { teams, ...options });
  listTeams = (next) => teams.splice(0, teams.length, ...next);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: AGENTS_TRANSPORT, useValue: transport },
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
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

    // A server failure keeps what was typed and offers Retry.
    transport['update'].mockRejectedValueOnce(new HarnessError("role is not allowed", "AgentProfileValidationError", 400));
    const refusedRole = field("agents-role-input");
    await type(refusedRole, "Blocked");
    await leave(refusedRole);
    await until(() => expect(byId("agents-save-error")).not.toBeNull());
    expect(byId("agents-save-error")!.textContent).toContain("role is not allowed.");
    expect(byId("agents-field-error-role")!.textContent).toContain("role is not allowed.");
    expect(refusedRole.value).toBe("Blocked");
    // The refused field is marked for assistive technology and painted red.
    expect(refusedRole.getAttribute("aria-invalid")).toBe("true");
    expect(refusedRole.getAttribute("aria-describedby")).toContain(byId("agents-field-error-role")!.id);
    expect(refusedRole.className).toContain("border-error-500");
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

  it("B6 undo after changing the agent never saves the instructions of the other", async () => {
    await mount([
      agent("a", "Alpha", { persona: "Text of A" }),
      agent("b", "Beta", { persona: "Text of B" }),
    ]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    await until(() => expect(editorText("agents-persona-input")).toBe("Text of A"));
    await typeEditor("agents-persona-input", "Edited A");
    await leaveEditorField("agents-persona-input");
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("a", { persona: "Edited A" }, {}));
    const { undo } = await import("@codemirror/commands");
    row("b")!.click();
    await settle();
    await until(() => expect(editorText("agents-persona-input")).toBe("Text of B"));
    transport["update"].mockClear();
    undo(editorOf("agents-persona-input"));
    await settle();
    expect(editorText("agents-persona-input")).toBe("Text of B");
    await leaveEditorField("agents-persona-input");
    expect(transport["update"]).not.toHaveBeenCalledWith("b", expect.objectContaining({ persona: expect.stringContaining("A") }), {});
  });

  it("S1 saves the instructions with Ctrl/Cmd+S", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    await until(() => expect(byId("agents-persona-input")?.querySelector(".cm-editor")).not.toBeNull());
    await typeEditor("agents-persona-input", "Saved by shortcut");
    transport["update"].mockClear();
    editorOf("agents-persona-input").contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", code: "KeyS", ctrlKey: true, bubbles: true, cancelable: true })
    );
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("a", { persona: "Saved by shortcut" }, {}));
  });

  it("B14 refuses an output limit under 1 in the language of the page, keeps 0 and marks the field", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    transport["update"].mockClear();
    const limit = field("agents-max-tokens-input");
    await type(limit, "0");
    await leave(limit);
    await until(() => expect(byId("agents-field-error-maxTokens")).not.toBeNull());
    expect(byId("agents-field-error-maxTokens")!.textContent).toBe("Use a number greater than zero.");
    expect(byId("agents-save-error")!.textContent).toContain(
      "It could not be saved: Use a number greater than zero. What you typed is still on the screen."
    );
    expect(field("agents-max-tokens-input").value).toBe("0");
    expect(field("agents-max-tokens-input").getAttribute("aria-invalid")).toBe("true");
    expect(field("agents-max-tokens-input").getAttribute("aria-describedby")).toContain(byId("agents-field-error-maxTokens")!.id);
    expect(field("agents-max-tokens-input").className).toContain("border-error-500");
    expect(transport["update"]).not.toHaveBeenCalled();
  });

  it("B15/R7 the first row under a heading has no top padding; Memória keeps its line; the last row of a section has no bottom padding", async () => {
    await mount();
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="agents-section-use"] [data-testid="settings-item"]')];
    expect(rows.length).toBe(4);
    expect(rows[0].className).toContain("pt-0");
    // Memória is followed by the code switch and fields: neither is the last row and both keep their hairline (SPEC 2).
    expect(rows[2].className).not.toContain("pb-0");
    expect(rows[2].className).not.toContain("border-b-0");
    expect(rows[2].className).toContain("border-b ");
    expect(rows[3].className).not.toContain("border-b-0");
    expect(rows[3].className).toContain("border-b ");
    const model = [...document.querySelectorAll<HTMLElement>('[data-testid="agents-section-model"] [data-testid="settings-item"]')].at(-1)!;
    expect(model.className).toContain("pb-0");
    expect(model.className).toContain("border-b-0");
  });


  it("the switch of code is on for who leads, and sends what the person chose", async () => {
    await mount(
      [
        agent("a", "Alpha"),
        agent("b", "Beta"),
        agent("c", "Gamma", { askCode: false }),
      ],
      null,
      [
        {
          id: "t1",
          name: "Core team",
          nodes: [
            { id: "n1", agentProfileId: "a" },
            { id: "n2", agentProfileId: "b", parentNodeId: "n1" },
            { id: "n3", agentProfileId: "c", parentNodeId: "n1" },
          ],
        },
      ]
    );
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    await until(() => expect(state.teams()).not.toBeNull());
    await settle();
    const box = (): HTMLInputElement =>
      byId("agents-ask-code")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box().checked).toBe(true);
    transport["update"].mockClear();
    box().click();
    await settle();
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("a", { askCode: false }, {}));
    expect(box().checked).toBe(false);
    row("b")!.click();
    await settle();
    await until(() => expect(state.selectedId()).toBe("b"));
    expect(box().checked).toBe(false);
    transport["update"].mockClear();
    box().click();
    await settle();
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("b", { askCode: true }, {}));
    expect(box().checked).toBe(true);
    row("c")!.click();
    await settle();
    await until(() => expect(state.selectedId()).toBe("c"));
    expect(box().checked).toBe(false);
    transport["update"].mockClear();
    box().click();
    await settle();
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("c", { askCode: true }, {}));
    state.teams.set(null);
    fixture.detectChanges();
    expect(box().disabled).toBe(true);
  });

  it("R6 starts a new undo history when another agent has the same instructions", async () => {
    await mount([
      agent("a", "Alpha", { persona: "Same text" }),
      agent("b", "Beta", { persona: "Same text" }),
    ]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    await until(() => expect(editorText("agents-persona-input")).toBe("Same text"));
    await typeEditor("agents-persona-input", "Edited in A");
    const { undo } = await import("@codemirror/commands");
    row("b")!.click();
    await settle();
    await until(() => expect(editorText("agents-persona-input")).toBe("Same text"));
    transport["update"].mockClear();
    undo(editorOf("agents-persona-input"));
    await settle();
    expect(editorText("agents-persona-input")).toBe("Same text");
    await leaveEditorField("agents-persona-input");
    expect(transport["update"]).not.toHaveBeenCalledWith("b", expect.objectContaining({ persona: expect.stringContaining("Edited in A") }), {});
  });

  it("lists the rules that are on, ticks each by the agent choice and saves only what differs from the Global default", async () => {
    const long = "Keep a long answer focused and short. ".repeat(4).trim();
    await mount([agent("a", "Alpha", { rules: { declined: [AGENT_ASK_USER_RULE_ID], selected: ["r2", "gone"] } })], null, [], {
      rules: [
        { id: "r2", name: "Short answers", text: long, on: true, global: false, builtin: false },
        { id: "r3", name: "Off rule", text: "Off text.", on: false, global: true, builtin: false },
      ],
    });
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    await until(() => expect(byId("agents-section-rules")!.querySelectorAll('[data-testid="agents-agent-rule"]').length).toBe(2));
    const section = byId("agents-section-rules")!;
    // Only the rules that are on are listed; the off one is not.
    expect(section.textContent).toContain("Short answers");
    expect(section.textContent).not.toContain("Off rule");
    // The built-in rule carries the Global mark and is unticked because the agent declined it.
    const builtIn = section.querySelector<HTMLElement>(`[data-testid="agents-agent-rule"][data-rule="${AGENT_ASK_USER_RULE_ID}"]`)!;
    expect(builtIn.querySelector<HTMLInputElement>("input")!.checked).toBe(false);
    expect(section.querySelectorAll('[data-testid="agents-rule-global-mark"]').length).toBe(1);
    // The non-Global rule is ticked because the agent selected it; the deleted id is ignored.
    const picked = section.querySelector<HTMLElement>('[data-testid="agents-agent-rule"][data-rule="r2"]')!;
    expect(picked.querySelector<HTMLInputElement>("input")!.checked).toBe(true);
    const size = byId("agents-rules-size")!.textContent!;
    expect(size).toContain(String(long.length));
    expect(size).not.toContain("Off text");

    // Unticking a Global rule stores the refusal and leaves the other choice alone.
    transport["update"].mockClear();
    builtIn.querySelector<HTMLInputElement>("input")!.click();
    await settle();
    await until(() =>
      expect(transport["update"]).toHaveBeenCalledWith("a", { rules: { declined: [], selected: ["r2", "gone"] } }, {})
    );
    // Ticking twice returns to the default, which stores nothing for that rule.
    builtIn.querySelector<HTMLInputElement>("input")!.click();
    await settle();
    await until(() =>
      expect(transport["update"]).toHaveBeenLastCalledWith("a", { rules: { declined: [AGENT_ASK_USER_RULE_ID], selected: ["r2", "gone"] } }, {})
    );
    // Turning off the selected non-Global rule removes it from the selection.
    picked.querySelector<HTMLInputElement>("input")!.click();
    await settle();
    await until(() =>
      expect(transport["update"]).toHaveBeenLastCalledWith("a", { rules: { declined: [AGENT_ASK_USER_RULE_ID], selected: ["gone"] } }, {})
    );
    expect(AGENT_ASK_USER_RULE_TEXT.length).toBeGreaterThan(0);
  });

  it("B14 refuses a too-long role in the language of the page, with the limit, and keeps the text", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    transport["update"].mockClear();
    const role = field("agents-role-input");
    const long = "r".repeat(81);
    await type(role, long);
    await leave(role);
    await until(() => expect(byId("agents-field-error-role")).not.toBeNull());
    expect(byId("agents-field-error-role")!.textContent).toBe("Role must be at most 80 characters.");
    expect(field("agents-role-input").value).toBe(long);
    expect(field("agents-role-input").getAttribute("aria-invalid")).toBe("true");
    expect(byId("agents-save-error")!.textContent).toContain(
      "It could not be saved: Role must be at most 80 characters. What you typed is still on the screen."
    );
    expect(transport["update"]).not.toHaveBeenCalled();
  });

  it("the instructions section has the folder field and the file in the places of the map", async () => {
    await mount([
      agent("a", "Alpha"),
      agent("b", "Beta", { instructionsFolder: "/tmp/instructions", instructionsFile: "RULES.md" }),
    ]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    const section = (): HTMLElement => byId("agents-section-instructions")!;
    const orderOf = (names: string[]): string[] => {
      const allIds = Array.from(section().querySelectorAll("[data-testid]"), (el) => el.getAttribute("data-testid") ?? "");
      return names.filter((name) => allIds.includes(name));
    };
    const requiredMark = (testId: string): boolean =>
      Array.from(byId(testId)!.querySelectorAll("label [aria-hidden='true']")).some(
        (el) => el.textContent?.trim() === "*"
      );
    expect(requiredMark("agents-persona-input")).toBe(true);
    const names = [
      "agents-persona-input",
      "agents-open-notes",
      "agents-project-instructions",
      "agents-instructions-folder",
      "agents-instructions-file",
    ];
    expect(orderOf(names)).toEqual([
      "agents-persona-input",
      "agents-open-notes",
      "agents-project-instructions",
      "agents-instructions-folder",
    ]);
    expect(byId("agents-instructions-file")).toBeNull();
    expect(field("agents-instructions-folder").value).toBe("");
    expect(byId("agents-instructions-folder-helper")!.textContent).toContain(
      "SOUL.md is read before the text above"
    );

    await click("agents-row-b");
    await until(() => expect(field("agents-instructions-folder").value).toBe("/tmp/instructions"));
    expect(orderOf(names)).toEqual(names);
    const file = field("agents-instructions-file");
    expect(file.value).toBe("RULES.md");
    expect(file.getAttribute("placeholder")).toBe("AGENTS.md");
    expect(file.getAttribute("type")).toBe("text");
    expect(requiredMark("agents-persona-input")).toBe(false);
  });

  it("saves the instructions folder and its file for the selected agent", async () => {
    await mount([
      agent("a", "Alpha"),
      agent("b", "Beta", { instructionsFolder: "/tmp/instructions" }),
    ]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    transport["update"].mockClear();
    const folder = field("agents-instructions-folder");
    await type(folder, "/tmp/instr");
    await leave(folder);
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("a", { instructionsFolder: "/tmp/instr" }, {}));
    await until(() => expect(byId("agents-instructions-file")).not.toBeNull());
    const file = field("agents-instructions-file");
    await type(file, "RULES.md");
    await leave(file);
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("a", { instructionsFile: "RULES.md" }, {}));

    await click("agents-row-b");
    await until(() => expect(field("agents-instructions-folder").value).toBe("/tmp/instructions"));
    expect(field("agents-instructions-file").value).toBe("");
    await type(field("agents-instructions-file"), "RULES.md");
    await leave(field("agents-instructions-file"));
    await until(() => expect(transport["update"]).toHaveBeenCalledWith("b", { instructionsFile: "RULES.md" }, {}));
  });
  it("talk opens the main conversation", async () => {
    await mount(undefined, "ws-1");
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    await click("agents-menu");
    await until(() => expect(byId("agents-talk")).not.toBeNull());
    expect(byId("agents-talk")!.textContent).toContain("Talk");
    find<HTMLElement>('[data-testid="agents-talk"]')!.click();
    await until(() => expect(api["openAgentConversation"]).toHaveBeenCalledWith({ agentId: "a", workspaceId: "ws-1" }));
    await until(() =>
      expect(navigate).toHaveBeenCalledWith(["/workspace", "ws-1"], { queryParams: { sessionId: "main-1" } })
    );
  });

  it("with no workspace talk is off", async () => {
    await mount();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    await click("agents-menu");
    await until(() => expect(byId("agents-talk")).not.toBeNull());
    const talk = find<HTMLButtonElement>('[data-testid="agents-talk"]')!;
    expect(talk.disabled).toBe(true);
    talk.click();
    await settle();
    expect(api["openAgentConversation"]).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("pauses and says since when", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    await click("agents-menu");
    await until(() => expect(byId("agents-pause")).not.toBeNull());
    find<HTMLElement>('[data-testid="agents-pause"]')!.click();
    await settle();
    await until(() => expect(byId("agents-pause-modal")!.querySelector('[role="dialog"]')).not.toBeNull());
    const reason = field("agents-pause-reason");
    await type(reason, "on holiday");
    await click("agents-pause-confirm");
    await until(() => expect(transport["pause"]).toHaveBeenCalledWith("a", "on holiday"));
    await until(() => expect(byId("agents-state")!.textContent).toContain("Paused since"));
    const translate = TestBed.inject(TranslateService);
    const when = new Date(3).toLocaleString(translate.getCurrentLang() || undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(byId("agents-state")!.textContent).toContain(`Paused since ${when}: on holiday`);
    expect(byId("agents-row-state")!.textContent).toContain("Paused");
    await click("agents-menu");
    await until(() => expect(byId("agents-resume")).not.toBeNull());
    expect(byId("agents-pause")).toBeNull();
  });

  it("resumes", async () => {
    await mount([agent("a", "Alpha", { state: "draft", paused: { reason: "resting", since: 3 } })]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    expect(byId("agents-state")!.textContent).toContain("Paused since");
    expect(byId("agents-state")!.textContent).toContain("resting");
    await click("agents-menu");
    await until(() => expect(byId("agents-resume")).not.toBeNull());
    expect(byId("agents-pause")).toBeNull();
    find<HTMLElement>('[data-testid="agents-resume"]')!.click();
    await until(() => expect(transport["resume"]).toHaveBeenCalledWith("a"));
    await until(() =>
      expect(byId("agents-state")!.textContent).toContain("Not published: runs use what is on the screen")
    );
    expect(byId("agents-row-state")!.textContent).toContain("Draft");
    await click("agents-menu");
    await until(() => expect(byId("agents-pause")).not.toBeNull());
    expect(byId("agents-resume")).toBeNull();
  });

  it("a refusal is shown", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.selectedId()).toBe("a"));
    transport["pause"].mockRejectedValueOnce(
      new HarnessError("this agent cannot be paused", "AgentProfileValidationError", 400)
    );
    await click("agents-menu");
    await until(() => expect(byId("agents-pause")).not.toBeNull());
    find<HTMLElement>('[data-testid="agents-pause"]')!.click();
    await settle();
    await until(() => expect(byId("agents-pause-modal")!.querySelector('[role="dialog"]')).not.toBeNull());
    await click("agents-pause-confirm");
    await until(() => expect(byId("agents-action-error")).not.toBeNull());
    expect(byId("agents-action-error")!.textContent).toContain("this agent cannot be paused.");
    expect(state.current()!.paused).toBeUndefined();

    await mount([agent("a", "Alpha", { paused: { reason: "resting", since: 3 } })]);
    const pausedState = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(pausedState.selectedId()).toBe("a"));
    transport["resume"].mockRejectedValueOnce(
      new HarnessError("the agent cannot be resumed now", "AgentProfileValidationError", 409)
    );
    await click("agents-menu");
    await until(() => expect(byId("agents-resume")).not.toBeNull());
    find<HTMLElement>('[data-testid="agents-resume"]')!.click();
    await until(() => expect(byId("agents-action-error")).not.toBeNull());
    expect(byId("agents-action-error")!.textContent).toContain("the agent cannot be resumed now.");
    expect(pausedState.current()!.paused).toMatchObject({ reason: "resting" });
  });
});
