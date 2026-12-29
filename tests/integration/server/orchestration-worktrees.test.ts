/**
 * @module harness/tests/integration/server/orchestration-worktrees.test
 * @summary Two code subtasks of a team work in folders of their own and reach
 * the base branch of the repository after the person approves the main task.
 */
import "reflect-metadata";
import { existsSync } from "node:fs";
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
    const lead = await profiles.create({
      name: "Lead One",
      description: "Leads the team",
      persona: "LEAD_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const worker = await profiles.create({
      name: "Worker One",
      description: "Does the work",
      persona: "WORKER_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const team = await hierarchies.create({
      name: "Worktree team",
      rootAgentId: lead.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
    });

    // The mock answers each request according to which run asked.
    bus.register("agent/request", "serial", (payload: LlmRequest) => {
      const messages = payload.messages ?? [];
      const users = [...messages]
        .reverse()
        .filter((message) => message.role === "user")
        .map((message) => textContent(message.content))
        .join("\n");
      const toolDone = hasToolResult(messages);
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
});
