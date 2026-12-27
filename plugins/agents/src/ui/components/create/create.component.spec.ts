/**
 * @module harness-agents/ui/components/create/spec
 * @summary The window that creates an agent, over the real state, with the pane that takes the focus.
 */
import { Component, ChangeDetectionStrategy, type Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { patchRanges } from "../../testing/editor";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { fakeAgentsTransport } from "../../testing/fake-transport";

const { presentModalConfirm } = vi.hoisted(() => ({ presentModalConfirm: vi.fn() }));
vi.mock("@decaf-ts/for-angular", async (original) => ({
  ...(await original<typeof import("@decaf-ts/for-angular")>()),
  presentModalConfirm,
}));

let DcfHarnessAgentsService: (typeof import("../../services/agents.service"))["DcfHarnessAgentsService"];
let I18nParser: (typeof import("@decaf-ts/for-angular"))["I18nParser"];
let DcfHarnessAgentsPaneComponent: (typeof import("../pane/pane.component"))["DcfHarnessAgentsPaneComponent"];
let DcfHarnessAgentsCreateComponent: (typeof import("./create.component"))["DcfHarnessAgentsCreateComponent"];
let HostComponent: Type<unknown>;
let en: any;

beforeAll(async () => {
  ({ I18nParser } = await import("@decaf-ts/for-angular"));
  ({ DcfHarnessAgentsService } = await import("../../services/agents.service"));
  ({ DcfHarnessAgentsPaneComponent } = await import("../pane/pane.component"));
  ({ DcfHarnessAgentsCreateComponent } = await import("./create.component"));
  const app = (await import("@harness/testing/catalogs")).en as any;
  en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };
  HostComponent = Component({
    standalone: true,
    imports: [DcfHarnessAgentsCreateComponent, DcfHarnessAgentsPaneComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
      <ngx-decaf-harness-agents-pane part="body"></ngx-decaf-harness-agents-pane>
      <ngx-decaf-harness-agents-create></ngx-decaf-harness-agents-create>
    `,
  })(class {});
});

let fixture: ComponentFixture<unknown>;
let transport: Record<string, ReturnType<typeof vi.fn>>;

const byId = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const input = (id: string): HTMLInputElement => byId(id)!.querySelector<HTMLInputElement>("input")!;
const area = (id: string): HTMLTextAreaElement => byId(id)!.querySelector<HTMLTextAreaElement>("textarea")!;
const click = (id: string): void => byId(id)!.querySelector<HTMLElement>("button")!.click();
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 6; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const type = async (target: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
  target.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};

function mount(): void {
  TestBed.resetTestingModule();
  transport = fakeAgentsTransport([]);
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
  fixture = TestBed.createComponent(HostComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
}

beforeEach(() => {
  document.body.replaceChildren();
  presentModalConfirm.mockReset();
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

patchRanges();

describe("DcfHarnessAgentsCreateComponent", () => {
  it("C46 creates and goes to the persona", async () => {
    mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.loading()).toBe(false));
    state.openCreate();
    await until(() => expect(byId("agents-create-name")).not.toBeNull());

    // An empty name keeps the window open with the error in the field.
    click("agents-create-submit");
    await until(() => expect(byId("agents-create-name-error")).not.toBeNull());
    expect(byId("agents-create-name-error")!.textContent).toContain("A name is required.");
    expect(transport['create']).not.toHaveBeenCalled();
    expect(state.create().open).toBe(true);

    // With a name it creates the agent, selects it and puts the focus in the persona.
    await type(input("agents-create-name"), "Reviewer");
    await type(input("agents-create-role"), "Reviews work");
    click("agents-create-submit");
    await until(() => expect(transport['create']).toHaveBeenCalledExactlyOnceWith({ name: "Reviewer", role: "Reviews work" }));
    await until(() => expect(state.selectedId()).toBe("new-agent"));
    await until(() => expect(state.create().open).toBe(false));
    await until(() => expect(byId("agents-create-form")).toBeNull());
    await until(() => expect(byId("agents-persona-input")?.querySelector(".cm-content")).not.toBeNull());
    const persona = byId("agents-persona-input")!.querySelector<HTMLElement>(".cm-content")!;
    await until(() => expect(document.activeElement).toBe(persona));
    const created = state.current()!;
    expect(created.toolsMode).toBe("all");
    expect(created.model).toBe("");
  });

  it("C46 asks before it closes a window with a change", async () => {
    mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.loading()).toBe(false));
    state.openCreate();
    await until(() => expect(byId("agents-create-name")).not.toBeNull());
    await type(input("agents-create-name"), "Reviewer");
    const answer = (role: string) =>
      presentModalConfirm.mockResolvedValueOnce({
        present: vi.fn(async () => undefined),
        onDidDismiss: async () => ({ role }),
      } as never);

    // The close button asks and an answer that stays keeps the window and what was typed.
    answer("cancel");
    click("modal-close");
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(1));
    await settle();
    expect(byId("agents-create-name")).not.toBeNull();
    expect(input("agents-create-name").value).toBe("Reviewer");
    expect(state.create().open).toBe(true);

    // Escape asks too; accepted, the window closes and the fields are gone.
    answer("confirm");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(2));
    await until(() => expect(state.create().open).toBe(false));
    expect(byId("agents-create-name")).toBeNull();
  });

  it("C46 refuses the limited fields on the screen in the language of the page", async () => {
    mount();
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.loading()).toBe(false));
    state.openCreate();
    await until(() => expect(byId("agents-create-name")).not.toBeNull());
    await type(input("agents-create-name"), "Reviewer");
    await type(input("agents-create-role"), "r".repeat(81));
    await type(area("agents-create-description"), "d".repeat(161));
    click("agents-create-submit");
    await until(() => expect(byId("agents-create-role-error")).not.toBeNull());
    expect(byId("agents-create-role-error")!.textContent).toContain("Role must be at most 80 characters.");
    expect(transport["create"]).not.toHaveBeenCalled();
    expect(state.create().open).toBe(true);
    await type(input("agents-create-role"), "Reviews work");
    click("agents-create-submit");
    await until(() => expect(byId("agents-create-description-error")).not.toBeNull());
    expect(byId("agents-create-description-error")!.textContent).toContain("Description must be at most 160 characters.");
    expect(transport["create"]).not.toHaveBeenCalled();
    await type(input("agents-create-name"), "n".repeat(161));
    await type(area("agents-create-description"), "Reads code");
    click("agents-create-submit");
    await until(() => expect(byId("agents-create-name-error")).not.toBeNull());
    expect(byId("agents-create-name-error")!.textContent).toContain("Name must be at most 160 characters.");
    expect(transport["create"]).not.toHaveBeenCalled();
  });
});
