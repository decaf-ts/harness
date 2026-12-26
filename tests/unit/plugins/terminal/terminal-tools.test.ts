import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { UpdateSourceService } from "../../../../src/backend/core/updates/UpdateSourceService";
import { NodePtyBackend } from "../../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import { TerminalSettingsService } from "../../../../plugins/terminal/src/backend/services/TerminalSettingsService";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import {
  createTerminalTools,
  TerminalCloseTool,
  TerminalCreateTool,
  TerminalListTool,
  TerminalReadTool,
  TerminalResizeTool,
  TerminalSendTool,
  TerminalSignalTool,
  TerminalWaitForTool,
} from "../../../../plugins/terminal/src/backend/tools/terminal.tools";
import { terminalBundle } from "../../../../plugins/terminal/src/backend/bundle";
import type { TerminalBundleContext } from "../../../../plugins/terminal/src/shared/contracts";
import {
  bootTerminalUnit,
  resetInjectableInstance,
  resetTerminalServices,
} from "./support";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

interface FakePty {
  pid: number;
  dataListeners: Array<(data: string) => void>;
  exitListeners: Array<(event: { exitCode: number; signal?: number }) => void>;
  written: string[];
  cols: number;
  rows: number;
  paused: boolean;
  killed: boolean;
}

function fakeNodePty() {
  const instances: FakePty[] = [];
  const module = {
    spawn: (file: string, args: string[], options: any) => {
      const pty: FakePty = {
        pid: 1000 + instances.length,
        dataListeners: [],
        exitListeners: [],
        written: [],
        cols: options.cols,
        rows: options.rows,
        paused: false,
        killed: false,
      };
      instances.push(pty);
      const api = {
        get pid() {
          return pty.pid;
        },
        onData(listener: (data: string) => void) {
          pty.dataListeners.push(listener);
          return { dispose: () => undefined };
        },
        onExit(listener: (event: { exitCode: number; signal?: number }) => void) {
          pty.exitListeners.push(listener);
          return { dispose: () => undefined };
        },
        write(data: string) {
          pty.written.push(data);
        },
        resize(cols: number, rows: number) {
          pty.cols = cols;
          pty.rows = rows;
        },
        kill() {
          pty.killed = true;
        },
        pause() {
          pty.paused = true;
        },
        resume() {
          pty.paused = false;
        },
      };
      return api;
    },
  };
  return { module, instances };
}

function emitData(pty: FakePty, data: string): void {
  for (const listener of [...pty.dataListeners]) listener(data);
}

