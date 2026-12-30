import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  latestOccurrenceAtOrBefore,
  localParts,
  nextOccurrence,
  wallClockToEpoch,
} from "../../../../src/backend/core/schedule/recurrence";
import type { ScheduleTiming } from "../../../../src/backend/core/schedule/types";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe } from "vitest";

describe("schedule recurrence time zones (unit)", () => {
  const reporter = installReporter("unit-schedule-recurrence-timezone");

  void itReportsOnFailure(
    "resolves daily 09:00 Asia/Shanghai to 01:00 UTC and back",
    async () => {
      const report = newReport();
      const timing: ScheduleTiming = {
        kind: "daily",
        time: "09:00:00",
        timeZone: "Asia/Shanghai",
      };

      const expected = Date.UTC(2026, 5, 15, 1, 0, 0);
      const after = Date.UTC(2026, 5, 15, 0, 0, 0);

      report.assertToBe(
        expected,
        nextOccurrence(timing, after),
        "next daily occurrence in Shanghai"
      );
      report.assertToBe(
        expected,
        latestOccurrenceAtOrBefore(timing, expected),
        "latest daily occurrence at-or-before the instant"
      );
      report.assertToBe(
        expected,
        wallClockToEpoch("Asia/Shanghai", {
          year: 2026,
          month: 6,
          day: 15,
          hour: 9,
          minute: 0,
          second: 0,
        }),
        "wall-clock conversion in Shanghai"
      );

      const parts = localParts(expected, "Asia/Shanghai");
      report.assertToBe(2026, parts.year, "Shanghai year");
      report.assertToBe(6, parts.month, "Shanghai month");
      report.assertToBe(15, parts.day, "Shanghai day");
      report.assertToBe(9, parts.hour, "Shanghai hour");
      report.assertToBe(0, parts.minute, "Shanghai minute");

      await submitReport(reporter, report, { status: 200, data: { expected } });
    }
  );

  void itReportsOnFailure(
    "resolves daily 09:00 America/New_York across the 2026 spring-forward DST boundary",
    async () => {
      const report = newReport();
      const timing: ScheduleTiming = {
        kind: "daily",
        time: "09:00:00",
        timeZone: "America/New_York",
      };

      const beforeDst = Date.UTC(2026, 2, 7, 14, 0, 0);
      const afterDst = Date.UTC(2026, 2, 8, 13, 0, 0);

      report.assertToBe(
        beforeDst,
        nextOccurrence(timing, Date.UTC(2026, 2, 7, 0, 0, 0)),
        "day before spring-forward stays on EST (UTC-5)"
      );
      report.assertToBe(
        afterDst,
        nextOccurrence(timing, Date.UTC(2026, 2, 8, 0, 0, 0)),
        "spring-forward day uses EDT (UTC-4)"
      );
      report.assertToBe(
        Date.UTC(2026, 2, 7, 14, 0, 0),
        wallClockToEpoch("America/New_York", {
          year: 2026,
          month: 3,
          day: 7,
          hour: 9,
          minute: 0,
          second: 0,
        }),
        "wall-clock conversion before DST"
      );
      report.assertToBe(
        Date.UTC(2026, 2, 8, 13, 0, 0),
        wallClockToEpoch("America/New_York", {
          year: 2026,
          month: 3,
          day: 8,
          hour: 9,
          minute: 0,
          second: 0,
        }),
        "wall-clock conversion after DST"
      );

      report.assertToBe(
        beforeDst,
        latestOccurrenceAtOrBefore(timing, Date.UTC(2026, 2, 8, 12, 0, 0)),
        "before today's 09:00 the previous day's EST occurrence is latest"
      );
      report.assertToBe(
        afterDst,
        latestOccurrenceAtOrBefore(timing, afterDst),
        "latest occurrence on spring-forward day is 09:00 EDT"
      );

      report.assertToBe(
        9,
        localParts(beforeDst, "America/New_York").hour,
        "local hour before DST"
      );
      report.assertToBe(
        9,
        localParts(afterDst, "America/New_York").hour,
        "local hour after DST"
      );

      await submitReport(reporter, report, { status: 200, data: { beforeDst, afterDst } });
    }
  );

  void itReportsOnFailure(
    "computes weekly and cron occurrences in an explicit zone",
    async () => {
      const report = newReport();
      const expected = Date.UTC(2026, 5, 15, 1, 0, 0);
      const after = Date.UTC(2026, 5, 15, 0, 0, 0);

      const weekly: ScheduleTiming = {
        kind: "weekly",
        time: "09:00:00",
        timeZone: "Asia/Shanghai",
        weekdays: [1],
      };
      report.assertToBe(
        expected,
        nextOccurrence(weekly, after),
        "Monday 09:00 Shanghai weekly occurrence"
      );

      const cron: ScheduleTiming = {
        kind: "cron",
        expression: "0 9 * * *",
        timeZone: "Asia/Shanghai",
      };
      report.assertToBe(
        expected,
        nextOccurrence(cron, after),
        "cron 09:00 Shanghai occurrence"
      );

      const nyCron: ScheduleTiming = {
        kind: "cron",
        expression: "0 9 * * *",
        timeZone: "America/New_York",
      };
      report.assertToBe(
        Date.UTC(2026, 2, 8, 13, 0, 0),
        nextOccurrence(nyCron, Date.UTC(2026, 2, 8, 0, 0, 0)),
        "cron 09:00 New York on spring-forward day uses EDT"
      );

      await submitReport(reporter, report, { status: 200, data: { expected } });
    }
  );
});
