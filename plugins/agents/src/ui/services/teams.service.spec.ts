/**
 * @module harness-agents/ui/services/teams/spec
 * @summary The one state of the Teams tab: one source of the agents, read and change errors apart,
 * drafts that survive a change, questions before losing them, and late answers of another team ignored.
 */
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfHarnessConfirmService } from "@decaf-ts/harness-core/ui/common";
import { HarnessError } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../i18n/en.json";
import type { AgentHierarchyView } from "@decaf-ts/harness-core/ui/common";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";
import { fakeTeamsTransport, sampleTeam, teamAgent, teamNode } from "../testing/teams-transport";
import { DcfHarnessAgentsService } from "./agents.service";
import { DcfHarnessAgentsTeamsService } from "./teams.service";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

function secondTeam(): AgentHierarchyView {
  return {
    id: "t2",
    name: "Suporte",
    description: "Time de suporte",
    rootAgentId: "a1",
    maxDepth: 3,
    maxNodes: 32,
    revision: 1,
    nodeCount: 1,
    createdAt: 0,
    updatedAt: 0,
    nodes: [teamNode("n2-root", "a1", undefined, 0, 0, { hierarchyId: "t2" })],
  };
}

let discard: ReturnType<typeof vi.fn>;

async function mount(teams: AgentHierarchyView[] = [sampleTeam(), secondTeam()], agents = [teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator"), teamAgent("a3", "Revisor")]) {
  const fake = fakeTeamsTransport(teams, agents);
  (fake.transport as unknown as Record<string, ReturnType<typeof vi.fn>>)["update"] = vi.fn(
    async (id: string, patch: Record<string, unknown>) => {
      const index = agents.findIndex((agent) => agent.id === id);
      const updated = { ...agents[index], ...patch };
      agents[index] = updated;
      return updated;
    }
  );
  discard = vi.fn(async () => true);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AGENTS_TRANSPORT, useValue: fake.transport },
      { provide: DcfHarnessConfirmService, useValue: { discard } },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", { agents: pluginEn.agents, settings: { retry: "Try again", failure: { offline: "The server did not answer." } } });
  translate.use("en");
  const state = TestBed.inject(DcfHarnessAgentsTeamsService);
  return { state, transport: fake.transport, agentsService: TestBed.inject(DcfHarnessAgentsService) };
}

beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

