import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { SubagentError } from "../../../../src/backend/core/subagent/errors";
import { removeDir, tempDir } from "../tools/support";
import {
  AbortAwareLlm,
  FakeSubagentLlm,
  bootSubagentGraph,
  captureRejection,
  teardownSubagentGraph,
  waitUntil,
  type SubagentTestGraph,
} from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function userTextOf(
  messages: Array<{ role: string; content: unknown }>
): string {
  return messages
    .filter((message) => message.role === "user")
    .map((message) =>
      typeof message.content === "string"
        ? message.content
        : JSON.stringify(message.content)
    )
    .join("\n");
}

describe("SubagentService lifecycle (RAM session log)", () => {
  let graph: SubagentTestGraph;

  beforeEach(async () => {
    graph = await bootSubagentGraph({ llm: new FakeSubagentLlm() });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  async function createParent(model = "mock-model") {
    return graph.sessions.createSession({ title: "parent", model });
  }

  it("spawns an isolated child and records the durable parent link", async () => {
    const parent = await createParent();
    await graph.sessions.append(parent.sessionId, "user/message", {
      id: "parent-message",
      role: "user",
      content: "PARENT SECRET",
    });

    const result = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "CHILD PROMPT",
    });

    expect(result.provider).toBe("spawn");
    expect(result.depth).toBe(1);
    expect(result.childSessionId.length).toBeGreaterThan(0);
    expect(
      await graph.sessions.getSession(result.childSessionId)
    ).toBeDefined();

    const parentHistory = await graph.sessions.history(parent.sessionId);
    const childLink = parentHistory.find(
      (event) => event.type === "subagent/child"
    );
    expect(childLink).toBeDefined();
    expect(childLink?.payload.childSessionId).toBe(result.childSessionId);
    expect(childLink?.payload.parentSessionId).toBe(parent.sessionId);

    const childHistory = await graph.sessions.history(result.childSessionId);
    const descriptor = childHistory.find(
      (event) => event.type === "subagent/descriptor"
    );
    expect(descriptor).toBeDefined();
    expect(descriptor?.payload.parentSessionId).toBe(parent.sessionId);
    expect(descriptor?.payload.context).toBe("spawn");

    const transcript = await graph.sessions.deriveMessages(
      result.childSessionId
    );
    const userText = userTextOf(transcript);
    expect(userText).toContain("CHILD PROMPT");
    expect(userText).not.toContain("PARENT SECRET");
    expect(result.content).toBe("subagent reply");
  });

  it("forks a child seeded with the parent's completed-turn prefix", async () => {
    const parent = await createParent();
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

    const result = await graph.subagents.fork({
      parentSessionId: parent.sessionId,
      prompt: "CHILD FOLLOWUP",
    });

    expect(result.provider).toBe("fork");
    const childHistory = await graph.sessions.history(result.childSessionId);
    const descriptor = childHistory.find(
      (event) => event.type === "subagent/descriptor"
    );
    expect(descriptor?.payload.context).toBe("fork");

    const parentUserIndex = childHistory.findIndex(
      (event) =>
        event.type === "user/message" && event.payload.id === "parent-user"
    );
    const parentAssistantIndex = childHistory.findIndex(
      (event) =>
        event.type === "assistant/message" &&
        event.payload.message?.id === "parent-assistant"
    );
    const childPromptIndex = childHistory.findIndex(
      (event) =>
        event.type === "user/message" &&
        event.payload.content === "CHILD FOLLOWUP"
    );

    expect(parentUserIndex).toBeGreaterThan(-1);
    expect(parentAssistantIndex).toBeGreaterThan(parentUserIndex);
    expect(childPromptIndex).toBeGreaterThan(parentAssistantIndex);
    expect(
      childHistory.some((event) => event.type === "subagent/child")
    ).toBe(false);
    expect(
      childHistory.filter((event) => event.type === "subagent/descriptor")
    ).toHaveLength(1);
  });

  it("refuses agent options before opening a child", async () => {
    const parent = await createParent();
    const sessionsBefore = (await graph.sessions.listSessions()).length;

    const forkFailure = await captureRejection(
      graph.subagents.fork({
        parentSessionId: parent.sessionId,
        prompt: "forked with agent",
        agentProfileId: "agent-1",
      })
    );
    expect(forkFailure).toBeInstanceOf(SubagentError);
    expect((forkFailure as SubagentError).subagentCode).toBe("INVALID_REQUEST");

    for (const [field, value] of [
      ["model", "m"],
      ["systemPrompt", "prompt"],
      ["maxDepth", 2],
    ] as const) {
      const failure = await captureRejection(
        graph.subagents.start({
          parentSessionId: parent.sessionId,
          prompt: "bad agent options",
          agentProfileId: "agent-1",
          [field]: value,
        })
      );
      expect(failure).toBeInstanceOf(SubagentError);
      expect((failure as SubagentError).subagentCode).toBe("INVALID_REQUEST");
    }
    expect((await graph.sessions.listSessions()).length).toBe(sessionsBefore);
  });

  it("removes the child when establishing it fails", async () => {
    const parent = await createParent();
    const sessionsBefore = (await graph.sessions.listSessions()).length;
    const original = graph.sessions.append.bind(graph.sessions);
    graph.sessions.append = (async (sessionId: string, type: string, ...rest: any[]) => {
      if (type === "subagent/descriptor") {
        throw new Error("descriptor write failed");
      }
      return original(sessionId, type, ...rest);
    }) as typeof graph.sessions.append;
    try {
      const failure = await captureRejection(
        graph.subagents.spawn({
          parentSessionId: parent.sessionId,
          prompt: "fails after creation",
        })
      );
      expect(failure).toBeInstanceOf(SubagentError);
      expect((failure as SubagentError).subagentCode).toBe("CHILD_FAILED");
    } finally {
      graph.sessions.append = original;
    }
    expect((await graph.sessions.listSessions()).length).toBe(sessionsBefore);
    const parentEvents = await graph.sessions.history(parent.sessionId);
    expect(
      parentEvents.filter((event) => event.type === "subagent/child")
    ).toHaveLength(0);
  });

  it("rejects a nested spawn beyond maxDepth without creating a child", async () => {
    const parent = await createParent();
    const first = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "depth one",
    });
    expect(first.depth).toBe(1);

    const sessionsBefore = await graph.sessions.listSessions();
    const failure = await captureRejection(
      graph.subagents.spawn({
        parentSessionId: first.childSessionId,
        prompt: "depth two",
      })
    );

    expect(failure).toBeInstanceOf(SubagentError);
    expect((failure as SubagentError).subagentCode).toBe("INVALID_DEPTH");

    const sessionsAfter = await graph.sessions.listSessions();
    expect(sessionsAfter).toHaveLength(sessionsBefore.length);

    const childHistory = await graph.sessions.history(first.childSessionId);
    expect(
      childHistory.filter((event) => event.type === "subagent/child")
    ).toHaveLength(0);
  });
});

