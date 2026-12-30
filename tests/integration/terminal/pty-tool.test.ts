/**
 * Integration tests for the model-facing `pty` tool over the PTY runtime.
 *
 * Exercises the full open/write/read/screen/list/close lifecycle through the
 * tool surface and proves sessions disappear from `list` after close.
 */
import { PtyTool } from "../../../src/backend/core/tools/builtin/pty.tool";
import {
  createHarnessPty,
  createWorkspace,
  describePosix,
  pollUntil,
  toolContext,
} from "./support";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describePosix("PtyTool over the PTY runtime", () => {
  const sessionId = "pty-tool-session";
  let workspaceRoot: string;
  let workingDirectory: string;
  let cleanupWorkspace: () => Promise<void>;
  let pty: ReturnType<typeof createHarnessPty>;
  let tool: PtyTool;
  let context: ReturnType<typeof toolContext>;

  beforeEach(async () => {
    const workspace = await createWorkspace("harness-pty-tool-", sessionId);
    workspaceRoot = workspace.workspaceRoot;
    workingDirectory = workspace.workingDirectory;
    cleanupWorkspace = workspace.cleanup;
    pty = createHarnessPty();
    tool = new PtyTool(pty, { workspaceRoot });
    context = toolContext(workspaceRoot, workingDirectory, sessionId);
  });

  afterEach(async () => {
    await pty.dispose();
    await cleanupWorkspace();
  });

  it("drives open -> write -> read -> screen -> list -> close", async () => {
    const opened = await tool.execute({ action: "open", argv: ["cat"] }, context);
    const id = opened.meta?.sessionId as string;
    expect(typeof id).toBe("string");
    expect(opened.meta?.status).toMatchObject({ kind: "running" });

    const wrote = await tool.execute(
      { action: "write", session_id: id, data: "tool-hello", submit: true },
      context
    );
    expect(wrote.content).toContain("wrote");

    let readContent = "";
    await pollUntil(async () => {
      const read = await tool.execute(
        { action: "read", session_id: id, offset: 0, count: 50 },
        context
      );
      readContent = read.content;
      return readContent.includes("tool-hello");
    }, "the tool read to include the written text");

    const screen = await tool.execute({ action: "screen", session_id: id }, context);
    expect(screen.content).toContain("tool-hello");

    const listed = await tool.execute({ action: "list" }, context);
    expect((listed.meta?.sessions as unknown[]).length).toBe(1);

    const closed = await tool.execute({ action: "close", session_id: id }, context);
    expect(closed.meta?.closed).toBe(true);

    const listedAfter = await tool.execute({ action: "list" }, context);
    expect(listedAfter.content).toContain("no persistent terminal sessions");
    expect((listedAfter.meta?.sessions as unknown[]).length).toBe(0);
  });
});
