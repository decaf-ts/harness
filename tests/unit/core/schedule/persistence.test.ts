import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, afterEach, it, expect } from "vitest";
import { SchedulerLease } from "../../../../src/backend/core/schedule/schedulerLease";

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const ONE_DAY = 86_400_000;

describe("schedule persistence (unit, fs adapter)", () => {
  const reporter = installReporter("unit-schedule-persistence");
  const aliases: string[] = [];
  const roots: string[] = [];

  afterEach(async () => {
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "survives dispose and re-init on the same fs alias/root for one schedule",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-schedule-persist-");
      roots.push(root);
      const alias = `harness-schedule-persist-${randomUUID()}`;
      aliases.push(alias);

      const first = new ScheduleService();
      first.initialize(
        {},
        { adapter: "fs", root, alias, autoStart: false, now: () => NOW }
      );

      const created = await first.create({
        title: "Durable reminder",
        prompt: "This schedule must survive a restart.",
        timing: { kind: "at", at: NOW + ONE_DAY },
        target: { kind: "session", sessionId: "session-persist" },
      });

      await first.dispose();

      const second = new ScheduleService();
      second.initialize(
        {},
        { adapter: "fs", root, alias, autoStart: false, now: () => NOW }
      );

      const read = await second.get(created.id);
      report.assertToBe(created.id, read.id, "persisted id");
      report.assertToBe("Durable reminder", read.title, "persisted title");
      report.assertToBe("This schedule must survive a restart.", read.prompt, "persisted prompt");
      report.assertToBe("active", read.status, "persisted status");
      report.assertToBe(1, read.revision, "persisted revision");
      report.assertToBe(NOW + ONE_DAY, read.nextRunAt, "persisted next run");
      report.assertToEqual(
        { kind: "at", at: NOW + ONE_DAY },
        read.timing,
        "persisted timing"
      );

      const listed = await second.list();
      report.assertToBe(1, listed.length, "one schedule after restart");
      report.assertToBe(created.id, listed[0].id, "listed persisted id");

      await second.dispose();

      await submitReport(reporter, report, { status: 200, data: { id: created.id } });
    }
  );

  it("a fresh lease of the same process number is owned after its stale time", async () => {
    const dir = await tempDir("harness-schedule-lease-");
    roots.push(dir);
    const first = new SchedulerLease(dir, 120);
    expect(await first.acquire()).toBe(true);
    const second = new SchedulerLease(dir, 120);
    expect(await second.acquire()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 180));
    expect(await second.acquire()).toBe(true);
  });

  it("concurrent acquires of one lease all report ownership", async () => {
    const dir = await tempDir("harness-schedule-lease-");
    roots.push(dir);
    const lease = new SchedulerLease(dir, 120);
    const results = await Promise.all([
      lease.acquire(),
      lease.acquire(),
      lease.acquire(),
    ]);
    expect(results).toEqual([true, true, true]);
  });
});
