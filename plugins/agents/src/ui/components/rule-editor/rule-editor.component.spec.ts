/**
 * @module harness-agents/ui/components/rule-editor/spec
 * @summary The rule editor window: validates, creates, edits with the Global switch, keeps what was typed on a refused save.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { AgentRuleView } from "../../../shared/contracts.js";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsRulesService } from "../../services/rules.service";
import { fakeAgentsTransport } from "../../testing/fake-transport";
import { DcfHarnessAgentsRuleEditorComponent } from "./rule-editor.component";

let fixture: ComponentFixture<DcfHarnessAgentsRuleEditorComponent>;
let closed = 0;
const byId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

async function mount(rule?: AgentRuleView): Promise<Record<string, ReturnType<typeof vi.fn>>> {
  const transport = fakeAgentsTransport([], rule ? { rules: [rule] } : {});
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsRuleEditorComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", { agents: pluginEn.agents });
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsRuleEditorComponent);
  fixture.componentRef.setInput("open", true);
  if (rule) fixture.componentRef.setInput("rule", rule);
  fixture.componentInstance.closed.subscribe(() => {
    closed += 1;
  });
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  await until(() => expect(byId("agents-rule-name")).not.toBeNull());
  return transport as unknown as Record<string, ReturnType<typeof vi.fn>>;
}

function type(testId: string, value: string): void {
  const field = byId(testId)!.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")!;
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  fixture.detectChanges();
}

beforeEach(() => {
  closed = 0;
  document.body.replaceChildren();
});
afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsRuleEditorComponent", () => {
  it("refuses an empty name or text on screen and creates a new rule with both", async () => {
    const transport = await mount();
    byId("agents-rule-save")!.querySelector<HTMLButtonElement>("button")!.click();
    fixture.detectChanges();
    await until(() => expect(byId("agents-rule-name-error")!.textContent).toContain("A name is required"));
    await until(() => expect(byId("agents-rule-text-error")!.textContent).toContain("A text is required"));
    expect(transport["createRule"]).not.toHaveBeenCalled();

    type("agents-rule-name", "Short answers");
    type("agents-rule-text", "Keep answers short.");
    byId("agents-rule-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(transport["createRule"]).toHaveBeenCalledWith({ name: "Short answers", text: "Keep answers short." }));
    await until(() => expect(closed).toBe(1));
  });

  it("edits a rule with its On and Global switches", async () => {
    const transport = await mount({
      id: "r1",
      name: "Mine",
      text: "Do this.",
      on: true,
      global: false,
      builtin: false,
    });
    type("agents-rule-text", "Do that.");
    byId("agents-rule-global")!.querySelector<HTMLInputElement>("input")!.click();
    fixture.detectChanges();
    byId("agents-rule-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() =>
      expect(transport["updateRule"]).toHaveBeenCalledWith("r1", {
        name: "Mine",
        text: "Do that.",
        on: true,
        global: true,
      })
    );
    await until(() => expect(closed).toBe(1));
  });

  it("says why a save failed and keeps what was typed", async () => {
    const transport = await mount();
    transport["createRule"].mockRejectedValueOnce(new Error("Name is taken."));
    type("agents-rule-name", "Mine");
    type("agents-rule-text", "Do this.");
    byId("agents-rule-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(byId("agents-rule-editor-error")!.textContent).toContain("Name is taken."));
    expect(closed).toBe(0);
    expect(byId("agents-rule-text")!.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("Do this.");
    expect(byId("agents-rule-editor")).not.toBeNull();
    expect(TestBed.inject(DcfHarnessAgentsRulesService).actionError()).toContain("Name is taken.");
  });

  it("puts the focus in the first field when it opens", async () => {
    await mount();
    const name = byId("agents-rule-name")!.querySelector<HTMLInputElement>("input")!;
    await until(() => expect(document.activeElement).toBe(name));
  });

  it("closes on Cancel without saving", async () => {
    const transport = await mount();
    type("agents-rule-name", "Mine");
    byId("agents-rule-cancel")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(closed).toBe(1));
    expect(transport["createRule"]).not.toHaveBeenCalled();
  });
});
