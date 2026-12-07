/**
 * Verification tests for SAA-2774 — SAA-2693 Phase 6.8 (UI-08), workflow controller.
 *
 * Scope (SAA-2774 exit assertion 2): the framework-free `WorkflowController`
 * driven through its structural seams (`WorkflowHistorySource`,
 * `WorkflowInteractionSource`, `WorkflowJobsSource`) and an injected clock. No
 * Angular, no DOM, no real timers — plain in-memory fakes, so load/ingest/
 * refresh/action/dispose behavior is asserted deterministically.
 */
import {
  WorkflowController,
  emptyWorkflowState,
  type WorkflowControllerOptions,
} from "../../../../src/client/app/pages/chat/workflow/workflow.controller";
import {
  type InteractionSnapshotLike,
  type JobEntry,
  type WorkflowEventLike,
} from "../../../../src/client/app/pages/chat/workflow/workflow-state";

const NOW = 100_000;

function snapshot(
  overrides: Partial<InteractionSnapshotLike> = {},
): InteractionSnapshotLike {
  return {
    id: "card-1",
    sessionId: "s1",
    kind: "approval",
    status: "pending",
    createdAt: NOW - 100,
    updatedAt: NOW - 100,
    ...overrides,
  };
}

function makeController(overrides: Partial<WorkflowControllerOptions> = {}) {
  const history = { history: jest.fn(async () => [] as WorkflowEventLike[]) };
  const interactions = {
    list: jest.fn(async () => [] as InteractionSnapshotLike[]),
    answer: jest.fn(async () => ({} as InteractionSnapshotLike)),
    cancel: jest.fn(async () => ({} as InteractionSnapshotLike)),
  };
  const jobs = { list: jest.fn(async () => [] as JobEntry[]) };
  const controller = new WorkflowController({
    history,
    interactions,
    jobs,
    now: () => NOW,
    ...overrides,
  });
  return { controller, history, interactions, jobs };
}

describe("emptyWorkflowState", () => {
  it("returns an idle, empty state for the given session", () => {
    const state = emptyWorkflowState("s1", NOW);
    expect(state).toMatchObject({ sessionId: "s1", loading: false, error: null });
    expect(state.events).toEqual([]);
    expect(state.workflow.plan.active).toBe(false);
    expect(state.workflow.interactions).toEqual([]);
  });
});

describe("load", () => {
  it("populates events, interactions and jobs, and clears loading", async () => {
    const { controller, history, interactions, jobs } = makeController();
    history.history.mockResolvedValue([
      { seq: 2, type: "plan/mode", payload: { active: true } },
      { seq: 1, type: "permission/preset", payload: { preset: "safe" }, ts: 50 },
    ]);
    interactions.list.mockResolvedValue([snapshot({ id: "card-1" })]);
    jobs.list.mockResolvedValue([{ id: "job-1", label: "Job", status: "running" }]);

    const loading: boolean[] = [];
    controller.subscribe((state) => loading.push(state.loading));
    await controller.load("s1");

    const state = controller.getState();
    expect(state.sessionId).toBe("s1");
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
    expect(state.events.map((entry) => entry.seq)).toEqual([1, 2]);
    expect(state.workflow.plan.active).toBe(true);
    expect(state.workflow.permission.preset).toBe("safe");
    expect(state.workflow.interactions.map((card) => card.id)).toEqual(["card-1"]);
    expect(state.workflow.jobs.jobs.map((job) => job.id)).toEqual(["job-1"]);
    expect(interactions.list).toHaveBeenCalledWith("s1");
    expect(jobs.list).toHaveBeenCalledWith("s1");
    expect(loading[0]).toBe(true);
    expect(loading[loading.length - 1]).toBe(false);
  });

  it("surfaces a history failure as error while clearing loading", async () => {
    const { controller, history } = makeController();
    history.history.mockRejectedValue(new Error("history down"));

    await controller.load("s1");

    const state = controller.getState();
    expect(state.loading).toBe(false);
    expect(state.error).toBe("history down");
  });

  it("tolerates interaction and job source failures without failing the load", async () => {
    const { controller, interactions, jobs } = makeController();
    interactions.list.mockRejectedValue(new Error("interactions down"));
    jobs.list.mockRejectedValue(new Error("jobs down"));

    await controller.load("s1");

    const state = controller.getState();
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
    expect(state.workflow.interactions).toEqual([]);
    expect(state.workflow.jobs.jobs).toEqual([]);
  });

  it("clears state when loading a null session", async () => {
    const { controller } = makeController();
    await controller.load("s1");
    await controller.load(null);
    const state = controller.getState();
    expect(state.sessionId).toBeNull();
    expect(state.events).toEqual([]);
    expect(state.workflow.interactions).toEqual([]);
  });
});

