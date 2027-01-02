import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import { FsReadTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import {
  bootSubagentGraph,
  teardownSubagentGraph,
  type SubagentTestGraph,
} from "../../../unit/core/subagent/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const owner = { headers: { "x-harness-owner": "alice" } } as any;

class ReadingLlm implements LlmServiceLike {
  readonly modelName = "mock-model";
  readonly requests: LlmRequest[] = [];
  constructor(private readonly path: string) {}
  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler
  ): Promise<LlmResponse> {
    this.requests.push(request);
    if (this.requests.length === 1) {
      return {
        message: {
          id: "assistant-read",
          role: "assistant",
          content: "",
          toolCalls: [
            {
              id: "call-read-parent-file",
              name: "fs_read",
              arguments: JSON.stringify({ path: this.path }),
            },
          ],
        },
        usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
        finishReason: "tool-calls",
        logprobs: [],
      };
    }
    const seen = JSON.stringify(request.messages);
    await onChunk({ type: "text-delta", text: seen });
    await onChunk({ type: "finish", reason: "stop" });
    return {
      message: { id: "assistant-done", role: "assistant", content: seen },
      usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
      finishReason: "stop",
      logprobs: [],
    };
  }
}

describe("attachment paths for spawned sub-agents", () => {
  let root: string;
  let workspace: string;
  let blobRoot: string;
  let service: AttachmentService;
  let dispose: () => void;
  let graph: SubagentTestGraph | undefined;
  let unregister: (() => void) | undefined;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-attachment-subagent-"));
    workspace = join(root, "workspace");
    blobRoot = join(workspace, ".harness", "attachments");
    mkdirSync(workspace, { recursive: true });
    service = new AttachmentService();
    dispose = await service.initialize(
      {},
      { adapter: "ram", alias: `attachment-subagent-${randomUUID()}`, blobRoot }
    );
  });

  afterEach(() => {
    unregister?.();
    unregister = undefined;
    if (graph) teardownSubagentGraph(graph);
    graph = undefined;
    dispose();
    rmSync(root, { recursive: true, force: true });
  });

  it("lets a spawned child and deeper descendants open the parent's attachment path but not another conversation's", async () => {
    const file = await service.upload(
      {
        filename: "parent.txt",
        contentType: "text/plain",
        data: Buffer.from("PARENT-ATTACHMENT-CONTENT", "utf8"),
      },
      owner
    );
    const parentPath = await service.readablePath("parent-session", file.id, owner);
    expect(parentPath).toBeDefined();

    const llm = new ReadingLlm(parentPath!);
    graph = await bootSubagentGraph({ llm });
    graph.tools.configure({
      guardMode: "auto",
      workspaceRoot: workspace,
      maxConcurrent: 1,
    });
    unregister = graph.tools.register(
      new FsReadTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot })
    );
    const parent = await graph.sessions.createSession({
      title: "parent",
      model: "mock-model",
      sessionId: "parent-session",
    });

    const spawned = await graph.subagents.spawn({
      parentSessionId: parent.sessionId,
      prompt: `read ${parentPath}`,
    });
    expect(spawned.content).toContain("PARENT-ATTACHMENT-CONTENT");

    const grandchild = await graph.sessions.createSession({
      title: "grandchild",
      model: "mock-model",
      origin: "subagent",
      parentSessionId: spawned.childSessionId,
    });
    const deep = await graph.tools.execute(grandchild.sessionId, [
      { id: "call-grandchild-read", name: "fs_read", args: { path: parentPath } },
    ]);
    expect(deep[0].isError).not.toBe(true);
    expect(deep[0].content).toContain("PARENT-ATTACHMENT-CONTENT");

    const stranger = await graph.sessions.createSession({
      title: "stranger",
      model: "mock-model",
    });
    const denied = await graph.tools.execute(stranger.sessionId, [
      { id: "call-stranger-read", name: "fs_read", args: { path: parentPath } },
    ]);
    expect(denied[0].isError).toBe(true);
    expect(denied[0].content).toContain("not readable from this conversation");
  });
});
