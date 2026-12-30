import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  TodoReadTool,
  TodoStore,
  TodoWriteTool,
  type TodoItem,
} from "../../../../src/backend/core/tools/builtin/todo.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import {
  installReporter,
  newReport,
  submitReport,
} from "./support";
import { describe } from "vitest";

describe("built-in todo tools", () => {
  const reporter = installReporter("unit-tool-todo");

  const contextFor = (sessionId: string): ToolExecutionContext => ({
    sessionId,
    workspaceRoot: process.cwd(),
    workingDirectory: process.cwd(),
  });

  void itReportsOnFailure(
    "STEP 1 - todo_write then todo_read round-trips per session and does not leak across sessions",
    async () => {
      const report = newReport();
      const store = new TodoStore();
      const writer = new TodoWriteTool(store);
      const reader = new TodoReadTool(store);
      const todos: TodoItem[] = [
        { content: "write the test", status: "completed" },
        { content: "run the suite", status: "in_progress" },
      ];

      const written = await writer.execute(
        { todos },
        contextFor("session-a")
      );
      const readBack = await reader.execute({}, contextFor("session-a"));
      const otherSession = await reader.execute({}, contextFor("session-b"));

      report.assertToEqual(todos, written.meta?.todos, "written todos");
      report.assertToEqual(todos, readBack.meta?.todos, "read todos");
      report.assertToEqual([], otherSession.meta?.todos, "other session todos");
      report.assertToContain(readBack.content, "run the suite", "read content");

      await submitReport(reporter, report, {
        status: 200,
        data: { written: written.meta?.todos },
      });
    }
  );
});
