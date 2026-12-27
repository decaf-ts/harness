/**
 * @module harness-agents/ui/components/bench/spec
 * @summary The test window over the real section: the draft sent after a save on its way ends, provider, model, tokens and cost, a reserve that answered, the failure that keeps the message and the button off while it runs.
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
import { AgentsLayoutModel } from "../../layout/AgentsLayoutModel";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";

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

let fixture: ComponentFixture<HostComponent>;
let rows: AgentProfileView[];
let transport: Record<string, ReturnType<typeof vi.fn>>;

const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const button = (id: string): HTMLButtonElement => byId(id)!.querySelector<HTMLButtonElement>("button")!;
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
const type = async (target: HTMLTextAreaElement, value: string): Promise<void> => {
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
};

async function mount(): Promise<void> {
  rows = [
    {
      id: "a",
      name: "Alpha",
      persona: "You review.",
      provider: "openai",
      model: "gpt-5",
      toolsMode: "all",
      tools: [],
      revision: 1,
      state: "draft",
      createdAt: 0,
      updatedAt: 0,
    },
  ];
  transport = {
    list: vi.fn(async () => rows.map((row) => ({ ...row }))),
    update: vi.fn(async (id: string, body: Partial<AgentProfileView>) => {
      rows = rows.map((row) => (row.id === id ? { ...row, ...body } : row));
      return { ...rows[0] };
    }),
    create: vi.fn(),
    remove: vi.fn(),
    publish: vi.fn(async () => ({ revision: 2 })),
    versions: vi.fn(async () => []),
    restore: vi.fn(),
    test: vi.fn(async (id: string) => ({
      agentProfileId: id,
      provider: "anthropic",
      model: "claude-sonnet",
      output: "Ticket classified as billing.",
      inputTokens: 10,
      outputTokens: 5,
      totalCost: 0.001,
      currency: "USD",
    })),
    tools: vi.fn(async () => []),
    skills: vi.fn(async () => []),
    teams: vi.fn(async () => []),
    settings: vi.fn(),
    saveSettings: vi.fn(),
    approvalAccess: vi.fn(async () => ({ secret: null })),
  };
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
  await until(() => expect(byId("agents-test")).not.toBeNull());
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

describe("the test window", () => {
  it("C59 tests the draft", async () => {
    await mount();
    // A save on its way ends first.
    let saved!: (row: AgentProfileView) => void;
    transport['update'].mockImplementationOnce(() => new Promise((resolve) => (saved = resolve as never)));
    const persona = byId("agents-persona-input")!.querySelector<HTMLTextAreaElement>("textarea")!;
    persona.value = "You review with care.";
    persona.dispatchEvent(new Event("input", { bubbles: true }));
    persona.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    expect(transport['update']).toHaveBeenCalledTimes(1);

    button("agents-test").click();
    await until(() => expect(byId("agents-bench-cost")).not.toBeNull());
    expect(byId("agents-bench-cost")!.textContent).toContain("costs money");
    const message = byId("agents-bench-input")!.querySelector<HTMLTextAreaElement>("textarea")!;
    await type(message, "Classify this ticket.");
    let answer!: (result: object) => void;
    transport['test'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve as never)));
    button("agents-bench-run").click();
    await settle();
    expect(button("agents-bench-run").disabled).toBe(true);
    expect(transport['test']).not.toHaveBeenCalled();
    saved({ ...rows[0], persona: "You review with care." });
    await until(() => expect(transport['test']).toHaveBeenCalledWith("a", "Classify this ticket."));
    await settle();
    expect(button("agents-bench-run").disabled).toBe(true);
    answer({
      agentProfileId: "a",
      provider: "anthropic",
      model: "claude-sonnet",
      output: "Ticket classified as billing.",
      inputTokens: 10,
      outputTokens: 5,
      totalCost: 0.001,
      currency: "USD",
    });
    await until(() => expect(byId("agents-bench-result")).not.toBeNull());
    expect(byId("agents-bench-output")!.textContent).toContain("Ticket classified as billing.");
    expect(byId("agents-bench-meta")!.textContent).toContain("anthropic / claude-sonnet");
    expect(byId("agents-bench-meta")!.textContent).toContain("15 tokens");
    expect(byId("agents-bench-meta")!.textContent).toContain("0.001 USD");
    expect(byId("agents-bench-reserve")!.textContent).toContain("A reserve answered: anthropic / claude-sonnet");
    expect(button("agents-bench-run").disabled).toBe(false);

    // A failure says why, keeps the message and turns the button back on.
    transport['test'].mockRejectedValueOnce(new HarnessError("rate limited", "RateLimitedError", 429));
    await type(message, "Try again.");
    button("agents-bench-run").click();
    await until(() => expect(byId("agents-bench-error")).not.toBeNull());
    expect(byId("agents-bench-error")!.textContent).toContain("rate limited");
    expect(byId("agents-bench-input")!.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("Try again.");
    expect(button("agents-bench-run").disabled).toBe(false);
  });
});
