import "reflect-metadata";
import {
  SUBAGENT_FORK_TOOL_NAME,
  SUBAGENT_INTERRUPT_TOOL_NAME,
  SUBAGENT_LIST_TOOL_NAME,
  SUBAGENT_MESSAGE_TOOL_NAME,
  SUBAGENT_SPAWN_TOOL_NAME,
  SubagentForkTool,
  SubagentSpawnTool,
  SubagentToolError,
  registerSubagentTools,
} from "../../../../src/backend/core/tools/builtin/subagent.tools";
import { SubagentError } from "../../../../src/backend/core/subagent/errors";
import {
  FakeSubagentLlm,
  bootSubagentGraph,
  captureRejection,
  teardownSubagentGraph,
  type SubagentTestGraph,
} from "../subagent/support";
import { toolContext } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("Subagent delegation tools (RAM session log)", () => {
  let graph: SubagentTestGraph;

  beforeEach(async () => {
    graph = await bootSubagentGraph({ llm: new FakeSubagentLlm() });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  async function createParent(title = "parent") {
    return graph.sessions.createSession({ title, model: "mock-model" });
  }

  it("spawns an isolated child from a root parent and records the link", async () => {
    const parent = await createParent();
    const tool = new SubagentSpawnTool(graph.subagents);

    const output = await tool.execute(
      { prompt: "child task", label: "kid" },
      toolContext(parent.sessionId)
    );

    const meta = output.meta as Record<string, any>;
    expect(meta.provider).toBe("spawn");
    expect(meta.depth).toBe(1);
    expect(meta.parentSessionId).toBe(parent.sessionId);
    expect(typeof meta.childSessionId).toBe("string");
    expect(meta.label).toBe("kid");

    const child = await graph.sessions.getSession(meta.childSessionId);
    expect(child.sessionId).toBe(meta.childSessionId);

    const parentHistory = await graph.sessions.history(parent.sessionId);
    const childLink = parentHistory.find(
      (event) => event.type === "subagent/child"
    );
    expect(childLink?.payload.childSessionId).toBe(meta.childSessionId);
    expect(childLink?.payload.parentSessionId).toBe(parent.sessionId);

    const childHistory = await graph.sessions.history(meta.childSessionId);
    const descriptor = childHistory.find(
      (event) => event.type === "subagent/descriptor"
    );
    expect(descriptor?.payload.parentSessionId).toBe(parent.sessionId);
    expect(descriptor?.payload.context).toBe("spawn");

    expect(output.content).toContain(`child session: ${meta.childSessionId}`);
    expect(output.content).toContain("subagent reply");
  });

  it("forks a child seeded with the parent's completed-turn prefix", async () => {
    const parent = await createParent("fork parent");
    await graph.sessions.append(parent.sessionId, "turn/start", {
      turnId: "parent-turn",
    });
    await graph.sessions.append(parent.sessionId, "user/message", {
      id: "parent-user",
      role: "user",
      content: "PARENT QUESTION",
    });
    await graph.sessions.append(parent.sessionId, "assistant/message", {
      message: {
        id: "parent-assistant",
        role: "assistant",
        content: "PARENT ANSWER",
      },
      usage: { inputTokens: 1, outputTokens: 1 },
      finishReason: "stop",
      stepId: "parent-step",
    });
    await graph.sessions.append(parent.sessionId, "turn/end", {
      turnId: "parent-turn",
      status: "done",
      steps: 1,
      finishReason: "stop",
    });

    const tool = new SubagentForkTool(graph.subagents);
    const output = await tool.execute(
      { prompt: "CHILD FOLLOWUP" },
      toolContext(parent.sessionId)
    );

    const meta = output.meta as Record<string, any>;
    expect(meta.provider).toBe("fork");
    expect(meta.parentSessionId).toBe(parent.sessionId);

    const childHistory = await graph.sessions.history(meta.childSessionId);
    const descriptor = childHistory.find(
      (event) => event.type === "subagent/descriptor"
    );
    expect(descriptor?.payload.context).toBe("fork");

    const userContents = childHistory
      .filter((event) => event.type === "user/message")
      .map((event) => event.payload.content ?? event.payload.message?.content);
    expect(userContents).toContain("PARENT QUESTION");
    expect(userContents).toContain("CHILD FOLLOWUP");

    const assistantIds = childHistory
      .filter((event) => event.type === "assistant/message")
      .map((event) => event.payload.message?.id);
    expect(assistantIds).toContain("parent-assistant");
  });

  it("rejects a blank prompt with INVALID_REQUEST", async () => {
    const parent = await createParent();
    const tool = new SubagentSpawnTool(graph.subagents);

    const failure = await captureRejection(
      tool.execute({ prompt: "   " }, toolContext(parent.sessionId))
    );

    expect(failure).toBeInstanceOf(SubagentToolError);
    expect((failure as SubagentToolError).subagentToolCode).toBe(
      "INVALID_REQUEST"
    );
  });

  it("surfaces INVALID_DEPTH when a depth-1 child delegates again", async () => {
    const parent = await createParent();
    const spawn = new SubagentSpawnTool(graph.subagents);
    const first = await spawn.execute(
      { prompt: "depth one" },
      toolContext(parent.sessionId)
    );
    const childSessionId = (first.meta as Record<string, any>)
      .childSessionId as string;

    const failure = await captureRejection(
      spawn.execute({ prompt: "depth two" }, toolContext(childSessionId))
    );

    expect(failure).toBeInstanceOf(SubagentError);
    expect((failure as SubagentError).subagentCode).toBe("INVALID_DEPTH");
  });

  it("registers all five tools and runs spawn through the registry", async () => {
    const parent = await createParent();
    const dispose = registerSubagentTools(graph.tools, {
      subagents: graph.subagents,
      agents: graph.agents,
      llm: graph.llm,
    });
    try {
      for (const name of [
        SUBAGENT_SPAWN_TOOL_NAME,
        SUBAGENT_FORK_TOOL_NAME,
        SUBAGENT_MESSAGE_TOOL_NAME,
        SUBAGENT_INTERRUPT_TOOL_NAME,
        SUBAGENT_LIST_TOOL_NAME,
      ]) {
        expect(graph.tools.has(name)).toBe(true);
      }

      const results = await graph.tools.execute(parent.sessionId, [
        {
          id: "call-spawn",
          name: SUBAGENT_SPAWN_TOOL_NAME,
          args: { prompt: "registry child" },
        },
      ]);

      expect(results).toHaveLength(1);
      expect(results[0].isError).toBe(false);
      expect(results[0].meta?.provider).toBe("spawn");
      expect(results[0].content).toContain(
        `child session: ${results[0].meta?.childSessionId}`
      );
      expect(results[0].content).toContain("subagent reply");

      const history = await graph.sessions.history(parent.sessionId);
      expect(history.some((event) => event.type === "tool/result")).toBe(true);
    } finally {
      dispose();
    }
  });
});
