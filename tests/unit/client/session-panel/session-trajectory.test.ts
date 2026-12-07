/**
 * Verification tests for SAA-2689 Phase 6.4 (UI-04) — trajectory/session panel.
 *
 * Scope (SAA-2714 exit assertions 1–3): the pure projection module
 * `session-trajectory.ts` — virtualization window, whole-session stats accuracy
 * against the shared core fold, live-status derivation, and turn/step/message/
 * tool row projection with boundary-gated durations.
 *
 * These import the client project and the core session fold directly. Jest
 * excludes `src/client/app/pages/**` from coverage but still executes tests that
 * import pure logic from there; no Angular runtime or DOM is loaded.
 */
import { SessionEvent } from "../../../../src/core/session/models";
import { projectSessionStats } from "../../../../src/core/session/projections";
import {
  TRAJECTORY_ROW_HEIGHT,
  deriveLiveStatus,
  projectPanelStats,
  projectTrajectoryRows,
  textOfContent,
  toSessionEvent,
  virtualizeTrajectory,
  type HarnessTrajectoryEvent,
} from "../../../../src/client/app/pages/chat/session-panel/session-trajectory";

const SESSION_ID = "trajectory-session";

function event(
  seq: number,
  type: string,
  payload: Record<string, any>,
  ts: number,
): HarnessTrajectoryEvent {
  return { seq, type, payload, ts };
}

/** A complete turn: turn/step boundaries, a user + assistant message, one tool call. */
function completedTurnLog(): HarnessTrajectoryEvent[] {
  return [
    event(0, "turn/start", { turnId: "t1" }, 1000),
    event(1, "step/start", { turnId: "t1", stepId: "s1", model: "mock-model" }, 1010),
    event(2, "user/message", { id: "u1", role: "user", content: "hello" }, 1020),
    event(
      3,
      "assistant/message",
      {
        message: {
          id: "a1",
          role: "assistant",
          content: [{ type: "text", text: "hi there" }],
        },
        usage: { inputTokens: 100, outputTokens: 20 },
        stepId: "s1",
      },
      1050,
    ),
    event(4, "step/end", { turnId: "t1", stepId: "s1" }, 1060),
    event(5, "tool/call", { call: { id: "c1", name: "probe", args: {} } }, 2000),
    event(
      6,
      "tool/result",
      {
        call: { id: "c1" },
        message: { id: "tr1", role: "tool", content: "ok" },
      },
      2040,
    ),
    event(7, "turn/end", { turnId: "t1" }, 3000),
  ];
}

function toCore(events: readonly HarnessTrajectoryEvent[]): SessionEvent[] {
  return events.map((entry) => toSessionEvent(entry, SESSION_ID));
}

