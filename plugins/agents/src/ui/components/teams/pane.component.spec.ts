/**
 * @module harness-agents/ui/components/teams/pane/spec
 * @summary The team pane: header and summary, facts of the chosen place, saving its name and instructions, and saving the team details.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";
import { fakeTeamsTransport, sampleTeam, teamAgent } from "../../testing/teams-transport";
import { DcfHarnessAgentsTeamPaneComponent } from "./pane.component";

let fixture: ComponentFixture<DcfHarnessAgentsTeamPaneComponent>;
let transport: ReturnType<typeof fakeTeamsTransport>["transport"];
const byId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

async function mount(): Promise<void> {
  const fake = fakeTeamsTransport([sampleTeam()], [
    teamAgent("a1", "Arquiteto", { provider: "openrouter", model: "openai/gpt-5", tools: ["fs_read"] }),
    teamAgent("a2", "Redator", { provider: "openrouter", model: "claude-sonnet", tools: ["fs_write"] }),
  ]);
  transport = fake.transport;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsTeamPaneComponent],
    providers: [
      provideRouter([]),
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", { agents: pluginEn.agents });
  translate.use("en");
  const state = TestBed.inject(DcfHarnessAgentsTeamsService);
  await state.ensureLoaded();
  fixture = TestBed.createComponent(DcfHarnessAgentsTeamPaneComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(byId("hierarchy-title")).not.toBeNull();
  });
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 6; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsTeamPaneComponent", () => {
  it("shows the team, the graph and the chosen place with its facts", async () => {
    await mount();
    expect(byId("hierarchy-title")!.textContent).toBe("Time de entrega");
    expect(byId("hierarchy-summary")!.textContent).toContain("2 of 32 agents, in 2 levels");
    expect(document.querySelectorAll('[data-testid="hierarchy-node"]')).toHaveLength(2);
    // The main agent is chosen first; its facts come from the resolved team.
    expect(byId("hierarchy-node-level")!.textContent).toContain("level 1");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-node-facts")).not.toBeNull();
    });
    const facts = byId("hierarchy-node-facts")!.textContent ?? "";
    expect(facts).toContain("Provider");
    expect(facts).toContain("openai/gpt-5");
    expect(facts).toContain("fs_read");

    // Choosing the child shows its instructions and the facts with values.
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    expect(byId("hierarchy-node-level")!.textContent).toContain("level 2");
    expect(byId("hierarchy-node-facts")!.textContent).toContain("claude-sonnet");
    expect(byId("hierarchy-node-facts")!.textContent).toContain("fs_write");
    expect(byId("hierarchy-node-remove")).not.toBeNull();
  });

  it("saves the name and instructions of the chosen place", async () => {
    await mount();
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    const label = byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!;
    // The name in use is shown: the agent name when the place has no label of its own.
    expect(label.value).toBe("Redator");
    label.value = "Redator chefe";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    byId("hierarchy-node-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchyNode).toHaveBeenCalledWith("t1", "n-child", {
        label: "Redator chefe",
        instructions: "Escreva a nota.",
      })
    );
  });

  it("saves the team details only when they changed", async () => {
    await mount();
    const save = (): HTMLButtonElement => byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!;
    expect(save().disabled).toBe(true);
    const name = byId("hierarchy-name")!.querySelector<HTMLInputElement>("input")!;
    name.value = "Time novo";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(byId("hierarchy-dirty")).not.toBeNull();
    expect(save().disabled).toBe(false);
    save().click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchy).toHaveBeenCalledWith("t1", expect.objectContaining({ name: "Time novo" }))
    );
  });
});
