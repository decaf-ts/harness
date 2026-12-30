import "reflect-metadata";
import { Adapter } from "@decaf-ts/core";
import type { TestReporter } from "@decaf-ts/for-testing";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../unit/core/tools/support";
import {
  FakeSubagentLlm,
  bootSubagentGraph,
  teardownSubagentGraph,
  type SubagentTestGraph,
} from "../../unit/core/subagent/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: subagent child survives a restart", () => {
  const reporter: TestReporter = installReporter(
    "integration-subagent-restart"
  );
  let root: string;
  let graph: SubagentTestGraph;

  beforeEach(async () => {
    root = await tempDir("harness-subagent-restart-");
    graph = await bootSubagentGraph({
      adapter: "fs",
      root,
      llm: new FakeSubagentLlm(),
      maxDepth: 2,
    });
  });

  afterEach(async () => {
    teardownSubagentGraph(graph);
    await removeDir(root);
  });

  void itReportsOnFailure(
    "re-discovers a spawned child from its durable parent link after reload",
    async () => {
      const parent = await graph.sessions.createSession({
        title: "restart parent",
        model: "mock-model",
      });
      const result = await graph.subagents.spawn({
        parentSessionId: parent.sessionId,
        prompt: "survive restart",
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
        llm: graph.llm,
        maxDepth: 2,
      });

      let child;
      let childHistory;
      let children;
      let descriptor;
      try {
        child = await graph.sessions.getSession(result.childSessionId);
        childHistory = await graph.sessions.history(result.childSessionId);
        children = await graph.subagents.childrenOf(parent.sessionId);
        descriptor = await graph.subagents.descriptorOf(
          result.childSessionId
        );
      } finally {
        redispose();
      }

      const report = newReport();
      report.assertToBe(
        result.childSessionId,
        child.sessionId,
        "reloaded child session id"
      );
      report.assertToBeGreaterThan(
        0,
        childHistory.length,
        "persisted child history length"
      );
      report.assertToContain(
        children.map((entry) => entry.childSessionId),
        result.childSessionId,
        "childrenOf includes the child"
      );
      report.assertToBe(
        parent.sessionId,
        descriptor?.parentSessionId,
        "descriptor parent id"
      );
      report.assertToBe("spawn", descriptor?.context, "descriptor context");
      report.assertToBe(
        true,
        childHistory.some((event) => event.type === "user/message"),
        "persisted child transcript"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          childSessionId: result.childSessionId,
          parentSessionId: parent.sessionId,
          historyTypes: childHistory.map((event) => event.type),
        },
      });
    }
  );
});
