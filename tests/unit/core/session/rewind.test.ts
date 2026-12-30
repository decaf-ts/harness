/**
 * @module harness/tests/unit/core/session/rewind.test
 * @summary SAA-4384 (DECAF-895 P1-2): unit/contract coverage for the session
 * rewind/retract backend primitive. Exercises {@link findRewindBoundary},
 * `SessionLogService.forkSession`, `forkBeforeMessage`, the per-turn abort
 * registry, and the idempotent archive status update against a real RAM log.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  SESSION_END_SEED_EVENT,
  findRewindBoundary,
} from "../../../../src/backend/core/session/fork";
import { SessionEvent } from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

function boundaryEvent(
  seq: number,
  type: string,
  payload: Record<string, any> = {}
): Pick<SessionEvent, "type" | "payload" | "seq"> {
  return { seq, type, payload };
}

function userMessage(seq: number, id: string): Pick<SessionEvent, "type" | "payload" | "seq"> {
  return boundaryEvent(seq, "user/message", {
    id,
    role: "user",
    content: `message ${id}`,
  });
}

interface SeededConversation {
  sourceSessionId: string;
  retractedId: string;
  firstTurnId: string;
}

describe("findRewindBoundary contract (pure)", () => {
  const reporter = installReporter("unit-session-rewind-boundary");

  void itReportsOnFailure(
    "STEP 1 - cuts at the last completed turn/end before the retracted message's Turn and never into the first Turn",
    async () => {
      const report = newReport();
      const events = [
        boundaryEvent(0, "turn/start", { turnId: "turn-1" }),
        userMessage(1, "u-1"),
        boundaryEvent(2, "assistant/message", { role: "assistant", content: "hi" }),
        boundaryEvent(3, "turn/end", { turnId: "turn-1", status: "completed" }),
        boundaryEvent(4, "turn/start", { turnId: "turn-2" }),
        userMessage(5, "u-2"),
      ];

      report.assertToBe(
        3,
        findRewindBoundary(events, "u-2"),
        "inclusive boundary is the completed turn/end before Turn 2"
      );
      report.assertToBe(
        undefined,
        findRewindBoundary(events, "u-1"),
        "a message inside the first Turn has no boundary"
      );
      report.assertToBe(
        undefined,
        findRewindBoundary(events, "missing"),
        "an unknown message has no boundary"
      );
      await submitReport(reporter, report, { status: 200, data: { events } });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a message outside every Turn has no boundary",
    async () => {
      const report = newReport();
      const events = [
        userMessage(0, "u-0"),
        boundaryEvent(1, "turn/start", { turnId: "turn-1" }),
        userMessage(2, "u-1"),
      ];

      report.assertToBe(
        undefined,
        findRewindBoundary(events, "u-0"),
        "a message before any Turn has no completed-turn boundary"
      );
      await submitReport(reporter, report, { status: 200, data: { events } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - extends over standalone events after turn/end but stops at a queued user/message",
    async () => {
      const report = newReport();
      const extended = [
        boundaryEvent(0, "turn/start", { turnId: "turn-1" }),
        userMessage(1, "u-1"),
        boundaryEvent(2, "assistant/message", { role: "assistant", content: "hi" }),
        boundaryEvent(3, "turn/end", { turnId: "turn-1", status: "completed" }),
        boundaryEvent(4, "session/updated", { title: "renamed" }),
        boundaryEvent(5, "skill/catalog-update", { revision: 2 }),
        boundaryEvent(6, "turn/start", { turnId: "turn-2" }),
        userMessage(7, "u-2"),
      ];
      report.assertToBe(
        5,
        findRewindBoundary(extended, "u-2"),
        "boundary widens over standalone events up to turn/start"
      );

      const queued = [
        boundaryEvent(0, "turn/start", { turnId: "turn-1" }),
        userMessage(1, "u-1"),
        boundaryEvent(2, "assistant/message", { role: "assistant", content: "hi" }),
        boundaryEvent(3, "turn/end", { turnId: "turn-1", status: "completed" }),
        userMessage(4, "u-queued"),
        boundaryEvent(5, "turn/start", { turnId: "turn-2" }),
        userMessage(6, "u-2"),
      ];
      report.assertToBe(
        3,
        findRewindBoundary(queued, "u-2"),
        "a queued user/message closes the extension boundary"
      );
      await submitReport(reporter, report, {
        status: 200,
        data: { extended, queued },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a Turn with no preceding completed Turn has no boundary",
    async () => {
      const report = newReport();
      const events = [
        boundaryEvent(0, "turn/start", { turnId: "turn-1" }),
        boundaryEvent(1, "assistant/message", { role: "assistant", content: "started" }),
        userMessage(2, "u-1"),
      ];
      report.assertToBe(
        undefined,
        findRewindBoundary(events, "u-1"),
        "first Turn without a prior turn/end has no boundary"
      );
      await submitReport(reporter, report, { status: 200, data: { events } });
    }
  );
});

describe("SessionLogService rewind primitives against a real RAM log", () => {
  const reporter = installReporter("unit-session-rewind-service");
  let bus: EventBus;
  let sessions: SessionLogService;
  let alias: string;

  beforeEach(async () => {
    alias = `harness-session-rewind-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    Adapter.setCurrent(alias);
    bus = new EventBus();
    bus.clear();
    (sessions as unknown as { bus: EventBus }).bus = bus;
  });

  afterEach(() => {
    bus?.clear();
    if (alias) Adapter.unregister(alias);
  });

  async function seedConversation(
    scope: { workspaceId?: string; projectId?: string } = {}
  ): Promise<SeededConversation> {
    const session = await sessions.createSession({
      title: "Rewind source",
      model: "mock",
      ...scope,
    });
    const sourceSessionId = session.sessionId;
    const append = (type: string, payload: Record<string, any> = {}) =>
      sessions.append(sourceSessionId, type, payload);
    await append("turn/start", { turnId: "turn-1" });
    await append("step/start", { turnId: "turn-1", step: 1 });
    await append("user/message", {
      id: "u-1",
      role: "user",
      content: "first",
    });
    await append("assistant/message", {
      id: "a-1",
      role: "assistant",
      content: "reply",
    });
    await append("turn/end", { turnId: "turn-1", status: "completed" });
    await append("turn/start", { turnId: "turn-2" });
    await append("user/message", {
      id: "u-2",
      role: "user",
      content: "retract me",
    });
    return { sourceSessionId, retractedId: "u-2", firstTurnId: "u-1" };
  }

  void itReportsOnFailure(
    "STEP 5 - forkSession copies the inclusive prefix and seeds the child without mutating the source",
    async () => {
      const report = newReport();
      const { sourceSessionId } = await seedConversation();
      const sourceBefore = await sessions.history(sourceSessionId);

      const childId = `child-${randomUUID()}`;
      const result = await sessions.forkSession({
        sourceSessionId,
        boundarySeq: 4,
        childSessionId: childId,
        title: "Rewind child",
        origin: "fork",
      });

      report.assertToBe(false, result.reused, "a first fork is not reused");
      report.assertToBe(childId, result.childSessionId, "child id is honoured");
      report.assertToBe(5, result.inheritedEventCount, "five prefix events copied");
      report.assertToBe(5, result.seedSeq, "seed sits at the first live seq");
      report.assertToBe(4, result.boundarySeq, "inclusive boundary echoed");

      const child = await sessions.getSession(childId);
      report.assertToBe(sourceSessionId, child.parentSessionId, "child parent");
      report.assertToBe("fork", child.origin, "child origin");
      report.assertToBe(5, child.inheritedEventCount, "child inherited count");
      report.assertToBe("active", child.status, "child starts active");
      report.assertToBe("Rewind child", child.title, "child title");

      const childEvents = await sessions.history(childId);
      report.assertToBe(6, childEvents.length, "prefix plus seed");
      report.assertToEqual(
        [0, 1, 2, 3, 4, 5],
        childEvents.map((event) => event.seq),
        "child seqs are contiguous"
      );
      report.assertToEqual(
        sourceBefore.slice(0, 5).map((event) => event.type),
        childEvents.slice(0, 5).map((event) => event.type),
        "child prefix mirrors the source event types"
      );
      report.assertToBe(
        SESSION_END_SEED_EVENT,
        childEvents[5].type,
        "seed boundary type"
      );
      report.assertToBe(
        sourceSessionId,
        childEvents[5].payload.sourceSessionId,
        "seed records its source"
      );
      report.assertToBe(
        4,
        childEvents[5].payload.boundarySeq,
        "seed records the inclusive boundary"
      );
      report.assertToBe(
        childId,
        childEvents[5].id.split(":")[0],
        "seed id is scoped to the child"
      );
      report.assertToBe(
        false,
        childEvents[2].payload === sourceBefore[2].payload,
        "copied payload is a clone, not a shared reference"
      );

      const sourceAfter = await sessions.history(sourceSessionId);
      report.assertToBe(sourceBefore.length, sourceAfter.length, "source length unchanged");
      report.assertToEqual(
        sourceBefore.map((event) => event.type),
        sourceAfter.map((event) => event.type),
        "source event types unchanged"
      );

      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - a retry with the same child id reuses it with no duplicate events",
    async () => {
      const report = newReport();
      const { sourceSessionId } = await seedConversation();
      const childId = `retry-${randomUUID()}`;
      const input = {
        sourceSessionId,
        boundarySeq: 4,
        childSessionId: childId,
        origin: "fork",
      };

      const first = await sessions.forkSession(input);
      const second = await sessions.forkSession(input);

      report.assertToBe(false, first.reused, "first call creates the child");
      report.assertToBe(true, second.reused, "retry reuses the child");
      report.assertToBe(
        first.childSessionId,
        second.childSessionId,
        "retry returns the same child id"
      );

      const childEvents = await sessions.history(childId);
      report.assertToBe(6, childEvents.length, "retry does not append duplicates");
      const seqs = childEvents.map((event) => event.seq);
      report.assertToBe(seqs.length, new Set(seqs).size, "no duplicated seq");
      report.assertToBe(
        1,
        childEvents.filter((event) => event.type === SESSION_END_SEED_EVENT).length,
        "exactly one seed boundary"
      );

      await submitReport(reporter, report, { status: 200, data: { second } });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - a partially-written child is completed on retry",
    async () => {
      const report = newReport();
      const { sourceSessionId } = await seedConversation();
      const childId = `partial-${randomUUID()}`;
      await sessions.createSession({
        sessionId: childId,
        title: "Partial child",
        model: "mock",
        parentSessionId: sourceSessionId,
        origin: "rewind",
        inheritedEventCount: 5,
      });
      // Simulate an interrupted attempt: only the first two prefix events exist.
      await sessions.append(childId, "turn/start", { turnId: "turn-1" });
      await sessions.append(childId, "step/start", { turnId: "turn-1", step: 1 });
      report.assertToBe(
        2,
        (await sessions.history(childId)).length,
        "child starts partially written"
      );

      const result = await sessions.forkSession({
        sourceSessionId,
        boundarySeq: 4,
        childSessionId: childId,
        origin: "rewind",
      });

      report.assertToBe(true, result.reused, "partial child is reused");
      const completed = await sessions.history(childId);
      report.assertToBe(6, completed.length, "missing prefix and seed are filled in");
      report.assertToEqual(
        [0, 1, 2, 3, 4, 5],
        completed.map((event) => event.seq),
        "completed child seqs are contiguous"
      );
      report.assertToBe(
        SESSION_END_SEED_EVENT,
        completed[5].type,
        "seed added on completion"
      );

      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - forkBeforeMessage tags the child rewind, aborts the running source turn, and excludes the in-progress Turn",
    async () => {
      const report = newReport();
      const { sourceSessionId, retractedId, firstTurnId } =
        await seedConversation();
      const controller = new AbortController();
      const release = sessions.beginTurn(sourceSessionId, controller);
      report.assertToBe(true, sessions.isTurnRunning(sourceSessionId), "turn registered");

      const result = await sessions.forkBeforeMessage({
        sourceSessionId,
        retractedUserMessageId: retractedId,
      });

      report.assertToBe("rewind", result.session.origin, "child origin is rewind");
      report.assertToBe(false, result.reused, "new child");
      report.assertToBe(5, result.inheritedEventCount, "incomplete Turn 2 excluded");
      report.assertToBe(true, controller.signal.aborted, "source turn aborted");
      report.assertToBe(
        false,
        sessions.isTurnRunning(sourceSessionId),
        "no running turn remains"
      );
      report.assertToBe(
        0,
        sessions.cancelRunningTurns(sourceSessionId, "rewind"),
        "a second cancel is a no-op"
      );

      const childEvents = await sessions.history(result.childSessionId);
      report.assertToBe(6, childEvents.length, "child is prefix plus seed");
      report.assertToBe(
        undefined,
        childEvents.find(
          (event) => (event.payload as Record<string, any>)?.turnId === "turn-2"
        ),
        "the in-progress Turn 2 never reaches the child"
      );

      const noBoundaryController = new AbortController();
      const noBoundaryRelease = sessions.beginTurn(
        sourceSessionId,
        noBoundaryController
      );
      report.assertToBe(
        1,
        sessions.cancelRunningTurns(sourceSessionId, "test"),
        "first explicit cancel aborts the registered turn"
      );
      report.assertToBe(
        0,
        sessions.cancelRunningTurns(sourceSessionId, "test"),
        "second explicit cancel is idempotent"
      );
      noBoundaryRelease();

      let unavailable: any;
      try {
        await sessions.forkBeforeMessage({
          sourceSessionId,
          retractedUserMessageId: firstTurnId,
        });
      } catch (error) {
        unavailable = error;
      }
      report.assertToBeDefined(unavailable, "first-Turn message is rejected");
      report.assertToBe(409, unavailable?.code, "no-boundary rewind is a 409");

      release();
      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - updateSessionStatus archived is idempotent and preserves lineage",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({
        title: "Archive me",
        model: "mock",
        parentSessionId: "parent-x",
        origin: "rewind",
        inheritedEventCount: 3,
      });

      const first = await sessions.updateSessionStatus(
        session.sessionId,
        "archived"
      );
      report.assertToBe("archived", first.status, "status set to archived");
      report.assertToBe("parent-x", first.parentSessionId, "parent preserved");
      report.assertToBe("rewind", first.origin, "origin preserved");
      report.assertToBe(3, first.inheritedEventCount, "inherited count preserved");

      const scoped = await sessions.createSession({
        title: "Scoped archive",
        model: "mock",
        provider: "mock",
        workspaceId: "ws-archive",
        settings: { autoCompact: "200k" },
      });
      await sessions.updateSessionStatus(scoped.sessionId, "archived");
      const archived = await sessions.getSession(scoped.sessionId);
      report.assertToBe("archived", archived.status, "scoped session archived");
      report.assertToBe("ws-archive", archived.workspaceId, "workspace preserved");
      report.assertToBe("mock", archived.provider, "provider preserved");
      report.assertToEqual(
        { autoCompact: "200k" },
        archived.settings,
        "settings preserved"
      );
      const projectScoped = await sessions.createSession({
        title: "Project archive",
        model: "mock",
        projectId: "project-archive",
      });
      const archivedProject = await sessions.updateSessionStatus(
        projectScoped.sessionId,
        "archived"
      );
      report.assertToBe(
        "project-archive",
        archivedProject.projectId,
        "project preserved"
      );

      const second = await sessions.updateSessionStatus(
        session.sessionId,
        "archived"
      );
      report.assertToBe("archived", second.status, "second update keeps archived");
      report.assertToBe(
        +new Date(first.updatedAt),
        +new Date(second.updatedAt),
        "second update does not rewrite the row"
      );

      await submitReport(reporter, report, { status: 200, data: { second } });
    }
  );

  void itReportsOnFailure(
    "STEP 10 - fork and rewind children inherit the source workspace or project scope",
    async () => {
      const report = newReport();
      const workspaceSource = await seedConversation({ workspaceId: "ws-1" });
      const forked = await sessions.forkSession({
        sourceSessionId: workspaceSource.sourceSessionId,
        boundarySeq: 4,
      });
      const forkChild = await sessions.getSession(forked.childSessionId);
      report.assertToBe("fork", forkChild.origin, "fork origin");
      report.assertToBe("ws-1", forkChild.workspaceId, "fork inherits workspace");
      report.assertToBe(undefined, forkChild.projectId, "fork has no project");

      const rewound = await sessions.forkBeforeMessage({
        sourceSessionId: workspaceSource.sourceSessionId,
        retractedUserMessageId: workspaceSource.retractedId,
      });
      const rewindChild = await sessions.getSession(rewound.childSessionId);
      report.assertToBe("rewind", rewindChild.origin, "rewind origin");
      report.assertToBe("ws-1", rewindChild.workspaceId, "rewind inherits workspace");

      const projectSource = await seedConversation({ projectId: "project-1" });
      const projectFork = await sessions.forkSession({
        sourceSessionId: projectSource.sourceSessionId,
        boundarySeq: 4,
      });
      const projectChild = await sessions.getSession(projectFork.childSessionId);
      report.assertToBe("project-1", projectChild.projectId, "fork inherits project");
      report.assertToBe(undefined, projectChild.workspaceId, "fork has no workspace");

      await submitReport(reporter, report, {
        status: 200,
        data: { forkChild, rewindChild, projectChild },
      });
    }
  );
});
