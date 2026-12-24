import "reflect-metadata";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  FakeSubagentLlm,
  bootSubagentGraph,
  teardownSubagentGraph,
  type SubagentTestGraph,
} from "../../unit/core/subagent/support";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: continued subagent child survives a restart", () => {
  const reporter = installReporter(
    "integration-subagent-continuation-restart"
  );
  let root: string;
  let graph: SubagentTestGraph;

  beforeEach(async () => {
    root = await tempDir("harness-subagent-continuation-");
    graph = await bootSubagentGraph({
      adapter: "fs",
      root,
      llm: new FakeSubagentLlm("subagent reply"),
      maxDepth: 2,
    });
  });

  afterEach(async () => {
    teardownSubagentGraph(graph);
    await removeDir(root);
  });

  void itReportsOnFailure(
    "continues the persisted child in place with a single descriptor and no duplicate child session",
    async () => {
      const report = newReport();
      const parent = await graph.sessions.createSession({
        title: "continuation restart parent",
        model: "mock-model",
      });
      const first = await graph.subagents.spawn({
        parentSessionId: parent.sessionId,
        prompt: "BEFORE RESTART",
      });
      const childSessionId = first.childSessionId;

      const beforeHistory = await graph.sessions.history(childSessionId);
      const assistantBefore = beforeHistory.filter(
        (event) => event.type === "assistant/message"
      ).length;
      const sessionsBefore = (await graph.sessions.listSessions()).length;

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

      let continued;
      try {
        continued = await graph.subagents.continue({
          childSessionId,
          prompt: "AFTER RESTART",
        });
      } finally {
        redispose();
      }

      const sessionsAfter = (await graph.sessions.listSessions()).length;
      const child = await graph.sessions.getSession(childSessionId);
      const parentHistory = await graph.sessions.history(parent.sessionId);
      const childHistory = await graph.sessions.history(childSessionId);
      const assistantAfter = childHistory.filter(
        (event) => event.type === "assistant/message"
      ).length;

      report.assertToBe(
        childSessionId,
        continued.childSessionId,
        "continued child keeps the same session id"
      );
      report.assertToBe(
        parent.sessionId,
        continued.parentSessionId,
        "continued child keeps the same parent"
      );
      report.assertToBe(
        childSessionId,
        child.sessionId,
        "reloaded child session id"
      );
      report.assertToBe(
        sessionsBefore,
        sessionsAfter,
        "no duplicate child session was created"
      );
      report.assertToBe(
        1,
        parentHistory.filter((event) => event.type === "subagent/child").length,
        "exactly one durable parent link"
      );
      report.assertToBe(
        1,
        childHistory.filter((event) => event.type === "subagent/descriptor")
          .length,
        "exactly one durable child descriptor"
      );
      report.assertToBe(
        assistantBefore + 1,
        assistantAfter,
        "the continuation added exactly one child turn"
      );

      const userContents = childHistory
        .filter((event) => event.type === "user/message")
        .map((event) => (event.payload as { content?: unknown }).content);
      report.assertToContain(
        userContents,
        "BEFORE RESTART",
        "original child prompt persisted"
      );
      report.assertToContain(
        userContents,
        "AFTER RESTART",
        "post-restart follow-up persisted"
      );

      const continuedEnds = childHistory.filter(
        (event) =>
          event.type === "subagent/end" &&
          (event.payload as any).continued === true
      );
      report.assertToBe(
        1,
        continuedEnds.length,
        "one continued subagent/end event"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          childSessionId,
          sessionsBefore,
          sessionsAfter,
          assistantBefore,
          assistantAfter,
          historyTypes: childHistory.map((event) => event.type),
        },
      });
    }
  );
});
