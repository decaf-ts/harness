import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { registerSubagentArchiveAdmission } from "../../../../src/backend/core/subagent/archiveAdmission";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
} from "../../../../src/backend/core/workspace";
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
    graph = await bootSubagentGraph({ llm, maxDepth: 1 });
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
