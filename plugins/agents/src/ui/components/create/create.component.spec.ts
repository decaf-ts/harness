/**
 * @module harness-agents/ui/components/create/spec
 * @summary The window that creates an agent, over the real state, with the pane that takes the focus.
 */
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsPaneComponent } from "../pane/pane.component";
import { DcfHarnessAgentsCreateComponent } from "./create.component";

const app = appEn as any;
const en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };

@Component({
  standalone: true,
  imports: [DcfHarnessAgentsCreateComponent, DcfHarnessAgentsPaneComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ngx-decaf-harness-agents-pane part="body"></ngx-decaf-harness-agents-pane>
    <ngx-decaf-harness-agents-create></ngx-decaf-harness-agents-create>
  `,
})
class HostComponent {}

const CREATED: AgentProfileView = {
  id: "new-agent",
  name: "Reviewer",
  persona: "",
  model: "",
  toolsMode: "all",
  tools: [],
  revision: 1,
  state: "draft",
  createdAt: 1,
  updatedAt: 1,
};

let fixture: ComponentFixture<HostComponent>;
let transport: Record<string, ReturnType<typeof vi.fn>>;

const byId = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const input = (id: string): HTMLInputElement => byId(id)!.querySelector<HTMLInputElement>("input")!;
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
const type = async (target: HTMLInputElement, value: string): Promise<void> => {
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
  target.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};

function mount(): void {
  TestBed.resetTestingModule();
  transport = {
    list: vi.fn(async () => []),
    create: vi.fn(async (body: object) => ({ ...CREATED, ...body })),
  };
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
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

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
    const persona = byId("agents-persona-input")!.querySelector<HTMLTextAreaElement>("textarea")!;
    await until(() => expect(document.activeElement).toBe(persona));
    const created = state.current()!;
    expect(created.toolsMode).toBe("all");
    expect(created.model).toBe("");
  });
});
