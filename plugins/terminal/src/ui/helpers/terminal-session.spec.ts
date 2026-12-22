import { describe, expect, it } from "vitest";
import {
  DEFAULT_PTY_OWNER,
  applySnapshot,
  applyState,
  createTerminalSessionState,
  markDisconnected,
  resolveOwner,
  sessionStatusOf,
  shouldResetEmulator,
  snapshotScreen,
} from "./terminal-session";
import type {
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
} from "../../shared/contracts";

function snapshot(
  overrides: Partial<TerminalPtySnapshotFrame> = {}
): TerminalPtySnapshotFrame {
  return {
    type: "snapshot",
    sequence: 0,
    screen: "prompt$",
    lines: ["prompt$"],
    totalLines: 1,
    info: {
      sessionId: "pty-1",
      type: "shell",
      status: { kind: "running", state: "running" },
    },
    writable: true,
    ...overrides,
  };
}

describe("terminal-session helpers", () => {
  it("resolves the trimmed session id or the default owner", () => {
    expect(resolveOwner("  session-1  ")).toBe("session-1");
    expect(resolveOwner("")).toBe(DEFAULT_PTY_OWNER);
    expect(resolveOwner("   ")).toBe(DEFAULT_PTY_OWNER);
    expect(resolveOwner(null)).toBe(DEFAULT_PTY_OWNER);
    expect(resolveOwner(undefined)).toBe(DEFAULT_PTY_OWNER);
  });

  it("normalizes snapshot lines with CRLF", () => {
    expect(snapshotScreen(["prompt$", "out"])).toBe("prompt$\r\nout");
    expect(snapshotScreen([])).toBe("");
  });

  it("starts in the loading state with no session and read-only input", () => {
    expect(createTerminalSessionState()).toEqual({
      status: "loading",
      sessionId: null,
      sequence: -1,
      writable: false,
      exitCode: null,
      error: null,
    });
  });

  it("derives running, exited and failed statuses and exit codes", () => {
    expect(sessionStatusOf({ kind: "running", state: "running" })).toBe(
      "connected"
    );
    expect(
      sessionStatusOf({
        kind: "exited",
        state: "exited",
        exitCode: 0,
        signal: null,
      })
    ).toBe("exited");
    expect(
      sessionStatusOf({
        kind: "exited",
        state: "failed",
        exitCode: 1,
        signal: null,
      })
    ).toBe("failed");
  });

  it("applies running and exited snapshots", () => {
    const running = applySnapshot(
      createTerminalSessionState(),
      snapshot({ sequence: 4, writable: true })
    );
    expect(running).toMatchObject({
      status: "connected",
      sessionId: "pty-1",
      sequence: 4,
      writable: true,
      exitCode: null,
      error: null,
    });
    const exited = applySnapshot(running, snapshot({
      sequence: 5,
      writable: true,
      info: {
        sessionId: "pty-1",
        type: "shell",
        status: { kind: "exited", state: "exited", exitCode: 0, signal: null },
      },
    }));
    expect(exited.status).toBe("exited");
    expect(exited.writable).toBe(false);
    expect(exited.exitCode).toBe(0);
  });

  it("applies state frames and keeps the last sequence", () => {
    const running = applySnapshot(createTerminalSessionState(), snapshot());
    const frame: TerminalPtyStateFrame = {
      type: "state",
      info: {
        sessionId: "pty-1",
        type: "shell",
        status: { kind: "exited", state: "failed", exitCode: 2, signal: null },
      },
      writable: false,
    };
    const next = applyState(running, frame);
    expect(next).toMatchObject({
      status: "failed",
      sessionId: "pty-1",
      sequence: 0,
      writable: false,
      exitCode: 2,
      error: null,
    });
  });

  it("marks disconnected while keeping the last sequence and session", () => {
    const running = applySnapshot(createTerminalSessionState(), snapshot());
    const next = markDisconnected(running, "poll failed");
    expect(next).toMatchObject({
      status: "disconnected",
      sessionId: "pty-1",
      sequence: 0,
      writable: false,
      error: "poll failed",
    });
  });

  it("resets only when sequence, status or exit code changes", () => {
    const running = applySnapshot(createTerminalSessionState(), snapshot());
    expect(shouldResetEmulator(running, snapshot())).toBe(false);
    expect(shouldResetEmulator(running, snapshot({ sequence: 1 }))).toBe(true);
    expect(
      shouldResetEmulator(
        running,
        snapshot({
          info: {
            sessionId: "pty-1",
            type: "shell",
            status: {
              kind: "exited",
              state: "exited",
              exitCode: 0,
              signal: null,
            },
          },
        })
      )
    ).toBe(true);
  });
});
