/**
 * A local HTTP server that answers with the wire frames of the three APIs the AI SDK serves.
 * No request of a test reaches a real provider.
 */
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export type Format = "openai-responses" | "anthropic-messages" | "google-generative-ai";

export interface SeenRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: any;
}

/** What the server does with the next request; without one it answers {@link answerText}. */
export type Reply =
  | { frames: string[]; hang?: boolean }
  | { status: number; body?: string; headers?: Record<string, string> };

export class FormatServer {
  readonly requests: SeenRequest[] = [];
  readonly replies: Reply[] = [];
  private server!: Server;
  url = "";

  constructor(private readonly format: Format) {}

  async start(): Promise<this> {
    this.server = createServer((request, response) => {
      let raw = "";
      request.on("data", (chunk) => (raw += chunk));
      request.on("end", () => {
        this.requests.push({
          method: request.method ?? "",
          url: request.url ?? "",
          headers: request.headers,
          body: raw ? JSON.parse(raw) : undefined,
        });
        const reply = this.replies.shift() ?? { frames: answerText(this.format, "ok") };
        if ("status" in reply) {
          response.writeHead(reply.status, reply.headers ?? { "content-type": "application/json" });
          response.end(reply.body ?? "");
          return;
        }
        response.writeHead(200, { "content-type": "text/event-stream" });
        for (const frame of reply.frames) response.write(frame);
        if (!reply.hang) response.end();
      });
    });
    await new Promise<void>((done) => this.server.listen(0, "127.0.0.1", done));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  reset(): void {
    this.requests.length = 0;
    this.replies.length = 0;
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((done) => this.server.close(done));
  }
}

const data = (value: unknown): string => `data: ${JSON.stringify(value)}\n\n`;
const event = (value: { type: string } & Record<string, unknown>): string =>
  `event: ${value.type}\n${data(value)}`;

interface Turn {
  reasoning?: string;
  /** OpenAI Responses: the summaries of the one reasoning item, instead of `reasoning`. */
  summaries?: string[];
  text?: string;
  /** Arguments of one `ping` call, in the fragments the server sends. */
  call?: string[];
  /** The answer stopped at the output token limit (Anthropic and Responses). */
  cut?: boolean;
  /** The service tier the provider reports having served the request. */
  serviceTier?: string;
}

function anthropic(turn: Turn): string[] {
  const frames = [
    event({
      type: "message_start",
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-test",
        content: [],
        stop_reason: null,
        usage: {
          input_tokens: 10,
          cache_read_input_tokens: 4,
          cache_creation_input_tokens: 2,
          output_tokens: 1,
          ...(turn.serviceTier ? { service_tier: turn.serviceTier } : {}),
        },
      },
    }),
  ];
  let index = 0;
  const block = (start: Record<string, unknown>, deltas: Record<string, unknown>[]): void => {
    frames.push(event({ type: "content_block_start", index, content_block: start }));
    for (const delta of deltas) frames.push(event({ type: "content_block_delta", index, delta }));
    frames.push(event({ type: "content_block_stop", index }));
    index += 1;
  };
  if (turn.reasoning) {
    block({ type: "thinking", thinking: "", signature: "" }, [
      { type: "thinking_delta", thinking: turn.reasoning },
      { type: "signature_delta", signature: "SIGNED-THINKING" },
    ]);
  }
  if (turn.text) block({ type: "text", text: "" }, [{ type: "text_delta", text: turn.text }]);
  if (turn.call) {
    block(
      { type: "tool_use", id: "toolu_1", name: "ping", input: {} },
      turn.call.map((part) => ({ type: "input_json_delta", partial_json: part }))
    );
  }
  frames.push(
    event({
      type: "message_delta",
      delta: { stop_reason: turn.cut ? "max_tokens" : turn.call ? "tool_use" : "end_turn", stop_sequence: null },
      usage: { output_tokens: 7, ...(turn.serviceTier ? { service_tier: turn.serviceTier } : {}) },
    }),
    event({ type: "message_stop" })
  );
  return frames;
}

