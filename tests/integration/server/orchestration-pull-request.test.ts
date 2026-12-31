/**
 * @module harness/tests/integration/server/orchestration-pull-request.test
 * @summary The routes of the pull request of a task on the real server: the
 * four orders, "check now" reading a false `gh`, and an open board told when
 * the state changed and not told when it did not.
 */
import "reflect-metadata";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOARD_UPDATES, CONNECTION_TYPE } from "../../../src/shared/updates";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { waitFor, removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootGitServer } from "./git-server-support";
import { libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const TOKEN = "orchestration-pull-request-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-orch-pr-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-orch-pr-home-"));
const PR_REF = {
  host: "github.com",
  repository: "o/r",
  number: 42,
  url: "https://github.com/o/r/pull/42",
};

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

describe("the pull request of a task on the real server", () => {
  let server: Awaited<ReturnType<typeof bootGitServer>>["server"];
  let baseUrl = "";
  let fakeDir = "";
  let savedPath: string | undefined;
  let tasks: any;

  async function call(
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: any; text: string }> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${TOKEN}`,
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    return request(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  function ghState(state: { conflict: boolean }): void {
    writeFileSync(join(fakeDir, "state.json"), JSON.stringify(state), "utf8");
  }

  async function taskWithPullRequest(extra: Record<string, unknown> = {}): Promise<any> {
    const task = await tasks.create({
      title: "Follow the pull request",
      status: "in_review",
      kind: "work",
      ...extra,
    });
    await tasks.settle(task.id, { pullRequest: PR_REF });
    return tasks.get(task.id);
  }

  beforeAll(async () => {
    fakeDir = join(rootDir, "pr-gh");
    const fakeBin = join(fakeDir, "bin");
    mkdirSync(fakeBin, { recursive: true });
    ghState({ conflict: false });
    const script = join(fakeBin, "gh");
    writeFileSync(
      script,
      `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const dir = process.env.FAKE_GH_DIR;
let stdin = "";
try { stdin = fs.readFileSync(0, "utf8"); } catch {}
fs.appendFileSync(path.join(dir, "calls.jsonl"), JSON.stringify({
  argv: process.argv.slice(2),
  stdin,
}) + "\\n");
const state = JSON.parse(fs.readFileSync(path.join(dir, "state.json"), "utf8"));
const argv = process.argv.slice(2);
if (argv.includes("graphql")) {
  const request = JSON.parse(stdin || "{}");
  const query = String(request.query || "");
  if (query.includes("query PullRequest(")) {
    const check = {
      __typename: "CheckRun",
      databaseId: 7,
      name: "test",
      status: "COMPLETED",
      conclusion: "SUCCESS",
      startedAt: "2026-12-29T10:00:00Z",
      detailsUrl: "https://github.com/o/r/actions/runs/1/job/7",
      workflowRun: { workflow: { name: "CI" } },
    };
    const node = {
      number: 42,
      url: "https://github.com/o/r/pull/42",
      state: "OPEN",
      mergeable: state.conflict ? "CONFLICTING" : "MERGEABLE",
      reviewDecision: null,
      headRefOid: "head-1",
      baseRefName: "main",
      author: { login: "alice" },
      mergeCommit: null,
      reviews: { nodes: [] },
      comments: { nodes: [] },
      reviewThreads: { nodes: [] },
      commits: { nodes: [{ commit: { statusCheckRollup: { contexts: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [check],
      } } } }] },
    };
    process.stdout.write(JSON.stringify({ data: { repository: { pullRequest: node } } }));
    process.exit(0);
  }
  if (query.includes("query PullRequestState")) {
    process.stdout.write(JSON.stringify({ data: { repository: {
      nameWithOwner: "o/r",
      defaultBranchRef: { name: "main", target: { oid: "base-1" } },
      headRef: { target: { oid: "head-1" } },
      typedBaseRef: { target: { oid: "base-1" } },
      pullRequestTemplates: [],
      pullRequests: { nodes: [] },
      parent: null,
    } } }));
    process.exit(0);
  }
}
process.stderr.write("unexpected gh call: " + argv.join(" ") + "\\n");
process.exit(1);
`,
      "utf8"
    );
    chmodSync(script, 0o755);
    savedPath = process.env.PATH;
    process.env.PATH = `${fakeBin}:${savedPath ?? ""}`;
    process.env.FAKE_GH_DIR = fakeDir;

    const booted = await bootGitServer("orchestration-pull-request", { profile: "web" });
    server = booted.server;
    baseUrl = serverUrl(server);
    tasks = await libService<any>("harness-tasks");
  });

  afterAll(async () => {
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    delete process.env.FAKE_GH_DIR;
    await server?.close();
    await removeDir(rootDir);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("the four routes answer their statuses", async () => {
    const task = await taskWithPullRequest();
    const plain = await tasks.create({ title: "No pull request", status: "in_review", kind: "work" });

    const read = await call("GET", `/tasks/${task.id}/pull-request`);
    expect(read.status, read.text).toBe(200);
    expect(read.body).toMatchObject(PR_REF);
    expect(read.body).toMatchObject({ checks: "none", conflict: false, failed: [], unsentTotal: 0, unsent: [] });

    const noPr = await call("GET", `/tasks/${plain.id}/pull-request`);
    expect(noPr.status, noPr.text).toBe(404);
    expect(noPr.text).toContain("This task has no pull request");
    const missing = await call("GET", "/tasks/missing/pull-request");
    expect(missing.status, missing.text).toBe(404);

    const check = await call("POST", `/tasks/${task.id}/pull-request/check`, {});
    expect(check.status, check.text).toBe(201);
    expect(check.body.state).toBe("open");
    const checkMissing = await call("POST", "/tasks/missing/pull-request/check", {});
    expect(checkMissing.status, checkMissing.text).toBe(404);

    const emptyIds = await call("POST", `/tasks/${task.id}/pull-request/send`, { ids: [] });
    expect(emptyIds.status, emptyIds.text).toBe(400);
    const notArray = await call("POST", `/tasks/${task.id}/pull-request/send`, { ids: "row-1" });
    expect(notArray.status, notArray.text).toBe(400);
    const tooMany = await call("POST", `/tasks/${task.id}/pull-request/send`, {
      ids: Array.from({ length: 51 }, (_, index) => `row-${index}`),
    });
    expect(tooMany.status, tooMany.text).toBe(400);
    const sendMissing = await call("POST", "/tasks/missing/pull-request/send", { ids: ["x"] });
    expect(sendMissing.status, sendMissing.text).toBe(404);

    const kept = await tasks.say({
      id: `pr-42-${task.id}-comment-1-h1`,
      taskId: task.id,
      kind: "status",
      author: "program",
      text: "Please fix this",
      facts: { number: 42, told: false, from: "alice" },
    });
    const sent = await call("POST", `/tasks/${task.id}/pull-request/send`, { ids: [kept.id] });
    expect(sent.status, sent.text).toBe(201);
    expect(sent.body.id).toBe(task.id);
    const again = await call("POST", `/tasks/${task.id}/pull-request/send`, { ids: [kept.id] });
    expect(again.status, again.text).toBe(409);

    const finishTodo = await call("POST", `/tasks/${plain.id}/pull-request/finish`, {});
    expect(finishTodo.status, finishTodo.text).toBe(409);
    const finishMissing = await call("POST", "/tasks/missing/pull-request/finish", {});
    expect(finishMissing.status, finishMissing.text).toBe(404);
    const finished = await call("POST", `/tasks/${task.id}/pull-request/finish`, {});
    expect(finished.status, finished.text).toBe(201);
    expect(finished.body.status).toBe("done");
  });

  it("a check now reads the site and answers its state", async () => {
    ghState({ conflict: false });
    const task = await taskWithPullRequest();
    const checked = await call("POST", `/tasks/${task.id}/pull-request/check`, {});
    expect(checked.status, checked.text).toBe(201);
    expect(checked.body).toMatchObject({
      state: "open",
      checks: "pass",
      conflict: false,
    });
    expect(typeof checked.body.readAt).toBe("number");
    expect(checked.body.problem).toBeUndefined();
    const calls = readFileSync(join(fakeDir, "calls.jsonl"), "utf8")
      .trim()
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as { argv: string[]; stdin: string });
    expect(
      calls.some((entry) => {
        const query = String(JSON.parse(entry.stdin || "{}").query ?? "");
        return entry.argv.includes("graphql") && query.includes("query PullRequest(");
      })
    ).toBe(true);
  });

  it("a board that is open is told when the state changed, and is not told when it did not", async () => {
    ghState({ conflict: false });
    const task = await taskWithPullRequest();
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let times = 0;
    const stop = adapter.item(BOARD_UPDATES, "all", () => {
      times += 1;
    });
    try {
      await waitFor(async () => times, (count) => count >= 1, 10_000, 20);
      let before = times;
      const first = await call("POST", `/tasks/${task.id}/pull-request/check`, {});
      expect(first.status, first.text).toBe(201);
      await waitFor(async () => times, (count) => count > before, 15_000, 20);
      before = times;
      const same = await call("POST", `/tasks/${task.id}/pull-request/check`, {});
      expect(same.status, same.text).toBe(201);
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(times).toBe(before);
      ghState({ conflict: true });
      const changed = await call("POST", `/tasks/${task.id}/pull-request/check`, {});
      expect(changed.status, changed.text).toBe(201);
      expect(changed.body.conflict).toBe(true);
      await waitFor(async () => times, (count) => count > before, 15_000, 20);
    } finally {
      stop();
    }
  });
});
