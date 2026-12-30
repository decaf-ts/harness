import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  SubagentInterruptTool,
  SubagentListTool,
  SubagentMessageTool,
  SubagentToolError,
} from "../../../../src/backend/core/tools/builtin/subagent.tools";
import {
  AbortAwareLlm,
  FakeSubagentLlm,
  bootSubagentGraph,
  captureRejection,
  teardownSubagentGraph,
  waitUntil,
  type SubagentTestGraph,
} from "../subagent/support";
import { toolContext } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function createParent(graph: SubagentTestGraph, title: string) {
  return graph.sessions.createSession({ title, model: "mock-model" });
}

describe("Subagent message tool (RAM session log)", () => {
  let graph: SubagentTestGraph;

  beforeEach(async () => {
    graph = await bootSubagentGraph({
      llm: new FakeSubagentLlm("child reply"),
    });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("resumes a descendant session and returns the child's next reply", async () => {
    const parent = await createParent(graph, "message parent");
    const child = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "child task",
    });

    const before = await graph.sessions.history(child.childSessionId);
    const assistantsBefore = before.filter(
      (event) => event.type === "assistant/message"
    ).length;

    const tool = new SubagentMessageTool({
      subagents: graph.subagents,
      agents: graph.agents,
      llm: graph.llm,
    });
    const output = await tool.execute(
      { sessionId: child.childSessionId, message: "follow up please" },
      toolContext(parent.sessionId)
    );

    expect(output.content).toBe("child reply");
    expect(output.meta?.childSessionId).toBe(child.childSessionId);
    expect(output.meta?.finishReason).toBe("stop");
    expect(output.meta?.cancelled).toBe(false);

    const after = await graph.sessions.history(child.childSessionId);
    const userMessages = after
      .filter((event) => event.type === "user/message")
      .map((event) => event.payload.content ?? event.payload.message?.content);
    expect(userMessages).toContain("follow up please");
    expect(
      after.filter((event) => event.type === "assistant/message").length
    ).toBe(assistantsBefore + 1);
  });
});

