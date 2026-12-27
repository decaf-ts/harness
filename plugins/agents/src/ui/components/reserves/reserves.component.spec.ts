/**
 * @module harness-agents/ui/components/reserves/spec
 * @summary The reserves window over the real section: two pairs in the order they are tried, refused when they repeat the main model or each other, and both empty saved.
 */
import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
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

const AGENT: AgentProfileView = {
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
};

let fixture: ComponentFixture<HostComponent>;
let rows: AgentProfileView[];
let transport: Record<string, ReturnType<typeof vi.fn>>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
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
async function pick(testId: string, text: string): Promise<void> {
  byId(testId)!.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  const option = all('[role="option"]').find((entry) => entry.textContent!.trim() === text);
  const box = byId(testId)?.querySelector<HTMLElement>('[role="combobox"]');
  expect(
    option,
    `${text} in [${all('[role="option"]').map((entry) => entry.textContent!.trim()).join("|")}] open=${box?.getAttribute("aria-expanded")} present=${!!box}`
  ).toBeTruthy();
  option!.click();
  await settle();
}

async function mount(): Promise<void> {
  rows = [{ ...AGENT }];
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
    test: vi.fn(),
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
      {
        provide: HARNESS_PROVIDERS_API,
        useValue: {
          aiProviders: async () => [
            { id: "openai", label: "OpenAI", models: ["gpt-5", "gpt-5-mini"], active: true, defaultModel: "gpt-5" },
            { id: "anthropic", label: "Anthropic", models: ["claude-sonnet"] },
          ],
          providerDefault: async () => ({ provider: "openai", model: "gpt-5" }),
          setProviderDefault: async () => ({ provider: "openai", model: "gpt-5" }),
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
  await until(() => expect(byId("agents-open-reserves")).not.toBeNull());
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

describe("the reserves window", () => {
  it("C56 two reserves in order", async () => {
    await mount();
    expect(byId("agents-reserves-value")!.textContent).toContain("None");
    button("agents-open-reserves").click();
    await until(() => expect(byId("agents-cheap-provider")).not.toBeNull());

    // Two whole pairs, in the order they are tried.
    await pick("agents-cheap-provider", "OpenAI");
    await pick("agents-cheap-model", "gpt-5-mini");
    await pick("agents-fallback-provider", "Anthropic");
    await pick("agents-fallback-model", "claude-sonnet");
    button("agents-reserves-save").click();
    await until(() =>
      expect(transport['update']).toHaveBeenCalledExactlyOnceWith(
        "a",
        { cheapProvider: "openai", cheapModel: "gpt-5-mini", fallbackProvider: "anthropic", fallbackModel: "claude-sonnet" },
        {}
      )
    );
    await until(() => expect(byId("agents-reserves-modal")?.querySelector('[role="dialog"]')).toBeNull());
    await until(() =>
      expect(byId("agents-reserves-value")!.textContent).toContain("openai / gpt-5-mini → anthropic / claude-sonnet")
    );

    // One equal to the main model is refused and nothing is sent.
    button("agents-open-reserves").click();
    await until(() => expect(byId("agents-cheap-provider")).not.toBeNull());
    await pick("agents-cheap-provider", "OpenAI");
    await pick("agents-cheap-model", "gpt-5");
    button("agents-reserves-save").click();
    await until(() => expect(byId("agents-reserve-first-error")).not.toBeNull());
    expect(byId("agents-reserve-first-error")!.textContent).toContain("The same as the main model.");
    expect(transport['update']).toHaveBeenCalledTimes(1);

    // One equal to the other reserve is refused too.
    await pick("agents-cheap-model", "gpt-5-mini");
    await pick("agents-fallback-provider", "OpenAI");
    await pick("agents-fallback-model", "gpt-5-mini");
    button("agents-reserves-save").click();
    await until(() => expect(byId("agents-reserve-second-error")).not.toBeNull());
    expect(byId("agents-reserve-second-error")!.textContent).toContain("The same as the other reserve.");
    expect(transport['update']).toHaveBeenCalledTimes(1);

    // Both empty is saved as None.
    await pick("agents-cheap-provider", "None");
    await pick("agents-fallback-provider", "None");
    button("agents-reserves-save").click();
    await until(() =>
      expect(transport['update']).toHaveBeenLastCalledWith(
        "a",
        { cheapProvider: "", cheapModel: "", fallbackProvider: "", fallbackModel: "" },
        {}
      )
    );
    await until(() => expect(byId("agents-reserves-modal")?.querySelector('[role="dialog"]')).toBeNull());
    await until(() => expect(byId("agents-reserves-value")!.textContent).toContain("None"));
  });
});
