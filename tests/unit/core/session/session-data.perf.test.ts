/**
 * @module harness/tests/unit/core/session/session-data.perf.test
 * @summary SAA-4406 (SAA-4358-B8, DECAF-895 P3-1): bounded performance check for
 * the State Map full refold. Appends a long session through a real RAM
 * `SessionLogService`, drops the cached `SessionDataView`, and measures the
 * whole-log fold performed by `getStates` on a freshly opened view. The measured
 * milliseconds are written to the test output and bounded by a generous ceiling
 * so the check reports a regression instead of flaking on a slow host.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Adapter } from "@decaf-ts/core";
import { it } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { installReporter, newReport, submitReport } from "../tools/support";
import { describe } from "vitest";

const EVENT_COUNT = 5_000;
const FOLD_CEILING_MS = 5_000;

describe("session data full refold performance (RAM log)", () => {
  const reporter = installReporter("unit-session-data-perf");

  it.report(
    `refolds ${EVENT_COUNT} committed events in under ${FOLD_CEILING_MS}ms`,
    async () => {
      const report = newReport();
      const alias = `harness-session-data-perf-${randomUUID()}`;
      const sessions = new SessionLogService();
      const bus = new EventBus();
      bus.clear();
      try {
        await sessions.initialize({ adapter: "ram", alias });
        (sessions as unknown as { bus: EventBus }).bus = bus;

        const session = await sessions.createSession({ title: "perf", model: "mock" });
        const sessionId = session.sessionId;

        const release = sessions.registerState<number>({
          key: "count",
          init: () => 0,
          apply: (state) => state + 1,
        });

        const appendStart = performance.now();
        for (let index = 0; index < EVENT_COUNT; index += 1) {
          await sessions.append(sessionId, "step/start", { index });
        }
        const appendMs = performance.now() - appendStart;

        sessions.sessionData.invalidate(sessionId);
        const view = await sessions.sessionData.open(sessionId);

        const foldStart = performance.now();
        const snapshot = view.getStates(["count"]);
        const foldMs = performance.now() - foldStart;

        process.stdout.write(
          `[session-data perf] ${EVENT_COUNT} appends: ${appendMs.toFixed(1)}ms; ` +
            `full refold: ${foldMs.toFixed(1)}ms\n`
        );

        report.assertToBe(EVENT_COUNT, snapshot.states.count, "the refold consumes every event");
        report.assertToBe(EVENT_COUNT - 1, snapshot.meta.count.seq, "meta.seq reaches the tail");
        report.assertToBe(EVENT_COUNT - 1, snapshot.asOfSeq, "asOfSeq reaches the tail");
        report.assertToBeLessThan(
          FOLD_CEILING_MS,
          foldMs,
          `full refold stays under ${FOLD_CEILING_MS}ms`
        );

        release();
        await submitReport(reporter, report, { status: 200, data: { foldMs } });
      } finally {
        bus.clear();
        Adapter.unregister(alias);
      }
    },
    { reporter, timeout: 180_000 }
  );
});
