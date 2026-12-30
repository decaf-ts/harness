import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { HierarchyError } from "../../../../src/backend/core/hierarchy/errors";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import { TaskReadTool, TaskMessageTool, TaskCancelTool, TaskPlanTool } from "../../../../src/backend/core/tools/builtin/task.tools";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { rowsOfTree, sumCost } from "../../../../src/backend/core/task/cost";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface RunCall {
  kind: "start" | "continue" | "cancel";
  taskId?: string;
  runId?: string;
}

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, taskId: request.taskId });
    const view: AgenticRunView = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 1,
        maxChildren: 6,
        maxSteps: 4,
        maxTokens: 1000,
        maxOutputTokensPerCall: 1000,
      },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...(request.taskId ? { taskId: request.taskId } : {}),
      turn: 1,
    };
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string) {
    const current = this.views.get(runId)!;
    const next = { ...current, turn: current.turn + 1, status: "running" } as AgenticRunView;
    this.views.set(runId, next);
    this.calls.push({ kind: "continue", runId, taskId: current.taskId });
    return next;
  }

  async cancel(runId: string) {
    this.calls.push({ kind: "cancel", runId, taskId: this.views.get(runId)?.taskId });
    const current = this.views.get(runId);
    const active = current?.status === "running";
    if (current) this.views.set(runId, { ...current, status: "cancelled" });
    return { runId, cancelled: active };
  }

  async get(runId: string) {
    const view = this.views.get(runId);
    if (!view) throw new Error(`unknown run ${runId}`);
    return view;
  }

  onRunEnd(listener: (view: AgenticRunView) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  finish(runId: string, patch: Partial<AgenticRunView>) {
    const current = this.views.get(runId)!;
    const view = { ...current, ...patch } as AgenticRunView;
    this.views.set(runId, view);
    for (const listener of [...this.listeners]) listener(view);
    return view;
  }

  startsFor(taskId: string): RunCall[] {
    return this.calls.filter((call) => call.kind === "start" && call.taskId === taskId);
  }
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function waitUntil(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("condition never held");
}

describe("TaskFlowService.plan over RAM", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let stop: () => void;
  let lead: any;
  let worker: any;
  let workerTwo: any;
  let outsider: any;
  let teamId: string;
  let workspaceId: string;

  async function newProfile(name: string) {
    return profiles.create({
      name,
      persona: `You are ${name}.`,
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
  }

  async function leadSession() {
    return sessions.createSession({
      title: "Lead conversation",
      model: "mock-model",
      workspaceId,
      agentProfileId: lead.id,
      orchestration: { teamId, worktrees: true },
      status: "active",
    });
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-plan");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    lead = await newProfile("Lead Agent");
    worker = await newProfile("Worker One");
    workerTwo = await newProfile("Worker Two");
    outsider = await newProfile("Outsider Agent");
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    const created = await hierarchies.create({
      name: "Team Alpha",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        { agentProfileId: workerTwo.id, parentAgentProfileId: lead.id },
      ],
    });
    teamId = created.id;
    workspaceId = await unit.newWorkspace("Plan workspace");
    runs = new FakeRuns();
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
    });
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  it("stores the main task and its subtasks, or nothing", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main request", description: "Do the work" },
        tasks: [
          {
            key: "a",
            title: "First task",
            description: "Do first",
            agent: "worker-one",
            acceptance: ["works"],
            writes: ["src/a.ts"],
          },
          {
            key: "b",
            title: "Second task",
            description: "Do second",
            agent: "worker-two",
            needs: ["a"],
          },
        ],
      }
    );
    expect(plan.tasks.map((task) => task.key)).toEqual(["a", "b"]);
    const main = await unit.tasks.get(plan.main.id);
    expect(main.status).toBe("in_progress");
    expect(main.teamId).toBe(teamId);
    expect(main.worktrees).toBe(true);
    expect(main.sessionId).toBe(session.sessionId);
    expect(main.agentProfileId).toBe(lead.id);
    const first = await unit.tasks.get(plan.tasks[0].id);
    const second = await unit.tasks.get(plan.tasks[1].id);
    expect(first.parentId).toBe(main.id);
    expect(first.requesterSessionId).toBe(session.sessionId);
    expect(first.teamId).toBe(teamId);
    expect(first.acceptance).toEqual(["works"]);
    expect(first.writeScopes).toEqual(["src/a.ts"]);
    expect(second.parentId).toBe(main.id);
    const needs = await unit.tasks.dependenciesOf(second.id);
    expect(needs.map((task) => task.id)).toEqual([first.id]);

    const before = (await unit.tasks.list({})).length;
    const refused = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          tasks: [
            {
              key: "bad",
              title: "Bad task",
              description: "Bad",
              agent: "worker-one",
              needs: ["missing"],
            },
          ],
        }
      )
    );
    expect(refused.message).toMatch(/not a task of this plan or a sibling/);
    expect((await unit.tasks.list({})).length).toBe(before);
  });

  it("refuses an agent that is not under the caller and names who is", async () => {
    const session = await leadSession();
    const error = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "Main", description: "D" },
          tasks: [
            {
              key: "a",
              title: "Outside",
              description: "D",
              agent: "outsider-agent",
            },
          ],
        }
      )
    );
    expect(error.message).toContain("not under you");
    expect(error.message).toContain("worker-one");
    expect(error.message).toContain("worker-two");
    expect(await unit.tasks.list({})).toEqual([]);
  });

  it("refuses to give work to who waits for it", async () => {
    const session = await leadSession();
    const error = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "Main", description: "D" },
          tasks: [
            {
              key: "a",
              title: "To itself",
              description: "D",
              agent: "lead-agent",
            },
          ],
        }
      )
    );
    expect(error.message).toContain("It waits for you: the result returns by itself");
  });

  it("refuses a circle", async () => {
    const session = await leadSession();
    const error = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "Main", description: "D" },
          tasks: [
            { key: "a", title: "A", description: "D", agent: "worker-one", needs: ["b"] },
            { key: "b", title: "B", description: "D", agent: "worker-two", needs: ["a"] },
          ],
        }
      )
    );
    expect(error.message).toMatch(/circle/);
    const self = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "Main", description: "D" },
          tasks: [
            { key: "a", title: "A", description: "D", agent: "worker-one", needs: ["a"] },
          ],
        }
      )
    );
    expect(self.message).toMatch(/circle/);
  });

  it("a title still open is answered, not created again", async () => {
    const session = await leadSession();
    const first = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main", description: "D" },
        tasks: [
          { key: "a", title: "Same title", description: "D", agent: "worker-one" },
        ],
      }
    );
    const count = (await unit.tasks.list({})).length;
    const again = await flow.plan(
      { sessionId: session.sessionId },
      {
        tasks: [
          { key: "other", title: "Same title", description: "Other", agent: "worker-two" },
        ],
      }
    );
    expect(again.main.id).toBe(first.main.id);
    expect(again.tasks[0].id).toBe(first.tasks[0].id);
    expect((await unit.tasks.list({})).length).toBe(count);
  });

  it("a session with no team is refused", async () => {
    const session = await sessions.createSession({
      title: "Plain conversation",
      model: "mock-model",
    });
    const error = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "Main", description: "D" },
          tasks: [
            { key: "a", title: "A", description: "D", agent: "worker-one" },
          ],
        }
      )
    );
    expect(error.message).toContain("Only an agent of a team may divide work");
  });

  it("two calls at once make one main task", async () => {
    const session = await leadSession();
    const [one, two] = await Promise.all([
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "One main", description: "D" },
          tasks: [
            { key: "a", title: "Task one", description: "D", agent: "worker-one" },
          ],
        }
      ),
      flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: "Two main", description: "D" },
          tasks: [
            { key: "b", title: "Task two", description: "D", agent: "worker-two" },
          ],
        }
      ),
    ]);
    expect(one.main.id).toBe(two.main.id);
    const mains = (await unit.tasks.list({})).filter((task) => !task.parentId);
    expect(mains).toHaveLength(1);
  });

  it("three open orchestrations do not hold the cards of a person", async () => {
    hierarchies.configureTeamDefaults({ reviewRounds: 2, tasksAtOnce: 1 });
    for (let index = 0; index < 3; index += 1) {
      const session = await sessions.createSession({
        title: `Lead ${index}`,
        model: "mock-model",
        workspaceId,
        agentProfileId: lead.id,
        orchestration: { teamId, worktrees: true },
        status: "active",
      });
      await flow.plan(
        { sessionId: session.sessionId },
        {
          main: { title: `Main ${index}`, description: "D" },
          tasks: [
            {
              key: "a",
              title: `Agent task ${index}`,
              description: "D",
              agent: "worker-one",
            },
          ],
        }
      );
    }
    await waitUntil(() => runs.calls.filter((call) => call.kind === "start").length >= 3);
    const activeRuns = [...runs.views.values()].filter(
      (view) => view.status === "running" && view.taskId
    );
    expect(activeRuns.length).toBeGreaterThanOrEqual(3);

    const need = await unit.tasks.create({
      title: "Done need",
      status: "done",
      agentProfileId: worker.id,
    });
    const personTask = await unit.tasks.create({
      title: "Person card",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    await unit.tasks.setDependencies(personTask.id, [need.id]);
    await (flow as any).next();
    await waitUntil(() => runs.startsFor(personTask.id).length >= 1);
    expect(runs.startsFor(personTask.id).length).toBe(1);
  });

  it("a task is not started before its needs are stored", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main", description: "D" },
        tasks: [
          { key: "a", title: "Need first", description: "D", agent: "worker-one" },
          {
            key: "b",
            title: "Depends on first",
            description: "D",
            agent: "worker-two",
            needs: ["a"],
          },
        ],
      }
    );
    const first = plan.tasks[0];
    const second = plan.tasks[1];
    const needs = await unit.tasks.dependenciesOf(second.id);
    expect(needs.map((task) => task.id)).toEqual([first.id]);
    await waitUntil(() => runs.startsFor(first.id).length >= 1);
    expect(runs.startsFor(second.id)).toEqual([]);
  });

  it("a conversation with no team, or of another team, cannot read, tell or cancel a task", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main", description: "D" },
        tasks: [
          { key: "a", title: "Private task", description: "D", agent: "worker-one" },
        ],
      }
    );
    const targetId = plan.tasks[0].id;
    const otherTeam = await hierarchies.create({
      name: "Team Beta",
      rootAgentId: outsider.id,
    });
    const otherSession = await sessions.createSession({
      title: "Other team",
      model: "mock-model",
      workspaceId,
      agentProfileId: outsider.id,
      orchestration: { teamId: otherTeam.id, worktrees: true },
      status: "active",
    });
    const plainSession = await sessions.createSession({
      title: "No team",
      model: "mock-model",
      workspaceId,
    });
    const deps = { flow: () => flow, tasks: () => unit.tasks, sessions };
    const read = new TaskReadTool(deps);
    const message = new TaskMessageTool(deps);
    const cancel = new TaskCancelTool(deps);
    const toolContext = (sessionId: string) => ({
      sessionId,
      workspaceRoot: workspaceId,
      workingDirectory: workspaceId,
    });
    for (const sessionId of [otherSession.sessionId, plainSession.sessionId]) {
      const ctx = toolContext(sessionId);
      const readResult = await read.execute({ taskId: targetId }, ctx);
      expect(readResult.isError).toBe(true);
      expect(readResult.content).toBe("This task is not under you.");
      const messageResult = await message.execute(
        { taskId: targetId, text: "hello" },
        ctx
      );
      expect(messageResult.isError).toBe(true);
      expect(messageResult.content).toBe("This task is not under you.");
      const cancelResult = await cancel.execute(
        { taskId: targetId, reason: "stop" },
        ctx
      );
      expect(cancelResult.isError).toBe(true);
      expect(cancelResult.content).toBe("This task is not under you.");
    }
    const still = await unit.tasks.get(targetId);
    expect(still.status).not.toBe("cancelled");
  });

  it("a team at work is not deleted, and a lost one is said", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Open main", description: "D" },
        tasks: [
          { key: "a", title: "Open subtask", description: "D", agent: "worker-one" },
        ],
      }
    );
    const view = await hierarchies.get(teamId);
    const workerNode = view.nodes.find((node) => node.agentProfileId === worker.id)!;
    const removeError = await rejection(hierarchies.remove(teamId));
    expect(removeError).toBeInstanceOf(HierarchyError);
    expect(removeError.code).toBe(409);
    expect(removeError.message).toContain('The team is at work on "Open main"');
    const updateError = await rejection(
      hierarchies.update(teamId, { rootAgentId: outsider.id })
    );
    expect(updateError.code).toBe(409);
    expect(updateError.message).toContain("Open main");
    const nodeError = await rejection(hierarchies.removeNode(teamId, workerNode.id));
    expect(nodeError.code).toBe(409);
    expect(nodeError.message).toContain("Open main");

    const renamed = await hierarchies.update(teamId, { name: "Team renamed" });
    expect(renamed.name).toBe("Team renamed");
    const labelled = await hierarchies.updateNode(teamId, workerNode.id, {
      label: "New label",
    });
    expect(labelled.nodes.find((node) => node.id === workerNode.id)?.label).toBe(
      "New label"
    );

    await (hierarchies as any).hierarchies().delete(teamId);
    await (flow as any).next();
    const main = await unit.tasks.get(plan.main.id);
    expect(main.status).toBe("blocked");
    expect(main.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The team of this task was deleted",
    });
    const child = await unit.tasks.get(plan.tasks[0].id);
    expect(child.waiting?.why).toBe("The team of this task was deleted");
  });

  it("a main task of a lead cannot be assigned", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main assigned", description: "D" },
        tasks: [
          { key: "a", title: "Subtask", description: "D", agent: "worker-one" },
        ],
      }
    );
    const error = await rejection(
      flow.assign(
        plan.main.id,
        { kind: "agent", agentProfileId: worker.id },
        { by: "person" }
      )
    );
    expect(error.message).toContain(
      "The lead works on this task: write to it in its conversation"
    );
    expect(runs.calls.filter((call) => call.taskId === plan.main.id)).toEqual([]);
    const main = await unit.tasks.get(plan.main.id);
    expect(main.agentProfileId).toBe(lead.id);
    expect(main.status).toBe("in_progress");
  });

  it("a planned task belongs to the project of its workspace", async () => {
    const project = await unit.projects.create({
      name: "Plan project",
      key: "PLAN",
      workspaceId,
    });
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Project main", description: "D" },
        tasks: [
          { key: "a", title: "Project task", description: "D", agent: "worker-one" },
        ],
      }
    );
    const main = await unit.tasks.get(plan.main.id);
    expect(main.projectId).toBe(project.id);
    const child = await unit.tasks.get(plan.tasks[0].id);
    expect(child.projectId).toBe(project.id);
    const columns = await unit.board.view({ projectId: project.id });
    const shown = columns.columns.flatMap((column) => column.tasks).map((task) => task.id);
    expect(shown).toContain(plan.tasks[0].id);
  });

  it("refuses to give work to an agent above the caller and stores nothing", async () => {
    const middle = await newProfile("Middle Agent");
    const sub = await newProfile("Sub Worker");
    const team = await hierarchies.create({
      name: "Middle Team",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: middle.id, parentAgentProfileId: lead.id },
        { agentProfileId: sub.id, parentAgentProfileId: middle.id },
      ],
    });
    const task = await unit.tasks.create({
      title: "Middle task",
      status: "in_progress",
      agentProfileId: middle.id,
      workspaceId,
    });
    await unit.tasks.settle(task.id, { teamId: team.id });
    const session = await sessions.createSession({
      title: "Middle conversation",
      model: "mock-model",
      agentProfileId: middle.id,
      taskId: task.id,
      workspaceId,
    });
    const before = (await unit.tasks.list({})).length;
    const error = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          tasks: [
            { key: "a", title: "Up", description: "D", agent: "lead-agent" },
          ],
        }
      )
    );
    expect(error.message).toContain(
      "It waits for you: the result returns by itself"
    );
    expect((await unit.tasks.list({})).length).toBe(before);
  });

  it("a title still open is answered whatever its case", async () => {
    const session = await leadSession();
    const first = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Case main", description: "D" },
        tasks: [
          { key: "a", title: "Fix bug", description: "D", agent: "worker-one" },
        ],
      }
    );
    const count = (await unit.tasks.list({})).length;
    const again = await flow.plan(
      { sessionId: session.sessionId },
      {
        tasks: [
          { key: "b", title: "fix bug", description: "D", agent: "worker-two" },
        ],
      }
    );
    expect(again.tasks[0].id).toBe(first.tasks[0].id);
    expect((await unit.tasks.list({})).length).toBe(count);
  });

  it("refuses needs that would change an open task", async () => {
    const session = await leadSession();
    const first = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Needs main", description: "D" },
        tasks: [
          { key: "need", title: "Need", description: "D", agent: "worker-one" },
          {
            key: "dep",
            title: "Dependent",
            description: "D",
            agent: "worker-two",
            needs: ["need"],
          },
        ],
      }
    );
    const repeat = await flow.plan(
      { sessionId: session.sessionId },
      {
        tasks: [
          { key: "need2", title: "Need", description: "D", agent: "worker-one" },
          {
            key: "dep2",
            title: "Dependent",
            description: "D",
            agent: "worker-two",
            needs: ["need2"],
          },
        ],
      }
    );
    expect(repeat.tasks.map((task) => task.id)).toEqual(
      first.tasks.map((task) => task.id)
    );
    const before = (await unit.tasks.list({})).length;
    const error = await rejection(
      flow.plan(
        { sessionId: session.sessionId },
        {
          tasks: [
            { key: "new", title: "New need", description: "D", agent: "worker-one" },
            {
              key: "dep",
              title: "Dependent",
              description: "D",
              agent: "worker-two",
              needs: ["new"],
            },
          ],
        }
      )
    );
    expect(error.message).toMatch(/needs/);
    expect((await unit.tasks.list({})).length).toBe(before);
  });

  it("a failed write deletes what the plan wrote", async () => {
    const session = await leadSession();
    const repo = (unit.tasks as any).tasks();
    const original = repo.create.bind(repo);
    let calls = 0;
    const spy = vi
      .spyOn(repo, "create")
      .mockImplementation(async (...args: any[]) => {
        calls += 1;
        if (calls === 2) throw new Error("disk full");
        return original(...args);
      });
    try {
      await rejection(
        flow.plan(
          { sessionId: session.sessionId },
          {
            main: { title: "Broken main", description: "D" },
            tasks: [
              {
                key: "a",
                title: "A",
                description: "D",
                agent: "worker-one",
                needs: ["b"],
              },
              { key: "b", title: "B", description: "D", agent: "worker-two" },
            ],
          }
        )
      );
      expect(await unit.tasks.list({})).toEqual([]);
      const dependencies = await (unit.tasks as any)
        .dependencies()
        .select()
        .execute();
      expect(dependencies).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("the preview stores nothing", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Preview main", description: "D" },
        tasks: [
          { key: "a", title: "Preview task", description: "D", agent: "worker-one" },
        ],
      }
    );
    const before = (await unit.tasks.list({})).length;
    const diff = await flow.previewPlan(plan.main.id, [
      { title: "Preview task", description: "D", agentProfileId: worker.id },
      {
        title: "Added task",
        description: "D",
        agentProfileId: workerTwo.id,
        needs: ["Preview task"],
        estimateMinutes: 45,
      },
    ]);
    expect(diff.add.map((item) => item.title)).toEqual(["Added task"]);
    expect(diff.keep).toEqual([plan.tasks[0].id]);
    expect(diff.cancel).toEqual([]);
    expect((await unit.tasks.list({})).length).toBe(before);
    const thread = await unit.tasks.wholeThread(plan.main.id);
    expect(thread.filter((row) => row.facts?.step === "plan")).toEqual([]);
  });

  it("an old token gets 409 and stores nothing", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Old token main", description: "D" },
        tasks: [
          { key: "a", title: "Token task", description: "D", agent: "worker-one" },
        ],
      }
    );
    await waitUntil(async () => (await unit.tasks.get(plan.tasks[0].id)).status === "in_progress");
    const tasks = [
      { title: "Token task", description: "D", agentProfileId: worker.id },
      { title: "New one", description: "D", agentProfileId: worker.id },
    ];
    const diff = await flow.previewPlan(plan.main.id, tasks);
    await unit.tasks.update(plan.tasks[0].id, { title: "Token task changed" });
    const before = (await unit.tasks.list({})).length;
    const error = await rejection(
      flow.applyPlan(
        plan.main.id,
        { tasks, token: diff.token },
        { by: "person" }
      )
    );
    expect(error.code).toBe(409);
    expect((await unit.tasks.list({})).length).toBe(before);
  });

  it("two applies of one token at the same time: one is stored, the other gets 409", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Race main", description: "D" },
        tasks: [
          { key: "a", title: "Race task", description: "D", agent: "worker-one" },
        ],
      }
    );
    await waitUntil(async () => (await unit.tasks.get(plan.tasks[0].id)).status === "in_progress");
    const tasks = [
      { title: "Race task", description: "D", agentProfileId: worker.id },
      { title: "Race added", description: "D", agentProfileId: worker.id },
    ];
    const diff = await flow.previewPlan(plan.main.id, tasks);
    const results = await Promise.allSettled([
      flow.applyPlan(plan.main.id, { tasks, token: diff.token }, { by: "person" }),
      flow.applyPlan(plan.main.id, { tasks, token: diff.token }, { by: "person" }),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason?.code).toBe(409);
    const added = (await unit.tasks.list({})).filter(
      (task) => task.title === "Race added"
    );
    expect(added).toHaveLength(1);
  });

  it("a write that fails leaves everything as it was", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Rollback main", description: "D" },
        tasks: [
          { key: "a", title: "Rollback task", description: "D", agent: "worker-one" },
        ],
      }
    );
    await waitUntil(async () => (await unit.tasks.get(plan.tasks[0].id)).status === "in_progress");
    const tasks = [
      { title: "Rollback task", description: "D", agentProfileId: worker.id },
      {
        title: "Rollback added",
        description: "D",
        agentProfileId: worker.id,
        needs: ["Rollback task"],
      },
    ];
    const diff = await flow.previewPlan(plan.main.id, tasks);
    const beforeTasks = await unit.tasks.list({});
    const repo = (unit.tasks as any).tasks();
    const spy = vi
      .spyOn(repo, "create")
      .mockRejectedValueOnce(new Error("disk full"));
    try {
      const error = await rejection(
        flow.applyPlan(plan.main.id, { tasks, token: diff.token }, { by: "person" })
      );
      expect(error.message).toContain("disk full");
    } finally {
      spy.mockRestore();
    }
    expect(await unit.tasks.list({})).toEqual(beforeTasks);
    const dependencies = await (unit.tasks as any)
      .dependencies()
      .select()
      .execute();
    expect(dependencies).toEqual([]);
  });

  it("the cost of a branch is the sum below", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Cost main", description: "D" },
        tasks: [
          { key: "a", title: "Cost one", description: "D", agent: "worker-one" },
          { key: "b", title: "Cost two", description: "D", agent: "worker-two" },
        ],
      }
    );
    const all = await unit.tasks.list({});
    const row = (id: string, totalCost: number): CostRow =>
      ({
        id,
        createdAt: Date.now(),
        taskId: id,
        provider: "mock",
        model: "mock-model",
        inputTokens: 1,
        outputTokens: 1,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        totalCost,
        currency: "USD",
        priceKnown: true,
      }) as unknown as CostRow;
    const first = plan.tasks[0].id;
    const second = plan.tasks[1].id;
    const rows = [
      row(plan.main.id, 1.5),
      row(first, 2.25),
      row(second, 0.25),
    ];
    const tree = sumCost(rowsOfTree(plan.main.id, rows, all));
    expect(tree.cost).toBe(4);
    expect(tree.calls).toBe(3);
    expect(sumCost(rowsOfTree(first, rows, all)).cost).toBe(2.25);
  });

  it("a renamed subtask can be the need of a new one", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Rename main", description: "D" },
        tasks: [
          { key: "gate", title: "Gate", description: "D", agent: "worker-one" },
          {
            key: "alpha",
            title: "Alpha",
            description: "D",
            agent: "worker-two",
            needs: ["gate"],
          },
        ],
      }
    );
    await waitUntil(
      async () => (await unit.tasks.get(plan.tasks[0].id)).status === "in_progress"
    );
    const alpha = await unit.tasks.get(plan.tasks[1].id);
    expect(alpha.status).toBe("todo");
    const tasks = [
      { title: "Gate", description: "D", agentProfileId: worker.id },
      {
        id: alpha.id,
        title: "Alpha new",
        description: "D",
        agentProfileId: workerTwo.id,
        needs: ["Gate"],
      },
      {
        title: "Beta",
        description: "D",
        agentProfileId: workerTwo.id,
        needs: ["Alpha new"],
      },
    ];
    const diff = await flow.previewPlan(plan.main.id, tasks);
    expect(diff.change.map((entry) => entry.title)).toEqual(["Alpha new"]);
    expect(diff.add.map((item) => item.needs)).toEqual([["Alpha new"]]);
    await flow.applyPlan(plan.main.id, { tasks, token: diff.token }, { by: "person" });
    const renamed = await unit.tasks.get(alpha.id);
    expect(renamed.title).toBe("Alpha new");
    const added = (await unit.tasks.list({})).find((task) => task.title === "Beta");
    expect(added).toBeTruthy();
    const needs = await unit.tasks.dependenciesOf(added!.id);
    expect(needs.map((task) => task.id)).toEqual([alpha.id]);
  });

  it("a task added by replan belongs to the project of its workspace", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Replan project main", description: "D" },
        tasks: [
          { key: "a", title: "Replan project task", description: "D", agent: "worker-one" },
        ],
      }
    );
    const project = await unit.projects.create({
      name: "Replan project",
      key: "RPL",
      workspaceId,
    });
    expect((await unit.tasks.get(plan.main.id)).projectId).toBeFalsy();
    await waitUntil(
      async () => (await unit.tasks.get(plan.tasks[0].id)).status === "in_progress"
    );
    const tasks = [
      { title: "Replan project task", description: "D", agentProfileId: worker.id },
      { title: "Replan project added", description: "D", agentProfileId: workerTwo.id },
    ];
    const diff = await flow.previewPlan(plan.main.id, tasks);
    await flow.applyPlan(plan.main.id, { tasks, token: diff.token }, { by: "person" });
    const added = (await unit.tasks.list({})).find(
      (task) => task.title === "Replan project added"
    );
    expect(added?.projectId).toBe(project.id);
  });

  it("a proposal of the lead changes nothing, waits for the person and is not told back to the agent", async () => {
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Proposal main", description: "D" },
        tasks: [
          { key: "a", title: "Proposal task", description: "D", agent: "worker-one" },
        ],
      }
    );
    const before = (await unit.tasks.list({})).length;
    const tool = new TaskPlanTool({ flow: () => flow, tasks: () => unit.tasks, sessions });
    const answer = await tool.execute(
      {
        replace: true,
        tasks: [
          { key: "x", title: "Proposed first", description: "D", agent: "worker-one" },
          {
            key: "y",
            title: "Proposed second",
            description: "D",
            agent: "worker-two",
            needs: ["x"],
          },
        ],
      },
      { sessionId: session.sessionId, workspaceRoot: workspaceId, workingDirectory: workspaceId }
    );
    expect(answer.isError).toBeUndefined();
    const parsed = JSON.parse(String(answer.content));
    expect(parsed.note).toBe("The person decides. End your turn.");
    expect(typeof parsed.proposed).toBe("string");
    expect((await unit.tasks.list({})).length).toBe(before);
    const main = await unit.tasks.get(plan.main.id);
    expect(main.status).toBe("in_progress");
    expect(main.waiting).toEqual({
      on: "person",
      who: "person",
      why: "A new plan waits for you: open the view Graph and use Plan again",
    });
    expect(main.waiting?.messageId).toBeUndefined();
    const thread = await unit.tasks.wholeThread(plan.main.id);
    const proposal = thread.find((row) => row.id === parsed.proposed);
    expect(proposal?.kind).toBe("status");
    expect(typeof proposal?.facts?.plan).toBe("string");
    expect(String(proposal?.facts?.plan)).toContain("Proposed second");
    expect(thread.some((row) => row.kind === "message")).toBe(false);
  });

  it("a main task with an open proposal is not finished, and goes on after it is applied", async () => {
    hierarchies.configureTeamDefaults({ reviewRounds: 2, tasksAtOnce: 2 });
    const session = await leadSession();
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Open proposal main", description: "D" },
        tasks: [
          { key: "a", title: "Open proposal task", description: "D", agent: "worker-one" },
        ],
      }
    );
    const proposed = await flow.proposeReplan(
      { sessionId: session.sessionId },
      {
        tasks: [
          {
            title: "Proposed renewed",
            description: "D",
            agentProfileId: worker.id,
            estimateMinutes: 20,
          },
        ],
      }
    );
    expect(proposed.proposed).toBeTruthy();
    const main = await unit.tasks.get(plan.main.id);
    await (flow as any).finished(main, "All done.\nSTATUS: DONE");
    const waiting = await unit.tasks.get(plan.main.id);
    expect(waiting.status).toBe("in_progress");
    expect(waiting.waiting?.why).toBe(
      "A new plan waits for you: open the view Graph and use Plan again"
    );
    await waitUntil(async () => (await unit.tasks.get(plan.tasks[0].id)).status === "in_progress");
    const tasks = [
      { title: "Proposed renewed", description: "D", agentProfileId: worker.id, estimateMinutes: 20 },
    ];
    const diff = await flow.previewPlan(plan.main.id, tasks);
    expect(diff.add).toHaveLength(1);
    const stored = await flow.applyPlan(
      plan.main.id,
      { tasks, token: diff.token },
      { by: "person" }
    );
    expect(stored).toHaveLength(2);
    const renewed = stored.find((task) => task.title === "Proposed renewed");
    expect(renewed?.estimateMinutes).toBe(20);
    const after = await unit.tasks.get(plan.main.id);
    expect(after.waiting).toBeUndefined();
    expect(after.status).toBe("in_progress");
    const thread = await unit.tasks.wholeThread(plan.main.id);
    expect(
      thread.some((row) => row.kind === "status" && row.facts?.step === "plan")
    ).toBe(true);
    await waitUntil(() => runs.startsFor(renewed!.id).length >= 1);
  });

  it("a need outside the filter is still named", async () => {
    const need = await unit.tasks.create({
      title: "Outer need",
      status: "todo",
      workspaceId,
      agentProfileId: worker.id,
    });
    const task = await unit.tasks.create({
      title: "Filtered task",
      status: "todo",
      workspaceId,
      agentProfileId: worker.id,
    });
    await unit.tasks.setDependencies(task.id, [need.id]);
    const graph = await unit.tasks.graph({ rootId: task.id });
    expect(graph.nodes.map((node) => node.id)).toEqual([task.id]);
    expect(graph.nodes[0].openNeeds).toEqual(["Outer need"]);
    expect(graph.nodes[0].ready).toBe(false);
    const whole = await unit.tasks.graph({ workspaceId });
    const outer = whole.nodes.find((node) => node.id === task.id);
    expect(outer?.openNeeds).toEqual(["Outer need"]);
  });
});
