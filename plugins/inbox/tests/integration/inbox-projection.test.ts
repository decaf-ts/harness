/**
 * @module harness-inbox/tests/integration/inbox-projection.test
 * @summary Integration coverage for the inbox event projection on a real RAM
 * adapter with a fake event bus: interaction items, resolution auto-read,
 * reversible read state, badge counts, workflow and team-task mapping.
 */

import { afterAll, beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { InboxProjectionService } from "../../src/services/InboxProjectionService.js";
import "../../src/services/InboxProjectionService.js";

class FakeBus {
  private readonly handlers = new Map<
    string,
    Array<(payload: unknown) => unknown>
  >();

  register(
    event: string,
    _mode: string,
    handler: (payload: unknown) => unknown
  ): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const current = this.handlers.get(event) ?? [];
      const index = current.indexOf(handler);
      if (index >= 0) current.splice(index, 1);
    };
  }

  async dispatch(event: string, payload: unknown): Promise<void> {
    for (const handler of [...(this.handlers.get(event) ?? [])]) {
      await handler(payload);
    }
  }

  count(event: string): number {
    return (this.handlers.get(event) ?? []).length;
  }
}

const ALIAS = `inbox-projection-${randomUUID()}`;
const SESSION_CHANNEL = "session/event";
const WORKFLOW_CHANNEL = "workflow/run";
const TEAM_CHANNEL = "team/task/change";

let adapter: RamAdapter;
let bus: FakeBus;
let inbox: InboxProjectionService;

function approvalEvent(id: string, extra: Record<string, any> = {}) {
  return {
    type: "interaction/approval",
    sessionId: "session-1",
    ts: 1_000,
    payload: {
      interaction: {
        id,
        kind: "approval",
        reason: "needs sign-off",
        payload: { summary: "Ship it?" },
      },
    },
    ...extra,
  };
}

function questionEvent(id: string, question: string) {
  return {
    type: "interaction/question",
    sessionId: "session-1",
    ts: 1_100,
    payload: {
      interaction: {
        id,
        kind: "question",
        payload: { questions: [{ question }] },
      },
    },
  };
}

function resolutionEvent(
  type: "interaction/decision" | "interaction/answer" | "interaction/cancelled",
  id: string
) {
  return {
    type,
    sessionId: "session-1",
    ts: 1_200,
    payload: { interaction: { id } },
  };
}

beforeAll(async () => {
  adapter = new RamAdapter({ user: "harness" }, ALIAS);
  await adapter.initialize();
  Adapter.setCurrent(ALIAS);
  bus = new FakeBus();
  inbox = Service.get<InboxProjectionService>("harness-inbox-projection");
  inbox.attach({ bus });
});

afterAll(() => {
  inbox.detach();
  Adapter.unregister(ALIAS);
});

beforeEach(() => {
  adapter.client.clear();
});

describe("inbox projection: interaction events", () => {
  it("creates one unread warning item for an approval", async () => {
    await bus.dispatch(SESSION_CHANNEL, approvalEvent("int-approval"));

    const items = await inbox.list();

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "interaction/approval",
      title: "Approval requested",
      body: "Ship it?",
      severity: "warning",
      status: "unread",
      category: "interaction",
      sessionId: "session-1",
      refId: "int-approval",
      occurredAt: 1_000,
    });
  });

  it("creates a question item carrying the first question text", async () => {
    await bus.dispatch(
      SESSION_CHANNEL,
      questionEvent("int-question", "Which environment?")
    );

    const [item] = await inbox.list();

    expect(item).toMatchObject({
      kind: "interaction/question",
      title: "Question pending",
      body: "Which environment?",
      severity: "warning",
      category: "interaction",
      refId: "int-question",
    });
  });

  it("ignores an interaction event without an id payload", async () => {
    await bus.dispatch(SESSION_CHANNEL, {
      type: "interaction/approval",
      sessionId: "session-1",
      payload: {},
    });

    expect(await inbox.list()).toHaveLength(0);
  });
});