describe("ingest", () => {
  it("dedupes by seq, ignores malformed events, and keeps events sorted", () => {
    const { controller } = makeController();
    controller.ingest({ seq: 2, type: "turn/start" });
    controller.ingest({ seq: 1, type: "plan/mode", payload: { active: true } });
    controller.ingest({ seq: 2, type: "plan/mode", payload: { active: false } });
    controller.ingest({ seq: Number.NaN, type: "turn/start" });
    controller.ingest({ seq: 3, type: 42 as unknown as string });

    const state = controller.getState();
    expect(state.events.map((entry) => entry.seq)).toEqual([1, 2]);
    expect(state.workflow.plan.active).toBe(true);
  });
});

describe("approval round-trip", () => {
  it("posts {approved:true} once and settles the card", async () => {
    const { controller, interactions } = makeController();
    const pending = snapshot({ id: "a1", kind: "approval", status: "pending" });
    interactions.list.mockResolvedValue([pending]);
    await controller.load("s1");
    interactions.answer.mockResolvedValue({
      ...pending,
      status: "approved",
      updatedAt: pending.updatedAt + 1,
    });

    const result = await controller.answerApproval("a1", true);

    expect(result.ok).toBe(true);
    expect(interactions.answer).toHaveBeenCalledTimes(1);
    expect(interactions.answer).toHaveBeenCalledWith("a1", { approved: true }, undefined);
    expect(result.card?.status).toBe("approved");
    expect(controller.getState().workflow.interactions[0].status).toBe("approved");
    expect(controller.getState().pending["a1"]).toBeUndefined();
  });

  it("posts {approved:false} for a rejection", async () => {
    const { controller, interactions } = makeController();
    const pending = snapshot({ id: "a2", kind: "approval", status: "pending" });
    interactions.list.mockResolvedValue([pending]);
    await controller.load("s1");
    interactions.answer.mockResolvedValue({
      ...pending,
      status: "rejected",
      updatedAt: pending.updatedAt + 1,
    });

    const result = await controller.answerApproval("a2", false);

    expect(result.ok).toBe(true);
    expect(interactions.answer).toHaveBeenCalledWith("a2", { approved: false }, undefined);
    expect(result.card?.status).toBe("rejected");
  });

  it("surfaces an answer failure without settling the card", async () => {
    const { controller, interactions } = makeController();
    interactions.list.mockResolvedValue([snapshot({ id: "a3" })]);
    await controller.load("s1");
    interactions.answer.mockRejectedValue(new Error("network error"));

    const result = await controller.answerApproval("a3", true);

    expect(result.ok).toBe(false);
    expect(result.error).toBe("network error");
    expect(controller.getState().errors["a3"]).toBe("network error");
    expect(controller.getState().pending["a3"]).toBeUndefined();
  });
});

describe("card expiry", () => {
  it("rejects an expired card without calling the source", async () => {
    const { controller, interactions } = makeController();
    interactions.list.mockResolvedValue([
      snapshot({ id: "e1", kind: "approval", status: "pending", expiresAt: NOW - 1 }),
    ]);
    await controller.load("s1");

    const result = await controller.answerApproval("e1", true);

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/expired/i);
    expect(interactions.answer).not.toHaveBeenCalled();
    expect(controller.getState().workflow.interactions[0].expired).toBe(true);
  });

  it("rejects a settled card and reports it is no longer pending", async () => {
    const { controller, interactions } = makeController();
    interactions.list.mockResolvedValue([
      snapshot({ id: "e2", kind: "approval", status: "approved" }),
    ]);
    await controller.load("s1");

    const result = await controller.answerApproval("e2", true);

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/no longer pending/i);
    expect(interactions.answer).not.toHaveBeenCalled();
  });
});

describe("question round-trip", () => {
  it("posts {answers:[{id,selected}]}", async () => {
    const { controller, interactions } = makeController();
    const pending = snapshot({
      id: "q1",
      kind: "question",
      status: "pending",
      payload: { questions: [{ id: "q1", question: "Pick", options: [{ label: "A" }] }] },
    });
    interactions.list.mockResolvedValue([pending]);
    await controller.load("s1");
    interactions.answer.mockResolvedValue({
      ...pending,
      status: "answered",
      updatedAt: pending.updatedAt + 1,
    });

    const result = await controller.answerQuestion("q1", [{ id: "q1", selected: ["A"] }]);

    expect(result.ok).toBe(true);
    expect(interactions.answer).toHaveBeenCalledWith(
      "q1",
      { answers: [{ id: "q1", selected: ["A"] }] },
      undefined,
    );
    expect(result.card?.status).toBe("answered");
  });
});

