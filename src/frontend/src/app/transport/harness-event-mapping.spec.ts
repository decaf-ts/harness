import { describe, expect, it } from "vitest";
import { HarnessTurnFolder } from "./harness-event-mapping";

describe("HarnessTurnFolder interrupted assistant message", () => {
  it("carries the interrupted state and durable id to the output envelope", () => {
    const folder = new HarnessTurnFolder("run-1");
    const event = {
      id: "session-1:9",
      sessionId: "session-1",
      seq: 9,
      type: "assistant/message",
      ts: 1000,
      payload: {
        interrupted: true,
        message: {
          id: "assistant-1",
          role: "assistant",
          content: [
            { type: "reasoning", text: "thought" },
            { type: "text", text: "half an answer" },
          ],
        },
      },
    };
    const durable = folder.foldFrame({ channel: "session/event", data: event } as never);
    expect(durable.envelopes).toEqual([]);
    const folded = folder.foldFrame({
      channel: "assistant/message",
      data: { ...event.payload, ts: event.ts },
    } as never);
    expect(folded.envelopes).toHaveLength(1);
    expect(folded.envelopes[0]!.payload).toMatchObject({
      durableMessageId: "session-1:9",
      response: "half an answer",
      interrupted: true,
      streaming: false,
    });
  });
});

describe("HarnessTurnFolder reserve partial text", () => {
  it("clears the text of a failed attempt when a request header starts the reserve", () => {
    const folder = new HarnessTurnFolder("run-1");
    folder.foldFrame({
      channel: "step/start",
      data: { turnId: "turn-1", step: 0, stepId: "turn-1:0" },
    } as never);
    const first = folder.foldFrame({
      channel: "llm/stream",
      data: { chunk: { type: "text-delta", text: "first attempt " } },
    } as never);
    expect(first.envelopes[0]!.payload).toMatchObject({
      response: "first attempt ",
    });
    const reset = folder.foldFrame({
      channel: "request/header",
      data: { provider: "b", model: "b-model" },
    } as never);
    expect(reset.envelopes[0]!.payload).toMatchObject({
      response: "",
      streaming: true,
    });
    const second = folder.foldFrame({
      channel: "llm/stream",
      data: { chunk: { type: "text-delta", text: "reserve answer" } },
    } as never);
    expect(second.envelopes[0]!.payload).toMatchObject({
      response: "reserve answer",
    });
  });
});
