/**
 * @module harness-agents/ui/layout/AgentsLayoutModel.spec
 * @summary The agents section drawn for real from its layout: the tabs, the Limits cards that read and save the settings, the model row without a provider, and no avatar field.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import {
  DEFAULT_AGENTS_SETTINGS,
  DEFAULT_LEAD_INSTRUCTIONS,
  DEFAULT_REVIEWER_INSTRUCTIONS,
  DEFAULT_WORKER_INSTRUCTIONS,
  HarnessError,
} from "@decaf-ts/harness/shared";
import type { AgentProfileView, AgentsSettingsValues, LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../i18n/en.json";
import { DcfHarnessAgentsService } from "../services/agents.service";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";
import { fakeAgentsTransport } from "../testing/fake-transport";
import { teamRunTransportStubs } from "../testing/story-transport";
import { AgentsTabsLayoutModel } from "./AgentsTabsLayoutModel";

const app = appEn as any;
const en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };

const AGENT: AgentProfileView = {
  id: "a",
  name: "Alpha",
  persona: "You review.",
  model: "",
  toolsMode: "all",
  tools: [],
  revision: 1,
  state: "draft",
  createdAt: 0,
  updatedAt: 0,
};

const SETTINGS: AgentsSettingsValues = {
  ...DEFAULT_AGENTS_SETTINGS,
};

let fixture: ComponentFixture<DcfRendererComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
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

async function open(providers: readonly LlmProviderDescriptor[] = []): Promise<Record<string, ReturnType<typeof vi.fn>>> {
  const transport = { ...fakeAgentsTransport([{ ...AGENT }], { settings: SETTINGS }), ...teamRunTransportStubs };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: AGENTS_TRANSPORT, useValue: transport },
      {
        provide: HARNESS_PROVIDERS_API,
        useValue: {
          aiProviders: async () => providers,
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
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new AgentsTabsLayoutModel());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(find('[data-testid="agents-row-a"]')).not.toBeNull());
  await settle();
  return transport as unknown as Record<string, ReturnType<typeof vi.fn>>;
}

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the agents section", () => {
  it("draws the tabs Agents and Limits and the Limits cards read and save the settings", async () => {
    const transport = await open();
    const tabs = (): HTMLElement[] =>
      all('ngx-decaf-harness-settings-tabs [role="tab"]').filter(
        (tab) => !tab.closest("ngx-decaf-harness-agents-list")
      );
    expect(tabs().map((tab) => tab.textContent!.trim())).toEqual(["Agents", "Teams", "Rules", "Instructions", "Limits"]);
    tabs().find((tab) => tab.textContent!.trim() === "Limits")!.click();
    await until(() => expect(find('input[name="maxChildren"]')).not.toBeNull());
    await until(() => expect(find('input[name="testCalls"]')).not.toBeNull());
    expect(document.body.textContent).toContain("Team run");
    expect(document.body.textContent).toContain("Test");

    // The server refuses a value over the ceiling of the operator: the refusal shows in the field and what was typed stays.
    transport['saveSettings'].mockRejectedValueOnce(
      new HarnessError("maxChildren must be a whole number from 1 to 3", "AgentsSettingsValidationError", 400)
    );
    const children = find<HTMLInputElement>('input[name="maxChildren"]')!;
    children.value = "99";
    children.dispatchEvent(new Event("input", { bubbles: true }));
    children.dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => expect(transport['saveSettings']).toHaveBeenCalledWith({ maxChildren: 99 }));
    await until(() => expect(document.body.textContent).toContain("maxChildren must be a whole number from 1 to 3"));
    expect(find<HTMLInputElement>('input[name="maxChildren"]')!.value).toBe("99");

    // A good value is saved and nothing is refused.
    const valid = find<HTMLInputElement>('input[name="maxChildren"]')!;
    valid.value = "3";
    valid.dispatchEvent(new Event("input", { bubbles: true }));
    valid.dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => expect(transport['saveSettings']).toHaveBeenLastCalledWith({ maxChildren: 3 }));
    await settle();
  });

  it("C48 says when no provider is configured and links to Settings, and draws no avatar field", async () => {
    await open([]);
    const state = TestBed.inject(DcfHarnessAgentsService);
    await until(() => expect(state.modelsKnown()).toBe(true));
    await until(() => expect(find('[data-testid="agents-no-provider"]')).not.toBeNull());
    expect(find('[data-testid="agents-no-provider"]')!.textContent).toContain("No provider is configured");
    const link = find<HTMLAnchorElement>('[data-testid="agents-providers-link"]')!;
    expect(link.getAttribute("href")).toBe("/settings/providers");
    expect(find('input[name="avatar"], [name="avatar"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\bagents\.[a-zA-Z]/);
  });

  it("S8 gives the stacked columns 24 px below 640 px", async () => {
    await open();
    const list = find('[data-testid="agents-list"]')!;
    const grid = list.closest("ngx-decaf-grid");
    expect(grid?.className).toContain("max-[640px]:gap-y-6");
  });

  it("draws the card of the tasks with its eleven fields", async () => {
    await open();
    const tabs = (): HTMLElement[] =>
      all('ngx-decaf-harness-settings-tabs [role="tab"]').filter(
        (tab) => !tab.closest("ngx-decaf-harness-agents-list")
      );
    tabs().find((tab) => tab.textContent!.trim() === "Limits")!.click();
    await until(() => expect(find('[data-testid="settings-card-title"]')).not.toBeNull());
    await until(() => expect(document.body.textContent).toContain("Tasks of a team"));
    const titles = all('[data-testid="settings-card-title"]');
    const tasksTitle = titles.find((title) => title.textContent!.trim() === "Tasks of a team")!;
    const card = tasksTitle.closest("section")!;
    expect(card.querySelectorAll('[data-testid="settings-item"]')).toHaveLength(11);
    for (const label of [
      "A folder for each task",
      "After the merge",
      "Tasks at once",
      "Review rounds",
      "Who an agent may talk to",
      "Minutes between two checks",
      "Minutes without activity",
      "Protected branches",
      "Tell me when a task waits for me",
      "Pull requests of a team",
      "Seconds between two looks at a pull request",
    ]) {
      expect(card.textContent).toContain(label);
    }
    const items = Array.from(
      card.querySelectorAll('[data-testid="settings-item"]'),
      (item) => item.textContent ?? ""
    );
    const at = (label: string): number =>
      items.findIndex((text) => text.includes(label));
    expect(at("A folder for each task")).toBeLessThan(at("After the merge"));
    expect(at("After the merge")).toBeLessThan(at("Tasks at once"));
    expect(at("Protected branches")).toBeLessThan(
      at("Tell me when a task waits for me")
    );
    expect(at("Tell me when a task waits for me")).toBeLessThan(
      at("Pull requests of a team")
    );
    expect(at("Pull requests of a team")).toBeLessThan(
      at("Seconds between two looks at a pull request")
    );
    expect(items.length - 2).toBe(at("Pull requests of a team"));
    expect(items.length - 1).toBe(at("Seconds between two looks at a pull request"));
    for (const name of [
      "tasksAtOnce",
      "reviewRounds",
      "checkMinutes",
      "stallMinutes",
      "protectedBranches",
      "pullRequestSeconds",
    ]) {
      expect(card.querySelector(`input[name="${name}"]`)).not.toBeNull();
    }
    expect(card.querySelector('[role="switch"]')).not.toBeNull();
    expect(card.querySelector('[role="combobox"]')).not.toBeNull();
    expect(card.querySelectorAll('[role="combobox"]').length).toBeGreaterThanOrEqual(2);
  });

  it("the limits of a chain have their card", async () => {
    await open();
    const tabs = (): HTMLElement[] =>
      all('ngx-decaf-harness-settings-tabs [role="tab"]').filter(
        (tab) => !tab.closest("ngx-decaf-harness-agents-list")
      );
    tabs().find((tab) => tab.textContent!.trim() === "Limits")!.click();
    await until(() =>
      expect(
        all('[data-testid="settings-card-title"]').filter(
          (title) => title.textContent!.trim() === "Conversations between agents"
        )
      ).toHaveLength(1)
    );
    const title = all('[data-testid="settings-card-title"]').find(
      (entry) => entry.textContent!.trim() === "Conversations between agents"
    )!;
    const card = title.closest("section")!;
    const items = [...card.querySelectorAll<HTMLElement>('[data-testid="settings-item"]')];
    expect(items).toHaveLength(5);
    const labels = [
      "Agents in a line",
      "Requests without a finished task",
      "Turns without a finished task",
      "Turns in all",
      "Failures in a row",
    ];
    for (let index = 0; index < labels.length; index += 1) {
      expect(items[index].textContent).toContain(labels[index]);
    }
    for (const name of [
      "chainDepth",
      "chainRequests",
      "chainTurns",
      "chainTotal",
      "chainFailures",
    ]) {
      expect(card.querySelector(`input[name="${name}"]`)).not.toBeNull();
    }
    expect(document.body.textContent).not.toMatch(/\bagents\.[a-zA-Z]/);
    const tasksTitle = all('[data-testid="settings-card-title"]').find(
      (entry) => entry.textContent!.trim() === "Tasks of a team"
    )!;
    expect(
      tasksTitle.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("the tab of the instructions draws one card with three texts, each with its default", async () => {
    await open();
    const tabs = (): HTMLElement[] =>
      all('ngx-decaf-harness-settings-tabs [role="tab"]').filter(
        (tab) => !tab.closest("ngx-decaf-harness-agents-list")
      );
    tabs().find((tab) => tab.textContent!.trim() === "Instructions")!.click();
    await until(() => expect(document.body.textContent).toContain("How each one behaves"));
    await until(() =>
      expect(all('[data-testid="settings-card-title"]').filter((title) => title.textContent!.trim() === "How each one behaves")).toHaveLength(1)
    );
    const title = all('[data-testid="settings-card-title"]').find(
      (entry) => entry.textContent!.trim() === "How each one behaves"
    )!;
    const card = title.closest("section")!;
    const items = [...card.querySelectorAll<HTMLElement>('[data-testid="settings-item"]')];
    expect(items).toHaveLength(3);
    const labels = ["The lead", "Who works", "Who reviews"];
    const defaults = [
      DEFAULT_LEAD_INSTRUCTIONS,
      DEFAULT_WORKER_INSTRUCTIONS,
      DEFAULT_REVIEWER_INSTRUCTIONS,
    ];
    for (let index = 0; index < labels.length; index += 1) {
      expect(items[index].textContent).toContain(labels[index]);
      const textarea = items[index].querySelector<HTMLTextAreaElement>("textarea")!;
      expect(textarea).not.toBeNull();
      expect(textarea.value).toBe(defaults[index]);
      const restore = items[index].querySelector<HTMLButtonElement>('[data-testid="settings-item-restore"] button')!;
      expect(restore.disabled).toBe(true);
    }
    for (const name of ["leadInstructions", "workerInstructions", "reviewerInstructions"]) {
      expect(card.querySelector(`textarea[name="${name}"]`)).not.toBeNull();
    }
  });
});
