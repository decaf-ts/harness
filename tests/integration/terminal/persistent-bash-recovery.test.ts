/**
 * Regression tests for the SAA-3453 persistent-bash recovery fixes
 * (`src/backend/core/tools/builtin/bash.tool.ts`), requested by SAA-3458.
 *
 * Scenario A: a write that lands on a session the runtime still reports as
 * `running` but that has actually closed (the stdin pipe errors with `EPIPE`)
 * must be recovered on exactly one fresh shell. The command is delivered once
 * and its side effect runs once -- never twice.
 *
 * Scenario B: a timed-out command's whole process group must be torn down so a
 * delayed `INT` trap cannot write a sentinel after the next command starts, and
 * the next command must run in a fresh session instead of the abandoned one.
 *
 * POSIX-only: the marker framing, INT trap and process-group teardown asserted
 * here are the bash/sh path.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { PersistentBashTool } from "../../../src/backend/core/tools/builtin/bash.tool";
import { HarnessPtyService } from "../../../src/backend/core/tools/builtin/pty.service";
import type {
  PtyReadViewLike,
  PtyRuntimeLike,
  PtyScreenViewLike,
  PtySessionViewLike,
  PtySignalViewLike,
  PtySpawnRequestLike,
} from "../../../src/backend/core/tools/builtin/pty.service";
import {
  PtySessionService,
  createShellPtyBackend,
} from "@decaf-ts/integrations";
import {
  createWorkspace,
  delay,
  describePosix,
  toolContext,
} from "./support";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 40_000, hookTimeout: 40_000 });

/** Build the real harness PTY runtime (portable shell backend). */
function realPtyRuntime(): PtyRuntimeLike {
  return new PtySessionService(
    createShellPtyBackend()
  ) as unknown as PtyRuntimeLike;
}

/**
 * Instrumented PTY runtime.
 *
 * Delegates every operation to the real registry so its sessions, process
 * groups and signal teardown stay real. It only records spawn/write/kill for
 * assertions and can simulate the SAA-3453 race: a session the runtime still
 * lists as `running` whose next write fails with a synthetic `EPIPE`.
 */
class InstrumentedPtyRuntime implements PtyRuntimeLike {
  readonly spawnIds: string[] = [];
  readonly kills: string[] = [];
  /** Every write attempt, including the one that rejected with EPIPE. */
  readonly attempts: Array<{ id: string; text: string }> = [];
  /** Writes that actually reached a live shell. */
  readonly delivered: Array<{ id: string; text: string }> = [];

  private readonly stale = new Map<string, PtySessionViewLike>();
  private readonly failNextWrite = new Set<string>();

  constructor(private readonly inner: PtyRuntimeLike) {}

  /** Report `sessionId` as running and make its next write reject with EPIPE. */
  poison(sessionId: string): void {
    this.stale.set(sessionId, {
      sessionId,
      type: "shell",
      status: { kind: "running" },
    });
    this.failNextWrite.add(sessionId);
  }

  async spawn(
    owner: string,
    request: PtySpawnRequestLike
  ): Promise<PtySessionViewLike> {
    const session = await this.inner.spawn(owner, request);
    this.spawnIds.push(session.sessionId);
    return session;
  }

  async write(owner: string, id: string, text: string): Promise<void> {
    this.attempts.push({ id, text });
    if (this.failNextWrite.has(id)) {
      this.failNextWrite.delete(id);
      throw Object.assign(new Error("write EPIPE"), { code: "EPIPE" });
    }
    await this.inner.write(owner, id, text);
    this.delivered.push({ id, text });
  }

  read(
    owner: string,
    id: string,
    request?: { offset?: number; count?: number; maxBytes?: number }
  ): PtyReadViewLike {
    return this.inner.read(owner, id, request);
  }

  screen(owner: string, id: string): PtyScreenViewLike {
    return this.inner.screen(owner, id);
  }

  async signal(
    owner: string,
    id: string,
    signal: string
  ): Promise<PtySignalViewLike> {
    return this.inner.signal(owner, id, signal);
  }

  async kill(owner: string, id: string, reason?: string): Promise<boolean> {
    this.kills.push(id);
    const wasStale = this.stale.delete(id);
    this.failNextWrite.delete(id);
    const killed = await this.inner
      .kill(owner, id, reason)
      .catch(() => false);
    return wasStale || killed;
  }

  resize(owner: string, id: string, cols: number, rows: number): void {
    this.inner.resize(owner, id, cols, rows);
  }

  list(owner: string): PtySessionViewLike[] {
    const observed = this.inner.list(owner).map((item) =>
      this.stale.has(item.sessionId) ? this.stale.get(item.sessionId)! : item
    );
    for (const [id, view] of this.stale) {
      if (!observed.some((item) => item.sessionId === id)) observed.push(view);
    }
    return observed;
  }

  hasOwnerActivity(owner: string): boolean {
    return this.inner.hasOwnerActivity?.(owner) ?? this.stale.size > 0;
  }

  async dispose(): Promise<void> {
    await this.inner.dispose?.();
  }
}

interface HarnessFixture {
  workspaceRoot: string;
  workingDirectory: string;
  cleanup: () => Promise<void>;
  runtime: InstrumentedPtyRuntime;
  pty: HarnessPtyService;
  tool: PersistentBashTool;
}

