import "reflect-metadata";
import {
  QuestionSeatOccupiedError,
  TerminalRequestCancelledError,
} from "../../../../plugins/terminal/src/shared/errors";
import {
  TERMINAL_QUESTION_PROVIDER_ID,
  TerminalQuestionsService,
  tagVerifiedQuestionProvider,
  type TerminalQuestionProvider,
} from "../../../../plugins/terminal/src/backend/services/TerminalQuestionsService";
import { TerminalInteractionService } from "../../../../plugins/terminal/src/backend/services/TerminalInteractionService";
import type {
  TerminalQuestionRequest,
  TerminalQuestionResult,
} from "../../../../plugins/terminal/src/shared/interactions";
import { captureRejection, nextTick } from "../../core/helpers";
import { waitFor } from "../../core/tools/support";
import {
  bootTerminalUnit,
  openSession,
  resetTerminalServices,
  type TerminalUnitContext,
} from "./support";
import { describe, it, expect, beforeEach, beforeAll } from "vitest";

function provider(
  id: string,
  ask: TerminalQuestionProvider["ask"] = async () => ({ answers: [] })
): TerminalQuestionProvider {
  return { id, ask };
}

describe("TerminalQuestionsService (exclusive seat + real interaction service)", () => {
  let context: TerminalUnitContext;
  let questions: TerminalQuestionsService;
  let interactions: TerminalInteractionService;

  beforeAll(async () => {
    context = await bootTerminalUnit("terminal-questions-unit");
  });

  beforeEach(() => {
    resetTerminalServices();
    interactions = new TerminalInteractionService();
    interactions.configure({
      questionTimeoutMs: 2000,
      approvalTimeoutMs: 2000,
    });
    questions = new TerminalQuestionsService();
  });

  it("lets the first provider claim the exclusive seat and refuses a second one", () => {
    const first = provider("custom-provider");
    expect(questions.registerProvider(first)).toEqual({
      claimed: true,
      action: "claimed",
      incumbentId: "custom-provider",
      verified: true,
    });

    const decision = questions.registerProvider(provider("other-provider"));
    expect(decision.claimed).toBe(false);
    expect(decision.incumbentId).toBe("custom-provider");
    expect(decision.verified).toBe(false);
    expect(decision.action).toBe("alert");
    expect(questions.incumbent()).toBe("custom-provider");
  });

  it("alerts instead of silently yielding to an unverified whitelisted incumbent", () => {
    questions.registerProvider(provider(TERMINAL_QUESTION_PROVIDER_ID));

    const decision = questions.registerProvider(provider("second-provider"));
    expect(decision.claimed).toBe(false);
    expect(decision.action).toBe("alert-unverified");
    expect(decision.verified).toBe(false);
    expect(decision.incumbentId).toBe(TERMINAL_QUESTION_PROVIDER_ID);
  });

  it("treats a privately tagged harness provider as verified and yields silently", () => {
    const first = provider(TERMINAL_QUESTION_PROVIDER_ID);
    tagVerifiedQuestionProvider(first);
    questions.registerProvider(first);

    const decision = questions.registerProvider(provider("second-provider"));
    expect(decision).toEqual({
      claimed: false,
      action: "silent",
      incumbentId: TERMINAL_QUESTION_PROVIDER_ID,
      verified: true,
    });
  });

  it("dispatches a terminal/seat alert and keeps the incumbent answering", async () => {
    const seatEvents: Array<Record<string, any>> = [];
    const subscription = context.bus
      .observable<Record<string, any>>("terminal/seat")
      .subscribe((event) => seatEvents.push(event));

    let incumbentCalls = 0;
    const incumbent = provider("custom-provider", async () => {
      incumbentCalls += 1;
      return { answers: [{ selected: ["incumbent"] }] };
    });
    questions.registerProvider(incumbent);

    let challengerCalls = 0;
    questions.registerProvider(
      provider("challenger", async () => {
        challengerCalls += 1;
        return { answers: [{ selected: ["challenger"] }] };
      })
    );

    await nextTick();
    expect(seatEvents[0]).toMatchObject({
      action: "alert",
      incumbentId: "custom-provider",
      providerId: "challenger",
    });

    const request: TerminalQuestionRequest = {
      questions: [{ question: "Who answers?" }],
    };
    const result = await questions.ask("session-seat", request);
    expect(result.answers).toEqual([{ selected: ["incumbent"] }]);
    expect(incumbentCalls).toBe(1);
    expect(challengerCalls).toBe(0);

    subscription.unsubscribe();
  });

  it("routes ask to the incumbent with the session id attached", async () => {
    const seen: Array<{
      request: TerminalQuestionRequest & { sessionId: string };
      options?: { timeoutMs?: number; signal?: AbortSignal };
    }> = [];
    const incumbent = provider(
      "incumbent",
      async (request, options): Promise<TerminalQuestionResult> => {
        seen.push({ request, options });
        return { answers: [{ selected: ["A"] }] };
      }
    );
    questions.registerProvider(incumbent);

    const result = await questions.ask(
      "session-routing",
      { questions: [{ question: "Pick", options: [{ label: "A" }] }] },
      { timeoutMs: 1234 }
    );

    expect(result.answers).toEqual([{ selected: ["A"] }]);
    expect(seen).toHaveLength(1);
    expect(seen[0].request.sessionId).toBe("session-routing");
    expect(seen[0].options?.timeoutMs).toBe(1234);
  });

  it("fails closed with QuestionSeatOccupiedError when no provider holds the seat", async () => {
    const error = await captureRejection(
      questions.ask("session-empty", { questions: [{ question: "Anyone?" }] })
    );
    expect(error).toBeInstanceOf(QuestionSeatOccupiedError);
    expect((error as Error).message).toContain("No terminal user-question provider");
  });

  it("parks a real interaction from askAsProvider and resolves the ordered answers", async () => {
    const session = await openSession(context.sessions, "askAsProvider");

    const pending = questions.askAsProvider({
      sessionId: session.sessionId,
      questions: [
        { question: "First?" },
        { question: "Second?", options: [{ label: "yes" }, { label: "no" }] },
      ],
    });

    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
      (rows) => rows.length === 1
    );
    expect(row.kind).toBe("question");
    expect(row.payload.questions).toHaveLength(2);

    await interactions.submit(row.id, {
      answer: {
        answers: [
          { selected: [], custom: "custom text" },
          { selected: ["yes"] },
        ],
      },
    });

    const result = await pending;
    expect(result.answers).toEqual([
      { selected: [], custom: "custom text" },
      { selected: ["yes"] },
    ]);

    const history = await context.sessions.history(session.sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "terminal/question",
      "terminal/answer",
    ]);
  });

  it("surfaces a cancelled interaction as TerminalRequestCancelledError", async () => {
    const session = await openSession(context.sessions, "askAsProvider cancel");

    const pending = questions.askAsProvider({
      sessionId: session.sessionId,
      questions: [{ question: "Cancel me?" }],
    });
    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
      (rows) => rows.length === 1
    );

    await interactions.cancel(row.id, "user cancelled");

    const error = await captureRejection(pending);
    expect(error).toBeInstanceOf(TerminalRequestCancelledError);
  });
});
