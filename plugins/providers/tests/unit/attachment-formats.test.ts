import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { MemoryBlobStoreService } from "@decaf-ts/integrations/blob/memory";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import * as core from "../../../../src/backend/core/llm/public";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  createChatCompletionsAdapter,
  createSdkAdapter,
} from "../../src/backend/adapters";
import { FormatServer } from "./formats-server";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_BYTES = Buffer.from(PNG_BASE64, "base64");
const NOTE_TEXT = "TOP-SECRET-NOTE-CONTENT-42";
const QUESTION = "What is in these files?";

type WireFormat =
  | "openai-completions"
  | "openai-responses"
  | "anthropic-messages"
  | "google-generative-ai";

interface RecordedRequest {
  body: Record<string, any>;
}

interface RecordingServer {
  url: string;
  requests: RecordedRequest[];
  close(): Promise<void>;
}

/** A chat-completions server recording each request body and answering an SSE text. */
async function chatCompletionsServer(): Promise<RecordingServer> {
  const requests: RecordedRequest[] = [];
  const server: Server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      requests.push({ body: raw ? JSON.parse(raw) : {} });
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(`data: ${JSON.stringify({ id: "1", model: "m", choices: [{ index: 0, delta: { content: "ok" } }] })}\n\n`);
      response.write(`data: ${JSON.stringify({ id: "1", model: "m", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
      response.write("data: [DONE]\n\n");
      response.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

const FORMATS: Array<{
  format: WireFormat;
  model: string;
  typed: string[];
}> = [
  { format: "openai-completions", model: "completions-test", typed: [""] },
  { format: "openai-responses", model: "gpt-test", typed: ["/v1"] },
  { format: "anthropic-messages", model: "claude-sonnet-4-5", typed: ["/api/anthropic"] },
  { format: "google-generative-ai", model: "gemini-3-flash", typed: ["/v1beta"] },
];

describe("attachments reach the model in every provider format", () => {
  let sessions: SessionLogService;
  let selector: LlmSelector;
  let attachments: AttachmentService;
  let disposeAttachments: () => void;
  const sessionAlias = `attachment-formats-${randomUUID()}`;

  beforeAll(async () => {
    new EventBus().clear();
    void new SystemPromptService();
    const tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot: process.cwd(), maxConcurrent: 1 });
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: sessionAlias });
    const blob = new MemoryBlobStoreService();
    await blob.initialize({ provider: "memory", sourceId: "attachment-formats", prefix: "" });
    attachments = new AttachmentService();
    disposeAttachments = await attachments.initialize(
      { store: blob },
      { adapter: "ram", alias: `attachment-formats-store-${randomUUID()}` }
    );
    selector = new LlmSelector();
    await selector.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
  });

  afterAll(() => {
    disposeAttachments();
    Adapter.unregister(sessionAlias);
  });

  const providerFor = (
    format: WireFormat,
    model: string,
    vision?: boolean
  ): { provider: () => new () => any; extra: Record<string, unknown> } => {
    const protocol = format === "openai-completions" ? undefined : format;
    const Base = protocol
      ? createSdkAdapter(core, protocol as never)
      : createChatCompletionsAdapter(core);
    class Keyed extends Base {
      resolveConfig(explicit: any): any {
        return {
          ...super.resolveConfig(explicit),
          apiKey: "key-of-the-row",
          ...(vision === undefined ? {} : { modelSettings: { [model]: { vision } } }),
        };
      }
    }
    return {
      provider: () => Keyed,
      extra: vision === undefined ? {} : { modelSettings: { [model]: { vision } } },
    };
  };

  it.each(FORMATS)(
    "$format delivers the image bytes and the text file content, keeps only references in the log, and repeats them on the next turn",
    async ({ format, model, typed }) => {
      const server: RecordingServer & { stop?: () => Promise<void>; reset?: () => void } =
        format === "openai-completions"
          ? await chatCompletionsServer()
          : (new FormatServer(format) as unknown as RecordingServer & {
              stop: () => Promise<void>;
              reset: () => void;
            });
      if (format !== "openai-completions") {
        await (server as unknown as FormatServer).start();
      }
      const providerId = `row-${format}-${randomUUID()}`;
      const { provider, extra } = providerFor(format, model);
      const dispose = selector.registerProvider({
        kind: "llm-provider",
        id: providerId,
        models: [model],
        baseUrl: `${server.url}${typed[0]}`,
        service: provider(),
        ...extra,
      } as never);
      try {
        const image = await attachments.upload({
          filename: "pixel.png",
          contentType: "image/png",
          data: PNG_BYTES,
        });
        const note = await attachments.upload({
          filename: "note.txt",
          contentType: "text/plain",
          data: Buffer.from(NOTE_TEXT, "utf8"),
        });
        const composed = await attachments.composeUserMessage({
          text: QUESTION,
          attachmentIds: [image.id, note.id],
        });
        const { sessionId } = await sessions.createSession({ title: "attachment format", model });
        const loop = new AgentLoopService();
        const options = { model: { provider: providerId, model }, maxSteps: 1 };
        const result = await loop.runTurn(
          sessionId,
          { content: QUESTION, id: composed.id, message: composed },
          options
        );
        expect(result.finishReason).toBe("stop");

        const history = await sessions.history(sessionId);
        const userEvent = history.find((event) => event.type === "user/message");
        expect(userEvent).toBeDefined();
        const logged = JSON.stringify(userEvent);
        expect(logged).not.toContain(PNG_BASE64);
        expect(logged).not.toContain(NOTE_TEXT);
        expect(logged).toContain(image.id);
        expect(logged).toContain(note.id);

        expect(server.requests.length).toBeGreaterThanOrEqual(1);
        const sent = JSON.stringify(server.requests[0]!.body);
        expect(sent).toContain(PNG_BASE64);
        expect(sent).toContain(NOTE_TEXT);

        await loop.runTurn(sessionId, "and now?", { model: { provider: providerId, model }, maxSteps: 1 });
        expect(server.requests.length).toBeGreaterThanOrEqual(2);
        const second = JSON.stringify(server.requests[1]!.body);
        expect(second).toContain(PNG_BASE64);
        expect(second).toContain(NOTE_TEXT);
      } finally {
        dispose();
        if (format === "openai-completions") await server.close();
        else await (server as unknown as FormatServer).stop();
      }
    }
  );

  it.each(FORMATS)(
    "$format tells the model when the chosen model accepts text only",
    async ({ format, model, typed }) => {
      const server: RecordingServer & { stop?: () => Promise<void>; reset?: () => void } =
        format === "openai-completions"
          ? await chatCompletionsServer()
          : (new FormatServer(format) as unknown as RecordingServer & {
              stop: () => Promise<void>;
              reset: () => void;
            });
      if (format !== "openai-completions") {
        await (server as unknown as FormatServer).start();
      }
      const providerId = `text-only-${format}-${randomUUID()}`;
      const { provider, extra } = providerFor(format, model, false);
      const dispose = selector.registerProvider({
        kind: "llm-provider",
        id: providerId,
        models: [model],
        baseUrl: `${server.url}${typed[0]}`,
        service: provider(),
        ...extra,
      } as never);
      try {
        const image = await attachments.upload({
          filename: "pixel.png",
          contentType: "image/png",
          data: PNG_BYTES,
        });
        const note = await attachments.upload({
          filename: "note.txt",
          contentType: "text/plain",
          data: Buffer.from(NOTE_TEXT, "utf8"),
        });
        const composed = await attachments.composeUserMessage({
          text: QUESTION,
          attachmentIds: [image.id, note.id],
        });
        const { sessionId } = await sessions.createSession({ title: "text only", model });
        const loop = new AgentLoopService();
        await loop.runTurn(
          sessionId,
          { content: QUESTION, id: composed.id, message: composed },
          { model: { provider: providerId, model }, maxSteps: 1 }
        );
        const sent = JSON.stringify(server.requests[0]!.body);
        expect(sent).not.toContain(PNG_BASE64);
        expect(sent).toContain(NOTE_TEXT);
        expect(sent).toContain("accepts text only");
      } finally {
        dispose();
        if (format === "openai-completions") await server.close();
        else await (server as unknown as FormatServer).stop();
      }
    }
  );
});
