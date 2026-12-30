/**
 * Integration tests for the shell seam wired into the persistent bash tool.
 *
 * Proves the tool drives the discovered shell through `ShellService`, records
 * the shell-reported cwd, and restores retained cwd/environment after the shell
 * process is killed and respawned. POSIX-only: the discovery order and markers
 * asserted here are the bash/sh path.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PersistentBashTool } from "../../../src/backend/core/tools/builtin/bash.tool";
import { ShellService } from "../../../src/backend/core/tools/shell.service";
import {
  createHarnessPty,
  createWorkspace,
  describePosix,
  toolContext,
} from "./support";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 40_000, hookTimeout: 40_000 });

describePosix("PersistentBashTool over the shell seam", () => {
  const sessionId = "bash-shell-session";
  let workspaceRoot: string;
  let workingDirectory: string;
  let cleanupWorkspace: () => Promise<void>;
  let pty: ReturnType<typeof createHarnessPty>;
  let tool: PersistentBashTool;

  beforeEach(async () => {
    const workspace = await createWorkspace("harness-bash-shell-", sessionId);
    workspaceRoot = workspace.workspaceRoot;
    workingDirectory = workspace.workingDirectory;
    cleanupWorkspace = workspace.cleanup;
    await mkdir(join(workingDirectory, "sub"), { recursive: true });
    pty = createHarnessPty();
    tool = new PersistentBashTool(
      pty,
      { workspaceRoot, pollIntervalMs: 20 },
      new ShellService()
    );
  });

  afterEach(async () => {
    await pty.dispose();
    await cleanupWorkspace();
  });

  it("runs a command through the discovered bash and reports the shell kind", async () => {
    const result = await tool.execute(
      { command: "echo hello" },
      toolContext(workspaceRoot, workingDirectory, sessionId)
    );

    expect(result.content).toContain("hello");
    expect(result.content).toContain("[Command finished with exit code 0]");
    expect(result.meta?.exitCode).toBe(0);
    expect(result.meta?.shell).toBe("bash");
  });

  it("persists cwd and exported env and captures the shell cwd", async () => {
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);

    await tool.execute({ command: "cd sub && export FOO=bar" }, context);

    const observed = await tool.execute(
      { command: "pwd; echo FOO=$FOO" },
      context
    );

    expect(observed.content).toContain("/sub");
    expect(observed.content).toContain("FOO=bar");
    expect(String(observed.meta?.cwd)).toMatch(/\/sub$/);
  });

  it("restores the retained cwd after the shell process is killed", async () => {
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);
    await tool.execute({ command: "cd sub" }, context);

    const sessions = await pty.list(sessionId);
    expect(sessions.length).toBeGreaterThan(0);
    const session = sessions[sessions.length - 1];
    const killed = await pty.kill(sessionId, session.sessionId, "test respawn");
    expect(killed).toBe(true);

    const observed = await tool.execute({ command: "pwd" }, context);

    expect(observed.content).toContain("/sub");
    expect(String(observed.meta?.cwd)).toMatch(/\/sub$/);
  });

  it("reports a non-zero exit code in the trailer and meta", async () => {
    const result = await tool.execute(
      { command: "false" },
      toolContext(workspaceRoot, workingDirectory, sessionId)
    );

    expect(result.content).toContain("[Command finished with exit code 1]");
    expect(result.meta?.exitCode).toBe(1);
  });

  it("forgets exported environment after reset", async () => {
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);
    await tool.execute({ command: "export RESET_ME=1" }, context);
    await tool.execute({ action: "reset" }, context);

    const observed = await tool.execute(
      { command: 'echo "X=${RESET_ME:-unset}"' },
      context
    );

    expect(observed.content).toContain("X=unset");
  });
});
