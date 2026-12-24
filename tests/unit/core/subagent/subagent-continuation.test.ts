import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { SubagentError } from "../../../../src/backend/core/subagent/errors";
import type { SubagentProvider } from "../../../../src/backend/core/subagent/types";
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

function textOf(messages: Array<{ role: string; content: unknown }>): string {
  return messages
    .map((message) =>
      typeof message.content === "string"
        ? message.content
        : JSON.stringify(message.content)
    )
    .join("\n");
}

function userTextOf(
  messages: Array<{ role: string; content: unknown }>
): string {
  return textOf(messages.filter((message) => message.role === "user"));
}

describe("SubagentService continuation (RAM session log)", () => {
  let graph: SubagentTestGraph;
  let llm: FakeSubagentLlm;

  beforeEach(async () => {
    llm = new FakeSubagentLlm("subagent reply");
    graph = await bootSubagentGraph({ llm, maxDepth: 2 });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("advertises continuable providers and continues the same child without duplicating it", async () => {
    const spawn = graph.subagents.getProvider("spawn");
    const fork = graph.subagents.getProvider("fork");
    expect(spawn?.continuable).toBe(true);
    expect(fork?.continuable).toBe(true);
    expect(spawn?.inheritsParentContext).toBe(false);
    expect(fork?.inheritsParentContext).toBe(true);
    expect(spawn?.capabilities).toEqual(
      expect.objectContaining({ depthLimit: true, agentOptions: true })
    );
    expect(fork?.capabilities).toEqual(
      expect.objectContaining({ depthLimit: true, agentOptions: true })
    );

    const parent = await graph.sessions.createSession({
      title: "continuation parent",
      model: "mock-model",
    });
    await graph.sessions.append(parent.sessionId, "user/message", {
      id: "parent-message",
      role: "user",
      content: "PARENT SECRET",
    });

    const first = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "CHILD PROMPT",
    });
    const childSessionId = first.childSessionId;
    const sessionsBefore = (await graph.sessions.listSessions()).length;

    const continued = await graph.subagents.continue({
      childSessionId,
      prompt: "FOLLOW-UP PROMPT",
    });

    expect(continued.childSessionId).toBe(childSessionId);
    expect(continued.parentSessionId).toBe(parent.sessionId);
    expect(continued.provider).toBe("spawn");
    expect(continued.cancelled).toBe(false);

    const sessionsAfter = (await graph.sessions.listSessions()).length;
    expect(sessionsAfter).toBe(sessionsBefore);

    const parentHistory = await graph.sessions.history(parent.sessionId);
    expect(
      parentHistory.filter((event) => event.type === "subagent/child")
    ).toHaveLength(1);

    const childHistory = await graph.sessions.history(childSessionId);
    expect(
      childHistory.filter((event) => event.type === "subagent/descriptor")
    ).toHaveLength(1);
    const userContents = childHistory
      .filter((event) => event.type === "user/message")
      .map((event) => (event.payload as { content?: unknown }).content);
    expect(userContents).toContain("CHILD PROMPT");
    expect(userContents).toContain("FOLLOW-UP PROMPT");
    expect(
      childHistory.filter((event) => event.type === "assistant/message").length
    ).toBeGreaterThanOrEqual(2);

    const ends = childHistory.filter(
      (event) => event.type === "subagent/end"
    );
    expect(
      ends.filter((event) => (event.payload as any).continued === true)
    ).toHaveLength(1);

    const transcript = await graph.sessions.deriveMessages(childSessionId);
    const userText = userTextOf(transcript);
    expect(userText).toContain("FOLLOW-UP PROMPT");
    expect(userText).not.toContain("PARENT SECRET");
  });

  it("continues a forked child while preserving parent inheritance", async () => {
    const parent = await graph.sessions.createSession({
      title: "continuation fork parent",
      model: "mock-model",
    });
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

    const first = await graph.subagents.fork({
      parentSessionId: parent.sessionId,
      prompt: "FORK CHILD",
    });
    expect(first.provider).toBe("fork");

    const beforeContinue = await graph.sessions.history(first.childSessionId);
    const inherited = textOf(
      await graph.sessions.deriveMessages(first.childSessionId)
    );
    expect(inherited).toContain("PARENT ANSWER");
    expect(inherited).toContain("FORK CHILD");

    const continued = await graph.subagents.continue({
      childSessionId: first.childSessionId,
      prompt: "FORK FOLLOWUP",
    });
    expect(continued.childSessionId).toBe(first.childSessionId);
    expect(continued.provider).toBe("fork");

    const afterContinue = await graph.sessions.history(first.childSessionId);
    expect(
      afterContinue.filter((event) => event.type === "subagent/descriptor")
    ).toHaveLength(1);
    expect(
      afterContinue.filter((event) => event.type === "assistant/message").length
    ).toBe(
      beforeContinue.filter((event) => event.type === "assistant/message")
        .length + 1
    );

    const transcript = textOf(
      await graph.sessions.deriveMessages(first.childSessionId)
    );
    expect(transcript).toContain("PARENT ANSWER");
    expect(transcript).toContain("FORK FOLLOWUP");
  });

  it("rejects unknown children and non-continuable providers", async () => {
    const parent = await graph.sessions.createSession({
      title: "continuation errors",
      model: "mock-model",
    });

    const unknown = await captureRejection(
      graph.subagents.continue({
        childSessionId: `missing-${randomUUID()}`,
        prompt: "continue nothing",
      })
    );
    expect(unknown).toBeInstanceOf(SubagentError);
    expect((unknown as SubagentError).subagentCode).toBe("INVALID_REQUEST");

    const nonContinuable: SubagentProvider = {
      name: "one-shot",
      context: "spawn",
      inheritsParentContext: false,
      continuable: false,
      capabilities: {
        depthLimit: true,
        agentOptions: true,
        agentPreset: false,
        outputSchema: false,
      },
      prepare: () => ({ seed: [] }),
    };
    const dispose = graph.subagents.registerProvider(nonContinuable);
    try {
      const child = await graph.subagents.start({
        parentSessionId: parent.sessionId,
        prompt: "one shot",
        provider: "one-shot",
      });
      const unsupported = await captureRejection(
        graph.subagents.continue({
          childSessionId: child.childSessionId,
          prompt: "again",
        })
      );
      expect(unsupported).toBeInstanceOf(SubagentError);
      expect((unsupported as SubagentError).subagentCode).toBe(
        "UNSUPPORTED_CAPABILITY"
      );
    } finally {
      dispose();
    }
  });
});

describe("SubagentService continuation busy guard (RAM session log)", () => {
  let graph: SubagentTestGraph;
  let llm: AbortAwareLlm;

  beforeEach(async () => {
    llm = new AbortAwareLlm();
    graph = await bootSubagentGraph({ llm, maxDepth: 1 });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("rejects continuation while the child already has a turn in progress", async () => {
    const parent = await graph.sessions.createSession({
      title: "continuation busy",
      model: "mock-model",
    });
    const childSessionId = `subagent-busy-${randomUUID()}`;
    const run = graph.subagents.start({
      parentSessionId: parent.sessionId,
      prompt: "slow child",
      childSessionId,
    });

    await waitUntil(() => graph.subagents.isActive(childSessionId));
    await llm.started;

    const busy = await captureRejection(
      graph.subagents.continue({
        childSessionId,
        prompt: "second turn",
      })
    );
    expect(busy).toBeInstanceOf(SubagentError);
    expect((busy as SubagentError).subagentCode).toBe("CHILD_BUSY");

    expect(await graph.subagents.cancel(childSessionId, "test")).toBe(true);
    const result = await run;
    expect(result.cancelled).toBe(true);
    expect(graph.subagents.isActive(childSessionId)).toBe(false);
  });
});
