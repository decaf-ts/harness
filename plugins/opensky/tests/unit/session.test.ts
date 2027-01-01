import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  OPEN_SKY_LONG_PAUSE_MESSAGE,
  repeatSignature,
  type OpenSkyStep,
} from "../../src/shared/actions.js";
import {
  OPEN_SKY_MOST_IN_A_ROW,
  OPEN_SKY_MOST_REPEATS,
  OPEN_SKY_UNSURE_MESSAGE,
  OpenSkyObservationStore,
  OpenSkySessionLoop,
  desktopAsText,
  leavesTraces,
  movesOn,
  planSummary,
  type ObservationRecord,
} from "../../src/shared/session.js";
import { captureThrow } from "./support.js";

describe("OpenSky session loop rounds and corrections", () => {
  it("defaults to twenty rounds and stops with the long-pause message", () => {
    const loop = new OpenSkySessionLoop();
    expect(loop.maxRounds).toBe(20);
    expect(loop.maxSteps).toBe(8);
    loop.beginRequest();
    for (let round = 1; round <= 20; round++) {
      expect(loop.beginRound()).toBe(round);
    }
    expect(loop.exhausted).toBe(true);
    const failure = captureThrow(() => loop.beginRound());
    expect(failure.message).toBe(OPEN_SKY_LONG_PAUSE_MESSAGE);
    expect(loop.stopped).toBe(true);
  });

  it("allows one corrective retry and never two in a row", () => {
    const loop = new OpenSkySessionLoop({ maxSteps: 3 });
    loop.beginRequest();
    expect(loop.beginRound()).toBe(1);
    const first = loop.allowCorrection({
      message: "Invalid position.",
      hint: "Use 0 to 1000.",
    });
    expect(first).toBe(
      "Nothing ran in your last call. Invalid position. Use 0 to 1000. Do not repeat earlier actions. Send a steps array with 1 to 3 steps in the next desktop call, or answer in text if no action is needed."
    );
    expect(loop.correctiveRound).toBe(2);
    expect(loop.isCorrectionRound).toBe(false);
    expect(loop.beginRound()).toBe(2);
    expect(loop.isCorrectionRound).toBe(true);
    expect(
      loop.allowCorrection({ message: "Invalid position.", hint: "Try again." })
    ).toBeNull();
    expect(loop.beginRound()).toBe(3);
    expect(loop.isCorrectionRound).toBe(false);
    expect(loop.allowCorrection({ message: "Bad." })).toMatch(
      /^Nothing ran in your last call\. Do not repeat earlier actions\./
    );
    expect(loop.correctiveRound).toBe(4);
  });

  it("allows only one active desktop call at a time", () => {
    const loop = new OpenSkySessionLoop();
    expect(loop.enterCall()).toBe(true);
    expect(loop.enterCall()).toBe(false);
    loop.leaveCall();
    expect(loop.enterCall()).toBe(true);
    loop.leaveCall();
  });

  it("resets all round state on beginRequest", () => {
    const loop = new OpenSkySessionLoop({ maxRounds: 2 });
    loop.beginRequest();
    loop.beginRound();
    loop.beginRound();
    expect(loop.stopped).toBe(false);
    expect(() => loop.beginRound()).toThrow(OPEN_SKY_LONG_PAUSE_MESSAGE);
    loop.enterCall();
    loop.beginRequest();
    expect(loop.rounds).toBe(0);
    expect(loop.correctiveRound).toBeUndefined();
    expect(loop.stopped).toBe(false);
    expect(loop.exhausted).toBe(false);
    expect(loop.enterCall()).toBe(true);
    expect(loop.beginRound()).toBe(1);
    loop.leaveCall();
  });

  it("validates plans and truncates after a mutating click", () => {
    const loop = new OpenSkySessionLoop();
    loop.beginRequest();
    loop.beginRound();
    const plan = loop.validatePlan([
      { action: "click", x: 10, y: 10, effect: "none" },
      { action: "click", x: 20, y: 20, effect: "none" },
    ]);
    expect(plan.round).toBe(1);
    expect(plan.truncated).toBe(true);
    expect(plan.steps).toHaveLength(1);
    expect(plan.note).toMatch(/Step 2 and later were not sent/);
    expect(plan.decision).toEqual({ action: "run" });
    expect(() => loop.validatePlan([{ action: "click", x: 1, y: 1 }])).toThrow(
      /The model sent an invalid response/
    );
  });

  it("stops repeated plans at the repeat and in-a-row caps", () => {
    expect(OPEN_SKY_MOST_REPEATS).toBe(5);
    expect(OPEN_SKY_MOST_IN_A_ROW).toBe(12);

    const repeated = new OpenSkySessionLoop();
    repeated.beginRequest();
    for (let call = 1; call <= 5; call++) {
      expect(repeated.recordPlan([{ action: "type", text: "hi" }])).toEqual({
        action: "run",
      });
    }
    expect(repeated.recordPlan([{ action: "type", text: "hi" }])).toEqual({
      action: "stop",
      reason: OPEN_SKY_UNSURE_MESSAGE,
    });
    expect(repeated.stopped).toBe(true);

    const clicks = new OpenSkySessionLoop();
    clicks.beginRequest();
    for (let call = 1; call <= 12; call++) {
      expect(clicks.recordPlan([{ action: "click", x: 10, y: 10 }])).toEqual({
        action: "run",
      });
    }
    expect(clicks.recordPlan([{ action: "click", x: 10, y: 10 }])).toEqual({
      action: "stop",
      reason: OPEN_SKY_UNSURE_MESSAGE,
    });

    const moving = new OpenSkySessionLoop();
    moving.beginRequest();
    const moves: OpenSkyStep[] = [
      { action: "type", text: "x" },
      { action: "press", text: "tab" },
    ];
    for (let call = 1; call <= 12; call++) {
      expect(moving.recordPlan(moves)).toEqual({ action: "run" });
    }
    expect(moving.recordPlan(moves).action).toBe("stop");

    const reset = new OpenSkySessionLoop();
    reset.beginRequest();
    for (let call = 1; call <= 4; call++) {
      reset.recordPlan([{ action: "type", text: "hi" }]);
    }
    reset.resetHistory();
    for (let call = 1; call <= 5; call++) {
      expect(reset.recordPlan([{ action: "type", text: "hi" }])).toEqual({
        action: "run",
      });
    }
  });

  it("does not store trace-free plans for repeat detection", () => {
    const loop = new OpenSkySessionLoop();
    loop.beginRequest();
    for (let call = 1; call <= 10; call++) {
      expect(loop.recordPlan([{ action: "scroll", dy: 600 }])).toEqual({
        action: "run",
      });
    }
    expect(loop.stopped).toBe(false);
  });

  it("recognizes move-on plans and trace-leaving actions", () => {
    expect(
      movesOn([
        { action: "type", text: "x" },
        { action: "press", text: "tab" },
      ])
    ).toBe(true);
    for (const key of ["down", "right"]) {
      expect(
        movesOn([
          { action: "type", text: "x" },
          { action: "press", text: key },
        ]),
        key
      ).toBe(true);
    }
    expect(
      movesOn([
        { action: "type", text: "x" },
        { action: "press", text: "left" },
      ])
    ).toBe(false);
    expect(
      movesOn([
        { action: "type", text: "x" },
        { action: "press", text: "tab" },
        { action: "wait" },
      ])
    ).toBe(false);
    expect(movesOn([{ action: "type", text: "x" }])).toBe(false);
    expect(leavesTraces({ action: "click" })).toBe(true);
    expect(leavesTraces({ action: "double_click" })).toBe(true);
    expect(leavesTraces({ action: "type" })).toBe(true);
    expect(leavesTraces({ action: "scroll" })).toBe(false);
    expect(leavesTraces({ action: "wait" })).toBe(false);
  });

  it("detects JSON plans sent as plain text", () => {
    expect(desktopAsText('{"steps":[{"action":"wait"}]}')).toBe(true);
    expect(
      desktopAsText('<tool_call>{"steps":[{"action":"wait"}]}</tool_call>')
    ).toBe(true);
    expect(desktopAsText("hello")).toBe(false);
    expect(desktopAsText("{not json")).toBe(false);
    expect(desktopAsText('{"steps":[{"action":"wait"}],"extra":1}')).toBe(false);
    expect(desktopAsText('{"steps":[{"action":"bogus"}]}')).toBe(false);
    expect(desktopAsText('{"other":[]}')).toBe(false);
  });
});

