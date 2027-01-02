import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { MemoryBlobStoreService } from "@decaf-ts/integrations/blob/memory";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  AgentLoopService,
  type LlmServiceLike,
} from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

class CapturingLlm implements LlmServiceLike {
  readonly modelName = "capture-model";
  readonly requests: LlmRequest[] = [];

  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler
  ): Promise<LlmResponse> {
    this.requests.push(request);
    await onChunk({ type: "text-delta", text: "ok" });
    return {
      message: {
        id: `assistant-${randomUUID()}`,
        role: "assistant",
        content: "ok",
      },
      usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
      finishReason: "stop",
      logprobs: [],
    };
  }
}

describe("attachment -> LLM message integration (AgentLoopService.runTurn with a capturing LlmServiceLike)", () => {
  const workspaceRoot = process.cwd();
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let attachments: AttachmentService;
  let adapterAlias: string;
  let disposeAttachments: () => void;
  let sessionId: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    adapterAlias = `harness-attachment-llm-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    void new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    loop = new AgentLoopService();

    const blob = new MemoryBlobStoreService();
    await blob.initialize({
      provider: "memory",
      sourceId: "attachment-llm-test",
      prefix: "",
    });
    attachments = new AttachmentService();
    disposeAttachments = await attachments.initialize(
      { store: blob },
      { adapter: "ram", alias: `attachment-llm-${randomUUID()}` }
    );

    const session = await sessions.createSession({
      title: "attachment turn",
      model: "capture-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    disposeAttachments();
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  it("delivers an uploaded image as an image_url block and carries the safe projection on the LLM request", async () => {
    const png = Buffer.from(PNG_BASE64, "base64");

    const uploaded = await attachments.upload({
      filename: "pixel.png",
      contentType: "image/png",
      data: png,
    });

    const composed = await attachments.composeUserMessage({
      text: "describe this image",
      attachmentIds: [uploaded.id],
    });

    const composedBlocks = composed.content as Array<Record<string, any>>;
    const composedImage = composedBlocks.find((block) => block.type === "image");
    expect(composedImage).toBeDefined();
    expect(composedImage?.attachment).toMatchObject({
      id: uploaded.id,
      filename: "pixel.png",
      contentType: "image/png",
      sha256: uploaded.sha256,
    });
    expect(JSON.stringify(composed)).not.toContain(png.toString("base64"));
    expect(composed.attachments?.[0]?.id).toBe(uploaded.id);
    expect("storageKey" in (composed.attachments?.[0] ?? {})).toBe(false);
    expect("owner" in (composed.attachments?.[0] ?? {})).toBe(false);

    const llm = new CapturingLlm();
    const result = await loop.runTurn(
      sessionId,
      { content: "describe this image", id: composed.id, message: composed },
      { llm, model: "capture-model", maxSteps: 1 }
    );

    expect(result.finishReason).toBe("stop");
    expect(llm.requests.length).toBe(1);

    const request = llm.requests[0]!;
    const userMessage = request.messages?.find(
      (message) => message.id === composed.id
    );
    expect(userMessage).toBeDefined();

    const contentBlocks = userMessage!.content as Array<Record<string, any>>;
    expect(Array.isArray(contentBlocks)).toBe(true);
    const imageBlock = contentBlocks.find((block) => block.type === "image_url");
    expect(imageBlock).toBeDefined();
    expect(imageBlock?.image_url?.url).toBe(
      `data:image/png;base64,${png.toString("base64")}`
    );

    const carried = (userMessage as Record<string, any>).attachments as Array<
      Record<string, any>
    >;
    expect(Array.isArray(carried)).toBe(true);
    expect(carried[0]?.id).toBe(uploaded.id);
    expect(carried[0]?.sha256).toBe(uploaded.sha256);
    expect("storageKey" in carried[0]!).toBe(false);
    expect("owner" in carried[0]!).toBe(false);
  });
});