describe("virtualizeTrajectory", () => {
  it("renders only the viewport + 2*overscan rows for a 10,000-row session at a deep offset", () => {
    const rows = Array.from({ length: 10_000 }, (_, index) => index);
    const viewportHeight = 680;
    const overscan = 6;
    const scrollTop = TRAJECTORY_ROW_HEIGHT * 5000;

    const window = virtualizeTrajectory(rows, {
      scrollTop,
      viewportHeight,
      rowHeight: TRAJECTORY_ROW_HEIGHT,
      overscan,
    });

    const bound =
      Math.ceil(viewportHeight / TRAJECTORY_ROW_HEIGHT) + 2 * overscan;
    expect(window.rows.length).toBeLessThanOrEqual(bound);
    expect(window.rows.length).toBe(32);

    const visibleRows = Math.ceil(viewportHeight / TRAJECTORY_ROW_HEIGHT);
    const firstVisible = Math.floor(scrollTop / TRAJECTORY_ROW_HEIGHT);
    expect(window.startIndex).toBe(Math.max(0, firstVisible - overscan));
    expect(window.endIndex).toBe(
      Math.min(rows.length, firstVisible + visibleRows + overscan),
    );
    expect(window.rows[0]).toBe(window.startIndex);
    expect(window.rows[window.rows.length - 1]).toBe(window.endIndex - 1);

    // Offsets conserve the full scroll height: top + rendered + bottom = total.
    expect(window.totalHeight).toBe(rows.length * TRAJECTORY_ROW_HEIGHT);
    expect(window.offsetTop).toBe(window.startIndex * TRAJECTORY_ROW_HEIGHT);
    expect(window.offsetBottom).toBe(
      (rows.length - window.endIndex) * TRAJECTORY_ROW_HEIGHT,
    );
    expect(
      window.offsetTop + window.rows.length * TRAJECTORY_ROW_HEIGHT + window.offsetBottom,
    ).toBe(window.totalHeight);
  });

  it("returns an empty window with zero spacers for empty input", () => {
    const window = virtualizeTrajectory([], {
      scrollTop: 0,
      viewportHeight: 680,
    });

    expect(window).toEqual({
      startIndex: 0,
      endIndex: 0,
      offsetTop: 0,
      offsetBottom: 0,
      totalHeight: 0,
      rows: [],
    });
  });

  it("clamps non-finite scroll/viewport/row values instead of producing NaN", () => {
    const rows = Array.from({ length: 100 }, (_, index) => index);

    const clamped = virtualizeTrajectory(rows, {
      scrollTop: Number.NaN,
      viewportHeight: Number.POSITIVE_INFINITY,
      rowHeight: 0,
      overscan: -2,
    });
    // rowHeight 0 -> TRAJECTORY_ROW_HEIGHT; viewportHeight Infinity -> 10 rows;
    // scrollTop NaN -> 0; overscan -2 -> default 6.
    expect(clamped.startIndex).toBe(0);
    expect(clamped.endIndex).toBe(16);
    expect(clamped.totalHeight).toBe(100 * TRAJECTORY_ROW_HEIGHT);
    expect(Number.isFinite(clamped.offsetTop)).toBe(true);
    expect(Number.isFinite(clamped.offsetBottom)).toBe(true);

    const negativeScroll = virtualizeTrajectory(rows, {
      scrollTop: -500,
      viewportHeight: 340,
      overscan: 3,
    });
    // scrollTop clamped to 0 -> firstVisible 0, 10 visible, +3 overscan.
    expect(negativeScroll.startIndex).toBe(0);
    expect(negativeScroll.endIndex).toBe(13);
    expect(negativeScroll.offsetTop).toBe(0);
    expect(negativeScroll.offsetBottom).toBe((100 - 13) * TRAJECTORY_ROW_HEIGHT);
  });

  it("keeps the rendered window bounded as the offset moves through the list", () => {
    const rows = Array.from({ length: 5_000 }, (_, index) => index);
    const viewportHeight = 340;
    const overscan = 4;
    const bound =
      Math.ceil(viewportHeight / TRAJECTORY_ROW_HEIGHT) + 2 * overscan;

    for (const scrollTop of [0, 340, 34 * 1000, 34 * 4999, 10_000_000]) {
      const window = virtualizeTrajectory(rows, {
        scrollTop,
        viewportHeight,
        overscan,
      });
      expect(window.rows.length).toBeLessThanOrEqual(bound);
      expect(window.startIndex).toBeGreaterThanOrEqual(0);
      expect(window.endIndex).toBeLessThanOrEqual(rows.length);
    }
  });
});