describe("SubagentService cancellation (RAM session log)", () => {
  let graph: SubagentTestGraph;
  let llm: AbortAwareLlm;

  beforeEach(async () => {
    llm = new AbortAwareLlm();
    graph = await bootSubagentGraph({ llm, maxDepth: 1 });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("cancels an active child and settles the run as cancelled", async () => {
    const parent = await graph.sessions.createSession({
      title: "cancel parent",
      model: "mock-model",
    });
    const childSessionId = `subagent-cancel-${randomUUID()}`;
    const run = graph.subagents.start({
      parentSessionId: parent.sessionId,
      prompt: "cancel me",
      childSessionId,
    });

    await waitUntil(() => graph.subagents.isActive(childSessionId));
    await llm.started;
    expect(
      await graph.subagents.cancel(childSessionId, "test cancellation")
    ).toBe(true);

    const result = await run;
    expect(result.cancelled).toBe(true);
    expect(result.childSessionId).toBe(childSessionId);

    const history = await graph.sessions.history(childSessionId);
    const cancelled = history.filter(
      (event) => event.type === "subagent/cancelled"
    );
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].payload.reason).toBe("test cancellation");
    expect(graph.subagents.isActive(childSessionId)).toBe(false);
  });
});

describe("SubagentService durability (filesystem session log)", () => {
  let root: string;
  let graph: SubagentTestGraph;
  const llm = new FakeSubagentLlm();

  beforeEach(async () => {
    root = await tempDir("harness-subagent-durable-");
    graph = await bootSubagentGraph({
      adapter: "fs",
      root,
      llm,
      maxDepth: 2,
    });
  });

  afterEach(async () => {
    teardownSubagentGraph(graph);
    await removeDir(root);
  });

  it("reloads childrenOf and descriptorOf after persistence re-initializes", async () => {
    const parent = await graph.sessions.createSession({
      title: "durable parent",
      model: "mock-model",
    });
    const result = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "durable child",
    });

    Adapter.unregister(graph.alias);
    await graph.sessions.initialize({
      adapter: "fs",
      root,
      alias: graph.alias,
    });
    const redispose = graph.subagents.initialize({
      sessions: graph.sessions,
      agents: graph.agents,
      llm,
      maxDepth: 2,
    });

    try {
      const children = await graph.subagents.childrenOf(parent.sessionId);
      expect(children.map((child) => child.childSessionId)).toContain(
        result.childSessionId
      );
      const descriptor = await graph.subagents.descriptorOf(
        result.childSessionId
      );
      expect(descriptor?.parentSessionId).toBe(parent.sessionId);
      expect(descriptor?.context).toBe("spawn");
    } finally {
      redispose();
    }
  });
});