describe("inbox projection: read state", () => {
  it("marks an item read then unread reversibly", async () => {
    await bus.dispatch(SESSION_CHANNEL, approvalEvent("int-read"));
    const [item] = await inbox.list();

    const read = await inbox.markRead(item.id);
    expect(read.status).toBe("read");
    expect(typeof read.readAt).toBe("number");

    const unread = await inbox.markUnread(item.id);
    expect(unread.status).toBe("unread");
    expect(unread.readAt).toBeUndefined();
    expect("readAt" in unread).toBe(false);

    const [reread] = await inbox.list();
    expect(reread.status).toBe("unread");
    expect(reread.readAt).toBeUndefined();
    expect("readAt" in reread).toBe(false);

    const fetched = await inbox.get(item.id);
    expect(fetched.status).toBe("unread");
    expect(fetched.readAt).toBeUndefined();
    expect("readAt" in fetched).toBe(false);

    expect((await inbox.unreadCount()).unread).toBe(1);
  });

  it("marks all unread items read and reports the count", async () => {
    await bus.dispatch(SESSION_CHANNEL, approvalEvent("int-a"));
    await bus.dispatch(SESSION_CHANNEL, approvalEvent("int-b"));
    await bus.dispatch(
      SESSION_CHANNEL,
      questionEvent("int-c", "Pick one")
    );

    expect((await inbox.unreadCount()).unread).toBe(3);

    const result = await inbox.markAllRead();
    expect(result.updated).toBe(3);
    expect((await inbox.unreadCount()).unread).toBe(0);

    const again = await inbox.markAllRead();
    expect(again.updated).toBe(0);
  });

  it("reports unread totals grouped by category", async () => {
    await bus.dispatch(SESSION_CHANNEL, approvalEvent("int-a"));
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-1",
      workflowId: "wf-1",
    });
    await bus.dispatch(TEAM_CHANNEL, {
      task: { id: "task-1", status: "pending", subject: "Review" },
    });

    const badge = await inbox.unreadCount();

    expect(badge.unread).toBe(3);
    expect(badge.byCategory).toEqual({
      interaction: 1,
      workflow: 1,
      task: 1,
    });
  });

  it.each([
    "interaction/decision",
    "interaction/answer",
    "interaction/cancelled",
  ] as const)("auto-marks related items read on %s", async (type) => {
    await bus.dispatch(SESSION_CHANNEL, approvalEvent("int-resolve"));
    expect((await inbox.list())[0].status).toBe("unread");

    await bus.dispatch(SESSION_CHANNEL, resolutionEvent(type, "int-resolve"));

    const [item] = await inbox.list();
    expect(item.status).toBe("read");
    expect(typeof item.readAt).toBe("number");
  });
});

