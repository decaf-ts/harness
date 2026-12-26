import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { registerSubagentArchiveAdmission } from "../../../../src/backend/core/subagent/archiveAdmission";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
} from "../../../../src/backend/core/workspace";
import type { WorkspaceActivityScope } from "../../../../src/backend/core/workspace/types";
import {
  AbortAwareLlm,
  bootSubagentGraph,
  teardownSubagentGraph,
  waitUntil,
  type SubagentTestGraph,
} from "./support";

describe("running subagents in session archive admission", () => {
  let graph: SubagentTestGraph;
  let llm: AbortAwareLlm;

  beforeEach(async () => {
    llm = new AbortAwareLlm();
    graph = await bootSubagentGraph({ llm, maxDepth: 2 });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("reports a running child with its own label and cancels it on stop", async () => {
    const parent = await graph.sessions.createSession({
      title: "archive parent",
      model: "mock-model",
    });
    const childSessionId = `subagent-archive-${randomUUID()}`;
    const run = graph.subagents.start({
      parentSessionId: parent.sessionId,
      prompt: "review this",
      label: "Review helper",
      childSessionId,
    });
    await waitUntil(() => graph.subagents.isActive(childSessionId));
    await llm.started;
    const dispose = registerSubagentArchiveAdmission(graph.bus, graph.subagents);
    try {
      expect(graph.subagents.activeDescendants(parent.sessionId)).toEqual([
        { id: childSessionId, label: "Review helper" },
      ]);
      const activity = await graph.bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([
        {
          kind: "subagent",
          items: [{ id: childSessionId, label: "Review helper" }],
        },
      ]);
      await graph.bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      const result = await run;
      expect(result.cancelled).toBe(true);
      expect(result.label).toBe("Review helper");
      expect(graph.subagents.isActive(childSessionId)).toBe(false);
      const history = await graph.sessions.history(childSessionId);
      expect(
        history.some(
          (event) =>
            event.type === "subagent/cancelled" &&
            event.payload.reason === "session archived"
        )
      ).toBe(true);
    } finally {
      dispose();
    }
  });

  it("does not name a core subagent that ended during the same activity pass", async () => {
    const parent = await graph.sessions.createSession({
      title: "archive parent with ending core child",
      model: "mock-model",
    });
    const childSessionId = `subagent-ending-${randomUUID()}`;
    const run = graph.subagents.start({
      parentSessionId: parent.sessionId,
      prompt: "review this",
      label: "Ending helper",
      childSessionId,
    });
    await waitUntil(() => graph.subagents.isActive(childSessionId));
    await llm.started;
    const dispose = registerSubagentArchiveAdmission(graph.bus, graph.subagents);
    const scope: WorkspaceActivityScope = { cache: new Map() };
    try {
      const first = await graph.bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
        scope,
      });
      expect(first.activity).toEqual([
        {
          kind: "subagent",
          items: [{ id: childSessionId, label: "Ending helper" }],
        },
      ]);
      await graph.subagents.cancel(childSessionId, "finished");
      const result = await run;
      expect(result.cancelled).toBe(true);
      await waitUntil(() => !graph.subagents.isActive(childSessionId));
      const second = await graph.bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
        scope,
      });
      expect(second.activity).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("reports a running grandchild with its own label and stops both descendants", async () => {
    const parent = await graph.sessions.createSession({
      title: "archive grandparent",
      model: "mock-model",
    });
    const childSessionId = `subagent-archive-child-${randomUUID()}`;
    const grandchildSessionId = `subagent-archive-grandchild-${randomUUID()}`;
    const childRun = graph.subagents.start({
      parentSessionId: parent.sessionId,
      prompt: "review this",
      label: "Review helper",
      childSessionId,
    });
    await waitUntil(() => graph.subagents.isActive(childSessionId));
    await llm.started;
    const grandchildRun = graph.subagents.start({
      parentSessionId: childSessionId,
      prompt: "review the nested part",
      label: "Nested helper",
      childSessionId: grandchildSessionId,
    });
    await waitUntil(() => graph.subagents.isActive(grandchildSessionId));
    await waitUntil(() => graph.sessions.isTurnRunning(grandchildSessionId));
    const dispose = registerSubagentArchiveAdmission(graph.bus, graph.subagents);
    try {
      expect(graph.subagents.activeDescendants(parent.sessionId)).toEqual([
        { id: childSessionId, label: "Review helper" },
        { id: grandchildSessionId, label: "Nested helper" },
      ]);
      const activity = await graph.bus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, {
        sessionId: parent.sessionId,
        activity: [],
      });
      expect(activity.activity).toEqual([
        {
          kind: "subagent",
          items: [
            { id: childSessionId, label: "Review helper" },
            { id: grandchildSessionId, label: "Nested helper" },
          ],
        },
      ]);
      await graph.bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, {
        sessionId: parent.sessionId,
      });
      const [childResult, grandchildResult] = await Promise.all([
        childRun,
        grandchildRun,
      ]);
      expect(childResult.cancelled).toBe(true);
      expect(grandchildResult.cancelled).toBe(true);
      expect(childResult.label).toBe("Review helper");
      expect(grandchildResult.label).toBe("Nested helper");
      expect(graph.subagents.isActive(childSessionId)).toBe(false);
      expect(graph.subagents.isActive(grandchildSessionId)).toBe(false);
      for (const id of [childSessionId, grandchildSessionId]) {
        const history = await graph.sessions.history(id);
        expect(
          history.some(
            (event) =>
              event.type === "subagent/cancelled" &&
              event.payload.reason === "session archived"
          )
        ).toBe(true);
      }
    } finally {
      dispose();
    }
  });

  it("keeps cancelling siblings when one cancel fails and logs the failing child", async () => {
    const bus = new EventBus();
    bus.clear();
    const fake = {
      activeDescendants: vi.fn(() => [
        { id: "child-1", label: "First" },
        { id: "child-2", label: "Second" },
      ]),
      cancel: vi.fn(async (id: string) => {
        if (id === "child-1") throw new Error("cancel refused");
        return true;
      }),
    };
    const dispose = registerSubagentArchiveAdmission(bus, fake);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await bus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, { sessionId: "parent" });
      expect(fake.cancel).toHaveBeenCalledWith("child-1", "session archived");
      expect(fake.cancel).toHaveBeenCalledWith("child-2", "session archived");
      expect(
        warn.mock.calls.some((args) => args.map(String).join(" ").includes('cancelling "child-1"'))
      ).toBe(true);
    } finally {
      warn.mockRestore();
      dispose();
      bus.clear();
    }
  });
});
