import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  LATEST_REMINDER_EVENT_TYPE,
  LATEST_REMINDER_MESSAGE_PREFIX,
  LATEST_REMINDER_SOURCE,
  LatestReminderService,
  formatLatestReminder,
  isLatestReminderMessage,
  resolveReminderLanguage,
  resolveReminderPlatform,
} from "../../../../src/backend/core/context/index";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("latest-reminder context (unit)", () => {
  const reporter = installReporter("unit-context-latest-reminder");
  const aliases: string[] = [];
  let sessions: SessionLogService;
  let sessionId: string;

  beforeEach(async () => {
    const alias = `harness-latest-reminder-${randomUUID()}`;
    aliases.push(alias);
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    const session = await sessions.createSession({ title: "latest reminder" });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
  });

  const reminderCount = async (): Promise<number> =>
    (await sessions.history(sessionId)).filter(
      (event) => event.type === LATEST_REMINDER_EVENT_TYPE
    ).length;

  void itReportsOnFailure(
    "formats the en/UTC line deterministically into five comma segments",
    async () => {
      const report = newReport();
      const timestamp = Date.UTC(2024, 0, 15, 12, 0, 0);
      const line = formatLatestReminder({
        timestamp,
        timeZone: "UTC",
        language: "en",
        platform: "linux",
      });

      report.assertToBe(
        "2024-01-15,Monday,,linux,English",
        line,
        "en/UTC reminder line"
      );
      const segments = line.split(",");
      report.assertToBe(5, segments.length, "five comma segments");
      report.assertToBe("", segments[2], "empty slot after the weekday");

      await submitReport(reporter, report, {
        status: 200,
        data: { line, segments },
      });
    }
  );

  void itReportsOnFailure(
    "formats the zh/Asia/Kolkata line with the local calendar date and native language name",
    async () => {
      const report = newReport();
      const timestamp = Date.UTC(2024, 0, 15, 20, 0, 0);
      const line = formatLatestReminder({
        timestamp,
        timeZone: "Asia/Kolkata",
        language: "zh",
        platform: "linux",
      });

      report.assertToBe(
        "2024-01-16,星期二,,linux,中文",
        line,
        "zh/Asia/Kolkata reminder line crosses the UTC date boundary"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { line },
      });
    }
  );

  void itReportsOnFailure(
    "resolves an empty timeZone instead of throwing and still renders five segments",
    async () => {
      const report = newReport();
      const timestamp = Date.UTC(2024, 0, 15, 12, 0, 0);

      let line = "";
      let formatError: unknown;
      try {
        line = formatLatestReminder({
          timestamp,
          timeZone: "",
          language: "en",
          platform: "linux",
        });
      } catch (error) {
        formatError = error;
      }
      report.assertToBe(
        undefined,
        formatError,
        "empty timeZone does not throw (previously RangeError)"
      );

      const segments = line.split(",");
      report.assertToBe(5, segments.length, "five comma segments");
      report.assertToBe(
        true,
        /^\d{4}-\d{2}-\d{2}$/u.test(segments[0]),
        "first segment is a YYYY-MM-DD date"
      );
      report.assertToBeTruthy(segments[1], "second segment is a weekday");
      report.assertToBe(
        "",
        segments[2],
        "third empty-location slot stays empty"
      );
      report.assertToBe("linux", segments[3], "platform segment");
      report.assertToBe("English", segments[4], "language segment");

      const service = new LatestReminderService({
        sessions,
        language: "en",
        timeZone: "",
        platform: "linux",
        now: () => timestamp,
      });
      let record: ReturnType<LatestReminderService["buildRecord"]> | undefined;
      let recordError: unknown;
      try {
        record = service.buildRecord("user-1");
      } catch (error) {
        recordError = error;
      }
      report.assertToBe(
        undefined,
        recordError,
        "service with empty timeZone builds a record without throwing"
      );
      report.assertToBeDefined(record, "record built with a resolved time zone");
      report.assertToBe(
        true,
        /^\d{4}-\d{2}-\d{2}$/u.test(String(record?.date)),
        "record date is YYYY-MM-DD"
      );
      report.assertToBeTruthy(record?.weekday, "record weekday is non-empty");
      report.assertToBeTruthy(
        service.reminderTimeZone,
        "service resolved a non-empty time zone"
      );

      const message = await service.prepare(sessionId, {
        model: "mock-model",
        sessionId,
        messages: [
          { id: "user-1", role: "user" as const, content: "hello there" },
        ],
      });
      report.assertToBeDefined(message, "prepare appends a reminder");
      report.assertToBe("system", message?.role, "reminder role is system");
      report.assertToContain(
        String(message?.content),
        record?.line,
        "message carries the rendered empty-zone line"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { line, record, message },
      });
    }
  );

  void itReportsOnFailure(
    "resolves locale subtags and a non-empty platform label",
    async () => {
      const report = newReport();
      report.assertToBe(
        "pt",
        resolveReminderLanguage("pt-BR"),
        "pt-BR resolves to pt"
      );
      report.assertToBe(
        "zh",
        resolveReminderLanguage("zh-Hans-CN"),
        "zh-Hans-CN resolves to zh"
      );
      report.assertToBe(
        "en",
        resolveReminderLanguage("xx-unknown"),
        "unknown locale falls back to en"
      );
      report.assertToBe(
        "en",
        resolveReminderLanguage(undefined),
        "missing locale falls back to en"
      );

      const platform = resolveReminderPlatform();
      report.assertToBeTruthy(platform, "default platform is non-empty");
      report.assertToBe(
        "darwin",
        resolveReminderPlatform("  darwin  "),
        "explicit platform is trimmed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          pt: resolveReminderLanguage("pt-BR"),
          platform,
        },
      });
    }
  );

  void itReportsOnFailure(
    "records exactly one durable reminder per user message across in-process and durable dedupe",
    async () => {
      const report = newReport();
      async function prepare(): Promise<{
        message: Awaited<ReturnType<LatestReminderService["prepare"]>>;
      }> {
        return { message: await service.prepare(sessionId, request) };
      }

      const timestamp = Date.UTC(2024, 0, 15, 12, 0, 0);
      const request = {
        model: "mock-model",
        sessionId,
        messages: [
          { id: "user-1", role: "user" as const, content: "hello there" },
        ],
      };
      const service = new LatestReminderService({
        sessions,
        language: "en",
        timeZone: "UTC",
        platform: "linux",
        now: () => timestamp,
      });

      const first = await prepare();
      report.assertToBeDefined(first.message, "first prepare returns a message");
      report.assertToBe("system", first.message?.role, "reminder role");
      report.assertToBe(
        LATEST_REMINDER_SOURCE,
        first.message?.source,
        "reminder source tag"
      );
      report.assertToBe(
        `${LATEST_REMINDER_MESSAGE_PREFIX}user-1`,
        first.message?.id,
        "reminder id derives from the user message id"
      );
      report.assertToBe(
        "<system-reminder>\n2024-01-15,Monday,,linux,English\n</system-reminder>",
        first.message?.content,
        "rendered reminder message"
      );
      report.assertToBe(
        true,
        isLatestReminderMessage(first.message),
        "detects its own reminder message"
      );

      const afterFirst = await sessions.history(sessionId);
      const events = afterFirst.filter(
        (event) => event.type === LATEST_REMINDER_EVENT_TYPE
      );
      report.assertToBe(1, events.length, "one reminder event after first prepare");
      const payload = events[0]?.payload as Record<string, any>;
      report.assertToBe("user-1", payload.messageId, "payload message id");
      report.assertToBe(
        "2024-01-15,Monday,,linux,English",
        payload.line,
        "payload line"
      );
      report.assertToBe("2024-01-15", payload.date, "payload date");
      report.assertToBe("Monday", payload.weekday, "payload weekday");
      report.assertToBe("en", payload.language, "payload language");
      report.assertToBe("linux", payload.platform, "payload platform");
      report.assertToBe("UTC", payload.timeZone, "payload time zone");
      report.assertToBe(LATEST_REMINDER_SOURCE, payload.source, "payload source");
      report.assertToEqual(
        first.message,
        payload.message,
        "payload carries the rendered message"
      );

      const second = await prepare();
      report.assertToBe(
        undefined,
        second.message,
        "second prepare for the same message is a no-op"
      );
      report.assertToBe(
        1,
        await reminderCount(),
        "in-process dedupe keeps a single event"
      );

      const fresh = new LatestReminderService({
        sessions,
        language: "en",
        timeZone: "UTC",
        platform: "linux",
      });
      const hydrated = await fresh.prepare(sessionId, request);
      report.assertToBe(
        undefined,
        hydrated,
        "a restarted service hydrates the durable record"
      );
      report.assertToBe(
        1,
        await reminderCount(),
        "durable hydration keeps a single event"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          event: events[0],
          message: first.message,
        },
      });
    }
  );

  void itReportsOnFailure(
    "skips recording when disabled or when the request has no routable session",
    async () => {
      const report = newReport();
      const request = {
        model: "mock-model",
        messages: [{ id: "user-1", role: "user" as const, content: "hello" }],
      };
      const disabled = new LatestReminderService({
        sessions,
        language: "en",
        timeZone: "UTC",
        platform: "linux",
        enabled: false,
      });
      report.assertToBe(
        undefined,
        await disabled.prepare(sessionId, request),
        "disabled service records nothing"
      );

      const enabled = new LatestReminderService({
        sessions,
        language: "en",
        timeZone: "UTC",
        platform: "linux",
      });
      report.assertToBe(
        undefined,
        await enabled.prepare("", { ...request, sessionId: "" }),
        "missing session id records nothing"
      );
      report.assertToBe(
        0,
        await reminderCount(),
        "no reminder events were appended"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { count: await reminderCount() },
      });
    }
  );
});