describe("inbox projection: workflow and team-task events", () => {
  it("creates an error item for a failed workflow run", async () => {
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-fail",
      workflowId: "wf-1",
      error: "boom",
    });

    const [item] = await inbox.list();

    expect(item).toMatchObject({
      kind: "workflow/failed",
      title: "Workflow run failed",
      body: "Error (4 chars)",
      severity: "error",
      category: "workflow",
      refId: "run-fail",
    });
  });

  it("never exposes a raw secret-shaped workflow error in the body", async () => {
    const secret = "sk-live-SECRET-abcdef123456";
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-secret",
      workflowId: "wf-secret",
      error: new Error(`provider rejected token ${secret}`),
    });
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-secret-object",
      workflowId: "wf-secret",
      error: {
        name: "ProviderError",
        code: "E_AUTH",
        message: `bad key ${secret}`,
      },
    });

    const items = await inbox.list();
    const errorItem = items.find((item) => item.refId === "run-secret");
    const objectItem = items.find(
      (item) => item.refId === "run-secret-object"
    );

    expect(errorItem?.body).toMatch(/^Error \(\d+ chars\)$/);
    expect(objectItem?.body).toMatch(/^ProviderError\/E_AUTH \(\d+ chars\)$/);
    expect(JSON.stringify(items)).not.toContain(secret);

    for (const id of [errorItem?.id, objectItem?.id]) {
      const read = await inbox.get(id as string);
      expect(JSON.stringify(read)).not.toContain(secret);
    }
  });

  it("creates a success item for a completed workflow run", async () => {
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-end",
      status: "completed",
      runId: "run-ok",
      workflowId: "wf-1",
    });

    const [item] = await inbox.list();

    expect(item.severity).toBe("success");
    expect(item.category).toBe("workflow");
    expect(item.refId).toBe("run-ok");
  });

  it("creates a warning item for a late workflow gate", async () => {
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/gate-late",
      runId: "run-late",
      workflowId: "wf-1",
      nodeId: "gate",
      label: "Release",
      since: 123,
    });

    const [item] = await inbox.list();

    expect(item).toMatchObject({
      kind: "workflow/gate-late",
      title: "Workflow gate waiting",
      body: "Release",
      severity: "warning",
      category: "workflow",
      refId: "run-late",
    });
  });

  it("marks a late gate warning read when the run ends", async () => {
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/gate-late",
      runId: "run-late-end",
      workflowId: "wf-1",
      nodeId: "gate",
      label: "Release",
      since: 123,
    });
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-end",
      status: "completed",
      runId: "run-late-end",
      workflowId: "wf-1",
    });

    const items = await inbox.list();
    const warning = items.find((item) => item.kind === "workflow/gate-late");
    const ended = items.find((item) => item.kind === "workflow/completed");

    expect(warning?.status).toBe("read");
    expect(ended?.status).toBe("unread");
  });

  it("ignores non-terminal workflow frames", async () => {
    await bus.dispatch(WORKFLOW_CHANNEL, {
      type: "workflow/run-start",
      runId: "run-start",
    });

    expect(await inbox.list()).toHaveLength(0);
  });

  it("maps pending and completed team tasks", async () => {
    await bus.dispatch(TEAM_CHANNEL, {
      task: { id: "task-open", status: "pending", subject: "Review PR" },
    });
    await bus.dispatch(TEAM_CHANNEL, {
      task: { id: "task-done", status: "completed", subject: "Ship release" },
    });

    const items = await inbox.list();
    const pending = items.find((item) => item.refId === "task-open");
    const completed = items.find((item) => item.refId === "task-done");

    expect(pending).toMatchObject({
      kind: "team/task/pending",
      severity: "info",
      category: "task",
    });
    expect(pending?.title).toContain("Review PR");
    expect(completed).toMatchObject({
      kind: "team/task/completed",
      severity: "success",
      category: "task",
    });
    expect(completed?.title).toContain("Ship release");
  });

  it("ignores team-task changes outside pending/completed", async () => {
    await bus.dispatch(TEAM_CHANNEL, {
      task: { id: "task-wip", status: "in-progress", subject: "Working" },
    });

    expect(await inbox.list()).toHaveLength(0);
  });
});

describe("inbox projection: session attention events", () => {
  it("records a cancelled turn and a max-token turn as session items", async () => {
    await bus.dispatch(SESSION_CHANNEL, {
      type: "turn/end",
      sessionId: "session-1",
      ts: 2_000,
      payload: { status: "cancelled" },
    });
    await bus.dispatch(SESSION_CHANNEL, {
      type: "turn/end",
      sessionId: "session-1",
      ts: 2_100,
      payload: { finishReason: "max-tokens" },
    });

    const items = await inbox.list();
    const cancelled = items.find((item) => item.kind === "turn/cancelled");
    const maxTokens = items.find((item) => item.kind === "turn/max-tokens");

    expect(cancelled?.severity).toBe("info");
    expect(cancelled?.category).toBe("session");
    expect(maxTokens?.severity).toBe("warning");
    expect(maxTokens?.category).toBe("session");
  });

  it("warns about a turn cut by the step limit", async () => {
    await bus.dispatch(SESSION_CHANNEL, {
      type: "turn/end",
      sessionId: "session-1",
      ts: 2_200,
      payload: { finishReason: "max-steps" },
    });

    const items = await inbox.list();
    const maxSteps = items.find((item) => item.kind === "turn/max-tokens");

    expect(maxSteps).toMatchObject({
      kind: "turn/max-tokens",
      severity: "warning",
      category: "session",
      sessionId: "session-1",
    });
  });

  it("ignores unrelated session events", async () => {
    await bus.dispatch(SESSION_CHANNEL, {
      type: "turn/end",
      sessionId: "session-1",
      payload: { status: "completed", finishReason: "stop" },
    });

    expect(await inbox.list()).toHaveLength(0);
  });
});

describe("inbox projection: lifecycle", () => {
  it("detaches every subscription", () => {
    expect(bus.count(SESSION_CHANNEL)).toBe(1);
    expect(bus.count(WORKFLOW_CHANNEL)).toBe(1);
    expect(bus.count(TEAM_CHANNEL)).toBe(1);

    inbox.detach();

    expect(bus.count(SESSION_CHANNEL)).toBe(0);
    expect(bus.count(WORKFLOW_CHANNEL)).toBe(0);
    expect(bus.count(TEAM_CHANNEL)).toBe(0);
  });
});