describe("projectPanelStats", () => {
  it("reports the exact conversation counters and boundary-derived wall times", () => {
    const stats = projectPanelStats(completedTurnLog(), SESSION_ID);

    expect(stats.turns).toBe(1);
    expect(stats.turnsCompleted).toBe(1);
    expect(stats.steps).toBe(1);
    expect(stats.stepsCompleted).toBe(1);
    expect(stats.messages).toBe(3);
    expect(stats.toolCalls).toBe(1);
    expect(stats.toolResults).toBe(1);
    expect(stats.inputTokens).toBe(100);
    expect(stats.outputTokens).toBe(20);
    expect(stats.totalUsageTokens).toBe(120);
    // step/start 1010 -> assistant/message 1050
    expect(stats.llmMs).toBe(40);
    // tool/call 2000 -> tool/result 2040
    expect(stats.toolMs).toBe(40);
    // first event 1000 -> last event 3000
    expect(stats.durationMs).toBe(2000);
  });

  it("matches the shared core projectSessionStats fold exactly", () => {
    const events = completedTurnLog();
    const panel = projectPanelStats(events, SESSION_ID);
    const core = projectSessionStats(toCore(events), { sessionId: SESSION_ID });

    expect(panel).toEqual(core);
  });

  it("accrues no wall time when a step or tool boundary is missing", () => {
    const interrupted = projectPanelStats(
      [
        event(0, "turn/start", { turnId: "t1" }, 900),
        event(1, "step/start", { stepId: "s1" }, 1000),
        event(2, "tool/call", { call: { id: "c1", name: "probe" } }, 1500),
      ],
      SESSION_ID,
    );

    expect(interrupted.turns).toBe(1);
    expect(interrupted.turnsCompleted).toBe(0);
    expect(interrupted.steps).toBe(1);
    expect(interrupted.stepsCompleted).toBe(0);
    expect(interrupted.toolCalls).toBe(1);
    expect(interrupted.toolResults).toBe(0);
    // No assistant closed the step and no result closed the call.
    expect(interrupted.llmMs).toBe(0);
    expect(interrupted.toolMs).toBe(0);

    expect(interrupted).toEqual(
      projectSessionStats(toCore([
        event(0, "turn/start", { turnId: "t1" }, 900),
        event(1, "step/start", { stepId: "s1" }, 1000),
        event(2, "tool/call", { call: { id: "c1", name: "probe" } }, 1500),
      ]), { sessionId: SESSION_ID }),
    );
  });

  it("ignores orphaned closers that never had a matching open boundary", () => {
    const orphaned = projectPanelStats(
      [
        event(
          0,
          "assistant/message",
          {
            message: { id: "a", role: "assistant", content: "x" },
            stepId: "orphan",
          },
          100,
        ),
        event(
          1,
          "tool/result",
          {
            call: { id: "never-dispatched" },
            message: { id: "tr", role: "tool", content: "ok" },
          },
          200,
        ),
      ],
      SESSION_ID,
    );

    expect(orphaned.llmMs).toBe(0);
    expect(orphaned.toolMs).toBe(0);
    expect(orphaned.messages).toBe(2);
  });

  it("returns the zeroed fold for an empty log", () => {
    const empty = projectPanelStats([], SESSION_ID);
    expect(empty.turns).toBe(0);
    expect(empty.turnsCompleted).toBe(0);
    expect(empty.steps).toBe(0);
    expect(empty.stepsCompleted).toBe(0);
    expect(empty.messages).toBe(0);
    expect(empty.toolCalls).toBe(0);
    expect(empty.toolResults).toBe(0);
    expect(empty.inputTokens).toBe(0);
    expect(empty.outputTokens).toBe(0);
    expect(empty.totalUsageTokens).toBe(0);
    expect(empty.llmMs).toBe(0);
    expect(empty.toolMs).toBe(0);
    expect(empty.durationMs).toBe(0);
  });
});

describe("deriveLiveStatus", () => {
  const closed = {
    turns: 1,
    turnsCompleted: 1,
    steps: 1,
    stepsCompleted: 1,
  };

  it("is idle for an empty log", () => {
    expect(
      deriveLiveStatus({
        turns: 0,
        turnsCompleted: 0,
        steps: 0,
        stepsCompleted: 0,
      }),
    ).toBe("idle");
  });

  it("is running while a turn or step is open", () => {
    expect(
      deriveLiveStatus({ ...closed, turnsCompleted: 0 }),
    ).toBe("running");
    expect(
      deriveLiveStatus({ ...closed, stepsCompleted: 0 }),
    ).toBe("running");
    expect(
      deriveLiveStatus({
        turns: 1,
        turnsCompleted: 0,
        steps: 0,
        stepsCompleted: 0,
      }),
    ).toBe("running");
  });

  it("is running while the chat transport still streams, even with a closed log", () => {
    expect(deriveLiveStatus(closed, true)).toBe("running");
    expect(
      deriveLiveStatus(
        { turns: 0, turnsCompleted: 0, steps: 0, stepsCompleted: 0 },
        true,
      ),
    ).toBe("running");
  });

  it("is done once every started lifecycle has closed", () => {
    expect(deriveLiveStatus(closed)).toBe("done");
    expect(
      deriveLiveStatus({ turns: 1, turnsCompleted: 1, steps: 0, stepsCompleted: 0 }),
    ).toBe("done");
  });
});