describe("DcfHarnessAgentsTeamsService", () => {
  it("B9 keeps a read failure apart from the error of a change, and reads again on Retry", async () => {
    const { state, transport } = await mount();
    transport["hierarchies"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await state.ensureLoaded();
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.error()).toBeUndefined();
    transport["hierarchies"].mockResolvedValueOnce([sampleTeam()]);
    await state.reload();
    expect(state.loadError()).toBeUndefined();
    expect(state.hierarchies()).toHaveLength(1);
    transport["addHierarchyNode"].mockRejectedValueOnce(new HarnessError("place refused", "AgentHierarchyValidationError", 422));
    await state.addChild("a3");
    expect(state.error()).toBe("place refused.");
    expect(state.loadError()).toBeUndefined();
  });

  it("B11 takes the agents from the one source of the Agents tab", async () => {
    const { state, transport, agentsService } = await mount([sampleTeam()], [teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator")]);
    (transport as unknown as Record<string, ReturnType<typeof vi.fn>>)["create"] = vi.fn(async (body: { name: string }) => ({
      id: "a9",
      name: body.name,
      persona: "",
      model: "",
      tools: [],
      revision: 1,
      createdAt: 0,
      updatedAt: 0,
    }));
    await state.ensureLoaded();
    expect(state.agents().map((agent) => agent.name)).toEqual(["Arquiteto", "Redator"]);
    expect(await agentsService.createAgent({ name: "Tradutor" })).toBe(true);
    expect(state.agents().map((agent) => agent.name)).toContain("Tradutor");
  });

  it("B12 asks before New team, before another place and before another team when something was typed", async () => {
    const { state } = await mount();
    await state.ensureLoaded();
    state.name.set("Outro nome");
    discard.mockResolvedValueOnce(false);
    await state.openNewTeam();
    expect(state.newTeam()).toBe(false);
    expect(discard).toHaveBeenCalledTimes(1);
    discard.mockResolvedValueOnce(true);
    await state.openNewTeam();
    expect(state.newTeam()).toBe(true);
    state.closeNewTeam();

    state.chooseNode("n-child");
    state.labelDraft.set("Outro nome");
    discard.mockResolvedValueOnce(false);
    await state.requestChooseNode("n-root");
    expect(state.selectedNodeId()).toBe("n-child");
    expect(state.labelDraft()).toBe("Outro nome");
    discard.mockResolvedValueOnce(true);
    await state.requestChooseNode("n-root");
    expect(state.selectedNodeId()).toBe("n-root");
    expect(state.labelDraft()).toBe("");
    expect(state.nodeDirty()).toBe(false);

    state.labelDraft.set("Outro nome");
    discard.mockResolvedValueOnce(false);
    await state.requestSelect(secondTeam());
    expect(state.selected()?.id).toBe("t1");
  });

  it("B12(a) keeps the typed name and instructions when the team or another place changes", async () => {
    const { state } = await mount([sampleTeam()]);
    await state.ensureLoaded();
    state.chooseNode("n-child");
    state.labelDraft.set("Redator chefe");
    state.instructionsDraft.set("Texto novo");
    state.name.set("Time renomeado");
    await state.saveMetadata();
    expect(state.selected()?.name).toBe("Time renomeado");
    expect(state.labelDraft()).toBe("Redator chefe");
    expect(state.instructionsDraft()).toBe("Texto novo");
    await state.addChild("a3", state.selectedNode());
    expect(state.labelDraft()).toBe("Redator chefe");
    expect(state.instructionsDraft()).toBe("Texto novo");
    expect(state.nodeDirty()).toBe(true);
  });

  it("B13 ignores a slower answer of a team chosen before", async () => {
    const { state, transport } = await mount();
    const first = deferred<AgentHierarchyView>();
    const second = deferred<AgentHierarchyView>();
    transport["hierarchy"].mockImplementation((id: string) => (id === "t1" ? first.promise : second.promise));
    const one = state.selectTeam("t1");
    const two = state.selectTeam("t2");
    second.resolve(secondTeam());
    await two;
    first.resolve(sampleTeam());
    await one;
    expect(state.selected()?.id).toBe("t2");
    expect(state.name()).toBe("Suporte");
  });

  it("B13 ignores a late change of the team that is no longer on screen", async () => {
    const { state, transport } = await mount();
    await state.ensureLoaded();
    expect(state.selected()?.id).toBe("t1");
    const late = deferred<AgentHierarchyView>();
    transport["addHierarchyNode"].mockImplementationOnce(() => late.promise);
    const adding = state.addChild("a3", state.rootNode());
    await state.selectTeam("t2");
    expect(state.selected()?.id).toBe("t2");
    late.resolve({ ...sampleTeam(), nodes: [...sampleTeam().nodes, teamNode("n-new", "a3", "n-root", 2, 1)] });
    await adding;
    expect(state.selected()?.id).toBe("t2");
    expect(state.name()).toBe("Suporte");
    expect(state.selected()?.nodes.map((node) => node.id)).toEqual(["n2-root"]);
  });

  it("B16 counts the drafts of the chosen place as unsaved and clears them after the save", async () => {
    const { state } = await mount([sampleTeam()]);
    await state.ensureLoaded();
    await vi.waitFor(() => expect(state.busy()).toBe(false));
    state.chooseNode("n-child");
    expect(state.nodeDirty()).toBe(false);
    state.labelDraft.set("Redator chefe");
    expect(state.nodeDirty()).toBe(true);
    expect(state.dirty()).toBe(true);
    await state.saveNode("n-child", { label: "Redator chefe", instructions: "Escreva a nota." });
    expect(state.nodeDirty()).toBe(false);
    expect(state.labelDraft()).toBe("Redator chefe");
  });

  it("R1 sends a failed read of a team to the list, with a Retry of that team", async () => {
    const { state, transport } = await mount();
    transport["hierarchy"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await state.ensureLoaded();
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.error()).toBeUndefined();
    expect(state.selected()).toBeUndefined();
    expect(state.hierarchies()).toHaveLength(2);
    transport["hierarchy"].mockResolvedValueOnce(sampleTeam());
    await state.retryRead();
    expect(state.loadError()).toBeUndefined();
    expect(state.selected()?.id).toBe("t1");
    expect(transport["hierarchy"]).toHaveBeenCalledTimes(2);
  });

  it("R2 passes on the agents read failure and Retry reads the agents again", async () => {
    const { state, transport } = await mount();
    transport["list"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await state.ensureLoaded();
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.agentsError()).toBe("The server did not answer.");
    expect(state.agents()).toEqual([]);
    transport["list"].mockResolvedValueOnce([teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator")]);
    await state.retryRead();
    expect(state.loadError()).toBeUndefined();
    expect(state.agents().map((agent) => agent.name)).toEqual(["Arquiteto", "Redator"]);
  });

  it("R3 keeps the team Save and notice on the team data alone", async () => {
    const { state, transport } = await mount([sampleTeam()]);
    await state.ensureLoaded();
    await vi.waitFor(() => expect(state.busy()).toBe(false));
    state.chooseNode("n-child");
    state.labelDraft.set("Outro nome");
    expect(state.nodeDirty()).toBe(true);
    expect(state.teamDirty()).toBe(false);
    expect(state.dirty()).toBe(true);
    await state.saveMetadata();
    expect(transport["updateHierarchy"]).not.toHaveBeenCalled();
    state.name.set("Time novo");
    expect(state.teamDirty()).toBe(true);
    await state.saveMetadata();
    expect(transport["updateHierarchy"]).toHaveBeenCalledTimes(1);
  });

  it("R4 renaming the agent keeps the place unchanged and shows the new name in use", async () => {
    const { state, agentsService } = await mount([sampleTeam()]);
    await state.ensureLoaded();
    await vi.waitFor(() => expect(state.busy()).toBe(false));
    state.chooseNode("n-child");
    expect(state.labelDraft()).toBe("");
    expect(state.nodeLabel(state.selectedNode()!)).toBe("Redator");
    expect(state.nodeDirty()).toBe(false);
    await agentsService.save("a2", { name: "Redator novo" });
    expect(state.nodeLabel(state.selectedNode()!)).toBe("Redator novo");
    expect(state.labelDraft()).toBe("");
    expect(state.nodeDirty()).toBe(false);
  });

  it("T1 reads the agents again on Retry when their read failed after an earlier load", async () => {
    const { state, transport, agentsService } = await mount();
    await agentsService.load();
    transport["list"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await agentsService.load();
    expect(agentsService.loadError()).toBe("The server did not answer.");
    await state.ensureLoaded();
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.loadErrorKey()).toBe("agents.loadError");
    const calls = transport["list"].mock.calls.length;
    transport["list"].mockResolvedValueOnce([teamAgent("a1", "Arquiteto"), teamAgent("a2", "Redator")]);
    await state.retryRead();
    expect(transport["list"].mock.calls.length).toBe(calls + 1);
    expect(state.loadError()).toBeUndefined();
    expect(agentsService.loadError()).toBe("");
  });

  it("T2 clears the old read error and its Retry when a new team is created and shown", async () => {
    const { state, transport } = await mount();
    transport["hierarchy"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await state.ensureLoaded();
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.loadErrorKey()).toBe("agents.tree.loadError");
    const created = await state.createHierarchy({ name: "Novo time", rootAgentId: "a1", maxDepth: 3, maxNodes: 32 });
    expect(created).toBeDefined();
    expect(state.selected()?.name).toBe("Novo time");
    expect(state.loadError()).toBeUndefined();
    await state.retryRead();
    expect(state.selected()?.name).toBe("Novo time");
    expect(state.loadError()).toBeUndefined();
  });

  it("note 4 keeps the agents read error in view when another team is chosen", async () => {
    const { state, transport, agentsService } = await mount();
    await state.ensureLoaded();
    expect(state.selected()?.id).toBe("t1");
    transport["list"].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await agentsService.load();
    await state.reload();
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.loadErrorKey()).toBe("agents.loadError");
    await state.selectTeam("t2");
    expect(state.selected()?.id).toBe("t2");
    expect(state.loadError()).toBe("The server did not answer.");
    expect(state.loadErrorKey()).toBe("agents.loadError");
  });

  it("copies the team after asking when something is unsaved, and chooses the copy", async () => {
    const { state, transport } = await mount();
    await state.ensureLoaded();
    state.name.set("Alterado");
    discard.mockResolvedValueOnce(false);
    await state.copyTeam();
    expect(transport.copyHierarchy).not.toHaveBeenCalled();
    expect(state.selected()?.id).toBe("t1");
    discard.mockResolvedValueOnce(true);
    await state.copyTeam();
    expect(transport.copyHierarchy).toHaveBeenCalledWith("t1");
    expect(transport.hierarchies).toHaveBeenCalledTimes(2);
    expect(state.selected()?.name).toBe("Time de entrega (copy)");
    expect(state.selected()?.id).not.toBe("t1");
  });

  it("note 2 does not open a place whose stored label equals the agent name as changed", async () => {
    const team = sampleTeam();
    team.nodes[1].label = "Redator";
    const { state } = await mount([team]);
    await state.ensureLoaded();
    await vi.waitFor(() => expect(state.busy()).toBe(false));
    state.chooseNode("n-child");
    expect(state.labelDraft()).toBe("");
    expect(state.nodeDirty()).toBe(false);
    expect(state.dirty()).toBe(false);
  });
});
