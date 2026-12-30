import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { otherProcess } from "../session/other-process";
import { afterAll, describe, expect, test } from "vitest";

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);

/**
 * Two harness processes on one data root.
 */
describe("integration: one scheduler per data root", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-one-scheduler-"));
  const services: ScheduleService[] = [];

  async function harness(alias: string) {
    const loaded = await otherProcess();
    const sessions = new loaded.SessionLogService();
    await sessions.initialize({ adapter: "fs", alias, root });
    const schedules = new loaded.ScheduleService();
    schedules.initialize(
      { sessions },
      { alias, autoStart: false, now: () => NOW }
    );
    await schedules.list();
    services.push(schedules);
    return { sessions, schedules };
  }

  const request = (sessionId: string) => ({
    title: "Due",
    prompt: "ping",
    timing: { kind: "at" as const, at: NOW },
    target: { kind: "session" as const, sessionId },
  });

  afterAll(async () => {
    for (const service of services) await service.dispose();
    rmSync(root, { recursive: true, force: true });
  });

  test("only the owner delivers; the other creates and lists; then takes over", async () => {
    const alias = `scheduler-${randomUUID()}`;
    const server = await harness(alias);
    const { sessionId } = await server.sessions.createSession({ title: "s" });
    await server.schedules.deliverDue(NOW - 1000, { await: true });

    const cli = await harness(alias);
    await cli.schedules.create(request(sessionId));
    expect(await cli.schedules.list()).toHaveLength(1);
    expect((await cli.schedules.deliverDue(NOW, { await: true })).due).toBe(0);

    for (const n of [1, 2, 3]) {
      await server.sessions.append(sessionId, "user/message", { n });
    }
    expect(
      (await server.schedules.deliverDue(NOW, { await: true })).delivered
    ).toBe(1);
    expect(await server.sessions.history(sessionId)).toHaveLength(4);

    await server.schedules.dispose();
    await cli.schedules.create(request(sessionId));
    expect(
      (await cli.schedules.deliverDue(NOW, { await: true })).delivered
    ).toBe(1);
  });

  test("takes over from an owner whose process is gone", async () => {
    const alias = `scheduler-${randomUUID()}`;
    mkdirSync(join(root, alias));
    // no process has this pid
    writeFileSync(
      join(root, alias, "scheduler-lease-1"),
      JSON.stringify({ pid: 2 ** 30, token: "gone" })
    );
    const next = await harness(alias);
    const { sessionId } = await next.sessions.createSession({ title: "s" });
    await next.schedules.create(request(sessionId));
    expect(
      (await next.schedules.deliverDue(NOW, { await: true })).delivered
    ).toBe(1);
  });
});
