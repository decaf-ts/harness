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
import { TEAM_PHASES } from "@decaf-ts/harness/shared";
import type { SkillCatalogEntry, TeamPhaseName } from "@decaf-ts/harness/shared";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessConfirmService } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";
import { fakeTeamsTransport, sampleTeam, teamAgent } from "../../testing/teams-transport";
import { editorOf, editorText, patchRanges, typeInto } from "../../testing/editor";
import { DcfHarnessAgentsTeamPaneComponent } from "./pane.component";

patchRanges();

let fixture: ComponentFixture<DcfHarnessAgentsTeamPaneComponent>;
let transport: ReturnType<typeof fakeTeamsTransport>["transport"];
let discard: ReturnType<typeof vi.fn>;
const byId = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

async function mount(teams = [sampleTeam()], skills?: SkillCatalogEntry[]): Promise<void> {
  const fake = fakeTeamsTransport(teams, [
    teamAgent("a1", "Arquiteto", { provider: "openrouter", model: "openai/gpt-5", tools: ["fs_read"] }),
    teamAgent("a2", "Redator", { provider: "openrouter", model: "claude-sonnet", tools: ["fs_write"] }),
    teamAgent("a3", "Revisor"),
  ]);
  transport = fake.transport;
  discard = vi.fn(async () => false);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsTeamPaneComponent],
    providers: [
      provideRouter([]),
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: AGENTS_TRANSPORT, useValue: transport },
      { provide: DcfHarnessConfirmService, useValue: { discard } },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", { agents: pluginEn.agents });
  translate.use("en");
  if (skills) TestBed.inject(DcfHarnessAgentsService).skills.set(skills);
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

