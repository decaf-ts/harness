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
import { request, serverUrl } from "./server-support";
import {
  bootGitServer,
  createWorkspace,
  gitCommand,
} from "./git-server-support";
import { libService } from "./terminal-server-support";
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
