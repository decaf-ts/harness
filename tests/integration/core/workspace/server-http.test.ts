import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../../unit/core/tools/support";
import {
  bootHarness,
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workspace-http-ws-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-workspace-http-data-"));
mkdirSync(join(workspaceRoot, "sub"), { recursive: true });
writeFileSync(join(workspaceRoot, "hello.txt"), "hello from workspace", "utf8");
writeFileSync(join(workspaceRoot, "sub", "note.txt"), "nested note", "utf8");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
// STEP 2 lists the default attachment folder, inside this temporary workspace
process.env.HARNESS__ATTACHMENTS__ROOT = join(
  workspaceRoot,
  ".harness",
  "attachments"
);

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

const bootOptions = {
  persistence: { adapter: "fs" as const, root: dataRoot, alias: "saa-2625-workspace-http" },
  port: 0,
  host: "127.0.0.1",
  profile: "base",
  patchPath: false as const,
  pluginRoots: [] as string[],
};

interface WorkspaceViewLike {
  workspaceId: string;
  path: string;
  title: string;
}

interface BaselineLike {
  items: WorkspaceViewLike[];
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  activeWorkspaceId?: string;
}

describe("integration: workspace HTTP surface boots with the new controllers", () => {
  const reporter = installReporter("integration-workspace-server-http");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl: string;
  let workspaceId: string;

  beforeAll(async () => {
    server = await bootHarness(bootOptions);
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - GET /workspaces starts empty, POST creates, and baseline/get reflect it",
    async () => {
      const report = newReport();
      const empty = await request<WorkspaceViewLike[]>(`${baseUrl}/workspaces`);
      report.assertToBe(200, empty.status, "initial list status");
      report.assertToEqual([], empty.body, "initial list is empty");

      const created = await postJson<{
        workspace: WorkspaceViewLike;
        created: boolean;
      }>(`${baseUrl}/workspaces`, { path: workspaceRoot, title: "Alpha" });
      report.assertToBe(201, created.status, "create status");
      report.assertToBe(true, created.body.created, "create reports created");
      report.assertToBe("Alpha", created.body.workspace.title, "created title");
      workspaceId = created.body.workspace.workspaceId;

      const listed = await request<WorkspaceViewLike[]>(`${baseUrl}/workspaces`);
      report.assertToBe(200, listed.status, "list status after create");
      report.assertToBe(1, listed.body.length, "list has one workspace");

      const baseline = await request<BaselineLike>(
        `${baseUrl}/workspaces/baseline`
      );
      report.assertToBe(200, baseline.status, "baseline status");
      report.assertToEqual([workspaceId], baseline.body.workspaceIds, "baseline ids");
      report.assertToBe(
        workspaceId,
        baseline.body.activeWorkspaceId,
        "baseline active workspace"
      );

      const fetched = await request<WorkspaceViewLike>(
        `${baseUrl}/workspaces/${workspaceId}`
      );
      report.assertToBe(200, fetched.status, "get status");
      report.assertToBe(workspaceId, fetched.body.workspaceId, "get workspace id");

      await submitReport(reporter, report, {
        status: 200,
        data: { created: created.body, baseline: baseline.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - bounded read/list/meta routes work and traversal / unknown workspace are rejected",
    async () => {
      const report = newReport();

      const read = await request<Record<string, any>>(
        `${baseUrl}/workspaces/${workspaceId}/files/read?path=hello.txt`
      );
      report.assertToBe(200, read.status, "read status");
      report.assertToBe("hello from workspace", read.body.text, "read text");
      report.assertToBe(1, read.body.offset, "read offset is 1-based");
      report.assertToBe(true, read.body.eof, "read reaches eof");

      const list = await request<Record<string, any>>(
        `${baseUrl}/workspaces/${workspaceId}/files/list?path=.&depth=2`
      );
      report.assertToBe(200, list.status, "list status");
      report.assertToEqual(
        [
          ".harness",
          ".harness/attachments",
          "hello.txt",
          "sub",
          "sub/note.txt",
        ],
        list.body.entries.map((entry: any) => entry.path),
        "list entries with depth"
      );

      const meta = await request<Record<string, any>>(
        `${baseUrl}/workspaces/${workspaceId}/files/meta?path=hello.txt`
      );
      report.assertToBe(200, meta.status, "meta status");
      report.assertToBe("file", meta.body.type, "meta type");
      report.assertToBe(
        Buffer.byteLength("hello from workspace"),
        meta.body.size,
        "meta size"
      );

      const traversal = await request(
        `${baseUrl}/workspaces/${workspaceId}/files/read?path=${encodeURIComponent(
          "../secret.txt"
        )}`
      );
      report.assertToBe(403, traversal.status, "parent traversal is 403");

      const absolute = await request(
        `${baseUrl}/workspaces/${workspaceId}/files/read?path=${encodeURIComponent(
          "/etc/passwd"
        )}`
      );
      report.assertToBe(403, absolute.status, "absolute escape is 403");

      const unknownWorkspace = await request(
        `${baseUrl}/workspaces/workspace-unknown/files/read?path=.`
      );
      report.assertToBe(404, unknownWorkspace.status, "unknown workspace files is 404");

      const unknownWorkspaceGet = await request(
        `${baseUrl}/workspaces/workspace-unknown`
      );
      report.assertToBe(404, unknownWorkspaceGet.status, "unknown workspace get is 404");

      await submitReport(reporter, report, {
        status: 200,
        data: { list: list.body, meta: meta.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - picker list/create work over HTTP and validate names and parents",
    async () => {
      const report = newReport();
      mkdirSync(join(workspaceRoot, "repo", ".git"), { recursive: true });

      const listing = await request<Record<string, any>>(
        `${baseUrl}/workspaces/picker/list?path=${encodeURIComponent(
          workspaceRoot
        )}`
      );
      report.assertToBe(200, listing.status, "picker list status");
      report.assertToBe(
        true,
        listing.body.entries.some((entry: any) => entry.name === "hello.txt"),
        "picker lists a real file"
      );
      report.assertToBe(
        true,
        listing.body.entries.find((entry: any) => entry.name === "repo")?.git,
        "picker marks a directory holding .git"
      );
      report.assertToBe(
        undefined,
        listing.body.entries.find((entry: any) => entry.name === "sub")?.git,
        "picker leaves other directories without git"
      );
      report.assertToBe(
        undefined,
        listing.body.entries.find((entry: any) => entry.name === "hello.txt")?.git,
        "picker leaves files without git"
      );
      report.assertToBeDefined(listing.body.home, "picker reports the home directory");

      const created = await postJson<string>(`${baseUrl}/workspaces/picker/create`, {
        path: workspaceRoot,
        name: "created-child",
      });
      report.assertToBe(201, created.status, "picker create status");
      report.assertToBeDefined(created.body, "picker create returns the path");
      report.assertToBe(
        true,
        existsSync(join(workspaceRoot, "created-child")),
        "picker create made the directory"
      );

      const duplicate = await postJson(`${baseUrl}/workspaces/picker/create`, {
        path: workspaceRoot,
        name: "created-child",
      });
      report.assertToBe(409, duplicate.status, "duplicate create is 409");

      const invalid = await postJson(`${baseUrl}/workspaces/picker/create`, {
        path: workspaceRoot,
        name: "a/b",
      });
      report.assertToBe(400, invalid.status, "invalid name is 400");

      const relative = await postJson(`${baseUrl}/workspaces/picker/create`, {
        path: "relative/parent",
        name: "child",
      });
      report.assertToBe(400, relative.status, "relative parent is 400");

      await submitReport(reporter, report, {
        status: 200,
        data: { listing: listing.body, created: created.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - GET /workspaces/stream emits a baseline frame first",
    async () => {
      const report = newReport();
      const stream = await openSseStream(`${baseUrl}/workspaces/stream`);
      try {
        const baselineFrame = await waitForSseFrame(
          stream.frames,
          (frame) => frame.event === "baseline"
        );
        report.assertToBe("baseline", baselineFrame.event, "baseline frame event");
        report.assertToBe(
          true,
          Array.isArray(baselineFrame.data?.workspaceIds),
          "baseline frame carries workspaceIds"
        );
        report.assertToBe(
          true,
          baselineFrame.data.workspaceIds.includes(workspaceId),
          "baseline frame carries the created workspace"
        );
        await submitReport(reporter, report, {
          status: 200,
          data: { frame: baselineFrame },
        });
      } finally {
        await stream.close();
      }
    }
  );
});
