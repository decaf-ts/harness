import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { HarnessError } from "../../../../src/shared/errors";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  DEFAULT_SESSION_TITLE_MAX_BYTES,
  SESSION_TITLE_EVENT,
  SessionTitleService,
  asSessionTitleEvent,
  collectSessionTitleMessages,
  extractSessionTitleText,
  fallbackSessionTitle,
  foldSessionTitle,
  normalizeSessionTitle,
  registerSessionTitleEventType,
  truncateTitleUtf8,
} from "../../../../src/backend/core/session/titles";
import {
  SessionEvent,
  SessionEventTypeRegistry,
} from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

const SESSION_ID = "title-session";

function event(
  seq: number,
  type: string,
  payload: Record<string, any>,
  ts = 1_000 + seq
): SessionEvent {
  return new SessionEvent({
    id: `${SESSION_ID}:${seq}`,
    sessionId: SESSION_ID,
    seq,
    type,
    payload,
    ts,
  });
}

function userMessage(seq: number, text: string): SessionEvent {
  return event(seq, "user/message", {
    id: `user-${seq}`,
    role: "user",
    content: text,
  });
}

describe("session title derivation and persistence", () => {
  const reporter = installReporter("unit-session-titles");
  const aliases: string[] = [];

  let sessions: SessionLogService;
  let titles: SessionTitleService;
  let disposeTitles: (() => void) | undefined;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-titles-ram"),
    });
    titles = new SessionTitleService();
    disposeTitles = titles.initialize({ sessions });
  });

  afterEach(async () => {
    disposeTitles?.();
    disposeTitles = undefined;
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
  });

  void itReportsOnFailure(
    "normalizes terminal controls, collapses whitespace, and caps UTF-8 bytes without splitting code points",
    async () => {
      const report = newReport();

      report.assertToBe(
        "Deploy now",
        normalizeSessionTitle("\u001b[31mDeploy\u001b[0m   now"),
        "ANSI SGR sequences and extra whitespace are stripped"
      );
      report.assertToBe(
        "Deploy now",
        normalizeSessionTitle("\u001b]0;window title\u0007Deploy now"),
        "OSC title sequences are stripped"
      );
      report.assertToBe(
        "Deploy now",
        normalizeSessionTitle("Deploy \u202Enow"),
        "directional controls are stripped"
      );
      report.assertToBe(
        "Deploy now",
        normalizeSessionTitle("  Deploy\n\tnow  "),
        "newlines collapse to a single line"
      );

      report.assertToBe("h", truncateTitleUtf8("héllo", 2), "multi-byte cap");
      report.assertToBe(
        "😀",
        truncateTitleUtf8("😀😀", 5),
        "a code point is never split"
      );
      report.assertToBe(
        "héllo",
        truncateTitleUtf8("héllo", DEFAULT_SESSION_TITLE_MAX_BYTES),
        "short input is untouched"
      );

      const capped = normalizeSessionTitle("x".repeat(200), 10);
      report.assertToBe(10, capped.length, "normalized title respects byte cap");

      report.assertToBe(
        "first second third fourth",
        fallbackSessionTitle("first second third fourth fifth", 4),
        "fallback honors the word cap"
      );
      report.assertToBe(
        "",
        normalizeSessionTitle("\u001b[0m\u0007\u202E"),
        "control-only input normalizes to empty"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "extracts only visible text and parses title events defensively",
    async () => {
      const report = newReport();

      report.assertToBe(
        "plain",
        extractSessionTitleText("plain"),
        "string content passes through"
      );
      report.assertToBe(
        "one\ntwo",
        extractSessionTitleText([
          { type: "text", text: "one" },
          { type: "reasoning", text: "secret" },
          { type: "tool-call", name: "probe" },
          { type: "text", text: "two" },
        ]),
        "only text blocks are extracted"
      );
      report.assertToBe("", extractSessionTitleText(undefined), "undefined content");

      report.assertToBe(
        null,
        asSessionTitleEvent(event(0, "user/message", { content: "x" })),
        "non-title events are ignored"
      );
      report.assertToBe(
        null,
        asSessionTitleEvent(
          event(0, SESSION_TITLE_EVENT, { title: "   " })
        ),
        "blank titles are rejected"
      );

      const parsed = asSessionTitleEvent(
        event(1, SESSION_TITLE_EVENT, {
          title: "  Release review  ",
          messageSeqs: [2, "bad", -1, 3.5, 4],
          source: { kind: "provider", provider: "mock", model: { model: "m1" } },
        })
      );
      report.assertToBeDefined(parsed, "valid title event parses");
      report.assertToBe("Release review", parsed!.title, "title is trimmed");
      report.assertToEqual([2, 4], parsed!.messageSeqs, "invalid message seqs drop");
      report.assertToEqual(
        { kind: "provider", provider: "mock", model: { model: "m1" } },
        parsed!.source,
        "provider source is preserved"
      );
      report.assertToBe(
        "fallback",
        asSessionTitleEvent(
          event(2, SESSION_TITLE_EVENT, { title: "x", source: { kind: "bogus" } })
        )!.source.kind,
        "unknown source kinds fall back"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "folds the latest title last-wins and collects eligible human messages",
    async () => {
      const report = newReport();

      report.assertToBe(
        undefined,
        foldSessionTitle([event(0, "user/message", { content: "x" })]),
        "no title event yields undefined"
      );

      const folded = foldSessionTitle([
        event(0, SESSION_TITLE_EVENT, { title: "first" }, 10),
        userMessage(1, "hello"),
        event(2, SESSION_TITLE_EVENT, { title: "second" }, 30),
      ]);
      report.assertToBe("second", folded!.title, "last title wins");
      report.assertToBe(2, folded!.eventSeq, "event seq recorded");
      report.assertToBe(30, folded!.updatedAt, "updated timestamp recorded");

      const messages = collectSessionTitleMessages([
        event(0, "user/message", { id: "u0", role: "user", content: "   " }),
        event(1, "assistant/message", {
          message: { id: "a1", role: "assistant", content: "hi" },
        }),
        event(2, "user/message", {
          id: "u2",
          role: "user",
          content: [{ type: "text", text: "  real prompt  " }],
        }),
        event(3, "user/message", {
          id: "u3",
          role: "user",
          content: [{ type: "reasoning", text: "hidden" }],
        }),
      ]);
      report.assertToEqual(
        [2],
        messages.map((entry) => entry.seq),
        "only non-empty human text messages qualify"
      );
      report.assertToBe(
        "  real prompt  ",
        messages[0].text,
        "exact source text is preserved"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "registers the title event type reversibly",
    async () => {
      const report = newReport();
      const registry = new SessionEventTypeRegistry([]);

      const dispose = registerSessionTitleEventType(registry);
      report.assertToBe(
        true,
        registry.has(SESSION_TITLE_EVENT),
        "title event type registered"
      );
      report.assertToBe(
        "session/title",
        SESSION_TITLE_EVENT,
        "event name is the documented constant"
      );
      dispose();
      report.assertToBe(
        false,
        registry.has(SESSION_TITLE_EVENT),
        "title event type unwound"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "renames with a pinned user event that survives re-folding and updates the stored session row",
    async () => {
      const report = newReport();
      const created = await sessions.createSession({ title: "Initial title" });

      const renamed = await titles.rename(
        created.sessionId,
        "\u001b[32mDeployment rollback review\u001b[0m"
      );
      report.assertToBe(
        "Deployment rollback review",
        renamed.title,
        "rename normalizes the title"
      );
      report.assertToBe("user", renamed.source.kind, "rename pins a user source");
      report.assertToBeGreaterThanOrEqual(0, renamed.eventSeq, "rename has a durable seq");

      const history = await sessions.history(created.sessionId);
      const titleEvents = history.filter(
        (entry) => entry.type === SESSION_TITLE_EVENT
      );
      report.assertToBe(1, titleEvents.length, "one title event appended");
      report.assertToEqual(
        [],
        (titleEvents[0].payload as Record<string, any>).messageSeqs,
        "explicit rename cites no message"
      );

      const refolded = foldSessionTitle(history);
      report.assertToBe(renamed.title, refolded!.title, "re-fold sees the title");
      report.assertToBe(
        renamed.eventSeq,
        refolded!.eventSeq,
        "re-fold points at the durable event"
      );

      const fresh = new SessionTitleService();
      fresh.initialize({ sessions });
      const viaFresh = await fresh.get(created.sessionId);
      report.assertToBe(
        "Deployment rollback review",
        viaFresh!.title,
        "a fresh service instance reads the folded title"
      );
      report.assertToBe(
        "user",
        viaFresh!.source.kind,
        "fresh read keeps the user source"
      );

      const row = await sessions.getSession(created.sessionId);
      report.assertToBe(
        "Deployment rollback review",
        row.title,
        "the stored session row carries the renamed title"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "rejects empty-after-normalize renames and enforces the configured byte cap",
    async () => {
      const report = newReport();
      const created = await sessions.createSession({ title: "Limits" });
      const capped = new SessionTitleService();
      capped.initialize(
        { sessions },
        { maxTitleBytes: 10, fallbackMaxWords: 2, fallbackMaxBytes: 8 }
      );

      const blank = await capped
        .rename(created.sessionId, "   \u001b[0m \u202E ")
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(true, blank instanceof HarnessError, "empty title rejects");

      const unknownSession = await capped
        .rename("does-not-exist", "title")
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(
        true,
        unknownSession instanceof Error,
        "unknown session rejects"
      );

      const long = await capped.rename(
        created.sessionId,
        "0123456789abcdefghij"
      );
      report.assertToBeLessThanOrEqual(
        10,
        Buffer.byteLength(long.title, "utf8"),
        "configured byte cap is enforced"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "derives the deterministic fallback from the first eligible human message and never overwrites a pinned title",
    async () => {
      const report = newReport();
      const created = await sessions.createSession({ title: "Untitled session" });

      await sessions.append(created.sessionId, "user/message", {
        id: "u-0",
        role: "user",
        content: "   ",
      });
      const firstText = await sessions.append(created.sessionId, "user/message", {
        id: "u-1",
        role: "user",
        content: "Please deploy the staging service now and verify health",
      });
      await sessions.append(created.sessionId, "user/message", {
        id: "u-2",
        role: "user",
        content: "a later prompt that must not win",
      });

      const fallback = await titles.applyFallback(created.sessionId);
      report.assertToBeDefined(fallback, "fallback derives a title");
      report.assertToBe("fallback", fallback!.source.kind, "fallback source kind");
      report.assertToEqual(
        [firstText.seq],
        fallback!.messageSeqs,
        "fallback cites the first eligible message"
      );
      report.assertToBe(
        "Please deploy the staging service now and verify",
        fallback!.title,
        "fallback uses the first eligible message text within the default word cap"
      );

      const again = await titles.applyFallback(created.sessionId);
      report.assertToBe(
        fallback!.title,
        again!.title,
        "a second fallback is a no-op"
      );

      const renamed = await titles.rename(created.sessionId, "Pinned by user");
      const afterPin = await titles.applyFallback(created.sessionId);
      report.assertToBe(
        renamed.title,
        afterPin!.title,
        "fallback never overwrites an explicit title"
      );
      report.assertToBe(
        "user",
        afterPin!.source.kind,
        "pinned source remains user"
      );

      const titleEvents = (await sessions.history(created.sessionId)).filter(
        (entry) => entry.type === SESSION_TITLE_EVENT
      );
      report.assertToBe(
        2,
        titleEvents.length,
        "exactly the fallback and the rename were appended"
      );

      const emptySession = await sessions.createSession({
        title: "No messages yet",
      });
      report.assertToBe(
        undefined,
        await titles.applyFallback(emptySession.sessionId),
        "a session with no human text has no fallback"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "reads the base row title as a synthetic fallback snapshot when no title event exists",
    async () => {
      const report = newReport();
      const created = await sessions.createSession({
        title: "  Base transcript title  ",
      });

      const snapshot = await titles.get(created.sessionId);
      report.assertToBeDefined(snapshot, "base row title is returned");
      report.assertToBe(
        "Base transcript title",
        snapshot!.title,
        "base title is normalized"
      );
      report.assertToBe(-1, snapshot!.eventSeq, "synthetic event seq is -1");
      report.assertToBe("fallback", snapshot!.source.kind, "synthetic source");
      report.assertToEqual([], snapshot!.messageSeqs, "synthetic cites nothing");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
