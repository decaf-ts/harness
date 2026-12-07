/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 3, controller half): `ComposerQuestionController` driven
 * through an in-memory fake transport and an injected clock — load projection,
 * answer/cancel round-trips, error surfacing, in-flight guard, stale-generation
 * drops, expiry recomputation, subscription/disposal, and defensive snapshots.
 * No Angular, no DOM, no real timers.
 */
import type { TerminalQuestionResult } from "@decaf-ts/for-angular/terminal";
import {
  ComposerQuestionController,
  emptyComposerQuestionState,
  type ComposerQuestionControllerState,
  type ComposerQuestionSnapshotLike,
} from "../../../../src/client/app/pages/chat/composer/composer-question.controller";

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

const ANSWER: TerminalQuestionResult = { answers: [{ selected: ["A"] }] };

function build(overrides: {
  list?: (sessionId?: string) => Promise<ComposerQuestionSnapshotLike[]>;
  answer?: (
    id: string,
    answer: TerminalQuestionResult,
    reason?: string
  ) => Promise<ComposerQuestionSnapshotLike>;
  cancel?: (
    id: string,
    reason?: string
  ) => Promise<ComposerQuestionSnapshotLike>;
  now?: () => number;
} = {}) {
  const transport = {
    list: jest.fn(overrides.list ?? (async () => [snapshot()])),
    answer: jest.fn(overrides.answer ?? (async () => snapshot({ status: "answered" }))),
    cancel: jest.fn(overrides.cancel ?? (async () => snapshot({ status: "cancelled" }))),
  };
  const controller = new ComposerQuestionController({
    transport,
    now: overrides.now ?? (() => 1000),
  });
  return { controller, transport };
}

describe("emptyComposerQuestionState", () => {
  it("has no cards, no active id, and no error", () => {
    expect(emptyComposerQuestionState()).toEqual({
      sessionId: null,
      cards: [],
      activeId: null,
      loading: false,
      error: null,
      submittingId: null,
    });
    expect(emptyComposerQuestionState("s9").sessionId).toBe("s9");
  });
});

describe("ComposerQuestionController load", () => {
  it("projects the pending cards and picks the actionable one as active", async () => {
    const { controller, transport } = build();
    const seen: ComposerQuestionControllerState[] = [];
    const unsubscribe = controller.subscribe((state) => seen.push(state));

    await controller.load("s1");

    expect(transport.list).toHaveBeenCalledWith("s1");
    const state = controller.getState();
    expect(state.sessionId).toBe("s1");
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
    expect(state.cards.map((card) => card.id)).toEqual(["q1"]);
    expect(state.activeId).toBe("q1");
    expect(controller.activeCard()?.id).toBe("q1");
    expect(controller.hasActionable()).toBe(true);
    expect(seen.length).toBeGreaterThanOrEqual(2);

    unsubscribe();
    await controller.load("s2");
    expect(seen).toHaveLength(2);
  });

  it("loads the unfiltered list when the session is null", async () => {
    const { controller, transport } = build();
    await controller.load(null);
    expect(transport.list).toHaveBeenCalledWith(undefined);
    expect(controller.getState().sessionId).toBeNull();
  });

  it("surfaces a list failure as an error and clears loading", async () => {
    const { controller } = build({
      list: async () => {
        throw new Error("boom");
      },
    });
    await controller.load("s1");
    const state = controller.getState();
    expect(state.loading).toBe(false);
    expect(state.error).toBe("boom");
    expect(state.cards).toEqual([]);
  });

  it("drops a stale load that resolves after a newer one", async () => {
    let resolveFirst!: (value: ComposerQuestionSnapshotLike[]) => void;
    const first = new Promise<ComposerQuestionSnapshotLike[]>((resolve) => {
      resolveFirst = resolve;
    });
    let call = 0;
    const { controller } = build({
      list: () => {
        call += 1;
        return call === 1 ? first : Promise.resolve([snapshot({ id: "b" })]);
      },
    });

    const stale = controller.load("a");
    const fresh = controller.load("b");
    await fresh;
    resolveFirst([snapshot({ id: "a" })]);
    await stale;

    expect(controller.getState().cards.map((card) => card.id)).toEqual(["b"]);
    expect(controller.getState().sessionId).toBe("b");
  });
});

describe("ComposerQuestionController answer and cancel", () => {
  it("round-trips an answer through the transport and re-projects the snapshot", async () => {
    const { controller, transport } = build();
    await controller.load("s1");

    const accepted = await controller.answer("q1", ANSWER);

    expect(accepted).toBe(true);
    expect(transport.answer).toHaveBeenCalledWith("q1", ANSWER);
    const state = controller.getState();
    expect(state.submittingId).toBeNull();
    expect(state.cards[0].status).toBe("answered");
    expect(state.activeId).toBeNull();
    expect(controller.hasActionable()).toBe(false);
  });

  it("round-trips a cancellation through the transport", async () => {
    const { controller, transport } = build();
    await controller.load("s1");

    const accepted = await controller.cancel("q1", "changed my mind");

    expect(accepted).toBe(true);
    expect(transport.cancel).toHaveBeenCalledWith("q1", "changed my mind");
    expect(controller.getState().cards[0].status).toBe("cancelled");
  });

  it("reports a failed answer without losing the card", async () => {
    const { controller } = build({
      answer: async () => {
        throw new Error("rejected");
      },
    });
    await controller.load("s1");

    const accepted = await controller.answer("q1", ANSWER);

    expect(accepted).toBe(false);
    const state = controller.getState();
    expect(state.submittingId).toBeNull();
    expect(state.error).toBe("rejected");
    expect(state.cards.map((card) => card.id)).toEqual(["q1"]);
  });

  it("refuses a second in-flight submission", async () => {
    let resolveAnswer!: (value: ComposerQuestionSnapshotLike) => void;
    const { controller, transport } = build({
      answer: () =>
        new Promise<ComposerQuestionSnapshotLike>((resolve) => {
          resolveAnswer = resolve;
        }),
    });
    await controller.load("s1");

    const inFlight = controller.answer("q1", ANSWER);
    const second = await controller.answer("q1", ANSWER);
    expect(second).toBe(false);
    expect(transport.answer).toHaveBeenCalledTimes(1);

    resolveAnswer(snapshot({ status: "answered" }));
    expect(await inFlight).toBe(true);
  });
});

describe("ComposerQuestionController expiry", () => {
  it("recomputes expiry against the injected clock", async () => {
    let now = 1000;
    const { controller } = build({
      list: async () => [snapshot({ expiresAt: 1500 })],
      now: () => now,
    });
    await controller.load("s1");
    expect(controller.getState().cards[0].expired).toBe(false);
    expect(controller.hasActionable()).toBe(true);

    now = 2000;
    controller.expireNow();

    expect(controller.getState().cards[0].expired).toBe(true);
    expect(controller.getState().activeId).toBeNull();
    expect(controller.hasActionable()).toBe(false);
  });
});

describe("ComposerQuestionController state lifecycle", () => {
  it("returns defensive copies of the card list", async () => {
    const { controller } = build();
    await controller.load("s1");

    const first = controller.getState();
    first.cards.length = 0;
    expect(controller.getState().cards).toHaveLength(1);
  });

  it("ignores ingest and submissions after dispose", async () => {
    const { controller, transport } = build();
    await controller.load("s1");

    controller.dispose();
    controller.ingest(snapshot({ id: "late" }));
    expect(controller.getState().cards.map((card) => card.id)).toEqual(["q1"]);

    expect(await controller.answer("q1", ANSWER)).toBe(false);
    expect(transport.answer).not.toHaveBeenCalled();
  });
});