describe("plan review round-trip", () => {
  function planReviewCard() {
    return snapshot({
      id: "p1",
      kind: "question",
      status: "pending",
      payload: { questions: [{ id: "plan-review", question: "Approve this plan?" }] },
    });
  }

  it("sends selected ['Approve'] when approving", async () => {
    const { controller, interactions } = makeController();
    const pending = planReviewCard();
    interactions.list.mockResolvedValue([pending]);
    await controller.load("s1");
    interactions.answer.mockResolvedValue({
      ...pending,
      status: "answered",
      updatedAt: pending.updatedAt + 1,
    });

    const result = await controller.answerPlanReview("p1", true);

    expect(result.ok).toBe(true);
    expect(interactions.answer).toHaveBeenCalledWith(
      "p1",
      { answers: [{ id: "plan-review", selected: ["Approve"] }] },
      undefined,
    );
  });

  it("sends selected ['Keep planning'] plus feedback as custom when keeping planning", async () => {
    const { controller, interactions } = makeController();
    const pending = planReviewCard();
    interactions.list.mockResolvedValue([pending]);
    await controller.load("s1");
    interactions.answer.mockResolvedValue({
      ...pending,
      status: "answered",
      updatedAt: pending.updatedAt + 1,
    });

    const result = await controller.answerPlanReview("p1", false, "needs work");

    expect(result.ok).toBe(true);
    expect(interactions.answer).toHaveBeenCalledWith(
      "p1",
      {
        answers: [
          { id: "plan-review", selected: ["Keep planning"], custom: "needs work" },
        ],
      },
      "needs work",
    );
  });
});

describe("cancelInteraction", () => {
  it("sends a cancel and settles the card", async () => {
    const { controller, interactions } = makeController();
    const pending = snapshot({ id: "c1", kind: "question" });
    interactions.list.mockResolvedValue([pending]);
    await controller.load("s1");
    interactions.cancel.mockResolvedValue({
      ...pending,
      status: "cancelled",
      updatedAt: pending.updatedAt + 1,
    });

    const result = await controller.cancelInteraction("c1", "user cancelled");

    expect(result.ok).toBe(true);
    expect(interactions.cancel).toHaveBeenCalledWith("c1", "user cancelled");
    expect(result.card?.status).toBe("cancelled");
  });
});

describe("refresh", () => {
  it("re-reads external interaction and job sources", async () => {
    const { controller, interactions, jobs } = makeController();
    interactions.list.mockResolvedValue([snapshot({ id: "old" })]);
    jobs.list.mockResolvedValue([{ id: "job-old", label: "Old", status: "done" }]);
    await controller.load("s1");
    expect(interactions.list).toHaveBeenCalledTimes(1);

    interactions.list.mockResolvedValue([snapshot({ id: "next" })]);
    jobs.list.mockResolvedValue([
      { id: "job-next", label: "Next", status: "running", startedAt: NOW },
    ]);
    await controller.refresh();

    expect(interactions.list).toHaveBeenCalledTimes(2);
    expect(jobs.list).toHaveBeenCalledTimes(2);
    const state = controller.getState();
    expect(state.workflow.interactions.map((card) => card.id)).toEqual(["next"]);
    expect(state.workflow.jobs.jobs.map((job) => job.id)).toEqual(["job-next"]);
  });

  it("does nothing when no session is loaded", async () => {
    const { controller, interactions } = makeController();
    await controller.refresh();
    expect(interactions.list).not.toHaveBeenCalled();
  });
});

describe("dispose", () => {
  it("stops further emission and ignores subsequent work", async () => {
    const { controller } = makeController();
    const listener = jest.fn();
    const unsubscribe = controller.subscribe(listener);
    controller.ingest({ seq: 1, type: "turn/start" });
    expect(listener).toHaveBeenCalled();

    const count = listener.mock.calls.length;
    controller.dispose();
    controller.ingest({ seq: 2, type: "turn/start" });
    await controller.load("s1");

    expect(listener.mock.calls.length).toBe(count);
    expect(controller.getState().events.map((entry) => entry.seq)).toEqual([1]);
    unsubscribe();
  });

  it("removes a listener when its unsubscribe is invoked", () => {
    const { controller } = makeController();
    const listener = jest.fn();
    const unsubscribe = controller.subscribe(listener);
    controller.ingest({ seq: 1, type: "turn/start" });
    const count = listener.mock.calls.length;
    unsubscribe();
    controller.ingest({ seq: 2, type: "turn/start" });
    expect(listener.mock.calls.length).toBe(count);
  });
});

describe("stale load generation", () => {
  it("ignores a slower earlier load so the newest session wins", async () => {
    const resolvers: Record<string, (events: WorkflowEventLike[]) => void> = {};
    const history = {
      history: jest.fn(
        (sessionId: string) =>
          new Promise<WorkflowEventLike[]>((resolve) => {
            resolvers[sessionId] = resolve;
          }),
      ),
    };
    const controller = new WorkflowController({ history, now: () => NOW });

    const first = controller.load("A");
    const second = controller.load("B");

    resolvers["B"]([{ seq: 1, type: "plan/mode", payload: { active: true } }]);
    await second;
    resolvers["A"]([{ seq: 5, type: "plan/mode", payload: { active: false } }]);
    await first;

    const state = controller.getState();
    expect(state.sessionId).toBe("B");
    expect(state.events.map((entry) => entry.seq)).toEqual([1]);
    expect(state.workflow.plan.active).toBe(true);
  });
});
