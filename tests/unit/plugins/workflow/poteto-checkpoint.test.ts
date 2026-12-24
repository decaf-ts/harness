import "reflect-metadata";
import { Injectables } from "@decaf-ts/injectable-decorators";
import {
  advanceCheckpoint,
  DEFAULT_POTETO_CHECKPOINT_SETTINGS,
  initialCheckpointState,
  normalizePotetoCheckpointSettings,
  parsePotetoCheckpointSettings,
  resetCheckpointAfterCompaction,
  type PotetoCheckpointSettings,
} from "../../../../plugins/workflow/src/shared/poteto-checkpoint";
import { WorkflowValidationError } from "../../../../plugins/workflow/src/shared/errors";
import { WorkflowPotetoCheckpointService } from "../../../../plugins/workflow/src/backend/services/WorkflowPotetoCheckpointService";
import { describe, it, expect, beforeEach } from "vitest";

const SETTINGS: PotetoCheckpointSettings = {
  contextPercent: 50,
  triggerTurns: 10,
  repeatTurns: 10,
};

class FakePreferences {
  checkpoint: PotetoCheckpointSettings = { ...SETTINGS };

  async get(): Promise<{ checkpoint: PotetoCheckpointSettings }> {
    return { checkpoint: { ...this.checkpoint } };
  }

  async update(patch: {
    checkpoint?: Partial<PotetoCheckpointSettings>;
  }): Promise<{ checkpoint: PotetoCheckpointSettings }> {
    this.checkpoint = { ...this.checkpoint, ...(patch.checkpoint ?? {}) };
    return { checkpoint: { ...this.checkpoint } };
  }
}

function checkpointService(preferences: FakePreferences): WorkflowPotetoCheckpointService {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  const entry = registry.cache[Symbol.for("harness-workflow-poteto-checkpoint")];
  if (entry) entry.instance = undefined;
  const service = new WorkflowPotetoCheckpointService();
  (service as unknown as { preferences: FakePreferences }).preferences = preferences;
  return service;
}

describe("poteto checkpoint state machine", () => {
  it("initializes the epoch window and clears reminder/pressure flags", () => {
    expect(initialCheckpointState(0, SETTINGS)).toEqual({
      turn: 0,
      epochStartTurn: 0,
      lastReminderTurn: 0,
      triggered: false,
      remindTurn: null,
      awaitingContextUsage: false,
    });
    expect(initialCheckpointState(25, SETTINGS)).toMatchObject({
      turn: 25,
      epochStartTurn: 15,
    });
    expect(initialCheckpointState(-5, SETTINGS).turn).toBe(0);
  });

  it("returns the same state when the turn did not advance", () => {
    const state = initialCheckpointState(5, SETTINGS);
    expect(advanceCheckpoint(state, { turn: 5, settings: SETTINGS })).toBe(state);
  });

  it("fires the first reminder at triggerTurns and repeats every repeatTurns", () => {
    let state = initialCheckpointState(0, SETTINGS);
    const reminders: number[] = [];
    for (let turn = 1; turn <= 30; turn += 1) {
      state = advanceCheckpoint(state, { turn, settings: SETTINGS });
      if (state.remindTurn === turn) reminders.push(turn);
    }
    expect(reminders).toEqual([10, 20, 30]);
  });

  it("fires early when context pressure crosses contextPercent", () => {
    let state = initialCheckpointState(0, SETTINGS);
    state = advanceCheckpoint(state, {
      turn: 3,
      pressureTokens: 600,
      contextWindow: 1000,
      settings: SETTINGS,
    });
    expect(state.remindTurn).toBe(3);
    expect(state.triggered).toBe(true);

    state = advanceCheckpoint(state, {
      turn: 4,
      pressureTokens: 100,
      contextWindow: 1000,
      settings: SETTINGS,
    });
    expect(state.remindTurn).toBeNull();
  });

  it("treats pressure exactly at the threshold as high", () => {
    const state = advanceCheckpoint(initialCheckpointState(0, SETTINGS), {
      turn: 2,
      pressureTokens: 500,
      contextWindow: 1000,
      settings: SETTINGS,
    });
    expect(state.remindTurn).toBe(2);
  });

  it("resets the epoch after compaction and awaits a context sample", () => {
    const reset = resetCheckpointAfterCompaction(20);
    expect(reset).toEqual({
      turn: 20,
      epochStartTurn: 20,
      lastReminderTurn: 20,
      triggered: false,
      remindTurn: null,
      awaitingContextUsage: true,
    });

    const suppressed = advanceCheckpoint(reset, {
      turn: 21,
      pressureTokens: 900,
      contextWindow: 1000,
      settings: SETTINGS,
    });
    expect(suppressed.remindTurn).toBeNull();
  });

  it("resumes pressure triggers once a fresh context sample arrives", () => {
    const reset = resetCheckpointAfterCompaction(20);
    const firstSample = advanceCheckpoint(reset, {
      turn: 21,
      pressureTokens: 900,
      contextWindow: 1000,
      settings: SETTINGS,
    });
    const secondSample = advanceCheckpoint(firstSample, {
      turn: 22,
      pressureTokens: 900,
      contextWindow: 1000,
      settings: SETTINGS,
    });
    expect(secondSample.remindTurn).toBe(22);
  });
});