function responses(turn: Turn): string[] {
  const frames = [event({ type: "response.created", response: { id: "resp_1", created_at: 1, model: "gpt-test" } })];
  let output = 0;
  const summaries = turn.summaries ?? (turn.reasoning ? [turn.reasoning] : []);
  if (summaries.length) {
    const item = { type: "reasoning", id: "rs_1" };
    frames.push(
      event({ type: "response.output_item.added", output_index: output, item: { ...item, encrypted_content: null, summary: [] } })
    );
    summaries.forEach((delta, summary_index) => {
      const part = { item_id: "rs_1", output_index: output, summary_index };
      frames.push(
        event({ type: "response.reasoning_summary_part.added", ...part }),
        event({ type: "response.reasoning_summary_text.delta", ...part, delta }),
        event({ type: "response.reasoning_summary_part.done", ...part })
      );
    });
    frames.push(
      event({
        type: "response.output_item.done",
        output_index: output,
        item: {
          ...item,
          encrypted_content: "ENCRYPTED-REASONING",
          summary: summaries.map((text) => ({ type: "summary_text", text })),
        },
      })
    );
    output += 1;
  }
  if (turn.text) {
    const item = { type: "message", id: "msg_1", role: "assistant", phase: null };
    frames.push(
      event({ type: "response.output_item.added", output_index: output, item }),
      event({ type: "response.output_text.delta", item_id: "msg_1", output_index: output, content_index: 0, delta: turn.text }),
      event({
        type: "response.output_item.done",
        output_index: output,
        item: { ...item, status: "completed", content: [{ type: "output_text", text: turn.text, annotations: [] }] },
      })
    );
    output += 1;
  }
  if (turn.call) {
    const item = { type: "function_call", id: "fc_1", call_id: "call_1", name: "ping" };
    frames.push(event({ type: "response.output_item.added", output_index: output, item: { ...item, arguments: "" } }));
    for (const delta of turn.call) {
      frames.push(event({ type: "response.function_call_arguments.delta", item_id: "fc_1", output_index: output, delta }));
    }
    frames.push(
      event({
        type: "response.output_item.done",
        output_index: output,
        item: { ...item, arguments: turn.call.join(""), status: "completed" },
      })
    );
  }
  frames.push(
    event({
      type: turn.cut ? "response.incomplete" : "response.completed",
      response: {
        incomplete_details: turn.cut ? { reason: "max_output_tokens" } : null,
        ...(turn.serviceTier ? { service_tier: turn.serviceTier } : {}),
        usage: {
          input_tokens: 16,
          input_tokens_details: { cached_tokens: 4 },
          output_tokens: 7,
          output_tokens_details: { reasoning_tokens: 3 },
        },
      },
    })
  );
  return frames;
}

function gemini(turn: Turn): string[] {
  const candidate = (parts: unknown[], rest: Record<string, unknown> = {}): string =>
    data({ candidates: [{ content: { role: "model", parts }, index: 0, ...rest }], modelVersion: "gemini-test" });
  const frames: string[] = [];
  if (turn.reasoning) frames.push(candidate([{ text: turn.reasoning, thought: true }]));
  if (turn.text) frames.push(candidate([{ text: turn.text }]));
  if (turn.call) {
    frames.push(
      candidate([{ functionCall: { name: "ping", args: JSON.parse(turn.call.join("")) }, thoughtSignature: "SIGNED-THOUGHT" }])
    );
  }
  frames.push(
    data({
      candidates: [{ content: { role: "model", parts: [{ text: "" }] }, finishReason: "STOP", index: 0 }],
      usageMetadata: {
        promptTokenCount: 16,
        cachedContentTokenCount: 4,
        candidatesTokenCount: 4,
        thoughtsTokenCount: 3,
        totalTokenCount: 23,
        ...(turn.serviceTier ? { serviceTier: turn.serviceTier } : {}),
      },
    })
  );
  return frames;
}

const BUILDERS: Record<Format, (turn: Turn) => string[]> = {
  "openai-responses": responses,
  "anthropic-messages": anthropic,
  "google-generative-ai": gemini,
};

export const answerText = (format: Format, text: string): string[] => BUILDERS[format]({ text });

/** A text answer whose provider reports having served `serviceTier`. */
export const answerWithTier = (format: Format, text: string, serviceTier: string): string[] =>
  BUILDERS[format]({ text, serviceTier });

export const answerCall = (format: Format, summaries?: string[]): string[] =>
  BUILDERS[format]({ reasoning: "thinking it over", summaries, call: ['{"word":', '"hi"}'] });

/** A stream that stops in the middle of the first text. */
export const answerHalf = (format: Format): string[] => {
  const frames = BUILDERS[format]({ text: "half" });
  return frames.slice(0, format === "anthropic-messages" ? 3 : format === "openai-responses" ? 3 : 1);
};

/** A `ping` call whose arguments the token limit cut: after `fragments`, or before any. */
export const answerCut = (format: Format, fragments: string[] = ['{"word":"h']): string[] =>
  BUILDERS[format]({ text: "writing", call: fragments, cut: true });

/** A stream that stops while the model thinks, before any text. */
export const answerThinking = (format: Format): string[] =>
  BUILDERS[format]({ reasoning: "thinking it over" }).slice(0, format === "anthropic-messages" ? 3 : format === "openai-responses" ? 4 : 1);
