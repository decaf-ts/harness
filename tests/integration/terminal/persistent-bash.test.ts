/**
 * Integration tests for the persistent bash tool over the PTY runtime.
 *
 * Proves shell state (cwd + exported environment) survives across calls, that a
 * long command is interrupted with a timeout trailer, and that reset discards
 * the shell.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { configureCommandEnvironmentFilter } from "../../../src/backend/core/tools/childEnvironment";
import { PersistentBashTool } from "../../../src/backend/core/tools/builtin/bash.tool";
import {
  createHarnessPty,
  createWorkspace,
  describePosix,
  toolContext,
} from "./support";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 40_000, hookTimeout: 40_000 });

describePosix("PersistentBashTool over the PTY runtime", () => {
  const sessionId = "bash-session";
  let workspaceRoot: string;
  let workingDirectory: string;
  let cleanupWorkspace: () => Promise<void>;
  let pty: ReturnType<typeof createHarnessPty>;
  let tool: PersistentBashTool;

  beforeEach(async () => {
    const workspace = await createWorkspace("harness-bash-", sessionId);
    workspaceRoot = workspace.workspaceRoot;
    workingDirectory = workspace.workingDirectory;
    cleanupWorkspace = workspace.cleanup;
    await mkdir(join(workingDirectory, "sub"), { recursive: true });
    pty = createHarnessPty();
    tool = new PersistentBashTool(pty, {
      workspaceRoot,
      pollIntervalMs: 20,
    });
  });

  afterEach(async () => {
    configureCommandEnvironmentFilter(undefined);
    delete process.env["TEST_FILTER_VAR"];
    await pty.dispose();
    await cleanupWorkspace();
  });

  it("runs a command and appends the exit-code trailer", async () => {
    const result = await tool.execute(
      { command: "echo hello" },
      toolContext(workspaceRoot, workingDirectory, sessionId)
    );
    expect(result.content).toContain("hello");
    expect(result.content).toContain("[Command finished with exit code 0]");
    expect(result.meta?.exitCode).toBe(0);
    expect(result.meta?.timedOut).toBe(false);
  });

  it("persists the working directory and exported environment across calls", async () => {
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);

    await tool.execute({ command: "cd sub && export FOO=bar" }, context);

    const observed = await tool.execute(
      { command: "pwd; echo FOO=$FOO" },
      context
    );
    expect(observed.content).toContain("FOO=bar");
    expect(observed.content).toContain("/sub");
  });

  it("interrupts a long-running command with a timeout trailer and stays usable", async () => {
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);

    const timedOut = await tool.execute(
      { command: "sleep 5", timeout_ms: 300 },
      context
    );
    expect(timedOut.content).toContain("[Command timed out]");
    expect(timedOut.meta?.timedOut).toBe(true);

    const recovered = await tool.execute(
      { command: "echo after-timeout" },
      context
    );
    expect(recovered.content).toContain("after-timeout");
    expect(recovered.meta?.timedOut).toBe(false);
  });

  it("restarts the shell when the command environment filter changes", async () => {
    process.env["TEST_FILTER_VAR"] = "visible";
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);
    const first = await tool.execute(
      { command: 'echo "FILTER=${TEST_FILTER_VAR:-unset}"' },
      context
    );
    expect(first.content).toContain("FILTER=visible");

    configureCommandEnvironmentFilter(["TEST_FILTER_VAR"]);
    const second = await tool.execute(
      { command: 'echo "FILTER=${TEST_FILTER_VAR:-unset}"' },
      context
    );
    expect(second.content).toContain("FILTER=unset");
  });

  it("resets the persistent shell", async () => {
    const context = toolContext(workspaceRoot, workingDirectory, sessionId);
    await tool.execute({ command: "export RESET_ME=1" }, context);

    const reset = await tool.execute({ action: "reset" }, context);
    expect(reset.content).toContain("reset");
    expect(reset.meta?.reset).toBe(true);

    const after = await tool.execute(
      { command: 'echo "RESET_ME=${RESET_ME:-unset}"' },
      context
    );
    expect(after.content).toContain("RESET_ME=unset");
  });
});
