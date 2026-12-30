/**
 * @module harness-agents/ui/components/rules/spec
 * @summary The rules tab: the list of rules, the mark Global and the size, the delete question, the switch of the question card and its failure.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsRulesService } from "../../services/rules.service";
import { fakeAgentsTransport } from "../../testing/fake-transport";
import { DcfHarnessAgentsRulesComponent } from "./rules.component";
import { AGENT_ASK_USER_RULE_TEXT } from "@decaf-ts/harness/shared";

let fixture: ComponentFixture<DcfHarnessAgentsRulesComponent>;
const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const byId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

async function mount(
  options: Parameters<typeof fakeAgentsTransport>[1] = {}
): Promise<Record<string, ReturnType<typeof vi.fn>>> {
  const transport = fakeAgentsTransport([], options);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsRulesComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", { agents: pluginEn.agents });
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsRulesComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const state = TestBed.inject(DcfHarnessAgentsRulesService);
  await vi.waitFor(() => expect(state.loading()).toBe(false));
  fixture.detectChanges();
  return transport as unknown as Record<string, ReturnType<typeof vi.fn>>;
}

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsRulesComponent", () => {
  it("lists the rules with their text, the Global mark and the total size, and does not delete the built-in one", async () => {
    const transport = await mount({
      rules: [
        { id: "ask-user", name: "Ask with the question card", text: AGENT_ASK_USER_RULE_TEXT, on: true, global: true, builtin: true },
        { id: "r1", name: "Short answers", text: "Keep answers short.", on: true, global: true, builtin: false },
        { id: "r2", name: "Mine", text: "Mention files.", on: false, global: false, builtin: false },
      ],
    });
    const rows = all('[data-testid="agents-rule-row"]');
    expect(rows.map((row) => row.getAttribute("data-rule"))).toEqual(["ask-user", "r1", "r2"]);
    expect(rows[0].textContent).toContain(AGENT_ASK_USER_RULE_TEXT);
    expect(rows[0].textContent).toContain("Global");
    expect(rows[0].querySelector<HTMLButtonElement>('[data-testid="agents-rule-delete"] button')!.disabled).toBe(true);
    expect(rows[2].querySelector<HTMLButtonElement>('[data-testid="agents-rule-delete"] button')!.disabled).toBe(false);
    expect(rows[2].textContent).not.toContain("Global");
    const size = byId("agents-rules-size")!.textContent!;
    const chars = AGENT_ASK_USER_RULE_TEXT.length + "Keep answers short.".length;
    expect(size).toContain(`${chars} characters`);
    expect(size).toMatch(/about \d+ tokens/);

    // Turning a rule off goes to the server.
    const toggle = rows[1].querySelector<HTMLElement>('[data-testid="agents-rule-toggle"] input')!;
    toggle.click();
    await until(() => expect(transport["updateRule"]).toHaveBeenCalledWith("r1", { on: false }));

    // The built-in rule whose text is the default has no restore button.
    expect(byId("agents-rule-restore")).toBeNull();
  });

  it("asks before deleting a rule and deletes it on confirm", async () => {
    const transport = await mount({
      rules: [
        { id: "r1", name: "Mine", text: "Mention files.", on: true, global: false, builtin: false },
      ],
    });
    document
      .querySelector<HTMLButtonElement>('[data-testid="agents-rule-row"][data-rule="r1"] [data-testid="agents-rule-delete"] button')!
      .click();
    await until(async () => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      expect(byId("settings-delete-dialog")!.querySelector('[role="dialog"]')).not.toBeNull();
    });
    document
      .querySelector<HTMLButtonElement>('[data-testid="settings-delete-dialog-confirm"] button')!
      .click();
    await until(() => expect(transport["deleteRule"]).toHaveBeenCalledWith("r1"));
    await until(() =>
      expect(document.querySelector('[data-testid="agents-rule-row"][data-rule="r1"]')).toBeNull()
    );
  });

  it("shows the restore button on an edited built-in rule and restores its default text", async () => {
    const transport = await mount({
      rules: [
        { id: "ask-user", name: "Ask with the question card", text: "Edited text.", on: true, global: true, builtin: true },
      ],
    });
    expect(byId("agents-rule-restore")).not.toBeNull();
    byId("agents-rule-restore")!.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => expect(transport["restoreRule"]).toHaveBeenCalledWith("ask-user"));
    await until(() => expect(byId("agents-rule-row")!.textContent).toContain(AGENT_ASK_USER_RULE_TEXT));
    expect(byId("agents-rule-restore")).toBeNull();
  });

  it("loads the question card switch and saves it; a failed save reverts and says why", async () => {
    const transport = await mount({ settings: undefined });
    const input = (): HTMLInputElement =>
      byId("agents-rules-question-card")!.querySelector<HTMLInputElement>("input")!;
    await until(() => expect(input().checked).toBe(true));
    transport["saveSettings"].mockRejectedValueOnce(new Error("It did not save."));
    input().click();
    await until(() => expect(byId("agents-rules-switch-error")!.textContent).toContain("It did not save."));
    expect(input().checked).toBe(true);
    input().click();
    await until(() => expect(transport["saveSettings"]).toHaveBeenLastCalledWith({ questionCardOnQuestion: false }));
    await until(() => expect(input().checked).toBe(false));
    expect(byId("agents-rules-switch-error")).toBeNull();
  });

  it("shows the failure of the read with Retry and the message of a failed change", async () => {
    const transport = await mount();
    transport["rules"].mockRejectedValueOnce(new Error("Offline rules."));
    await TestBed.inject(DcfHarnessAgentsRulesService).load();
    fixture.detectChanges();
    await until(() => expect(byId("agents-rules")!.textContent).toContain("Offline rules."));
    const state = TestBed.inject(DcfHarnessAgentsRulesService);
    transport["rules"].mockResolvedValueOnce([{ id: "r1", name: "Mine", text: "Text.", on: true, global: false, builtin: false }]);
    await state.load();
    fixture.detectChanges();
    await until(() => expect(byId("agents-rule-row")).not.toBeNull());
    transport["deleteRule"].mockRejectedValueOnce(new Error("Cannot delete."));
    await state.remove("r1");
    fixture.detectChanges();
    await until(() => expect(byId("agents-rules-action-error")!.textContent).toContain("Cannot delete."));
  });
});