describe("poteto checkpoint settings parsing", () => {
  it("normalizes missing and invalid fields to defaults", () => {
    expect(normalizePotetoCheckpointSettings(undefined)).toEqual(
      DEFAULT_POTETO_CHECKPOINT_SETTINGS
    );
    expect(
      normalizePotetoCheckpointSettings({
        contextPercent: 0,
        triggerTurns: 5.5,
        repeatTurns: 2000,
      })
    ).toEqual(DEFAULT_POTETO_CHECKPOINT_SETTINGS);
    expect(normalizePotetoCheckpointSettings({ triggerTurns: 7 })).toEqual({
      ...DEFAULT_POTETO_CHECKPOINT_SETTINGS,
      triggerTurns: 7,
    });
  });

  it("strictly rejects non-object, missing, out-of-range, and non-integer settings", () => {
    const invalid: unknown[] = [
      undefined,
      null,
      "settings",
      [],
      {},
      { contextPercent: 0 },
      { contextPercent: 101 },
      { triggerTurns: 0 },
      { triggerTurns: 1001 },
      { repeatTurns: 2.5 },
      { contextPercent: 50, triggerTurns: 10 },
    ];
    for (const value of invalid) {
      expect(() => parsePotetoCheckpointSettings(value)).toThrow(
        WorkflowValidationError
      );
    }
    expect(
      parsePotetoCheckpointSettings({
        contextPercent: 100,
        triggerTurns: 1,
        repeatTurns: 1000,
      })
    ).toEqual({ contextPercent: 100, triggerTurns: 1, repeatTurns: 1000 });
  });
});

describe("WorkflowPotetoCheckpointService", () => {
  let preferences: FakePreferences;
  let service: WorkflowPotetoCheckpointService;

  beforeEach(() => {
    preferences = new FakePreferences();
    service = checkpointService(preferences);
  });

  it("reports no status before a session is observed", () => {
    expect(service.status("session-a")).toBeUndefined();
  });

  it("seeds on the first observation then reminds on the cadence", async () => {
    const seeded = await service.observeTurn("session-a", { turn: 0 });
    expect(seeded.remind).toBe(false);
    expect(seeded.state).toMatchObject({
      turn: 0,
      epochStartTurn: 0,
      triggered: false,
    });

    expect((await service.observeTurn("session-a", { turn: 9 })).remind).toBe(
      false
    );
    const first = await service.observeTurn("session-a", { turn: 10 });
    expect(first.remind).toBe(true);
    expect(first.state.lastReminderTurn).toBe(10);

    expect((await service.observeTurn("session-a", { turn: 19 })).remind).toBe(
      false
    );
    expect((await service.observeTurn("session-a", { turn: 20 })).remind).toBe(
      true
    );
  });

  it("repeats a same-turn observation as a no-op", async () => {
    const first = await service.observeTurn("session-a", { turn: 5 });
    const second = await service.observeTurn("session-a", { turn: 5 });
    expect(second.state).toBe(first.state);
    expect(second.remind).toBe(false);
  });

  it("triggers early on context pressure", async () => {
    await service.observeTurn("session-a", { turn: 0 });
    const pressured = await service.observeTurn("session-a", {
      turn: 3,
      pressureTokens: 650,
      contextWindow: 1000,
    });
    expect(pressured.remind).toBe(true);
  });

  it("resets the epoch after compaction and keeps the cadence alive", async () => {
    await service.observeTurn("session-a", { turn: 0 });
    await service.observeTurn("session-a", { turn: 10 });

    const reset = await service.reset("session-a", 20);
    expect(reset.remind).toBe(false);
    expect(reset.state).toMatchObject({
      turn: 20,
      epochStartTurn: 20,
      triggered: false,
      awaitingContextUsage: true,
    });

    const suppressed = await service.observeTurn("session-a", {
      turn: 21,
      pressureTokens: 900,
      contextWindow: 1000,
    });
    expect(suppressed.remind).toBe(false);

    const cadence = await service.observeTurn("session-a", { turn: 30 });
    expect(cadence.remind).toBe(true);
  });

  it("resumes pressure triggers after a fresh sample following a reset", async () => {
    await service.reset("session-a", 20);
    await service.observeTurn("session-a", {
      turn: 21,
      pressureTokens: 900,
      contextWindow: 1000,
    });
    const resumed = await service.observeTurn("session-a", {
      turn: 22,
      pressureTokens: 900,
      contextWindow: 1000,
    });
    expect(resumed.remind).toBe(true);
  });

  it("validates the cadence patch and rejects out-of-range values", async () => {
    const updated = await service.updateSettings({ triggerTurns: 4 });
    expect(updated.triggerTurns).toBe(4);
    expect(preferences.checkpoint.triggerTurns).toBe(4);
    await expect(
      service.updateSettings({ contextPercent: 0 })
    ).rejects.toBeInstanceOf(WorkflowValidationError);
  });

  it("rejects a blank session id and a non-integer turn", async () => {
    await expect(
      service.observeTurn("   ", { turn: 0 })
    ).rejects.toBeInstanceOf(WorkflowValidationError);
    await expect(
      service.observeTurn("session-a", { turn: 1.5 })
    ).rejects.toBeInstanceOf(WorkflowValidationError);
    await expect(
      service.reset("session-a", -1)
    ).rejects.toBeInstanceOf(WorkflowValidationError);
  });
});
