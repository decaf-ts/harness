import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-service-boot-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-service-boot-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: bootstrap service registration regression", () => {
  const reporter = installReporter("integration-server-service-registration-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3537-service-registration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - core board, task, graph, and project routes boot without a plugin allowlist",
    async () => {
      const report = newReport();

      const board = await request<Record<string, any>>(`${baseUrl}/board`);
      report.assertToBe(200, board.status, `GET /board (${board.text})`);
      report.assertToBe("object", typeof board.body, "board payload object");
      report.assertToContain(board.text, '"columns"', "board payload has columns");

      const sources = await request<Array<Record<string, any>>>(
        `${baseUrl}/board/sources`
      );
      report.assertToBe(200, sources.status, `GET /board/sources (${sources.text})`);
      report.assertToBe(true, Array.isArray(sources.body), "board sources array");

      const tasks = await request<Array<Record<string, any>>>(
        `${baseUrl}/tasks`
      );
      report.assertToBe(200, tasks.status, `GET /tasks (${tasks.text})`);
      report.assertToBe(true, Array.isArray(tasks.body), "tasks array");

      const graph = await request<Record<string, any>>(`${baseUrl}/graph`);
      report.assertToBe(200, graph.status, `GET /graph (${graph.text})`);
      report.assertToBe("object", typeof graph.body, "graph payload object");
      report.assertToContain(graph.text, '"nodes"', "graph payload has nodes");

      const projects = await request<Array<Record<string, any>>>(
        `${baseUrl}/projects`
      );
      report.assertToBe(200, projects.status, `GET /projects (${projects.text})`);
      report.assertToBe(true, Array.isArray(projects.body), "projects array");

      for (const [path, text] of [
        ["/board", board.text],
        ["/board/sources", sources.text],
        ["/tasks", tasks.text],
        ["/graph", graph.text],
        ["/projects", projects.text],
      ] as Array<[string, string]>) {
        report.assertToBe(
          false,
          text.includes("No Service found"),
          `${path} does not fail with No Service found`
        );
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          board: board.body,
          sources: sources.body,
          tasks: tasks.body,
          graph: graph.body,
          projects: projects.body,
        },
      });
    }
  );
});
