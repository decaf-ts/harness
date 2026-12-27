import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  InteractionConflictError,
  InteractionValidationError,
} from "../../../../src/backend/core/interaction/errors";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import type { InteractionQuestion } from "../../../../src/backend/core/interaction/types";
import { captureRejection } from "../helpers";
import { bootInteractionUnit, type InteractionUnitContext } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const QUESTIONS: InteractionQuestion[] = [
  {
    id: "q1",
    question: "Which colour?",
    options: [{ label: "red" }, { label: "blue" }],
  },
  {
    id: "q2",
    question: "Any notes?",
    header: "Notes",
    multiSelect: true,
  },
];

describe("InteractionService structured question validation", () => {
  let interactions: InteractionService;
  let sessionId: string;
  let context: InteractionUnitContext;

  beforeEach(async () => {
    context = await bootInteractionUnit("interaction-validation");
    sessionId = `session-${randomUUID()}`;
    await context.sessions.createSession({ sessionId });
    interactions = new InteractionService();
    await interactions.initialize({
      adapter: "ram",
      alias: `harness-interaction-validation-${randomUUID()}`,
    });
  });

  afterEach(async () => {
    await interactions.dispose();
  });

  it("rejects malformed answers with InteractionValidationError", async () => {
    const created = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: QUESTIONS },
    });

    const invalid: Array<{ label: string; answers: unknown }> = [
      { label: "wrong count", answers: [] },
      {
        label: "invalid option label",
        answers: [
          { id: "q1", selected: ["purple"] },
          { id: "q2", selected: [] },
        ],
      },
      {
        label: "multi-select on single-select question",
        answers: [
          { id: "q1", selected: ["red", "blue"] },
          { id: "q2", selected: [] },
        ],
      },
      {
        label: "non-string selected entry",
        answers: [
          { id: "q1", selected: [123] },
          { id: "q2", selected: [] },
        ],
      },
      {
        label: "mismatched question id",
        answers: [
          { id: "nope", selected: ["red"] },
          { id: "q2", selected: [] },
        ],
      },
      { label: "non-array answers", answers: "red" },
    ];

    for (const { label, answers } of invalid) {
      const error = await captureRejection(
        interactions.submit(created.id, { answer: { answers } })
      );
      if (!(error instanceof InteractionValidationError)) {
        throw new Error(
          `${label}: expected InteractionValidationError, got ${String(error)}`
        );
      }
    }

    const stillPending = await interactions.read(created.id);
    expect(stillPending.status).toBe("pending");
    expect(await interactions.listPending(sessionId)).toHaveLength(1);
  });

  it("settles a valid submission and rejects a second submit with InteractionConflictError", async () => {
    const created = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: QUESTIONS },
    });
    const answers = [
      { id: "q1", selected: ["blue"] },
      { id: "q2", selected: [], custom: "ship it" },
    ];

    const snapshot = await interactions.submit(created.id, {
      answer: { answers },
    });
    expect(snapshot.status).toBe("answered");
    expect(snapshot.answer).toEqual({ answers });

    const read = await interactions.read(created.id);
    expect(read.status).toBe("answered");
    expect(read.answer).toEqual({ answers });
    expect(await interactions.listPending(sessionId)).toEqual([]);

    const conflict = await captureRejection(
      interactions.submit(created.id, { answer: { answers } })
    );
    expect(conflict).toBeInstanceOf(InteractionConflictError);
  });
});