describe("OpenSky observation store", () => {
  it("issues one-use tokens bound to target and revision", () => {
    const now = 5000;
    let counter = 0;
    const store = new OpenSkyObservationStore<{ text: string }>({
      now: () => now,
      tokenFactory: () => `tok-${++counter}`,
      ttlMs: 1000,
    });
    const first = store.register({ text: "one" }, { target: "window:1", rev: 2 });
    expect(first).toBe("tok-1");
    expect(store.size).toBe(1);
    expect(store.peek(first)).toMatchObject({
      token: "tok-1",
      payload: { text: "one" },
      binding: { target: "window:1", rev: 2 },
      createdAt: 5000,
      consumed: false,
    });

    const failure = captureThrow(() => store.consume(first, { target: "window:2", rev: 2 }));
    expect(failure.message).toMatch(/Observation target changed/);
    expect(() => store.consume(first, { target: "window:1", rev: 3 })).toThrow(
      /Observation revision changed/
    );
    const consumed = store.consume(first, { target: "window:1", rev: 2 });
    expect(consumed).toBeInstanceOf(Object);
    expect(consumed.consumed).toBe(true);
    expect(store.size).toBe(0);
    expect(() => store.consume(first)).toThrow(
      /Observation token is missing, expired or already used/
    );
    expect(() => store.peek(first)).not.toThrow();
    expect(store.peek(first)).toBeUndefined();
  });

  it("expires tokens after the ttl and invalidates older tokens on register", () => {
    let now = 0;
    let counter = 0;
    const store = new OpenSkyObservationStore<string>({
      now: () => now,
      tokenFactory: () => `o${++counter}`,
      ttlMs: 1000,
    });
    const first = store.register("first");
    now = 1000;
    expect(store.peek(first)?.payload).toBe("first");
    now = 1001;
    expect(store.peek(first)).toBeUndefined();

    const second = store.register("second");
    const third = store.register("third");
    expect(store.size).toBe(1);
    expect(store.peek(second)).toBeUndefined();
    expect(store.peek(third)?.payload).toBe("third");
    store.invalidate();
    expect(store.size).toBe(0);
    expect(store.peek(third)).toBeUndefined();
  });

  it("rechecks without consuming and rejects mismatched bindings", () => {
    const store = new OpenSkyObservationStore<number>({
      ttlMs: 120000,
      tokenFactory: () => "t",
    });
    const token = store.register(42, { target: "window:1", rev: 1 });
    expect(store.recheck(token, { target: "window:1", rev: 1 })).toBe(true);
    expect(store.recheck(token, { target: "window:2", rev: 1 })).toBe(false);
    expect(store.recheck(token, { target: "window:1", rev: 2 })).toBe(false);
    expect(store.recheck("missing")).toBe(false);
    expect(store.size).toBe(1);
    store.consume(token, { target: "window:1", rev: 1 });
    expect(store.recheck(token, { target: "window:1", rev: 1 })).toBe(false);
  });

  it("defaults to a 120s ttl and an opensky token prefix", () => {
    const store = new OpenSkyObservationStore();
    const token = store.register("x");
    expect(token).toMatch(/^o_[0-9a-f]{24}$/);
    expect(store.peek(token)?.payload).toBe("x");
  });
});

describe("OpenSky plan summaries", () => {
  it("summarizes coordinates, scrolls and text fields", () => {
    expect(
      planSummary([
        { action: "click", x: 500, y: 400, effect: "none" },
        { action: "type", text: "hello" },
        { action: "scroll", dy: 300 },
        { action: "scroll", x: 500, y: 500, dy: -200 },
        { action: "press", text: "enter" },
        { action: "open", text: "chrome" },
        { action: "label", text: "Note", x: 100, y: 100 },
        { action: "double_click", x: 10, y: 20 },
      ])
    ).toEqual([
      "click at 50% across, 40% down",
      'type "hello"',
      "scroll by 300",
      "scroll at 50% across, 50% down by -200",
      'press "enter"',
      'open "chrome"',
      'label "Note"',
      "double click at 1% across, 2% down",
    ]);
    expect(repeatSignature({ action: "wait" })).toBe('["wait",null]');
    expect(typeof OPEN_SKY_UNSURE_MESSAGE).toBe("string");
    const record: ObservationRecord<string> = {
      token: "x",
      payload: "p",
      binding: {},
      createdAt: 0,
      consumed: false,
    };
    expect(record.payload).toBe("p");
  });
});
