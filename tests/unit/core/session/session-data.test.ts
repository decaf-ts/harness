/**
 * @module harness/tests/unit/core/session/session-data.test
 * @summary SAA-4406 (SAA-4358-B8, DECAF-895 P3-1): contract coverage for the
 * Session data / State Map / projection layer. Exercises {@link SessionStateRegistry},
 * {@link SessionProjectionRegistry}, and the provider-owned
 * {@link SessionDataService} through a real `SessionLogService` on an isolated RAM
 * adapter: reference-counted state registration, lazy/incremental folds,
 * stop-at-prefix failures, inclusive fork refolds, publication watermarks, and
 * persisted checkpoint rows.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_END_SEED_EVENT } from "../../../../src/backend/core/session/fork";
import {
  SESSION_STATE_INVALID_PERSISTED_FORM,
  SESSION_STATE_VERSION_CONFLICT,
  SessionStateRegistry,
  type SessionStateSchema,
} from "../../../../src/backend/core/session/stateMap";
import { installReporter, newReport, submitReport } from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

const numberSchema: SessionStateSchema<number> = {
  parse(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`expected a finite number, got ${String(value)}`);
    }
    return value;
  },
};

describe("session data / state map / projection semantics (RAM log)", () => {
  const reporter = installReporter("unit-session-data");
  let bus: EventBus;
  let sessions: SessionLogService;
  let alias: string;

  beforeEach(async () => {
    alias = `harness-session-data-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    bus = new EventBus();
    bus.clear();
    (sessions as unknown as { bus: EventBus }).bus = bus;
  });

  afterEach(() => {
    bus?.clear();
    if (alias) Adapter.unregister(alias);
  });

  async function newSession(): Promise<string> {
    const session = await sessions.createSession({ title: "data", model: "mock" });
    return session.sessionId;
  }

  function codeOf(handler: () => unknown): string {
    try {
      handler();
      return "";
    } catch (error: unknown) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  void itReportsOnFailure(
    "STEP 1 - registrations share a key generation, release idempotently, freeze readable, and refold on re-register",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      let sharedApplyCalls = 0;

      const first = sessions.registerState<number>({
        key: "shared",
        init: () => 0,
        apply: (state) => {
          sharedApplyCalls += 1;
          return state + 1;
        },
      });
      const second = sessions.registerState<number>({
        key: "shared",
        init: () => 1000,
        apply: (state) => state + 1000,
      });

      await sessions.append(sessionId, "step/start");
      await sessions.append(sessionId, "step/start");

      let entry = await sessions.getState(sessionId, "shared");
      report.assertToBe(2, entry?.value, "the first definition folds the log");
      report.assertToBe(true, entry?.meta.registered, "shared key is live");
      report.assertToBe(1, entry?.meta.seq, "folded to the log tail");
      report.assertToBe(
        2,
        sharedApplyCalls,
        "the shared generation applies once per event (second definition ignored)"
      );

      first();
      first();
      entry = await sessions.getState(sessionId, "shared");
      report.assertToBe(
        true,
        entry?.meta.registered,
        "one idempotent release keeps the key live"
      );
      report.assertToBe(2, entry?.value, "value unchanged while still live");

      second();
      entry = await sessions.getState(sessionId, "shared");
      report.assertToBe(
        false,
        entry?.meta.registered,
        "the last release unregisters the key"
      );
      report.assertToBe(2, entry?.value, "released key stays readable");
      report.assertToBe(1, entry?.meta.seq, "released key freezes at its seq");

      await sessions.append(sessionId, "step/start");
      entry = await sessions.getState(sessionId, "shared");
      report.assertToBe(2, entry?.value, "released key stops folding");
      report.assertToBe(1, entry?.meta.seq, "released key keeps its frozen seq");

      // Appends made while no registration is live are not driven; drop the
      // cached view so the re-registration folds the durable log, not the stale
      // in-memory view (the documented `invalidate` seam).
      sessions.sessionData.invalidate(sessionId);
      const third = sessions.registerState<number>({
        key: "shared",
        init: () => 0,
        apply: (state) => state + 1,
      });
      entry = await sessions.getState(sessionId, "shared");
      report.assertToBe(3, entry?.value, "re-registration refolds the whole log");
      report.assertToBe(true, entry?.meta.registered, "re-registered key is live");
      report.assertToBe(2, entry?.meta.seq, "refold reaches the new tail");
      third();

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - persisted form must pair stateVersion with stateSchema and reject bad versions",
    async () => {
      const report = newReport();
      const noop = (state: number) => state;

      const cases: Array<[string, () => unknown]> = [
        [
          "stateVersion without stateSchema",
          () =>
            sessions.registerState<number>({
              key: "pair-version",
              stateVersion: 1,
              init: () => 0,
              apply: noop,
            }),
        ],
        [
          "stateSchema without stateVersion",
          () =>
            sessions.registerState<number>({
              key: "pair-schema",
              stateSchema: numberSchema,
              init: () => 0,
              apply: noop,
            }),
        ],
        [
          "negative stateVersion",
          () =>
            sessions.registerState<number>({
              key: "negative",
              stateVersion: -1,
              stateSchema: numberSchema,
              init: () => 0,
              apply: noop,
            }),
        ],
        [
          "fractional stateVersion",
          () =>
            sessions.registerState<number>({
              key: "fractional",
              stateVersion: 1.5,
              stateSchema: numberSchema,
              init: () => 0,
              apply: noop,
            }),
        ],
        [
          "unsafe-integer stateVersion",
          () =>
            sessions.registerState<number>({
              key: "unsafe",
              stateVersion: Number.MAX_SAFE_INTEGER + 1,
              stateSchema: numberSchema,
              init: () => 0,
              apply: noop,
            }),
        ],
      ];

      for (const [label, handler] of cases) {
        const message = codeOf(handler);
        report.assertToBeTruthy(
          message.includes(SESSION_STATE_INVALID_PERSISTED_FORM),
          `${label} raises ${SESSION_STATE_INVALID_PERSISTED_FORM}`
        );
      }

      const release = sessions.registerState<number>({
        key: "conflict",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: noop,
      });
      const conflictMessage = codeOf(() =>
        sessions.registerState<number>({
          key: "conflict",
          stateVersion: 2,
          stateSchema: numberSchema,
          init: () => 0,
          apply: noop,
        })
      );
      report.assertToBeTruthy(
        conflictMessage.includes(SESSION_STATE_VERSION_CONFLICT),
        `a live key at another stateVersion raises ${SESSION_STATE_VERSION_CONFLICT}`
      );

      release();
      const nextGeneration = sessions.registerState<number>({
        key: "conflict",
        stateVersion: 2,
        stateSchema: numberSchema,
        init: () => 0,
        apply: noop,
      });
      report.assertToBeDefined(
        nextGeneration,
        "a fresh generation may pick a new stateVersion"
      );
      nextGeneration();

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - folds every committed event, folds the whole log on late registration, and selects keys",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      let applyCalls = 0;

      const release = sessions.registerState<number>({
        key: "eventCount",
        init: () => 0,
        apply: (state) => {
          applyCalls += 1;
          return state + 1;
        },
      });

      await sessions.append(sessionId, "user/message", {
        id: "u1",
        role: "user",
        content: "one",
      });
      await sessions.append(sessionId, "assistant/message", {
        message: { id: "a1", role: "assistant", content: "two" },
      });
      await sessions.append(sessionId, "user/message", {
        id: "u2",
        role: "user",
        content: "three",
      });

      const snapshot = await sessions.getStates(sessionId);
      report.assertToBe(3, snapshot.states.eventCount, "folds every event");
      report.assertToBe(2, snapshot.asOfSeq, "asOfSeq tracks the log tail");
      report.assertToBe(2, snapshot.meta.eventCount.seq, "meta.seq tracks the log tail");
      report.assertToBe(false, snapshot.meta.eventCount.error, "clean fold has no error");
      report.assertToBe(3, applyCalls, "the fold is incremental, not a re-fold per event");

      const selected = await sessions.getStates(sessionId, ["eventCount"]);
      report.assertToEqual(
        ["eventCount"],
        Object.keys(selected.states),
        "getStates(keys) selects the requested key"
      );
      const empty = await sessions.getStates(sessionId, ["unregistered"]);
      report.assertToEqual(
        [],
        Object.keys(empty.states),
        "an unregistered selected key is omitted"
      );
      release();

      const late = sessions.registerState<number>({
        key: "lateCount",
        init: () => 0,
        apply: (state) => state + 1,
      });
      const lateSnapshot = await sessions.getStates(sessionId, ["lateCount"]);
      report.assertToBe(
        3,
        lateSnapshot.states.lateCount,
        "a state registered after appends folds the whole log on first read"
      );
      report.assertToBe(2, lateSnapshot.meta.lateCount.seq, "late read reaches the tail");
      report.assertToBe(2, lateSnapshot.asOfSeq, "late snapshot watermark");
      late();

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a throwing transition stops only its key at the accepted prefix",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      const explosion = { reason: "state exploded" };

      const stop = sessions.registerState<number>({
        key: "stopper",
        init: () => 0,
        apply: (state, event) => {
          if (event.type === "boom") throw explosion;
          return state + 1;
        },
      });
      const tick = sessions.registerState<number>({
        key: "ticker",
        init: () => 0,
        apply: (state) => state + 1,
      });

      await sessions.append(sessionId, "step/start");
      await sessions.append(sessionId, "boom");
      await sessions.append(sessionId, "step/start");

      const stopper = await sessions.getState(sessionId, "stopper");
      report.assertToBe(1, stopper?.value, "stopped key keeps its accepted-prefix value");
      report.assertToBe(0, stopper?.meta.seq, "stopped key freezes at its accepted seq");
      report.assertToBe(true, stopper?.meta.error, "stopped key reports meta.error");
      report.assertToBe(
        explosion,
        stopper?.error,
        "the snapshot error is the exact thrown value"
      );

      const ticker = await sessions.getState(sessionId, "ticker");
      report.assertToBe(3, ticker?.value, "other keys keep folding later events");
      report.assertToBe(2, ticker?.meta.seq, "other keys reach the tail");
      report.assertToBe(false, ticker?.meta.error, "other keys stay clean");

      const again = await sessions.getState(sessionId, "stopper");
      report.assertToBe(true, again?.meta.error, "a later read still reports the stop");
      report.assertToBe(
        explosion,
        again?.error,
        "snapshot reads carry the stop without rethrowing"
      );

      const snapshot = await sessions.getStates(sessionId);
      report.assertToBe(explosion, snapshot.error, "snapshot exposes the first error");
      report.assertToBe(1, snapshot.states.stopper, "stopped value in the snapshot");
      report.assertToBe(3, snapshot.states.ticker, "advancing value in the snapshot");

      stop();
      tick();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - inclusive fork refolds the copied prefix plus the seed boundary with inheritedEventCount",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      const explosion = { reason: "fork stop" };

      const releaseEvent = sessions.registerState<number>({
        key: "eventCount",
        init: () => 0,
        apply: (state) => state + 1,
      });
      const releaseUser = sessions.registerState<number>({
        key: "userCount",
        init: () => 0,
        apply: (state, event) =>
          event.type === "user/message" ? state + 1 : state,
      });
      const releaseProbe = sessions.registerState<{
        inherited: number;
        sessionId: string;
      }>({
        key: "initProbe",
        init: (header, inheritedEventCount) => ({
          inherited: inheritedEventCount,
          sessionId: header.sessionId,
        }),
        apply: (state) => state,
      });
      const releaseStop = sessions.registerState<number>({
        key: "stopper",
        init: () => 0,
        apply: (state, event) => {
          if (event.type === "boom") throw explosion;
          return state + 1;
        },
      });

      await sessions.append(sessionId, "user/message", { id: "u1" });
      await sessions.append(sessionId, "boom");
      await sessions.append(sessionId, "user/message", { id: "u2" });
      await sessions.append(sessionId, "assistant/message", {
        message: { id: "a1", role: "assistant", content: "x" },
      });
      await sessions.append(sessionId, "user/message", { id: "u3" });

      const sourceBefore = await sessions.history(sessionId);
      const result = await sessions.forkSession({
        sourceSessionId: sessionId,
        boundarySeq: 2,
        title: "child",
      });

      report.assertToBe(3, result.inheritedEventCount, "copies the inclusive prefix");
      report.assertToBe(3, result.seedSeq, "seed sits at the first live seq");

      const childSnapshot = await sessions.getStates(result.childSessionId);
      report.assertToBe(
        4,
        childSnapshot.states.eventCount,
        "child folds the copied prefix plus the seed boundary"
      );
      report.assertToBe(
        3,
        childSnapshot.asOfSeq,
        "child watermark is the seed seq"
      );
      report.assertToBe(2, childSnapshot.states.userCount, "child folds copied user messages");
      const probe = childSnapshot.states.initProbe as {
        inherited: number;
        sessionId: string;
      };
      report.assertToBe(
        3,
        probe.inherited,
        "init receives inheritedEventCount === boundary + 1"
      );
      report.assertToBe(
        result.childSessionId,
        probe.sessionId,
        "init header identifies the child"
      );
      report.assertToBe(0, childSnapshot.meta.stopper.seq, "the failing child unit stops at the same seq");
      report.assertToBe(true, childSnapshot.meta.stopper.error, "the failing child unit reports an error");

      const sourceAfter = await sessions.history(sessionId);
      report.assertToEqual(
        sourceBefore.map((event) => event.type),
        sourceAfter.map((event) => event.type),
        "forking does not mutate the source log"
      );
      report.assertToEqual(
        sourceBefore.map((event) => event.seq),
        sourceAfter.map((event) => event.seq),
        "source seqs are unchanged"
      );

      const sourceSnapshot = await sessions.getStates(sessionId);
      report.assertToBe(5, sourceSnapshot.states.eventCount, "source still folds its whole log");
      report.assertToBe(4, sourceSnapshot.asOfSeq, "source watermark unchanged");

      releaseEvent();
      releaseUser();
      releaseProbe();
      releaseStop();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - a client-visible unit publishes one frame per driven event with the log watermark",
    async () => {
      const report = newReport();
      const sessionId = await newSession();

      const release = sessions.registerProjection<number>({
        key: "eventCount",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state) => state + 1,
        wire: { viewSchema: numberSchema, view: (state) => state as number },
      });

      const perUnit: Array<{ key: string; seq: number; value: unknown }> = [];
      const perEvent: Array<{ seq: number; keys: string[] }> = [];
      const offUnit = sessions.onProjectionChanged((change) =>
        perUnit.push({ key: change.key, seq: change.seq, value: change.value })
      );
      const offEvent = sessions.onProjectionEventChanged((change) =>
        perEvent.push({ seq: change.seq, keys: change.changes.map((item) => item.key) })
      );

      await sessions.append(sessionId, "step/start");
      await sessions.append(sessionId, "step/start");
      await sessions.append(sessionId, "step/start");

      report.assertToEqual(
        [0, 1, 2],
        perUnit.map((change) => change.seq),
        "one per-unit frame per driven event"
      );
      report.assertToEqual(
        [1, 2, 3],
        perUnit.map((change) => change.value),
        "each frame carries the value at its watermark"
      );
      report.assertToEqual(
        [0, 1, 2],
        perEvent.map((change) => change.seq),
        "the per-event feed agrees on seq"
      );
      report.assertToEqual(
        [["eventCount"], ["eventCount"], ["eventCount"]],
        perEvent.map((change) => change.keys),
        "the per-event feed carries the changed unit"
      );

      const projections = await sessions.getProjections(sessionId);
      report.assertToBe(3, projections.values.eventCount, "client value at the tail");
      report.assertToBe(2, projections.asOfSeq, "projection watermark");
      report.assertToBe(2, projections.meta.eventCount.seq, "projection meta seq");

      offUnit();
      offEvent();
      release();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - a unit registered after events flow publishes once on the next driven event even when unchanged",
    async () => {
      const report = newReport();
      const sessionId = await newSession();

      await sessions.append(sessionId, "noop");
      await sessions.append(sessionId, "noop");

      const release = sessions.registerProjection<number>({
        key: "incrementOnly",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state, event) => (event.type === "increment" ? state + 1 : state),
        wire: { viewSchema: numberSchema, view: (state) => state as number },
      });

      const frames: Array<{ seq: number; value: unknown }> = [];
      const off = sessions.onProjectionChanged((change) =>
        frames.push({ seq: change.seq, value: change.value })
      );

      await sessions.append(sessionId, "noop");
      report.assertToBe(1, frames.length, "publishes once on the first driven event");
      report.assertToBe(2, frames[0]?.seq, "the frame seq is the driven event seq");
      report.assertToBe(0, frames[0]?.value, "publishes even though the state did not change");

      await sessions.append(sessionId, "noop");
      report.assertToBe(1, frames.length, "no further frame while the value is unchanged");

      off();
      release();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - host-only units never publish and appear only in projection metadata",
    async () => {
      const report = newReport();
      const sessionId = await newSession();

      const frames: unknown[] = [];
      const off = sessions.onProjectionChanged((change) => frames.push(change));
      const release = sessions.registerProjection<number>({
        key: "hostOnly",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state) => state + 1,
      });

      await sessions.append(sessionId, "step/start");
      await sessions.append(sessionId, "step/start");

      report.assertToBe(0, frames.length, "a host-only unit never publishes");

      const projections = await sessions.getProjections(sessionId);
      report.assertToBe(
        undefined,
        projections.values.hostOnly,
        "host-only unit is absent from client values"
      );
      report.assertToBe(1, projections.meta.hostOnly.seq, "host-only unit is in metadata");
      report.assertToBe(
        false,
        projections.meta.hostOnly.error,
        "host-only metadata reports its fold status"
      );

      off();
      release();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - summaryKeys includes default summary units and excludes hidden and host-only units",
    async () => {
      const report = newReport();

      const visible = sessions.registerProjection<number>({
        key: "visible",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state) => state,
        wire: { viewSchema: numberSchema, view: (state) => state as number },
      });
      const hidden = sessions.registerProjection<number>({
        key: "hidden",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state) => state,
        wire: {
          viewSchema: numberSchema,
          view: (state) => state as number,
          summary: false,
        },
      });
      const hostOnly = sessions.registerProjection<number>({
        key: "hostOnly",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state) => state,
      });

      const keys = Array.from(sessions.sessionData.summaryKeys()).sort();
      report.assertToEqual(
        ["visible"],
        keys,
        "only client-visible default-summary units are summary keys"
      );

      visible();
      hidden();
      hostOnly();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 10 - stopped units publish nothing while clean units keep the feeds in step",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      const explosion = new Error("publish stop");

      const perUnit: Array<{ key: string; seq: number }> = [];
      const perEvent: Array<{ seq: number; keys: string[] }> = [];
      const offUnit = sessions.onProjectionChanged((change) =>
        perUnit.push({ key: change.key, seq: change.seq })
      );
      const offEvent = sessions.onProjectionEventChanged((change) =>
        perEvent.push({ seq: change.seq, keys: change.changes.map((item) => item.key) })
      );

      const bad = sessions.registerProjection<number>({
        key: "bad",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state, event) => {
          if (event.type === "boom") throw explosion;
          return state + 1;
        },
        wire: { viewSchema: numberSchema, view: (state) => state as number },
      });
      const good = sessions.registerProjection<number>({
        key: "good",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: (state) => state + 1,
        wire: { viewSchema: numberSchema, view: (state) => state as number },
      });

      await sessions.append(sessionId, "boom");
      await sessions.append(sessionId, "step/start");

      report.assertToEqual(
        ["good", "good"],
        perUnit.map((change) => change.key),
        "the stopped unit publishes nothing"
      );
      report.assertToEqual(
        [0, 1],
        perUnit.map((change) => change.seq),
        "the clean unit publishes on each driven event"
      );
      report.assertToEqual(
        [0, 1],
        perEvent.map((change) => change.seq),
        "the per-event feed keeps the same watermark"
      );
      report.assertToEqual(
        [["good"], ["good"]],
        perEvent.map((change) => change.keys),
        "the per-event feed excludes the stopped unit"
      );

      const projections = await sessions.getProjections(sessionId);
      report.assertToBe(
        0,
        projections.values.bad,
        "a stopped client-visible unit surfaces its accepted-prefix value with an error"
      );
      report.assertToBe(-1, projections.meta.bad.seq, "the stopped unit froze before its first event");
      report.assertToBe(true, projections.meta.bad.error, "stopped unit metadata error");
      report.assertToBe(explosion, projections.error, "projection snapshot exposes the first error");
      report.assertToBe(2, projections.values.good, "the clean unit value at the tail");

      offUnit();
      offEvent();
      bad();
      good();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 11 - decodeStateRows accepts matching ver+schema and skips stale or schema-rejecting rows",
    async () => {
      const report = newReport();
      const registry = new SessionStateRegistry();
      const noop = (state: number) => state;

      const releaseGood = registry.register<number>({
        key: "good",
        stateVersion: 2,
        stateSchema: numberSchema,
        init: () => 0,
        apply: noop,
      });
      const releaseStale = registry.register<number>({
        key: "stale",
        stateVersion: 2,
        stateSchema: numberSchema,
        init: () => 0,
        apply: noop,
      });
      const releaseBad = registry.register<number>({
        key: "bad",
        stateVersion: 2,
        stateSchema: numberSchema,
        init: () => 0,
        apply: noop,
      });

      const decoded = registry.decodeStateRows({
        good: { ver: 2, seq: 5, val: 42 },
        stale: { ver: 1, seq: 6, val: 7 },
        bad: { ver: 2, seq: 7, val: "not-a-number" },
        unregistered: { ver: 2, seq: 8, val: 9 },
      });
      report.assertToBeDefined(decoded, "at least one row decodes");
      report.assertToBe(42, decoded?.states.good, "matching ver+schema is accepted");
      report.assertToBe(5, decoded?.meta.good.seq, "row seq is carried into metadata");
      report.assertToBe(false, Object.hasOwn(decoded!.states, "stale"), "stale version skipped");
      report.assertToBe(false, Object.hasOwn(decoded!.states, "bad"), "schema-rejecting row skipped");
      report.assertToBe(
        false,
        Object.hasOwn(decoded!.states, "unregistered"),
        "unregistered key skipped"
      );
      report.assertToBe(5, decoded?.asOfSeq, "asOfSeq is the smallest accepted row seq");

      const filtered = registry.decodeStateRows(
        {
          good: { ver: 2, seq: 5, val: 42 },
          stale: { ver: 1, seq: 6, val: 7 },
        },
        ["good"]
      );
      report.assertToEqual(
        ["good"],
        Object.keys(filtered!.states),
        "decodeStateRows honours the key selection"
      );

      releaseGood();
      releaseStale();
      releaseBad();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 12 - restoreStateRows seeds matching rows and folds forward, skipping stale, schema, and future rows",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      const sum = (state: number, event: { payload?: Record<string, any> }) =>
        state + (typeof event.payload?.n === "number" ? event.payload.n : 0);

      for (const n of [1, 2, 3, 4, 5]) {
        await sessions.append(sessionId, "step/start", { n });
      }

      const releaseSeeded = sessions.registerState<number>({
        key: "seeded",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: sum,
      });
      const releaseStale = sessions.registerState<number>({
        key: "stale",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: sum,
      });
      const releaseBad = sessions.registerState<number>({
        key: "bad",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: sum,
      });
      const releaseFuture = sessions.registerState<number>({
        key: "future",
        stateVersion: 1,
        stateSchema: numberSchema,
        init: () => 0,
        apply: sum,
      });

      const view = await sessions.sessionData.open(sessionId);
      view.restoreStateRows({
        seeded: { ver: 1, seq: 2, val: 100 },
        stale: { ver: 0, seq: 2, val: 100 },
        bad: { ver: 1, seq: 2, val: "oops" },
        future: { ver: 1, seq: 99, val: 100 },
      });

      const snapshot = view.getStates(["seeded", "stale", "bad", "future"]);
      report.assertToBe(
        109,
        snapshot.states.seeded,
        "a matching seed is restored then folded to the watermark"
      );
      report.assertToBe(4, snapshot.meta.seeded.seq, "restored cell folds to the tail");
      report.assertToBe(
        15,
        snapshot.states.stale,
        "a stale-version row is skipped and the key folds from init"
      );
      report.assertToBe(
        15,
        snapshot.states.bad,
        "a schema-rejecting row is skipped and the key folds from init"
      );
      report.assertToBe(
        15,
        snapshot.states.future,
        "a row newer than the view end is skipped"
      );

      releaseSeeded();
      releaseStale();
      releaseBad();
      releaseFuture();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 13 - the fork boundary type is the seed event the child folds",
    async () => {
      const report = newReport();
      const sessionId = await newSession();
      await sessions.append(sessionId, "user/message", { id: "u1" });
      await sessions.append(sessionId, "user/message", { id: "u2" });

      const result = await sessions.forkSession({
        sourceSessionId: sessionId,
        boundarySeq: 1,
      });
      const childEvents = await sessions.history(result.childSessionId);
      report.assertToBe(
        SESSION_END_SEED_EVENT,
        childEvents[childEvents.length - 1]?.type,
        "the child ends its inherited prefix with session/end-seed"
      );
      report.assertToBe(
        result.seedSeq,
        childEvents[childEvents.length - 1]?.seq,
        "the seed boundary sits at the inherited count"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
