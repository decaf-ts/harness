/**
 * @module harness-agents/ui/components/route/spec
 * @summary The provider and model pair: a pair is emitted only when it is whole.
 */
import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { DcfHarnessAgentsRouteComponent, type AgentPair } from "./route.component";

const app = appEn as any;
const en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };

const PROVIDERS: readonly LlmProviderDescriptor[] = [
  { id: "openai", label: "OpenAI", models: ["gpt-5", "gpt-5-mini"], active: true, defaultModel: "gpt-5" },
  { id: "anthropic", label: "Anthropic", models: ["claude-sonnet"] },
];

@Component({
  standalone: true,
  imports: [DcfHarnessAgentsRouteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ngx-decaf-harness-agents-route
      prefix="test"
      [provider]="provider()"
      [model]="model()"
      [providers]="providers()"
      defaultModel="gpt-5"
      [allowDefault]="allowDefault()"
      (pairChange)="pairs.push($event); pick($event)"
    ></ngx-decaf-harness-agents-route>
  `,
})
class HostComponent {
  readonly provider = signal("");
  readonly model = signal("");
  readonly providers = signal<readonly LlmProviderDescriptor[] | null>(PROVIDERS);
  readonly allowDefault = signal(true);
  readonly pairs: AgentPair[] = [];
  pick(pair: AgentPair): void {
    this.provider.set(pair.provider);
    this.model.set(pair.model);
  }
}

let fixture: ComponentFixture<HostComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const select = (field: string): HTMLElement => find(`[data-testid="test-${field}"]`)!;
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

/** Picks an option of a library select by its text. */
async function pick(field: string, text: string): Promise<void> {
  select(field).querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  const option = all('[role="option"]').find((entry) => entry.textContent!.trim() === text);
  expect(option, text).toBeTruthy();
  option!.click();
  await settle();
}

function mount(): HostComponent {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(HostComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return fixture.componentInstance;
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsRouteComponent", () => {
  it("C48 saves only a whole pair", async () => {
    const host = mount();
    // The empty pair reads as the default of the application, with its model.
    await until(() => expect(select("provider").textContent).toContain("Default of the application (gpt-5)"));
    // Choosing a provider clears the model and saves nothing until the model is chosen.
    await pick("provider", "Anthropic");
    expect(host.pairs).toEqual([]);
    expect(select("model").textContent).toContain("Choose a model");
    const models = await vi.waitFor(() => {
      select("model").querySelector<HTMLElement>('[role="combobox"]')!.click();
      const entries = all('[role="option"]').map((entry) => entry.textContent!.trim());
      expect(entries).toContain("claude-sonnet");
      expect(entries.some((entry) => entry.includes("gpt-5"))).toBe(false);
      return entries;
    });
    select("model").querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    await pick("model", "claude-sonnet");
    expect(host.pairs).toEqual([{ provider: "anthropic", model: "claude-sonnet" }]);

    // Going back to the default of the application is a whole empty pair.
    await pick("provider", "Default of the application (gpt-5)");
    expect(host.pairs.at(-1)).toEqual({ provider: "", model: "" });
    expect(models.length).toBeGreaterThan(0);
  });

  it("keeps a gone model selected and marked, and waits without a provider", async () => {
    const host = mount();
    host.provider.set("openai");
    host.model.set("gone-model");
    await settle();
    await until(() => expect(select("model").textContent).toContain("gone-model (no longer available)"));

    host.allowDefault.set(false);
    host.provider.set("");
    host.model.set("");
    await settle();
    expect(select("provider").querySelector<HTMLElement>('[role="combobox"]')!.getAttribute("aria-expanded")).toBe("false");
    const trigger = select("model");
    await until(() => expect(trigger.textContent).toContain("Choose a provider first"));
  });
});
