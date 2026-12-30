import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  GenuiFenceFeedbackService,
  GENUI_FENCE_REPAIR_EVENT,
} from "../../../../plugins/gen-ui/src/backend/services/GenuiFenceFeedbackService";
import {
  FENCE_REPAIR_MARKER_PREFIX,
  fenceFingerprint,
} from "../../../../plugins/gen-ui/src/backend/fences/feedback";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

class RecordingSessionApi {
  readonly messages: Array<{ sessionId: string; content: string }> = [];

  async sendMessage(
    sessionId: string,
    content: string
  ): Promise<{ queuedAt: number }> {
    this.messages.push({ sessionId, content });
    return { queuedAt: Date.now() };
  }
}

const invalidReply = (body: string, label = "decaf-ui"): string =>
  `Here is the UI:\n\n\`\`\`${label}\n${body}\n\`\`\`\n`;
const validReply = [
  "Here is the UI:",
  "",
  "```decaf-ui",
  '{"items":[{"type":"text","content":"ok"}]}',
  "```",
  "",
].join("\n");

describe("GenuiFenceFeedbackService (real RAM session log + real event bus)", () => {
  let sessions: SessionLogService;
  let api: RecordingSessionApi;
  let feedback: GenuiFenceFeedbackService;

  beforeAll(async () => {
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `genui-fence-feedback-unit-${randomUUID()}`,
    });
    api = new RecordingSessionApi();
    Injectables.register(api, Symbol.for("harness-session-api"), {
      singleton: true,
    }, true);
    feedback = new GenuiFenceFeedbackService();
  });

  beforeEach(() => {
    feedback.configure(true);
    api.messages.length = 0;
  });

  async function openSession(title: string): Promise<string> {
    const session = await sessions.createSession({ title });
    return session.sessionId;
  }

  async function appendAssistantReply(
    sessionId: string,
    content: string
  ): Promise<void> {
    await sessions.append(sessionId, "assistant/message", {
      message: {
        id: `assistant-${randomUUID()}`,
        role: "assistant",
        content,
      },
    });
  }

  async function repairEvents(
    sessionId: string
  ): Promise<Array<Record<string, any>>> {
    const history = await sessions.history(sessionId);
    return history.filter((event) => event.type === GENUI_FENCE_REPAIR_EVENT);
  }

  it("records one correction per fence body and suppresses a repeat of the same body", async () => {
    const sessionId = await openSession("ledger repeat");
    const body = "not json alpha";

    await appendAssistantReply(sessionId, invalidReply(body));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-1" })
    ).resolves.toBe(true);

    const afterFirst = await repairEvents(sessionId);
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0].payload.fingerprints).toEqual([
      fenceFingerprint(body),
    ]);
    expect(afterFirst[0].payload.source).toBe(
      "plugin:@decaf-ts/harness-genui"
    );
    expect(api.messages).toHaveLength(1);
    expect(api.messages[0].sessionId).toBe(sessionId);
    expect(api.messages[0].content.startsWith(FENCE_REPAIR_MARKER_PREFIX)).toBe(
      true
    );

    await appendAssistantReply(sessionId, invalidReply(body));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-2" })
    ).resolves.toBe(false);

    expect(await repairEvents(sessionId)).toHaveLength(1);
    expect(api.messages).toHaveLength(1);
  });

  it("still corrects a different fence body inside the same repair sequence", async () => {
    const sessionId = await openSession("ledger different bodies");

    await appendAssistantReply(sessionId, invalidReply("not json alpha"));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-1" })
    ).resolves.toBe(true);

    await appendAssistantReply(sessionId, invalidReply("not json beta"));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-2" })
    ).resolves.toBe(true);

    const repairs = await repairEvents(sessionId);
    expect(repairs.map((event) => event.payload.fingerprints[0])).toEqual([
      fenceFingerprint("not json alpha"),
      fenceFingerprint("not json beta"),
    ]);
    expect(api.messages).toHaveLength(2);
  });

  it("never corrects a cancelled turn", async () => {
    const sessionId = await openSession("cancelled turn");

    await appendAssistantReply(sessionId, invalidReply("not json alpha"));
    await expect(
      feedback.handleTurnStopping({
        sessionId,
        turnId: "turn-1",
        cancelled: true,
      })
    ).resolves.toBe(false);

    expect(await repairEvents(sessionId)).toHaveLength(0);
    expect(api.messages).toHaveLength(0);
  });

  it("suppresses a second correction for the same turn", async () => {
    const sessionId = await openSession("same turn");

    await appendAssistantReply(sessionId, invalidReply("not json alpha"));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-1" })
    ).resolves.toBe(true);

    // A second assistant message inside the same turn carries a new failing
    // body, so the per-body ledger cannot be what suppresses the correction.
    await appendAssistantReply(sessionId, invalidReply("not json beta"));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-1" })
    ).resolves.toBe(false);

    expect(await repairEvents(sessionId)).toHaveLength(1);
    expect(api.messages).toHaveLength(1);
  });

  it("does not correct a failure-free turn and ends the repair sequence", async () => {
    const sessionId = await openSession("failure-free turn");
    const body = "not json alpha";

    await appendAssistantReply(sessionId, invalidReply(body));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-1" })
    ).resolves.toBe(true);

    await appendAssistantReply(sessionId, validReply);
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-2" })
    ).resolves.toBe(false);
    expect(await repairEvents(sessionId)).toHaveLength(1);
    expect(api.messages).toHaveLength(1);

    await appendAssistantReply(sessionId, invalidReply(body));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-3" })
    ).resolves.toBe(true);

    expect(await repairEvents(sessionId)).toHaveLength(2);
    expect(api.messages).toHaveLength(2);
  });

  it("still corrects an invalid legacy dsh-ui fence", async () => {
    const sessionId = await openSession("legacy fence");

    await appendAssistantReply(sessionId, invalidReply("not json legacy", "dsh-ui"));
    await expect(
      feedback.handleTurnStopping({ sessionId, turnId: "turn-1" })
    ).resolves.toBe(true);

    expect(await repairEvents(sessionId)).toHaveLength(1);
    expect(api.messages).toHaveLength(1);
  });
});