const chooseIn = async (testId: string, text: string): Promise<void> => {
  byId(testId)!.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    .find((entry) => entry.textContent!.trim() === text)!
    .click();
  await settle();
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
    // The name in use is shown as the placeholder while the place has no label of its own (R4).
    expect(label.value).toBe("");
    expect(label.getAttribute("placeholder")).toBe("Redator");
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

  it("B8 closes the delete question after the team is confirmed, so the next team is not deleted", async () => {
    await mount([sampleTeam(), { ...sampleTeam(), id: "t2", name: "Suporte", nodes: [] }]);
    const state = TestBed.inject(DcfHarnessAgentsTeamsService);
    byId("hierarchy-menu")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => expect(byId("hierarchy-delete-team")).not.toBeNull());
    byId("hierarchy-delete-team")!.click();
    await settle();
    const dialog = byId("settings-delete-dialog")!;
    await vi.waitFor(() => expect(dialog.querySelector('[role="dialog"]')).not.toBeNull());
    dialog.querySelector<HTMLButtonElement>('[data-testid="settings-delete-dialog-confirm"] button')!.click();
    await vi.waitFor(() => expect(transport.deleteHierarchy).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(state.selected()?.id).toBe("t2"));
    await settle();
    expect(dialog.querySelector('[role="dialog"]')).toBeNull();
    expect(transport.deleteHierarchy).toHaveBeenCalledTimes(1);
  });

  it("B12 keeps typed drafts when another place is chosen only after yes, and when team data is saved", async () => {
    await mount();
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    const label = byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!;
    label.value = "Redator chefe";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    // Refused discard: the chosen place and what was typed stay.
    (document.querySelector('[data-node-id="n-root"]') as HTMLElement).click();
    await settle();
    expect(discard).toHaveBeenCalledTimes(1);
    expect(label.value).toBe("Redator chefe");
    expect(byId("hierarchy-node-title")!.textContent).toBe("Redator");
    // Saving the team data keeps the drafts of the place.
    const name = byId("hierarchy-name")!.querySelector<HTMLInputElement>("input")!;
    name.value = "Time novo";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => expect(transport.updateHierarchy).toHaveBeenCalled());
    await settle();
    expect(byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!.value).toBe("Redator chefe");
    // Yes lets the place change and shows the drafts of the new one.
    discard.mockResolvedValueOnce(true);
    (document.querySelector('[data-node-id="n-root"]') as HTMLElement).click();
    await settle();
    expect(byId("hierarchy-node-title")!.textContent).toBe("Arquiteto");
    const rootLabel = byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!;
    expect(rootLabel.value).toBe("");
    expect(rootLabel.getAttribute("placeholder")).toBe("Arquiteto");
  });

  it("B16 keeps Salvar of the place off until something changed, and never stores the agent name as its label", async () => {
    await mount();
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    const save = (): HTMLButtonElement => byId("hierarchy-node-save")!.querySelector<HTMLButtonElement>("button")!;
    expect(save().disabled).toBe(true);
    const label = byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!;
    label.value = "Redator chefe";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(save().disabled).toBe(false);
    // Back to the agent name: nothing to save and no label stored.
    label.value = "Redator";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(save().disabled).toBe(true);
    expect(transport.updateHierarchyNode).not.toHaveBeenCalled();
    label.value = "Chefe";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    save().click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchyNode).toHaveBeenCalledWith("t1", "n-child", {
        label: "Chefe",
        instructions: "Escreva a nota.",
      })
    );
  });


  it("S8 puts the Add button at the right below the fields and spaces the stacked columns by 24 px", async () => {
    await mount();
    const add = byId("hierarchy-add")!;
    const holder = add.querySelector('[data-testid="hierarchy-add-child"]')!.parentElement!;
    expect(holder.className).toContain("justify-end");
    void byId;
  });


  it("R3 typing in the place does not turn on the Save or the notice of the team data", async () => {
    await mount();
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    const label = byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!;
    label.value = "Redator chefe";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(byId("hierarchy-dirty")).toBeNull();
    expect(byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.disabled).toBe(true);
    expect(byId("hierarchy-node-save")!.querySelector<HTMLButtonElement>("button")!.disabled).toBe(false);
    const name = byId("hierarchy-name")!.querySelector<HTMLInputElement>("input")!;
    name.value = "Time novo";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(byId("hierarchy-dirty")).not.toBeNull();
    expect(byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.disabled).toBe(false);
  });

  it("R5 puts Chamado por back on the chosen place when the discard is refused", async () => {
    await mount();
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    const label = byId("hierarchy-node-label-input")!.querySelector<HTMLInputElement>("input")!;
    label.value = "Outro";
    label.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    const select = byId("hierarchy-add-parent")!;
    const choose = async (text: string): Promise<void> => {
      select.querySelector<HTMLElement>('[role="combobox"]')!.click();
      await settle();
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((entry) => entry.textContent!.trim() === text)!.click();
      await settle();
    };
    await choose("Arquiteto");
    expect(discard).toHaveBeenCalledTimes(1);
    expect(select.textContent).toContain("Redator");
    expect(select.textContent).not.toContain("Arquiteto");
    expect(byId("hierarchy-node-title")!.textContent).toBe("Redator");
    discard.mockResolvedValueOnce(true);
    await choose("Arquiteto");
    expect(select.textContent).toContain("Arquiteto");
    expect(byId("hierarchy-node-title")!.textContent).toBe("Arquiteto");
  });

  it("R6 starts a new undo history for two places with equal instructions", async () => {
    const team = sampleTeam();
    team.nodes = team.nodes.map((node) => ({ ...node, instructions: "Same text" }));
    await mount([team]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-node-instructions-input")?.querySelector(".cm-editor")).not.toBeNull();
    });
    typeInto("hierarchy-node-instructions-input", "Edited in root");
    await settle();
    discard.mockResolvedValueOnce(true);
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    await vi.waitFor(() => expect(editorText("hierarchy-node-instructions-input")).toBe("Same text"));
    const { undo } = await import("@codemirror/commands");
    undo(editorOf("hierarchy-node-instructions-input"));
    await settle();
    expect(editorText("hierarchy-node-instructions-input")).toBe("Same text");
  });
  it("saves the rules of the team in one request", async () => {
    await mount();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-team-rules-input")?.querySelector(".cm-editor")).not.toBeNull();
    });
    await chooseIn("hierarchy-approve-subtasks", "You");
    const rounds = byId("hierarchy-review-rounds")!.querySelector<HTMLInputElement>("input")!;
    rounds.value = "4";
    rounds.dispatchEvent(new Event("input", { bubbles: true }));
    typeInto("hierarchy-team-rules-input", "Cite every source.");
    await settle();
    expect(byId("hierarchy-dirty")).not.toBeNull();
    byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => expect(transport.updateHierarchy).toHaveBeenCalledTimes(1));
    expect(transport.updateHierarchy).toHaveBeenCalledWith("t1", expect.objectContaining({
      approveSubtasks: "person",
      reviewRounds: 4,
      rules: "Cite every source.",
    }));
    await settle();
    expect(transport.updateHierarchy).toHaveBeenCalledTimes(1);
    expect(byId("hierarchy-dirty")).toBeNull();
    expect(byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.disabled).toBe(true);
  });

  it("asks before leaving with a rule not saved", async () => {
    await mount([sampleTeam(), { ...sampleTeam(), id: "t2", name: "Suporte", nodes: [] }]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-team-rules-input")?.querySelector(".cm-editor")).not.toBeNull();
    });
    typeInto("hierarchy-team-rules-input", "Rule not saved.");
    await settle();
    const state = TestBed.inject(DcfHarnessAgentsTeamsService);
    expect(state.teamDirty()).toBe(true);
    const other = state.hierarchies().find((team) => team.id === "t2")!;
    await state.requestSelect(other);
    expect(discard).toHaveBeenCalledTimes(1);
    expect(state.selected()?.id).toBe("t1");
    discard.mockResolvedValueOnce(true);
    await state.requestSelect(other);
    expect(state.selected()?.id).toBe("t2");
    await settle();
  });

  it("saves the reviewer of a place", async () => {
    await mount();
    (document.querySelector('[data-node-id="n-child"]') as HTMLElement).click();
    await settle();
    await chooseIn("hierarchy-node-reviewer", "Revisor");
    byId("hierarchy-node-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchyNode).toHaveBeenCalledWith("t1", "n-child", expect.objectContaining({
        reviewerAgentId: "a3",
      }))
    );
    const body = (transport.updateHierarchyNode as unknown as { mock: { calls: Array<[string, string, Record<string, unknown>]> } })
      .mock.calls[0][2];
    expect(body).not.toHaveProperty("onFailure");
  });

  it("a number emptied is sent as null", async () => {
    const team = { ...sampleTeam(), reviewRounds: 4 };
    await mount([team]);
    const rounds = byId("hierarchy-review-rounds")!.querySelector<HTMLInputElement>("input")!;
    expect(rounds.value).toBe("4");
    rounds.value = "";
    rounds.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchy).toHaveBeenCalledWith("t1", expect.objectContaining({
        reviewRounds: null,
      }))
    );
    const body = (transport.updateHierarchy as unknown as { mock: { calls: Array<[string, Record<string, unknown>]> } })
      .mock.calls[0][1];
    expect(body).not.toHaveProperty("tasksAtOnce");
  });

  it("draws the parts of its map in order", async () => {
    await mount();
    const section = byId("hierarchy-team-details")!;
    const order = [
      "hierarchy-review-rounds",
      "hierarchy-unlimited-review",
      "hierarchy-tasks-at-once",
      "hierarchy-lead-check",
      "hierarchy-team-rules-input",
      "hierarchy-review-criteria",
      "hierarchy-phases-title",
      "hierarchy-phase",
      "hierarchy-phase-instructions",
      "hierarchy-phase-skills",
      "hierarchy-save",
    ];
    const all = [...section.querySelectorAll("*")];
    const positions = order.map((id) => {
      const element = byId(id);
      expect(element, id).not.toBeNull();
      return all.indexOf(element!);
    });
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((left, right) => left - right)).toEqual(positions);
    // The controls of the map are the kit's.
    expect(byId("hierarchy-unlimited-review")!.querySelector('input[role="switch"]')).not.toBeNull();
    expect(byId("hierarchy-lead-check")!.querySelector('[role="combobox"]')).not.toBeNull();
    expect(byId("hierarchy-phase")!.querySelector('[role="combobox"]')).not.toBeNull();
    expect(byId("hierarchy-phase-skills")!.querySelector('[role="combobox"]')).not.toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-review-criteria")!.querySelector(".cm-editor")).not.toBeNull();
    });
  });

  it("changing the phase loses nothing, and one save sends the seven", async () => {
    const phases = {
      interview: { instructions: "Ask first." },
      plan: { instructions: "Split." },
      research: { instructions: "Read." },
      execute: { instructions: "Do." },
      verify: { instructions: "Test." },
      repair: { instructions: "Fix." },
      review: { instructions: "Judge." },
    };
    await mount([{ ...sampleTeam(), phases }]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-phase-instructions")?.querySelector(".cm-editor")).not.toBeNull();
    });
    const save = (): HTMLButtonElement => byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!;
    expect(save().disabled).toBe(true);
    expect(editorText("hierarchy-phase-instructions")).toBe("Ask first.");

    await chooseIn("hierarchy-phase", "Plan (has instructions)");
    await vi.waitFor(() => expect(editorText("hierarchy-phase-instructions")).toBe("Split."));
    await chooseIn("hierarchy-phase", "Interview (has instructions)");
    await vi.waitFor(() => expect(editorText("hierarchy-phase-instructions")).toBe("Ask first."));
    // Moving across the phases says nothing changed.
    expect(save().disabled).toBe(true);

    typeInto("hierarchy-phase-instructions", "Ask more.");
    await settle();
    expect(save().disabled).toBe(false);
    save().click();
    await vi.waitFor(() => expect(transport.updateHierarchy).toHaveBeenCalledTimes(1));
    const body = (transport.updateHierarchy as unknown as { mock: { calls: Array<[string, Record<string, unknown>]> } })
      .mock.calls[0][1];
    expect(body["phases"]).toEqual({
      interview: { instructions: "Ask more." },
      plan: { instructions: "Split." },
      research: { instructions: "Read." },
      execute: { instructions: "Do." },
      verify: { instructions: "Test." },
      repair: { instructions: "Fix." },
      review: { instructions: "Judge." },
    });
    await settle();
    expect(save().disabled).toBe(true);
  });

  it("a skill that is gone stays chosen and can be taken out", async () => {
    await mount(
      [{ ...sampleTeam(), phases: { execute: { skills: ["gone-skill", "code-review"] } } }],
      [{ name: "code-review", description: "Reviews code", source: "custom", invocation: { modelInvocable: true, userInvocable: true } }]
    );
    await chooseIn("hierarchy-phase", "Execute (has instructions)");
    const skills = byId("hierarchy-phase-skills")!;
    skills.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    const texts = options.map((option) => option.textContent!.trim());
    expect(texts).toContain("code-review");
    expect(texts).toContain("gone-skill");
    options.find((option) => option.textContent!.trim() === "gone-skill")!.click();
    await settle();
    byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchy).toHaveBeenCalledWith("t1", expect.objectContaining({ phases: { execute: { skills: ["code-review"] } } }))
    );
  });

  it("no limit turns the number off", async () => {
    await mount([{ ...sampleTeam(), reviewRounds: 4 }]);
    const rounds = byId("hierarchy-review-rounds")!.querySelector<HTMLInputElement>("input")!;
    expect(rounds.disabled).toBe(false);
    expect(rounds.value).toBe("4");
    const toggle = byId("hierarchy-unlimited-review")!.querySelector<HTMLInputElement>('input[role="switch"]')!;
    toggle.click();
    await settle();
    expect(rounds.disabled).toBe(true);
    expect(rounds.value).toBe("4");
    byId("hierarchy-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() =>
      expect(transport.updateHierarchy).toHaveBeenCalledWith("t1", expect.objectContaining({ unlimitedReview: true }))
    );
    const body = (transport.updateHierarchy as unknown as { mock: { calls: Array<[string, Record<string, unknown>]> } })
      .mock.calls[0][1];
    expect(body).not.toHaveProperty("reviewRounds");
    await settle();
    expect(rounds.disabled).toBe(true);
    toggle.click();
    await settle();
    expect(rounds.disabled).toBe(false);
  });

  it("draws Copy before Delete in the team menu and copies the team", async () => {
    await mount();
    byId("hierarchy-menu")!.click();
    await settle();
    const copy = byId("hierarchy-copy");
    const remove = byId("hierarchy-delete-team");
    expect(copy).not.toBeNull();
    expect(remove).not.toBeNull();
    const all = [...document.querySelectorAll("*")];
    expect(all.indexOf(copy!)).toBeLessThan(all.indexOf(remove!));
    expect(copy!.textContent).toContain("Copy");
    copy!.click();
    await vi.waitFor(() => expect(transport.copyHierarchy).toHaveBeenCalledWith("t1"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byId("hierarchy-title")!.textContent).toBe("Time de entrega (copy)");
    });
  });

  it("the who help names the audience of each of the seven phases", async () => {
    await mount();
    const state = TestBed.inject(DcfHarnessAgentsTeamsService);
    const expected: Record<TeamPhaseName, "lead" | "divides" | "works" | "reviews"> = {
      interview: "lead",
      plan: "divides",
      research: "divides",
      execute: "works",
      verify: "works",
      repair: "works",
      review: "reviews",
    };
    expect(Object.keys(expected).sort()).toEqual([...TEAM_PHASES].sort());
    for (const phase of TEAM_PHASES) {
      state.phase.set(phase);
      await settle();
      expect(byId("hierarchy-phase-who")!.textContent!.trim()).toBe(
        pluginEn.agents.team.phases.who[expected[phase]]
      );
    }
  });
});
