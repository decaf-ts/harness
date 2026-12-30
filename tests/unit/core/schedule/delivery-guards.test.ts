import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { ScheduleError } from "../../../../src/backend/core/schedule/errors";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { afterEach, beforeEach, describe, vi } from "vitest";

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);

interface FakeHooks {
  sessions?: SessionLogService;
  beforeGuard?: () => Promise<void>;
  afterGuard?: () => Promise<void>;
  failBeforeCommit?: boolean;
  busy?: Set<string>;
}

function fakeAgents(hooks: FakeHooks = {}) {
  return {
    calls: 0,
    async runTurn(
      sessionId: string,
      input: { content: string; id?: string; message?: Record<string, any> },
      options: {
        inputGuard?: (message: any) => Promise<boolean>;
        onInputCommitted?: () => void;
      } = {}
    ) {
      this.calls += 1;
      await hooks.beforeGuard?.();
      const allowed = options.inputGuard
        ? await options.inputGuard(input.message)
        : true;
      if (!allowed) {
        return { cancelled: true, finishReason: "aborted", events: [] };
      }
      await hooks.afterGuard?.();
      if (hooks.failBeforeCommit) throw new Error("model unavailable");
      if (input.message) {
        await hooks.sessions?.append(sessionId, "user/message", input.message);
      }
      options.onInputCommitted?.();
      return { cancelled: false, finishReason: "stop", events: [] };
    },
    isBusy(sessionId: string) {
      return hooks.busy?.has(sessionId) ?? false;
    },
  };
}