describe("Subagent control authority (RAM session log)", () => {
  let graph: SubagentTestGraph;
  let parentA: { sessionId: string };
  let parentB: { sessionId: string };
  let childId: string;

  beforeEach(async () => {
    graph = await bootSubagentGraph({
      llm: new FakeSubagentLlm("authority reply"),
    });
    parentA = await createParent(graph, "parent A");
    parentB = await createParent(graph, "parent B");
    const child = await graph.subagents.spawn({
      parentSessionId: parentA.sessionId,
      prompt: "child of A",
    });
    childId = child.childSessionId;
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("rejects message/interrupt from an unrelated parent", async () => {
    const message = new SubagentMessageTool({
      subagents: graph.subagents,
      agents: graph.agents,
      llm: graph.llm,
    });
    const interrupt = new SubagentInterruptTool(graph.subagents);

    const messageFailure = await captureRejection(
      message.execute(
        { sessionId: childId, message: "hijack" },
        toolContext(parentB.sessionId)
      )
    );
    expect(messageFailure).toBeInstanceOf(SubagentToolError);
    expect((messageFailure as SubagentToolError).subagentToolCode).toBe(
      "UNAUTHORIZED"
    );

    const interruptFailure = await captureRejection(
      interrupt.execute({ sessionId: childId }, toolContext(parentB.sessionId))
    );
    expect(interruptFailure).toBeInstanceOf(SubagentToolError);
    expect((interruptFailure as SubagentToolError).subagentToolCode).toBe(
      "UNAUTHORIZED"
    );
  });

  it("rejects self-targeting for message and interrupt", async () => {
    const message = new SubagentMessageTool({
      subagents: graph.subagents,
      agents: graph.agents,
      llm: graph.llm,
    });
    const interrupt = new SubagentInterruptTool(graph.subagents);

    const messageFailure = await captureRejection(
      message.execute(
        { sessionId: parentA.sessionId, message: "self" },
        toolContext(parentA.sessionId)
      )
    );
    expect(messageFailure).toBeInstanceOf(SubagentToolError);
    expect((messageFailure as SubagentToolError).subagentToolCode).toBe(
      "UNAUTHORIZED"
    );

    const interruptFailure = await captureRejection(
      interrupt.execute(
        { sessionId: parentA.sessionId },
        toolContext(parentA.sessionId)
      )
    );
    expect(interruptFailure).toBeInstanceOf(SubagentToolError);
    expect((interruptFailure as SubagentToolError).subagentToolCode).toBe(
      "UNAUTHORIZED"
    );
  });

  it("scopes subagent_list to the caller's own subtree", async () => {
    const list = new SubagentListTool(graph.subagents);

    const fromB = await list.execute({}, toolContext(parentB.sessionId));
    expect(fromB.meta?.count).toBe(0);
    expect(fromB.meta?.children).toEqual([]);
    expect(fromB.content).toContain("subagents: 0");

    const fromA = await list.execute({}, toolContext(parentA.sessionId));
    expect(fromA.meta?.count).toBe(1);
    const children = fromA.meta?.children as Array<Record<string, any>>;
    expect(children).toHaveLength(1);
    expect(children[0].childSessionId).toBe(childId);
    expect(children[0].parentSessionId).toBe(parentA.sessionId);
    expect(children[0].active).toBe(false);
    expect(fromA.content).toContain(`${childId} [inactive]`);

    const crossFailure = await captureRejection(
      list.execute({ sessionId: parentB.sessionId }, toolContext(parentA.sessionId))
    );
    expect(crossFailure).toBeInstanceOf(SubagentToolError);
    expect((crossFailure as SubagentToolError).subagentToolCode).toBe(
      "UNAUTHORIZED"
    );
  });
});

describe("Subagent list tool (RAM session log, maxDepth 2)", () => {
  let graph: SubagentTestGraph;

  beforeEach(async () => {
    graph = await bootSubagentGraph({
      llm: new FakeSubagentLlm("list reply"),
      maxDepth: 2,
    });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("returns the whole subtree with parent, provider and depth", async () => {
    const parent = await createParent(graph, "tree parent");
    const childOne = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "child one",
      label: "one",
    });
    const childTwo = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: "child two",
      label: "two",
    });
    const grandchild = await graph.subagents.spawn({
      parentSessionId: childOne.childSessionId,
      prompt: "grandchild",
      label: "grand",
    });

    const list = new SubagentListTool(graph.subagents);
    const output = await list.execute({}, toolContext(parent.sessionId));

    expect(output.meta?.count).toBe(3);
    const children = output.meta?.children as Array<Record<string, any>>;
    const byId = new Map(
      children.map((child) => [child.childSessionId, child])
    );

    const one = byId.get(childOne.childSessionId);
    expect(one?.parentSessionId).toBe(parent.sessionId);
    expect(one?.provider).toBe("spawn");
    expect(one?.depth).toBe(1);
    expect(one?.label).toBe("one");
    expect(one?.active).toBe(false);

    const two = byId.get(childTwo.childSessionId);
    expect(two?.parentSessionId).toBe(parent.sessionId);
    expect(two?.depth).toBe(1);

    const grand = byId.get(grandchild.childSessionId);
    expect(grand?.parentSessionId).toBe(childOne.childSessionId);
    expect(grand?.provider).toBe("spawn");
    expect(grand?.depth).toBe(2);
    expect(grand?.label).toBe("grand");

    for (const child of [childOne, childTwo, grandchild]) {
      expect(output.content).toContain(`${child.childSessionId} [inactive]`);
    }
  });
});

describe("Subagent interrupt tool (RAM session log)", () => {
  let graph: SubagentTestGraph;
  let llm: AbortAwareLlm;

  beforeEach(async () => {
    llm = new AbortAwareLlm();
    graph = await bootSubagentGraph({ llm, maxDepth: 1 });
  });

  afterEach(() => {
    teardownSubagentGraph(graph);
  });

  it("accepts a stop for an active child and no-ops once it has settled", async () => {
    const parent = await createParent(graph, "interrupt parent");
    const childId = `subagent-interrupt-${randomUUID()}`;
    const run = graph.subagents.start({
      parentSessionId: parent.sessionId,
      prompt: "interrupt me",
      childSessionId: childId,
    });

    await waitUntil(() => graph.subagents.isActive(childId));
    await llm.started;

    const tool = new SubagentInterruptTool(graph.subagents);
    const output = await tool.execute(
      { sessionId: childId, reason: "stop now" },
      toolContext(parent.sessionId)
    );
    expect(output.meta?.childSessionId).toBe(childId);
    expect(output.meta?.accepted).toBe(true);
    expect(output.content).toContain(`interrupt requested for ${childId}`);

    const result = await run;
    expect(result.cancelled).toBe(true);
    expect(result.childSessionId).toBe(childId);

    const again = await tool.execute(
      { sessionId: childId },
      toolContext(parent.sessionId)
    );
    expect(again.meta?.accepted).toBe(false);
    expect(again.content).toContain(
      `no active child "${childId}" to interrupt`
    );
  });
});