async function createFixture(
  prefix: string,
  sessionId: string
): Promise<HarnessFixture> {
  const workspace = await createWorkspace(prefix, sessionId);
  await mkdir(workspace.workingDirectory, { recursive: true });
  const runtime = new InstrumentedPtyRuntime(realPtyRuntime());
  const pty = new HarnessPtyService();
  // Inject the real registry through the documented seam. Directly passing a
  // loader to the constructor is not honored by the decaf service wrapper.
  const seam = pty as unknown as {
    loader: () => Promise<PtyRuntimeLike>;
    runtimePromise: unknown;
  };
  seam.loader = async () => runtime;
  seam.runtimePromise = undefined;
  const tool = new PersistentBashTool(pty, {
    workspaceRoot: workspace.workspaceRoot,
    pollIntervalMs: 20,
  });
  return {
    workspaceRoot: workspace.workspaceRoot,
    workingDirectory: workspace.workingDirectory,
    cleanup: workspace.cleanup,
    runtime,
    pty,
    tool,
  };
}

describePosix("PersistentBashTool stale-session write recovery (SAA-3458)", () => {
  const sessionId = "bash-recovery";
  let fixture: HarnessFixture;

  beforeEach(async () => {
    fixture = await createFixture("harness-bash-recovery-", sessionId);
  });

  afterEach(async () => {
    await fixture.pty.dispose();
    await fixture.cleanup();
  });

  it("recovers an EPIPE write on exactly one fresh shell and runs the command once", async () => {
    const { runtime, tool, workspaceRoot, workingDirectory } = fixture;
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);

    const warmup = await tool.execute({ command: "echo warmup" }, context);
    expect(warmup.meta?.timedOut).toBe(false);
    expect(runtime.spawnIds).toHaveLength(1);
    const deadSessionId = runtime.spawnIds[0];

    // The shell has exited, but the runtime still reports it running, so the
    // liveness check in `ensureSession` passes and the command write hits EPIPE.
    runtime.poison(deadSessionId);

    const result = await tool.execute(
      { command: "echo SAA3458_ONCE >> ran-once.txt" },
      context
    );

    expect(result.meta?.timedOut).toBe(false);
    expect(result.meta?.exitCode).toBe(0);

    const contents = await readFile(
      join(workingDirectory, "ran-once.txt"),
      "utf8"
    );
    const runs = contents
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(runs).toEqual(["SAA3458_ONCE"]);

    const commandDeliveries = runtime.delivered.filter((write) =>
      write.text.includes("SAA3458_ONCE")
    );
    expect(commandDeliveries).toHaveLength(1);
    expect(commandDeliveries[0].id).not.toBe(deadSessionId);

    expect(runtime.spawnIds).toHaveLength(2);
    const replacementSessionId = runtime.spawnIds[1];
    expect(replacementSessionId).not.toBe(deadSessionId);
    expect(commandDeliveries[0].id).toBe(replacementSessionId);

    // The dead session's write was attempted but never delivered.
    const attempts = runtime.attempts.filter((write) =>
      write.text.includes("SAA3458_ONCE")
    );
    expect(attempts).toHaveLength(2);
  });
});

describePosix(
  "PersistentBashTool timeout process-group teardown (SAA-3458)",
  () => {
    const sessionId = "bash-teardown";
    let fixture: HarnessFixture;

    beforeEach(async () => {
      fixture = await createFixture("harness-bash-teardown-", sessionId);
    });

    afterEach(async () => {
      await fixture.pty.dispose();
      await fixture.cleanup();
    });

    it("tears down the abandoned process group and runs the next command in a fresh session", async () => {
      const { runtime, tool, workspaceRoot, workingDirectory } = fixture;
      const context = toolContext(workspaceRoot, workingDirectory, sessionId);
      const sentinel = join(workingDirectory, "sentinel.txt");

      // On SIGINT the trap hands off to a delayed writer; if the timed-out
      // process group survives, it appends the sentinel after the next command
      // has started. The software under test must kill it first.
      const timedOut = await tool.execute(
        {
          command: `trap 'sleep 1.2; echo SAA3458_SENTINEL >> sentinel.txt' INT; sleep 30`,
          timeout_ms: 700,
        },
        context
      );

      expect(timedOut.meta?.timedOut).toBe(true);
      expect(timedOut.content).toContain("[Command timed out]");
      expect(runtime.spawnIds).toHaveLength(1);
      const timedOutSessionId = runtime.spawnIds[0];
      expect(runtime.kills).toContain(timedOutSessionId);

      const next = await tool.execute(
        { command: "echo after-timeout" },
        context
      );
      expect(next.meta?.timedOut).toBe(false);
      expect(next.content).toContain("after-timeout");
      expect(next.meta?.exitCode).toBe(0);

      expect(runtime.spawnIds).toHaveLength(2);
      const freshSessionId = runtime.spawnIds[1];
      expect(freshSessionId).not.toBe(timedOutSessionId);
      const nextCommandWrites = runtime.delivered.filter((write) =>
        write.text.includes("after-timeout")
      );
      expect(nextCommandWrites).toHaveLength(1);
      expect(nextCommandWrites[0].id).toBe(freshSessionId);

      // Wait past the trap delay: a late interrupt / orphaned child from the
      // abandoned group must have written nothing.
      await delay(1500);
      expect(existsSync(sentinel)).toBe(false);
    });
  }
);