describe("schedule delivery guards", () => {
  const reporter = installReporter("unit-schedule-delivery-guards");
  const aliases: string[] = [];
  let sessions: SessionLogService;
  let sessionId: string;
  let schedules: ScheduleService | undefined;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  const boot = (
    deps: Parameters<ScheduleService["initialize"]>[0] = {}
  ): ScheduleService => {
    schedules = new ScheduleService();
    schedules.initialize(
      { sessions, ...deps },
      {
        adapter: "ram",
        alias: trackAlias("harness-schedule-guards"),
        autoStart: false,
        now: () => NOW,
      }
    );
    return schedules;
  };

  beforeEach(async () => {
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-schedule-guards-sessions"),
    });
    const session = await sessions.createSession({
      title: "guard target",
      provider: "mock",
      model: "mock-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (schedules) await schedules.dispose();
    schedules = undefined;
    while (aliases.length) Adapter.unregister(aliases.pop()!);
  });

  const scheduledMessages = async (): Promise<Record<string, any>[]> =>
    (await sessions.history(sessionId))
      .filter((event) => event.type === "user/message")
      .map((event) => event.payload as Record<string, any>);

  void itReportsOnFailure(
    "M2: a schedule paused while its delivery waits does not run or store its message",
    async () => {
      const report = newReport();
      const holder: { service?: ScheduleService } = {};
      let createdId = "";
      const agents = fakeAgents({
        sessions,
        beforeGuard: async () => {
          await holder.service!.pause(createdId);
        },
      });
      const service = boot({ agents });
      holder.service = service;
      const created = await service.create({
        title: "Paused while waiting",
        prompt: "OLD TEXT",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      createdId = created.id;
      const tick = await service.deliverDue(NOW, { await: true });
      report.assertToBe(0, tick.delivered, "paused delivery not delivered");
      report.assertToBe(
        "paused",
        (await service.get(created.id)).status,
        "row stays paused"
      );
      report.assertToEqual([], await scheduledMessages(), "paused stores no message");
      await submitReport(reporter, report, { status: 200, data: { tick } });
    }
  );

  void itReportsOnFailure(
    "M2: a schedule edited while its delivery waits runs the new text, not the old one",
    async () => {
      const report = newReport();
      const holder: { service?: ScheduleService } = {};
      let createdId = "";
      const agents = fakeAgents({
        sessions,
        beforeGuard: async () => {
          await holder.service!.edit(createdId, { prompt: "NEW TEXT" });
        },
      });
      const service = boot({ agents });
      holder.service = service;
      const created = await service.create({
        title: "Edited while waiting",
        prompt: "OLD TEXT",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      createdId = created.id;
      await service.deliverDue(NOW, { await: true });
      report.assertToBe(
        "NEW TEXT",
        (await service.get(created.id)).prompt,
        "edit text stays"
      );
      report.assertToEqual([], await scheduledMessages(), "old text never stored");
      await submitReport(reporter, report, { status: 200, data: { created } });
    }
  );

  void itReportsOnFailure(
    "M2: a schedule deleted while its delivery waits does not run or store its message",
    async () => {
      const report = newReport();
      const holder: { service?: ScheduleService } = {};
      let createdId = "";
      const agents = fakeAgents({
        sessions,
        beforeGuard: async () => {
          await holder.service!.delete(createdId);
        },
      });
      const service = boot({ agents });
      holder.service = service;
      const created = await service.create({
        title: "Deleted while waiting",
        prompt: "DELETE ME",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      createdId = created.id;
      await service.deliverDue(NOW, { await: true });
      let missing: unknown;
      try {
        await service.get(created.id);
      } catch (error: unknown) {
        missing = error;
      }
      report.assertToBe(
        "SCHEDULE_NOT_FOUND",
        missing instanceof ScheduleError ? missing.reason : undefined,
        "deleted row stays deleted"
      );
      report.assertToEqual([], await scheduledMessages(), "deleted stores no message");
      await submitReport(reporter, report, { status: 200, data: { created } });
    }
  );

  void itReportsOnFailure(
    "M2: a row edited or paused after the guard is preserved when delivery fields advance",
    async () => {
      const report = newReport();
      const holder: { service?: ScheduleService } = {};
      let createdId = "";
      const agents = fakeAgents({
        sessions,
        afterGuard: async () => {
          await holder.service!.edit(createdId, {
            prompt: "NEW TEXT AFTER GUARD",
          });
        },
      });
      const service = boot({ agents });
      holder.service = service;
      const created = await service.create({
        title: "Merge reminder",
        prompt: "ORIGINAL TEXT",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      createdId = created.id;
      const tick = await service.deliverDue(NOW, { await: true });
      const view = await service.get(created.id);
      report.assertToBe(1, tick.delivered, "delivery still advances");
      report.assertToBe(
        "NEW TEXT AFTER GUARD",
        view.prompt,
        "concurrent edit is preserved"
      );
      report.assertToBe(1, view.deliveredCount, "delivery count advances");
      report.assertToBe(NOW, view.lastOccurrenceAt, "last occurrence advances");
      await submitReport(reporter, report, { status: 200, data: { view } });
    }
  );

  void itReportsOnFailure(
    "M3: widening the target while the schedule waits is refused at turn start",
    async () => {
      const report = newReport();
      let widened = false;
      const agents = fakeAgents({
        sessions,
        beforeGuard: async () => {
          widened = true;
        },
      });
      const service = boot({
        agents,
        widerThan: async () => widened,
      });
      await service.create({
        title: "Widened target",
        prompt: "Should not run.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
        createdBySessionId: "narrow-creator",
      });
      const tick = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, tick.failed, "widened delivery fails");
      report.assertToBe(0, tick.delivered, "widened delivery not delivered");
      report.assertToEqual([], await scheduledMessages(), "no message reached wider target");
      const row = await service.get(
        (await service.list())[0].id
      );
      report.assertToBe(0, row.deliveredCount, "delivery count unchanged");
      report.assertToContain(
        String(row.lastError),
        "allows more",
        "failure names the wider target"
      );
      await submitReport(reporter, report, { status: 200, data: { tick } });
    }
  );

  void itReportsOnFailure(
    "M4: a turn failure before its message is stored still stores the message",
    async () => {
      const report = newReport();
      const agents = fakeAgents({ sessions, failBeforeCommit: true });
      const service = boot({ agents });
      await service.create({
        title: "Model down",
        prompt: "Store without a model.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      const tick = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, tick.delivered, "delivery completed");
      report.assertToBe(
        1,
        (await scheduledMessages()).length,
        "message stored without a model"
      );
      report.assertToBe(1, (await service.list())[0].deliveredCount, "row advanced");
      await submitReport(reporter, report, { status: 200, data: { tick } });
    }
  );

  void itReportsOnFailure(
    "M4: a failure before the message is stored is retried on later passes",
    async () => {
      const report = newReport();
      const agents = fakeAgents({ sessions });
      const original = sessions.append.bind(sessions);
      let failures = 4;
      vi.spyOn(sessions, "append").mockImplementation(
        async (session: string, type: string, payload?: any, ...rest: any[]) => {
          if (
            type === "user/message" &&
            payload?.source?.kind === "schedule" &&
            failures > 0
          ) {
            failures -= 1;
            throw new Error("disk unavailable");
          }
          return original(session, type, payload, ...rest);
        }
      );
      const service = boot({ agents });
      await service.create({
        title: "Transient failure",
        prompt: "Try again.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      const first = await service.deliverDue(NOW, { await: true });
      const second = await service.deliverDue(NOW, { await: true });
      const third = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, first.failed, "first pass fails");
      report.assertToBe(1, second.failed, "second pass retries and fails");
      report.assertToBe(1, third.delivered, "third pass succeeds");
      report.assertToBe(
        1,
        (await scheduledMessages()).length,
        "message stored once after retry"
      );
      await submitReport(reporter, report, {
        status: 200,
        data: { first: first.failed, second: second.failed, third: third.delivered },
      });
    }
  );

  void itReportsOnFailure(
    "M5: an already stored occurrence never starts a second turn",
    async () => {
      const report = newReport();
      const agents = fakeAgents({ sessions });
      const service = boot({ agents });
      const created = await service.create({
        title: "Stored once",
        prompt: "Do not duplicate.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      const messageId = `schedule-message-${created.id}-${NOW}`;
      await sessions.append(sessionId, "user/message", {
        id: messageId,
        role: "user",
        content: "already stored",
        source: { kind: "schedule", scheduleId: created.id, occurrenceAt: NOW },
      });
      const tick = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, tick.delivered, "existing message acknowledged");
      report.assertToBe(0, agents.calls, "no second turn started");
      report.assertToBe(
        1,
        (await scheduledMessages()).length,
        "message not stored twice"
      );
      report.assertToBe(
        1,
        (await service.get(created.id)).deliveredCount,
        "row advanced once"
      );
      await submitReport(reporter, report, { status: 200, data: { tick } });
    }
  );

  void itReportsOnFailure(
    "M6: an archived conversation is refused for create, edit, resume and delivery",
    async () => {
      const report = newReport();
      let archived = false;
      const agents = fakeAgents({ sessions });
      const service = boot({ agents, isArchived: async () => archived });
      archived = true;
      let createError: unknown;
      try {
        await service.create({
          title: "Archived target",
          prompt: "No spending.",
          timing: { kind: "at", at: NOW },
          target: { kind: "session", sessionId },
        });
      } catch (error: unknown) {
        createError = error;
      }
      report.assertToBe(
        "SCHEDULE_TARGET_ARCHIVED",
        createError instanceof ScheduleError ? createError.reason : undefined,
        "create refuses an archived target"
      );
      archived = false;
      const created = await service.create({
        title: "Archived later",
        prompt: "No spending later.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      archived = true;
      const tick = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, tick.failed, "delivery refused");
      report.assertToBe(0, agents.calls, "no turn started");
      report.assertToEqual([], await scheduledMessages(), "no message stored");
      const row = await service.get(created.id);
      report.assertToBe(0, row.deliveredCount, "row not advanced");
      report.assertToContain(String(row.lastError), "archived", "error says archived");

      let resumeError: unknown;
      await service.pause(created.id);
      try {
        await service.resume(created.id);
      } catch (error: unknown) {
        resumeError = error;
      }
      report.assertToBe(
        "SCHEDULE_TARGET_ARCHIVED",
        resumeError instanceof ScheduleError ? resumeError.reason : undefined,
        "resume refuses an archived target"
      );
      await submitReport(reporter, report, { status: 200, data: { tick } });
    }
  );

  void itReportsOnFailure(
    "M6: a busy conversation is skipped so another schedule is not held",
    async () => {
      const report = newReport();
      const busy = new Set<string>();
      const other = await sessions.createSession({
        title: "idle target",
        provider: "mock",
        model: "mock-model",
      });
      const agents = fakeAgents({ sessions, busy });
      const service = boot({ agents });
      await service.create({
        title: "Busy X",
        prompt: "Wait.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      await service.create({
        title: "Idle Y",
        prompt: "Run.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId: other.sessionId },
      });
      busy.add(sessionId);
      const tick = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, tick.skipped, "busy target skipped");
      report.assertToBe(1, tick.delivered, "idle target delivered");
      report.assertToEqual([], await scheduledMessages(), "busy target stores no message");
      busy.delete(sessionId);
      const next = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, next.delivered, "retry after idle delivers");
      report.assertToBe(1, (await scheduledMessages()).length, "busy target stores one message");
      await submitReport(reporter, report, { status: 200, data: { tick, next } });
    }
  );

  void itReportsOnFailure(
    "M6: an archived target refusal does not exhaust the delivery and runs after unarchiving",
    async () => {
      const report = newReport();
      let archived = false;
      const agents = fakeAgents({ sessions });
      const service = boot({ agents, isArchived: async () => archived });
      const created = await service.create({
        title: "Archived then due",
        prompt: "Run once unarchived.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      archived = true;
      const passes = [];
      for (let index = 0; index < 4; index += 1) {
        passes.push(await service.deliverDue(NOW, { await: true }));
      }
      report.assertToBe(4, passes.filter((tick) => tick.failed === 1).length, "every archived pass is refused");
      report.assertToBe(0, agents.calls, "archived target starts no turn");
      archived = false;
      const after = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, after.delivered, "overdue schedule runs after unarchiving");
      report.assertToBe(1, (await scheduledMessages()).length, "message stored after unarchiving");
      report.assertToBe(1, (await service.get(created.id)).deliveredCount, "row advances after unarchiving");
      await submitReport(reporter, report, { status: 200, data: { passes, after } });
    }
  );

  void itReportsOnFailure(
    "M4: the bounded retries stop after the last attempt",
    async () => {
      const report = newReport();
      const agents = fakeAgents({ sessions });
      const original = sessions.append.bind(sessions);
      let attempts = 0;
      vi.spyOn(sessions, "append").mockImplementation(
        async (session: string, type: string, payload?: any, ...rest: any[]) => {
          if (
            type === "user/message" &&
            payload?.source?.kind === "schedule"
          ) {
            attempts += 1;
            throw new Error("disk unavailable");
          }
          return original(session, type, payload, ...rest);
        }
      );
      const service = boot({ agents });
      const created = await service.create({
        title: "Always fails",
        prompt: "Try forever.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId },
      });
      const first = await service.deliverDue(NOW, { await: true });
      const second = await service.deliverDue(NOW, { await: true });
      const third = await service.deliverDue(NOW, { await: true });
      const fourth = await service.deliverDue(NOW, { await: true });
      report.assertToBe(1, first.failed, "first attempt fails");
      report.assertToBe(1, second.failed, "second attempt fails");
      report.assertToBe(1, third.failed, "third attempt fails");
      report.assertToBe(0, fourth.due, "no fourth attempt is due");
      report.assertToBe(0, fourth.failed, "no fourth attempt runs");
      report.assertToBe(3, agents.calls, "only the bounded attempts ran");
      report.assertToBe(0, (await service.get(created.id)).deliveredCount, "row not delivered");
      await submitReport(reporter, report, {
        status: 200,
        data: { first, second, third, fourth, attempts, calls: agents.calls },
      });
    }
  );

  void itReportsOnFailure(
    "M4: an always-failing new conversation target creates one reserved session, not one per attempt",
    async () => {
      const report = newReport();
      const agents = fakeAgents({ sessions });
      const original = sessions.append.bind(sessions);
      vi.spyOn(sessions, "append").mockImplementation(
        async (session: string, type: string, payload?: any, ...rest: any[]) => {
          if (
            type === "user/message" &&
            payload?.source?.kind === "schedule"
          ) {
            throw new Error("disk unavailable");
          }
          return original(session, type, payload, ...rest);
        }
      );
      const service = boot({ agents });
      await service.create({
        title: "Always fails in a new conversation",
        prompt: "Try forever.",
        timing: { kind: "at", at: NOW },
        target: { kind: "new" },
      });
      for (let index = 0; index < 4; index += 1) {
        await service.deliverDue(NOW, { await: true });
      }
      const created = (await sessions.listSessions()).filter(
        (session) => session.title === "Scheduled: Always fails in a new conversation"
      );
      report.assertToBe(1, created.length, "one reserved session remains, not one per attempt");
      await submitReport(reporter, report, {
        status: 200,
        data: { sessions: created.map((session) => session.sessionId) },
      });
    }
  );

  void itReportsOnFailure(
    "M4: a new conversation whose creation always fails leaves no session behind",
    async () => {
      const report = newReport();
      const agents = fakeAgents({ sessions });
      let attempts = 0;
      vi.spyOn(sessions, "createSession").mockImplementation(async () => {
        attempts += 1;
        throw new Error("cannot create");
      });
      const service = boot({ agents });
      await service.create({
        title: "Cannot create",
        prompt: "Try forever.",
        timing: { kind: "at", at: NOW },
        target: { kind: "new" },
      });
      for (let index = 0; index < 4; index += 1) {
        await service.deliverDue(NOW, { await: true });
      }
      const listed = await sessions.listSessions();
      report.assertToBe(1, listed.length, "only the original session exists");
      report.assertToBe(3, attempts, "creation was attempted once per bounded attempt");
      await submitReport(reporter, report, {
        status: 200,
        data: { listed: listed.length, attempts },
      });
    }
  );
});