describe("projectTrajectoryRows", () => {
  it("projects turn, step, user, assistant, and tool rows in sequence order", () => {
    const rows = projectTrajectoryRows(completedTurnLog());

    expect(rows.map((row) => row.kind)).toEqual([
      "turn",
      "step",
      "user",
      "assistant",
      "step",
      "tool",
      "tool",
      "turn",
    ]);
    expect(rows.map((row) => row.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

    const turnStart = rows[0];
    expect(turnStart.status).toBe("running");
    expect(turnStart.title).toBe("t1");
    expect(turnStart.durationMs).toBeUndefined();

    expect(rows[2]).toMatchObject({ kind: "user", title: "hello", status: "done" });
    expect(rows[3]).toMatchObject({
      kind: "assistant",
      title: "hi there",
      status: "done",
      durationMs: 40,
    });

    const turnEnd = rows[rows.length - 1];
    expect(turnEnd.status).toBe("done");
  });

  it("carries a duration only when both lifecycle boundaries exist", () => {
    const rows = projectTrajectoryRows([
      event(0, "step/start", { stepId: "s1" }, 1000),
      event(1, "step/end", { stepId: "s1" }, 1250),
      event(2, "step/start", { stepId: "s2" }, 2000),
      event(3, "tool/call", { call: { id: "c1", name: "probe" } }, 2100),
      event(4, "tool/result", { call: { id: "c1" } }, 2180),
      event(5, "tool/call", { call: { id: "c2", name: "probe" } }, 2200),
      event(
        6,
        "assistant/message",
        {
          message: { content: "orphan step" },
          stepId: "never-started",
        },
        2300,
      ),
    ]);

    expect(rows[1]).toMatchObject({ kind: "step", durationMs: 250 });
    // s2 never closes -> untimed start.
    expect(rows[2]).toMatchObject({ kind: "step", status: "running" });
    expect(rows[2].durationMs).toBeUndefined();
    // c1 closes -> timed result; c2 never closes.
    expect(rows[3]).toMatchObject({ kind: "tool", status: "running" });
    expect(rows[3].durationMs).toBeUndefined();
    expect(rows[4]).toMatchObject({ kind: "tool", durationMs: 80, status: "done" });
    expect(rows[5]).toMatchObject({ kind: "tool", status: "running" });
    expect(rows[5].durationMs).toBeUndefined();
    // assistant references a step that never opened -> no fabricated duration.
    expect(rows[6].kind).toBe("assistant");
    expect(rows[6].durationMs).toBeUndefined();
  });

  it("sorts unordered input by sequence", () => {
    const log = completedTurnLog();
    const shuffled = [log[3], log[0], log[7], log[1], log[6], log[2], log[5], log[4]];

    const ordered = projectTrajectoryRows(shuffled);
    expect(ordered.map((row) => row.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("marks a cancelled turn/end as cancelled", () => {
    const rows = projectTrajectoryRows([
      event(0, "turn/start", { turnId: "t1" }, 1),
      event(1, "turn/end", { turnId: "t1", status: "cancelled" }, 2),
    ]);
    expect(rows[1]).toMatchObject({ kind: "turn", status: "cancelled" });
  });

  it("extracts plain text from string and provider content-block payloads", () => {
    expect(textOfContent("  hello  ")).toBe("hello");
    expect(textOfContent([{ type: "text", text: "a" }, { content: "b" }])).toBe("a b");
    expect(textOfContent(undefined)).toBe("");
  });

  it("renders an empty ledger for an empty log", () => {
    expect(projectTrajectoryRows([])).toEqual([]);
  });
});