function emitExit(pty: FakePty, exitCode = 0): void {
  for (const listener of [...pty.exitListeners]) listener({ exitCode });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  label: string,
  timeoutMs = 4000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await predicate()) return;
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${label}`);
    await delay(15);
  }
}

describe("terminal agent tools", () => {
  let workspaceRoot: string;
  let live: TerminalLiveService;
  let backend: NodePtyBackend;
  let pties: FakePty[];
  let tools: ReturnType<typeof createTerminalTools>;

  beforeAll(async () => {
    workspaceRoot = mkdtempSync(join(tmpdir(), "terminal-tools-unit-"));
    process.env.HARNESS__X__Y = "unit-secret";
    await bootTerminalUnit("terminal-tools-unit");
  });

  afterAll(() => {
    delete process.env.HARNESS__X__Y;
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  beforeEach(() => {
    resetTerminalServices();
    const fake = fakeNodePty();
    pties = fake.instances;
    backend = new NodePtyBackend({
      loader: async () => ({ ok: true, module: fake.module as any }),
    });
    live = new TerminalLiveService();
    live.configure({ backend, workspaceRoot });
    tools = createTerminalTools(live);
  });

  afterEach(async () => {
    await live.dispose().catch(() => undefined);
    resetInjectableInstance("harness-sandbox-policy");
    resetTerminalServices();
  });

  const contextOf = (sessionId: string) => ({
    sessionId,
    workspaceRoot,
    workingDirectory: workspaceRoot,
  });

  function tool<T extends { name: string }>(name: string): T {
    return tools.find((item) => item.name === name) as unknown as T;
  }

  it("C15 the agent drives its own terminals", async () => {
    expect(tools.map((item) => item.name).sort()).toEqual([
      "terminal_close",
      "terminal_create",
      "terminal_list",
      "terminal_read",
      "terminal_resize",
      "terminal_send",
      "terminal_signal",
      "terminal_wait_for",
    ]);
    expect(tool<TerminalCreateTool>("terminal_create").requiresApproval).toBe(true);
    expect(tool<TerminalSendTool>("terminal_send").requiresApproval).toBe(true);
    for (const name of [
      "terminal_list",
      "terminal_read",
      "terminal_wait_for",
      "terminal_resize",
      "terminal_signal",
      "terminal_close",
    ]) {
      expect(tool<TerminalListTool>(name).requiresApproval).toBe(false);
    }

    const create = tool<TerminalCreateTool>("terminal_create");
    const list = tool<TerminalListTool>("terminal_list");
    const send = tool<TerminalSendTool>("terminal_send");
    const read = tool<TerminalReadTool>("terminal_read");
    const waitForTool = tool<TerminalWaitForTool>("terminal_wait_for");
    const resize = tool<TerminalResizeTool>("terminal_resize");
    const signal = tool<TerminalSignalTool>("terminal_signal");
    const close = tool<TerminalCloseTool>("terminal_close");

    const created = await create.execute(
      { title: "build", command: "echo READY" },
      contextOf("session-a")
    );
    expect(created.isError).toBeUndefined();
    const uuid = created.meta?.uuid as string;
    expect(typeof uuid).toBe("string");
    expect(pties).toHaveLength(1);
    expect(pties[0].written).toEqual(["echo READY\r"]);

    emitData(pties[0], "READY\r\n$ ");
    const listed = await list.execute({}, contextOf("session-a"));
    expect(listed.meta?.terminals).toHaveLength(1);
    expect(listed.meta?.terminals[0]).toMatchObject({
      uuid,
      title: "build",
      command: "echo READY",
      exited: false,
    });

    const sent = await send.execute(
      { uuid, text: "ls", submit: true },
      contextOf("session-a")
    );
    expect(sent.isError).toBeUndefined();
    expect(sent.meta).toEqual({ uuid, bytes: 3 });
    expect(pties[0].written).toEqual(["echo READY\r", "ls\r"]);

    const page = await read.execute({ uuid, offset: 0, count: 5 }, contextOf("session-a"));
    expect(page.content).toContain("READY");
    expect(page.meta?.totalLines).toBeGreaterThanOrEqual(1);
    expect(page.meta?.truncated).toBe(false);

    const resized = await resize.execute(
      { uuid, cols: 5000, rows: 1 },
      contextOf("session-a")
    );
    expect(resized.meta).toEqual({ uuid, cols: 1024, rows: 2 });
    expect(pties[0].cols).toBe(1024);
    expect(pties[0].rows).toBe(2);

    await signal.execute({ uuid, signal: "SIGINT" }, contextOf("session-a"));
    expect(pties[0].written).toContain("\x03");

    // Another session cannot see or drive this terminal.
    const foreign = await read.execute({ uuid }, contextOf("session-b"));
    expect(foreign.isError).toBe(true);
    const foreignSend = await send.execute(
      { uuid, text: "no" },
      contextOf("session-b")
    );
    expect(foreignSend.isError).toBe(true);
    expect(foreignSend.error?.name).toBe("TerminalNotFoundError");
    const foreignList = await list.execute({}, contextOf("session-b"));
    expect(foreignList.meta?.terminals).toEqual([]);

    // Wait outcomes: found, timeout, skipped and exited.
    const waiting = waitForTool.execute(
      { uuid, needle: "READY", timeout_ms: 500 },
      contextOf("session-a")
    );
    expect((await waiting).meta?.kind).toBe("found");

    const timedOut = await waitForTool.execute(
      { uuid, needle: "NEVER_APPEARS", timeout_ms: 100 },
      contextOf("session-a")
    );
    expect(timedOut.meta?.kind).toBe("timeout");

    const toSkip = waitForTool.execute(
      { uuid, needle: "LATER", timeout_ms: 5000 },
      contextOf("session-a")
    );
    await waitFor(() => live.agentList("session-a")[0]?.waiting !== null, "waiting");
    expect(live.skipWait("client", uuid)).toEqual({ skipped: 1 });
    expect((await toSkip).meta?.kind).toBe("skipped");

    const toExit = waitForTool.execute(
      { uuid, needle: "FOREVER", timeout_ms: 5000 },
      contextOf("session-a")
    );
    emitExit(pties[0], 7);
    const exited = await toExit;
    expect(exited.meta).toMatchObject({ kind: "exited", exitCode: 7 });

    const closed = await close.execute({ uuid }, contextOf("session-a"));
    expect(closed.meta).toEqual({ uuid, closed: true });
    expect(live.agentList("session-a")).toEqual([]);

    const second = await create.execute(
      { title: "live", command: "sleep 60" },
      contextOf("session-a")
    );
    const secondUuid = second.meta?.uuid as string;
    const closedSecond = await close.execute(
      { uuid: secondUuid },
      contextOf("session-a")
    );
    expect(closedSecond.meta).toEqual({ uuid: secondUuid, closed: true });
    expect(pties[1].killed).toBe(true);
  });

  it("C15 create and send need approval and a sandbox that cannot confine refuses", async () => {
    const sandbox = new SandboxPolicyService();
    sandbox.configure({ defaultMode: "workspace-write", workspaceRoot });
    const create = tool<TerminalCreateTool>("terminal_create");
    const refused = await create.execute(
      { title: "confined", command: "echo hi" },
      contextOf("session-sandbox")
    );
    expect(refused.isError).toBe(true);
    expect(refused.error?.code).toBe("SANDBOX_UNAVAILABLE");
    expect(pties).toHaveLength(0);
  });

  it("C15 the tools are absent while off and their terminals close when turned off", async () => {
    resetTerminalServices();
    const registered = new Map<string, () => void>();
    const disposers: Array<() => void> = [];
    const fakeContext = {
      context: undefined,
      bus: { dispatch: async () => undefined, register: () => () => undefined },
      sessions: {},
      tools: {
        register: (item: { name: string; execute: unknown }) => {
          const dispose = () => registered.delete(item.name);
          registered.set(item.name, dispose);
          return dispose;
        },
        settings: () => ({}),
        configure: () => undefined,
      },
      plugin: { name: "terminal", version: "0.2.0", directory: process.cwd() },
      registerModel: () => () => undefined,
      effect: (disposer: () => void) => {
        disposers.push(disposer);
      },
      registerController: () => () => undefined,
      enableSse: () => () => undefined,
    } as unknown as TerminalBundleContext;
    new UpdateSourceService();
    await terminalBundle.register(fakeContext);
    expect(registered.has("terminal_create")).toBe(false);

    const settings = new TerminalSettingsService();
    await settings.update({ agentTools: true });
    expect(registered.has("terminal_create")).toBe(true);
    expect(registered.has("terminal_close")).toBe(true);

    const liveService = (await import("@decaf-ts/core")).Service.get<any>(
      "harness-terminal-live"
    );
    await settings.update({ agentTools: false });
    expect(registered.has("terminal_create")).toBe(false);
    expect(liveService.agentList("any")).toEqual([]);

    for (const dispose of disposers.reverse()) {
      try {
        await dispose();
      } catch {
        // Best effort cleanup.
      }
    }
    resetTerminalServices();
  });
});
