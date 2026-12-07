/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 3, projection half): the pure projection/validation core
 * in `composer-question-card.ts` — option/question normalization and malformed
 * drops, status filtering, plan-review detection, actionable/expired derivation,
 * countdown formatting, answer validation/building, and actionable-first
 * ordering. No Angular, no DOM, no wall clock.
 */
import {
  buildComposerQuestionAnswer,
  composerQuestionCard,
  composerQuestionCards,
  composerQuestionExpired,
  composerQuestionRemainingMs,
  composerQuestionsOfPayload,
  formatComposerQuestionCountdown,
  isComposerQuestionActionable,
  nextComposerQuestion,
  validateComposerQuestionAnswers,
  type ComposerQuestionCard,
  type ComposerQuestionSnapshotLike,
} from "../../../../src/client/app/pages/chat/composer/composer-question-card";

function snapshot(
  overrides: Partial<ComposerQuestionSnapshotLike> = {}
): ComposerQuestionSnapshotLike {
  return {
    id: "q1",
    sessionId: "s1",
    kind: "question",
    status: "pending",
    payload: { questions: [{ question: "Pick one", options: ["A", "B"] }] },
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function cardWith(
  questions: unknown[],
  overrides: Partial<ComposerQuestionSnapshotLike> = {}
): ComposerQuestionCard {
  const card = composerQuestionCard(
    snapshot({ payload: { questions }, ...overrides })
  );
  if (!card) throw new Error("expected a projected question card");
  return card;
}

describe("composerQuestionsOfPayload", () => {
  it("normalizes option objects and bare strings", () => {
    const questions = composerQuestionsOfPayload({
      questions: [
        {
          question: "Q1",
          header: "Header",
          options: [
            "A",
            { label: " B ", description: "because" },
            { label: "" },
            42,
            null,
            { description: "no label" },
          ],
          multiSelect: true,
          secret: true,
        },
      ],
    });
    expect(questions).toEqual([
      {
        question: "Q1",
        header: "Header",
        options: [
          { label: "A" },
          { label: "B", description: "because" },
        ],
        multiSelect: true,
        secret: true,
      },
    ]);
  });

  it("drops malformed questions and empty payloads", () => {
    expect(
      composerQuestionsOfPayload({
        questions: [
          { question: "   " },
          "not-an-object",
          { options: ["A"] },
          { question: "Kept" },
        ],
      })
    ).toEqual([{ question: "Kept" }]);
    expect(composerQuestionsOfPayload(undefined)).toEqual([]);
    expect(composerQuestionsOfPayload({})).toEqual([]);
  });
});

describe("composerQuestionCard", () => {
  it("projects a pending question card", () => {
    const card = composerQuestionCard(snapshot(), 2000);
    expect(card).toEqual({
      id: "q1",
      sessionId: "s1",
      status: "pending",
      questions: [{ question: "Pick one", options: [{ label: "A" }, { label: "B" }] }],
      createdAt: 1000,
      updatedAt: 1000,
      planReview: false,
      expired: false,
    });
  });

  it("drops snapshots that are not questions or carry no questions", () => {
    expect(composerQuestionCard(snapshot({ kind: "approval" }), 2000)).toBeNull();
    expect(
      composerQuestionCard(snapshot({ payload: { questions: [] } }), 2000)
    ).toBeNull();
    expect(
      composerQuestionCard(snapshot({ payload: { questions: [{ question: " " }] } }), 2000)
    ).toBeNull();
  });

  it("marks a plan-review card from the payload flag or kind", () => {
    expect(
      composerQuestionCard(snapshot({ payload: { planReview: true, questions: [{ question: "Q" }] } }), 2000)
        ?.planReview
    ).toBe(true);
    expect(
      composerQuestionCard(snapshot({ payload: { kind: "plan-review", questions: [{ question: "Q" }] } }), 2000)
        ?.planReview
    ).toBe(true);
  });

  it("derives the expired flag from the injected clock", () => {
    const base = snapshot({ expiresAt: 1500 });
    expect(composerQuestionCard(base, 1499)?.expired).toBe(false);
    expect(composerQuestionCard(base, 1500)?.expired).toBe(true);
  });
});

describe("expiry helpers", () => {
  it("computes expiry, remaining time, and actionability", () => {
    expect(composerQuestionExpired({ expiresAt: 1000 }, 1000)).toBe(true);
    expect(composerQuestionExpired({ expiresAt: 1000 }, 999)).toBe(false);
    expect(composerQuestionExpired({}, 999)).toBe(false);

    expect(composerQuestionRemainingMs({ expiresAt: 1500 }, 1000)).toBe(500);
    expect(composerQuestionRemainingMs({ expiresAt: 500 }, 1000)).toBe(0);
    expect(composerQuestionRemainingMs({}, 1000)).toBeNull();

    const pending = cardWith([{ question: "Q" }]);
    expect(isComposerQuestionActionable(pending, 1000)).toBe(true);
    expect(isComposerQuestionActionable(pending, 0)).toBe(true);
    const answered = cardWith([{ question: "Q" }], { status: "answered" });
    expect(isComposerQuestionActionable(answered, 1000)).toBe(false);
    const expiring = cardWith([{ question: "Q" }], { expiresAt: 900 });
    expect(isComposerQuestionActionable(expiring, 1000)).toBe(false);
  });
});

describe("formatComposerQuestionCountdown", () => {
  it("formats seconds, minutes, and clamps negatives", () => {
    expect(formatComposerQuestionCountdown(42000)).toBe("42s");
    expect(formatComposerQuestionCountdown(65000)).toBe("1m 05s");
    expect(formatComposerQuestionCountdown(60000)).toBe("1m 00s");
    expect(formatComposerQuestionCountdown(125000)).toBe("2m 05s");
    expect(formatComposerQuestionCountdown(0)).toBe("0s");
    expect(formatComposerQuestionCountdown(-5000)).toBe("0s");
    expect(formatComposerQuestionCountdown(999)).toBe("1s");
    expect(formatComposerQuestionCountdown(1000)).toBe("1s");
    expect(formatComposerQuestionCountdown(1001)).toBe("2s");
  });
});

describe("answer validation and construction", () => {
  const card = cardWith([
    { question: "First", options: ["A", "B"] },
    { question: "Second", options: ["C", "D"] },
  ]);

  it("requires every question to have a selection or non-blank custom text", () => {
    expect(validateComposerQuestionAnswers(card, [[], []], ["", ""])).toBe(false);
    expect(validateComposerQuestionAnswers(card, [["A"], []], ["", ""])).toBe(false);
    expect(validateComposerQuestionAnswers(card, [["A"], []], ["", " custom "])).toBe(
      true
    );
    expect(validateComposerQuestionAnswers(card, [["A"], ["C"]], ["", ""])).toBe(
      true
    );
    expect(validateComposerQuestionAnswers(card, [["A"], []], ["", "   "])).toBe(
      false
    );
  });

  it("builds {selected} and {selected, custom} answers in question order", () => {
    expect(
      buildComposerQuestionAnswer(card, [["A"], []], ["", "typed"])
    ).toEqual({
      answers: [{ selected: ["A"] }, { selected: [], custom: "typed" }],
    });
    expect(
      buildComposerQuestionAnswer(card, [["A", "B"], ["D"]], ["", ""])
    ).toEqual({
      answers: [
        { selected: ["A", "B"] },
        { selected: ["D"] },
      ],
    });
  });

  it("returns null for an incomplete answer", () => {
    expect(buildComposerQuestionAnswer(card, [["A"], []], ["", ""])).toBeNull();
  });
});

describe("composerQuestionCards ordering", () => {
  const now = 1000;
  const snapshots: ComposerQuestionSnapshotLike[] = [
    snapshot({
      id: "expired",
      status: "pending",
      expiresAt: 500,
      createdAt: 1,
    }),
    snapshot({ id: "active", status: "pending", createdAt: 2 }),
    snapshot({ id: "answered", status: "answered", createdAt: 0 }),
    snapshot({ id: "approval", kind: "approval", createdAt: 3 }),
    snapshot({ id: "empty", payload: { questions: [] }, createdAt: 4 }),
  ];

  it("drops non-questions and puts actionable pending cards first, then by creation", () => {
    const cards = composerQuestionCards(snapshots, now);
    expect(cards.map((card) => card.id)).toEqual([
      "active",
      "answered",
      "expired",
    ]);
  });

  it("surfaces the next actionable card, or null", () => {
    const cards = composerQuestionCards(snapshots, now);
    expect(nextComposerQuestion(cards, now)?.id).toBe("active");
    expect(nextComposerQuestion([], now)).toBeNull();
  });
});
