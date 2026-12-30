/**
 * @module harness/tests/integration/server/orchestration-worktrees.test
 * @summary Two code subtasks of a team work in folders of their own and reach
 * the base branch of the repository after the person approves the main task.
 */
import "reflect-metadata";
import { chmodSync, existsSync, readFileSync } from "node:fs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import type { LlmOfflineResponse } from "../../../../src/backend/core/llm/LlmService";
import { waitFor, removeDir } from "../../unit/core/tools/support";
import { request, resetHarnessProcessState, serverUrl } from "./server-support";
import {
  bootGitServer,
  createWorkspace,
  gitCommand,
} from "./git-server-support";
import { libService, bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const TOKEN = "orchestration-worktrees-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-orch-worktrees-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-orch-worktrees-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block): block is { text?: string } => Boolean(block) && typeof block === "object")
    .map((block) => block.text ?? "")
    .join("");
}

function hasToolResult(messages: LlmRequest["messages"]): boolean {
  return (messages ?? []).some((message) => message.role === "tool");
}

describe("a team task across a server restart on the real server", () => {
  function userText(payload: LlmRequest): string {
    return [...(payload.messages ?? [])]
      .reverse()
      .filter((message) => message.role === "user")
      .map((message) => textContent(message.content))
      .join("\n");
  }

  it("the server is closed while an agent works and opened again: the task ends, with one run and one wake", async () => {
    mkdirSync(rootDir, { recursive: true });
    mkdirSync(harnessHome, { recursive: true });
    process.env.HARNESS__AUTH__TOKEN = TOKEN;
    process.env.HARNESS__HOME = harnessHome;
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;
    const dataRoot = join(rootDir, "restart-data");
    const workspaceDir = join(rootDir, "restart-workspace");
    mkdirSync(workspaceDir, { recursive: true });
    const headers: Record<string, string> = {
      authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
    };
    const boot = () =>
      bootHarnessFromLib({
        persistence: {
          adapter: "fs",
          alias: "orchestration-restart",
          root: dataRoot,
        } as never,
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [join(process.cwd(), "node_modules")],
        enabledPlugins: ["@decaf-ts/harness-git"],
      });
    let phase: "working" | "after" = "working";
    let sawWorkerRequest = false;
    let selector: any;
    let registeredBus: unknown;
    let stopRequest: (() => void) | undefined;
    const handler = (payload: LlmRequest): void => {
      if (phase === "working") {
        sawWorkerRequest = true;
        selector.providerService.enqueue({
          text: "Working...",
          delayMs: 600_000,
        });
        return;
      }
      if (userText(payload).includes("The server stopped while you worked")) {
        selector.providerService.enqueue({
          text: "Done.\nSTATUS: DONE",
          finishReason: "stop",
        });
        return;
      }
      selector.providerService.enqueue({ text: "Noted.", finishReason: "stop" });
    };
    const attachRequestHandler = async (): Promise<void> => {
      selector = await libService<any>("harness-llm");
      await selector.ensureReady();
      const bus = await libService<any>("harness-event-bus");
      if (bus === registeredBus) return;
      registeredBus = bus;
      stopRequest = bus.register("agent/request", "serial", handler);
    };
    let first: Awaited<ReturnType<typeof bootHarnessFromLib>> | undefined;
    let second: Awaited<ReturnType<typeof bootHarnessFromLib>> | undefined;
    try {
      resetHarnessProcessState();
      first = await boot();
      const base = serverUrl(first);
      await attachRequestHandler();
      const created = await request<Record<string, any>>(`${base}/workspaces`, {
        method: "POST",
        headers,
        body: JSON.stringify({ path: workspaceDir, title: "Restart workspace" }),
      });
      expect(created.status, created.text).toBe(201);
      const workspaceId =
        created.body.workspace?.workspaceId ??
        created.body.workspaceId ??
        created.body.workspace?.id;
      const profiles = await libService<any>("harness-agent-profiles");
      const hierarchies = await libService<any>("harness-agent-hierarchies");
      const lead = await profiles.create({
        name: "Restart Lead",
        description: "Leads the team",
        persona: "LEAD_PERSONA",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
      const worker = await profiles.create({
        name: "Restart Worker",
        description: "Does the work",
        persona: "WORKER_PERSONA",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
      const team = await hierarchies.create({
        name: "Restart team",
        rootAgentId: lead.id,
        nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
      });
      const opened = await request<Record<string, any>>(
        `${base}/orchestrations`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            workspaceId,
            teamId: team.id,
            title: "Restart chat",
          }),
        }
      );
      expect(opened.status, opened.text).toBe(201);
      const sessionId = opened.body.sessionId as string;
      const tasks = await libService<any>("harness-tasks");
      const flow = await libService<any>("harness-task-flow");
      const main = await tasks.create({
        title: "Main work",
        kind: "work",
        agentProfileId: lead.id,
        workspaceId,
        status: "in_progress",
      });
      await tasks.settle(main.id, { teamId: team.id, sessionId });
      const sub = await tasks.create({
        title: "Worker task",
        description: "Work slowly",
        kind: "work",
        agentProfileId: worker.id,
        parentId: main.id,
        workspaceId,
        status: "todo",
      });
      await tasks.settle(sub.id, {
        teamId: team.id,
        sessionId: null,
        requesterSessionId: sessionId,
      });
      await flow.start(sub.id, { by: "person" });
      const started = await waitFor(
        async () => tasks.get(sub.id),
        (task) => Boolean(task.runId && task.sessionId),
        30_000,
        50
      );
      const workerSession = started.sessionId as string;
      await waitFor(() => sawWorkerRequest, (seen) => seen, 30_000, 20);
      const sessions = await libService<any>("harness-sessions");
      const before = (await sessions.history(workerSession)) as Array<
        Record<string, any>
      >;
      expect(before.some((event) => event.type === "turn/start")).toBe(true);

      await first.close();
      first = undefined;

      phase = "after";
      second = await boot();
      await attachRequestHandler();
      const secondBase = serverUrl(second);
      const done = await waitFor(
        async () => {
          const response = await request<Record<string, any>>(
            `${secondBase}/tasks/${sub.id}`,
            { headers: { authorization: `Bearer ${TOKEN}` } }
          );
          return {
            status: response.status,
            task: response.body.task ?? response.body,
          };
        },
        (result) => result.status === 200 && result.task?.status === "done",
        60_000,
        100
      );
      expect(done.task.status).toBe("done");
      const history = await waitFor(
        async () =>
          (
            await request<Array<Record<string, any>>>(
              `${secondBase}/sessions/${encodeURIComponent(workerSession)}/events`,
              { headers: { authorization: `Bearer ${TOKEN}` } }
            )
          ).body,
        (events) =>
          Array.isArray(events) &&
          events.some(
            (event) =>
              event.type === "user/message" &&
              String(event.payload?.id ?? "").startsWith("task-cut-")
          ) &&
          events.some(
            (event) =>
              event.type === "assistant/message" &&
              textContent(event.payload?.message?.content).includes(
                "STATUS: DONE"
              )
          ),
        60_000,
        100
      );
      expect(
        history.filter((event) => event.type === "agentic/run-start")
      ).toHaveLength(1);
      expect(
        history.filter((event) => event.type === "agentic/run-continue")
      ).toHaveLength(1);
      await waitFor(
        async () =>
          (
            await request<Array<Record<string, any>>>(
              `${secondBase}/sessions/${encodeURIComponent(sessionId)}/events`,
              { headers: { authorization: `Bearer ${TOKEN}` } }
            )
          ).body,
        (events) =>
          Array.isArray(events) &&
          events.some(
            (event) =>
              event.type === "user/message" &&
              String(event.payload?.id ?? "").startsWith("task-wake-")
          ),
        60_000,
        100
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      const leadAfter = (
        await request<Array<Record<string, any>>>(
          `${secondBase}/sessions/${encodeURIComponent(sessionId)}/events`,
          { headers: { authorization: `Bearer ${TOKEN}` } }
        )
      ).body;
      expect(
        leadAfter.filter(
          (event) =>
            event.type === "user/message" &&
            String(event.payload?.id ?? "").startsWith("task-wake-")
        )
      ).toHaveLength(1);
    } finally {
      stopRequest?.();
      await first?.close().catch(() => undefined);
      await second?.close().catch(() => undefined);
      resetHarnessProcessState();
    }
  });
});

describe("the folders of the tasks of a team on the real server", () => {
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]> | undefined;
  let baseUrl = "";
  let repo = "";
  let workspaceId = "";
  let sessionId = "";
  let mainId = "";
  let stopBus: (() => void) | undefined;
  let leadProfile: any;
  let workerProfile: any;
  let correctionPlanned = false;
  let fakeDir = "";
  let savedPath: string | undefined;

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

  beforeAll(async () => {
    repo = join(rootDir, "repository");
    mkdirSync(repo, { recursive: true });
    writeFileSync(join(repo, "README.md"), "hello\n", "utf8");
    gitCommand(repo, "init", "-q", "-b", "main");
    gitCommand(repo, "config", "user.name", "Test User");
    gitCommand(repo, "config", "user.email", "test@example.com");
    gitCommand(repo, "add", ".");
    gitCommand(repo, "commit", "-q", "-m", "initial");
    fakeDir = join(rootDir, "pr-gh");
    const fakeBin = join(fakeDir, "bin");
    mkdirSync(fakeBin, { recursive: true });
    const script = join(fakeBin, "gh");
    writeFileSync(
      script,
      `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const cp = require("node:child_process");
const dir = process.env.FAKE_GH_DIR;
let stdin = "";
try { stdin = fs.readFileSync(0, "utf8"); } catch {}
fs.appendFileSync(path.join(dir, "calls.jsonl"), JSON.stringify({
  argv: process.argv.slice(2),
  stdin,
}) + "\\n");
const state = JSON.parse(fs.readFileSync(path.join(dir, "state.json"), "utf8"));
const gitOut = (args) => {
  try { return cp.execFileSync("git", args, { encoding: "utf8" }).trim(); }
  catch { return ""; }
};
const head = gitOut(["--git-dir", state.bare, "rev-parse", "refs/heads/" + state.branch]);
const mainHead = gitOut(["--git-dir", state.bare, "rev-parse", "refs/heads/main"]) || head;
const argv = process.argv.slice(2);
if (argv.includes("graphql")) {
  const request = JSON.parse(stdin || "{}");
  const query = String(request.query || "");
  if (query.includes("query PullRequest(")) {
    const failed = state.phase !== "merged";
    const check = {
      __typename: "CheckRun",
      databaseId: 7,
      name: "test",
      status: "COMPLETED",
      conclusion: failed ? "FAILURE" : "SUCCESS",
      startedAt: "2026-12-29T10:00:00Z",
      detailsUrl: "https://github.com/o/r/actions/runs/1/job/7",
      workflowRun: { workflow: { name: "CI" } },
    };
    const node = {
      number: 42,
      url: "https://github.com/o/r/pull/42",
      state: failed ? "OPEN" : "MERGED",
      mergeable: "MERGEABLE",
      reviewDecision: null,
      headRefOid: head,
      baseRefName: "main",
      author: { login: "alice" },
      mergeCommit: failed ? null : { oid: head },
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
    const exists = fs.existsSync(path.join(dir, "created"));
    process.stdout.write(JSON.stringify({ data: { repository: {
      nameWithOwner: "o/r",
      defaultBranchRef: { name: "main", target: { oid: mainHead } },
      headRef: { target: { oid: head || null } },
      typedBaseRef: { target: { oid: mainHead } },
      pullRequestTemplates: [],
      pullRequests: { nodes: exists ? [{
        number: 42,
        url: "https://github.com/o/r/pull/42",
        headRefName: state.branch,
        headRepository: { nameWithOwner: "o/r" },
      }] : [] },
      parent: null,
    } } }));
    process.exit(0);
  }
}
if (argv.includes("repos/o/r/pulls")) {
  fs.writeFileSync(path.join(dir, "created"), "");
  process.stdout.write(JSON.stringify({ number: 42, html_url: "https://github.com/o/r/pull/42" }));
  process.exit(0);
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

    const booted = await bootGitServer("orchestration-worktrees");
    server = booted.server;
    baseUrl = serverUrl(server);
    workspaceId = await createWorkspace(baseUrl, repo, TOKEN, "Worktree repo");

    const selector = await libService<{
      ensureReady(): Promise<void>;
      providerService: {
        enqueue(response: LlmOfflineResponse): void;
      };
    }>("harness-llm");
    await selector.ensureReady();
    const mock = selector.providerService;
    const bus = await libService<{
      register(
        channel: string,
        mode: string,
        handler: (payload: LlmRequest) => void
      ): () => void;
    }>("harness-event-bus");
    const profiles = await libService<any>("harness-agent-profiles");
    const hierarchies = await libService<any>("harness-agent-hierarchies");
    leadProfile = await profiles.create({
      name: "Lead One",
      description: "Leads the team",
      persona: "LEAD_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    workerProfile = await profiles.create({
      name: "Worker One",
      description: "Does the work",
      persona: "WORKER_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const team = await hierarchies.create({
      name: "Worktree team",
      rootAgentId: leadProfile.id,
      nodes: [
        { agentProfileId: workerProfile.id, parentAgentProfileId: leadProfile.id },
      ],
    });

    // The mock answers each request according to which run asked.
    stopBus = bus.register("agent/request", "serial", (payload: LlmRequest) => {
      const messages = payload.messages ?? [];
      const users = [...messages]
        .reverse()
        .filter((message) => message.role === "user")
        .map((message) => textContent(message.content))
        .join("\n");
      const toolDone = hasToolResult(messages);
      if (users.includes("needs more work")) {
        if (!correctionPlanned) {
          correctionPlanned = true;
          mock.enqueue({
            toolCalls: [
              {
                id: "call-fix-plan",
                name: "task_plan",
                arguments: JSON.stringify({
                  tasks: [
                    {
                      key: "fix",
                      title: "Fix the check",
                      description: "Fix a.txt",
                      agent: "worker-one",
                      kind: "code",
                    },
                  ],
                }),
              },
            ],
            finishReason: "tool-calls",
          });
        } else {
          mock.enqueue({ text: "Noted.", finishReason: "stop" });
        }
        return;
      }
      if (users.includes("Title: Write the file")) {
        if (toolDone) {
          mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
        } else {
          mock.enqueue({
            toolCalls: [
              {
                id: "call-write",
                name: "fs_write",
                arguments: JSON.stringify({ path: "a.txt", content: "hello\n" }),
              },
            ],
            finishReason: "tool-calls",
          });
        }
        return;
      }
      if (users.includes("Title: Fix the check")) {
        if (toolDone) {
          mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
        } else {
          mock.enqueue({
            toolCalls: [
              {
                id: "call-fix-file",
                name: "fs_write",
                arguments: JSON.stringify({ path: "a.txt", content: "fixed\n" }),
              },
            ],
            finishReason: "tool-calls",
          });
        }
        return;
      }
      if (users.includes("Fix the pull request")) {
        if (toolDone) {
          mock.enqueue({ text: "Noted.", finishReason: "stop" });
        } else {
          mock.enqueue({
            toolCalls: [
              {
                id: "call-pr-plan",
                name: "task_plan",
                arguments: JSON.stringify({
                  main: { title: "Fix the pull request", description: "Fix the pull request" },
                  tasks: [
                    {
                      key: "write",
                      title: "Write the file",
                      description: "Write a.txt",
                      agent: "worker-one",
                      kind: "code",
                    },
                  ],
                }),
              },
            ],
            finishReason: "tool-calls",
          });
        }
        return;
      }
      if (users.includes("Title: First file task")) {
        if (toolDone) {
          mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
        } else {
          mock.enqueue({
            toolCalls: [
              {
                id: "call-a",
                name: "fs_write",
                arguments: JSON.stringify({ path: "a.txt", content: "a\n" }),
              },
            ],
            finishReason: "tool-calls",
          });
        }
        return;
      }
      if (users.includes("Title: Second file task")) {
        if (toolDone) {
          mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
        } else {
          mock.enqueue({
            toolCalls: [
              {
                id: "call-b",
                name: "fs_write",
                arguments: JSON.stringify({ path: "b.txt", content: "b\n" }),
              },
            ],
            finishReason: "tool-calls",
          });
        }
        return;
      }
      if (users.includes("Ship the two files")) {
        if (toolDone) {
          mock.enqueue({ text: "Noted.", finishReason: "stop" });
        } else {
          mock.enqueue({
            toolCalls: [
              {
                id: "call-plan",
                name: "task_plan",
                arguments: JSON.stringify({
                  main: { title: "Ship two files", description: "Ship both files" },
                  tasks: [
                    {
                      key: "a",
                      title: "First file task",
                      description: "Write a.txt",
                      agent: "worker-one",
                      kind: "code",
                    },
                    {
                      key: "b",
                      title: "Second file task",
                      description: "Write b.txt",
                      agent: "worker-one",
                      kind: "code",
                      needs: ["a"],
                    },
                  ],
                }),
              },
            ],
            finishReason: "tool-calls",
          });
        }
        return;
      }
      mock.enqueue({ text: "Noted.", finishReason: "stop" });
    });

    const opened = await call("POST", "/orchestrations", {
      workspaceId,
      teamId: team.id,
      title: "Lead chat",
      worktrees: true,
    });
    expect(opened.status, opened.text).toBe(201);
    sessionId = opened.body.sessionId;
  });

  afterAll(async () => {
    stopBus?.();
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
    delete process.env.HARNESS__SANDBOX__MODE;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("two subtasks that change two files reach the base branch after the person approves", async () => {
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      { content: "Ship the two files" }
    );
    expect(sent.status, sent.text).toBe(201);
    const tasks = await libService<any>("harness-tasks");
    const settled = await waitFor(
      async () => {
        const all = (await tasks.list({})) as Array<Record<string, any>>;
        const main = all.find(
          (task) =>
            !task.parentId &&
            task.sessionId === sessionId &&
            task.status !== "cancelled"
        );
        return {
          main,
          subtasks: all.filter((task) => main && task.parentId === main.id),
        };
      },
      (value) =>
        value.main?.status === "in_review" &&
        value.main?.waiting?.on === "person" &&
        value.subtasks.length === 2 &&
        value.subtasks.every((task) => task.status === "done"),
      120_000,
      100
    );
    mainId = settled.main!.id;
    expect(settled.main?.worktree?.base).toBe("main");
    expect(existsSync(join(repo, "a.txt"))).toBe(false);
    expect(existsSync(join(repo, "b.txt"))).toBe(false);

    const approved = await call("POST", `/tasks/${mainId}/approve`, {});
    expect(approved.status, approved.text).toBe(201);
    expect(approved.body.status).toBe("done");
    expect(existsSync(join(repo, "a.txt"))).toBe(true);
    expect(existsSync(join(repo, "b.txt"))).toBe(true);
    const finished = await call("GET", `/tasks/${mainId}`);
    expect(finished.status, finished.text).toBe(200);
    const paths = (finished.body.finished?.files ?? []).map(
      (file: { path: string }) => file.path
    );
    expect(paths).toContain("a.txt");
    expect(paths).toContain("b.txt");
    expect(gitCommand(repo, "branch", "--list", "wt/*").trim()).toBe("");
    const worktrees = gitCommand(repo, "worktree", "list", "--porcelain")
      .split("\n")
      .filter((line) => line.startsWith("worktree "));
    expect(worktrees).toHaveLength(1);
  });

  it("a pull request with a failed check is corrected by the team, the commit reaches the remote, and the merge ends the task", async () => {
    correctionPlanned = false;
    const prRepo = join(rootDir, "pull-request-repository");
    const prBare = join(rootDir, "pull-request-remote.git");
    mkdirSync(prRepo, { recursive: true });
    writeFileSync(join(prRepo, "README.md"), "hello\n", "utf8");
    gitCommand(prRepo, "init", "-q", "-b", "main");
    gitCommand(prRepo, "config", "user.name", "Test User");
    gitCommand(prRepo, "config", "user.email", "test@example.com");
    gitCommand(prRepo, "add", ".");
    gitCommand(prRepo, "commit", "-q", "-m", "initial");
    gitCommand(rootDir, "init", "-q", "--bare", prBare);
    gitCommand(prRepo, "push", "-q", prBare, "main:refs/heads/main");
    gitCommand(prRepo, "remote", "add", "origin", "https://github.com/o/r.git");
    const prWorkspaceId = await createWorkspace(
      baseUrl,
      prRepo,
      TOKEN,
      "Pull request repo"
    );
    const hierarchies = await libService<any>("harness-agent-hierarchies");
    const team = await hierarchies.create({
      name: "Pull request team",
      rootAgentId: leadProfile.id,
      nodes: [
        {
          agentProfileId: workerProfile.id,
          parentAgentProfileId: leadProfile.id,
        },
      ],
      delivery: "pull-request",
      approveMain: "person",
    });
    const flow = await libService<any>("harness-task-flow");
    flow.configure({
      ...flow.settings(),
      followPullRequests: "fix",
      pullRequestSeconds: 1,
    });
    const openedOrchestration = await call("POST", "/orchestrations", {
      workspaceId: prWorkspaceId,
      teamId: team.id,
      title: "Pull request chat",
      worktrees: true,
    });
    expect(openedOrchestration.status, openedOrchestration.text).toBe(201);
    const prSessionId = openedOrchestration.body.sessionId as string;
    const stateFile = join(fakeDir, "state.json");
    const callsFile = join(fakeDir, "calls.jsonl");
    const repoService = await libService<any>("harness-git-repository");
    const original = repoService.gitRunner;
    repoService.useRunner({
      async run(argv: readonly string[], cwd: string, options?: Record<string, unknown>) {
        const program = argv[0] ?? "";
        if (program === "push") {
          return original.run(
            [
              "-c",
              `url.${prBare}.pushInsteadOf=https://github.com/o/r.git`,
              "-c",
              "protocol.file.allow=always",
              ...argv,
            ],
            cwd,
            options
          );
        }
        if (program === "fetch" || program === "ls-remote") {
          return original.run(
            [
              "-c",
              `url.${prBare}.insteadOf=https://github.com/o/r.git`,
              "-c",
              "protocol.file.allow=always",
              ...argv,
            ],
            cwd,
            options
          );
        }
        return original.run(argv, cwd, options);
      },
      dispose(): void {
        original.dispose();
      },
    });
    try {
      const sent = await call(
        "POST",
        `/sessions/${encodeURIComponent(prSessionId)}/messages`,
        { content: "Fix the pull request" }
      );
      expect(sent.status, sent.text).toBe(201);
      const tasks = await libService<any>("harness-tasks");
      const settled = await waitFor(
        async () => {
          const all = (await tasks.list({})) as Array<Record<string, any>>;
          const main = all.find(
            (task) =>
              !task.parentId &&
              task.sessionId === prSessionId &&
              task.status !== "cancelled"
          );
          return {
            main,
            subtasks: all.filter((task) => main && task.parentId === main.id),
          };
        },
        (value) =>
          value.main?.status === "in_review" &&
          value.main?.waiting?.on === "person" &&
          value.subtasks.length === 1 &&
          value.subtasks.every((task) => task.status === "done"),
        120_000,
        100
      );
      const prMainId = settled.main!.id;
      const branch = settled.main!.worktree.branch as string;
      writeFileSync(
        stateFile,
        JSON.stringify({ phase: "failed", bare: prBare, branch }),
        "utf8"
      );
      const approved = await call("POST", `/tasks/${prMainId}/approve`, {});
      expect(approved.status, approved.text).toBe(201);
      const opened = await waitFor(
        async () => tasks.get(prMainId),
        (task) =>
          task.pullRequest?.number === 42 &&
          task.waiting?.who === "pull-request" &&
          task.waiting?.on === "external",
        60_000,
        100
      );
      expect(opened.pullRequest.url).toBe("https://github.com/o/r/pull/42");
      const firstHead = gitCommand(prBare, "rev-parse", `refs/heads/${branch}`).trim();
      expect(firstHead).not.toBe("");
      const told = await waitFor(
        async () => tasks.wholeThread(prMainId),
        (rows: Array<Record<string, any>>) =>
          rows.some(
            (row) =>
              row.kind === "check" &&
              row.facts?.told === true &&
              row.facts?.result === "fail" &&
              String(row.text).includes("test")
          ),
        120_000,
        200
      );
      expect(told.some((row) => row.text.includes("CI / test"))).toBe(true);
      const secondHead = await waitFor(
        () => {
          const head = gitCommand(prBare, "rev-parse", `refs/heads/${branch}`).trim();
          return head !== firstHead ? head : "";
        },
        (head: string) => head !== "",
        120_000,
        200
      );
      const fixed = gitCommand(prBare, "show", `${secondHead}:a.txt`);
      expect(fixed).toBe("fixed\n");
      await waitFor(
        async () => tasks.wholeThread(prMainId),
        (rows: Array<Record<string, any>>) =>
          rows.some(
            (row) =>
              row.kind === "status" &&
              row.facts?.number === 42 &&
              row.facts?.pushed === secondHead
          ),
        120_000,
        200
      );
      writeFileSync(
        stateFile,
        JSON.stringify({ phase: "merged", bare: prBare, branch }),
        "utf8"
      );
      const done = await waitFor(
        async () => tasks.get(prMainId),
        (task) => task.status === "done",
        120_000,
        200
      );
      expect(done.status).toBe("done");
      const rows = (await tasks.wholeThread(prMainId)) as Array<Record<string, any>>;
      expect(
        rows.some(
          (row) =>
            row.kind === "merge" &&
            row.text === "Pull request #42 was merged"
        )
      ).toBe(true);
      const calls = readFileSync(callsFile, "utf8")
        .trim()
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as { argv: string[]; stdin: string });
      const creations = calls.filter((entry) =>
        entry.argv.includes("repos/o/r/pulls")
      );
      expect(creations).toHaveLength(1);
      expect(JSON.parse(creations[0]!.stdin)).toMatchObject({
        base: "main",
        head: branch,
        title: "Fix the pull request",
      });
      for (const entry of calls) {
        const query = String(JSON.parse(entry.stdin || "{}").query ?? "");
        const reading =
          entry.argv.includes("graphql") &&
          (query.includes("query PullRequest(") ||
            query.includes("query PullRequestState"));
        expect(
          Boolean(reading) || entry.argv.includes("repos/o/r/pulls"),
          `unexpected gh call: ${entry.argv.join(" ")}`
        ).toBe(true);
      }
      expect(
        calls.some((entry) =>
          String(JSON.parse(entry.stdin || "{}").query ?? "").includes(
            "query PullRequest("
          )
        )
      ).toBe(true);
    } finally {
      repoService.useRunner(original);
    }
  });
});
