import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IncomingMessage } from "node:http";
import {
  createServer as createNetServer,
  connect as connectTcp,
  type AddressInfo,
  type Socket as NetSocket,
} from "node:net";
import WebSocketClient from "ws";
import { TerminalLiveService } from "../../../plugins/terminal/src/backend/services/TerminalLiveService";
import type { TerminalStreamSink } from "../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { NodePtyBackend, resetNodePtyLoad } from "../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import { TERMINAL_UPDATES } from "../../../plugins/terminal/src/shared/live";
import type {
  TerminalInfo,
  TerminalStreamEvent,
} from "../../../plugins/terminal/src/shared/live";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import type { HarnessUpdates } from "../../../plugins/core/src/ui/connection/connection.service";
import {
  TerminalLiveConnection,
} from "../../../plugins/terminal/src/ui/transport/terminal-live.connection";
import { TerminalPtyClient } from "../../../plugins/terminal/src/ui/transport/terminal-pty.client";
import { TerminalPlugin } from "../../../plugins/terminal/src/ui/plugin";
import { BrowserPlugin } from "../../../plugins/browser/src/ui/plugin";
import { BROWSER_VIEW_UPDATES } from "../../../plugins/browser/src/shared/constants";
import { browserViewId } from "../../../plugins/browser/src/shared/view-source";
import {
  CONNECTION_TYPE,
  UPDATES_LIMITS,
  connectionKey,
  connectionType,
  updateTopic,
} from "../../../src/shared/updates";
import {
  resetTerminalServices,
} from "../../unit/plugins/terminal/support";
import { bootHarnessFromLib, libService } from "../server/terminal-server-support";
import {
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "../server/server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const POSIX = process.platform !== "win32";
let nodePtyAvailable: boolean;
try {
  require.resolve("node-pty");
  nodePtyAvailable = true;
} catch {
  nodePtyAvailable = false;
}
if (!nodePtyAvailable) {
  console.warn(
    "terminal live tests skipped: node-pty is not installed in this checkout"
  );
}
const describeLive = nodePtyAvailable && POSIX ? describe : describe.skip;

vi.setConfig({ testTimeout: 180000, hookTimeout: 60000 });

class CapturingSink implements TerminalStreamSink {
  readonly events: TerminalStreamEvent[] = [];
  blocked = false;
  ended = false;
  private readonly drains: Array<() => void> = [];
  private readonly closes: Array<() => void> = [];
  private blockOn?: (event: TerminalStreamEvent) => boolean;

  constructor(blockOn?: (event: TerminalStreamEvent) => boolean) {
    this.blockOn = blockOn;
  }

  send(event: TerminalStreamEvent): boolean {
    this.events.push(event);
    if (this.blockOn && this.blockOn(event)) {
      this.blockOn = undefined;
      this.blocked = true;
    }
    return !this.blocked;
  }

  onDrain(listener: () => void): () => void {
    this.drains.push(listener);
    return () => {
      const index = this.drains.indexOf(listener);
      if (index >= 0) this.drains.splice(index, 1);
    };
  }

  onClose(listener: () => void): void {
    this.closes.push(listener);
  }

  end(): void {
    this.ended = true;
  }

  drain(): void {
    this.blocked = false;
    for (const listener of [...this.drains]) listener();
  }

  close(): void {
    for (const listener of [...this.closes]) listener();
  }
}

function streamText(sink: CapturingSink, id: string): string {
  return sink.events
    .filter(
      (event) =>
        (event.type === "replay" || event.type === "data") &&
        event.id === id
    )
    .map((event) => (event as { data: string }).data)
    .join("");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollUntil(
  predicate: () => boolean | Promise<boolean>,
  label: string,
  timeoutMs = 30000,
  intervalMs = 25
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await predicate()) return;
    if (Date.now() >= deadline) {
      throw new Error(`timed out after ${timeoutMs}ms waiting for ${label}`);
    }
    await delay(intervalMs);
  }
}

function bigWriterCommand(bytes: number): string {
  return `node -e 'process.stdout.write("Z".repeat(${bytes})); process.stdout.write("\\n" + ["DO","NE"].join("") + "\\n")'\r`;
}

describeLive("terminal live service with real shells", () => {
  let workspaceRoot: string;
  let live: TerminalLiveService;
  const GRACE = 180;

  beforeEach(() => {
    resetTerminalServices();
    resetNodePtyLoad();
    workspaceRoot = mkdtempSync(join(tmpdir(), "terminal-live-src-"));
    live = new TerminalLiveService();
    live.configure({
      backend: new NodePtyBackend(),
      workspaceRoot,
      graceMs: GRACE,
    });
  });

  afterEach(async () => {
    await live.dispose().catch(() => undefined);
    resetTerminalServices();
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  async function attach(
    clientId: string,
    id: string,
    extra: Record<string, unknown> = {}
  ): Promise<TerminalInfo> {
    return live.attach(clientId, { id, cols: 80, rows: 24, ...extra });
  }

  function client(clientId: string, blockOn?: (e: TerminalStreamEvent) => boolean) {
    const sink = new CapturingSink(blockOn);
    live.connect(clientId, sink);
    return sink;
  }

  it("C6 a terminal lives and dies by its rules", async () => {
    // Parked outlives the grace; reattach finds the same process.
    client("c1");
    const first = await attach("c1", "parked", { sessionId: "life-session" });
    const parkedPid = first.pid;
    live.park("c1", "parked");
    await delay(GRACE + 120);
    expect((live as any).terminals.has("parked")).toBe(true);
    const c2 = client("c2");
    const back = await attach("c2", "parked", { sessionId: "life-session" });
    expect(back.pid).toBe(parkedPid);

    // Lost stream lives for the grace, then closes; attach within finds the same process.
    c2.close();
    await delay(60);
    const c3 = client("c3");
    const withinGrace = await attach("c3", "parked", { sessionId: "life-session" });
    expect(withinGrace.pid).toBe(parkedPid);
    c3.close();
    await delay(GRACE + 140);
    const c4 = client("c4");
    const afterGrace = await attach("c4", "parked", { sessionId: "life-session" });
    expect(afterGrace.pid).not.toBe(parkedPid);
    c4.close();

    // Close kills at once; attach after exit gives a new process.
    client("c5");
    const live1 = await attach("c5", "closeme", { sessionId: "life-session" });
    const live1Pid = live1.pid;
    await live.close("c5", "closeme");
    expect((live as any).terminals.has("closeme")).toBe(false);
    const live2 = await attach("c5", "closeme", { sessionId: "life-session" });
    expect(live2.pid).not.toBe(live1Pid);

    // Program exits; a new attach starts a fresh shell.
    client("c6");
    const exitTerm = await attach("c6", "exiting", { sessionId: "life-session" });
    const exitPid = exitTerm.pid;
    await live.input("c6", "exiting", "exit\r");
    await pollUntil(
      () => (live as any).terminals.get("exiting")?.state === "exited",
      "the shell to exit"
    );
    const fresh = await attach("c6", "exiting", { sessionId: "life-session" });
    expect(fresh.pid).not.toBe(exitPid);
    expect(fresh.state).toBe("attached");

    // Session adoption: assigned once, never changed.
    const c7 = client("c7");
    const draft = await attach("c7", "draft", {});
    expect(draft.sessionId).toBeNull();
    const adopted = await attach("c7", "draft", { sessionId: "session-one" });
    expect(adopted.sessionId).toBe("session-one");
    const unchanged = await attach("c7", "draft", { sessionId: "session-two" });
    expect(unchanged.sessionId).toBe("session-one");
    c7.close();

    // Draft parked terminal ends after its page is gone.
    const c8 = client("c8");
    const draftPid = (await attach("c8", "draft-only")).pid;
    live.park("c8", "draft-only");
    c8.close();
    await delay(GRACE + 140);
    const c9 = client("c9");
    const draftAgain = await attach("c9", "draft-only");
    expect(draftAgain.pid).not.toBe(draftPid);
    c9.close();

    // Late end of an old page's stream neither closes nor detaches what a new page holds;
    // a park from one page leaves the other attached.
    const oldSink = client("page-old");
    await attach("page-old", "shared", { sessionId: "shared-session" });
    client("page-new");
    await attach("page-new", "shared", { sessionId: "shared-session" });
    oldSink.close();
    await delay(GRACE + 120);
    expect((live as any).terminals.get("shared")?.state).toBe("attached");
    live.park("page-new", "shared");
    await delay(20);
    // park removed the only remaining client: it is parked, not closed.
    expect((live as any).terminals.get("shared")?.state).toBe("parked");
    await live.dispose();
  });

  it("reads an ended terminal's transcript without attaching a new shell", async () => {
    const sink = client("reader");
    await attach("reader", "ended-read", { sessionId: "read-session" });
    await live.input("reader", "ended-read", "echo kept-output; exit\r");
    await pollUntil(
      () => (live as any).terminals.get("ended-read")?.state === "exited",
      "the shell to exit"
    );

    const read = live.transcript("reader", "ended-read");

    expect(read.info.id).toBe("ended-read");
    expect(read.info.state).toBe("exited");
    expect(read.transcript).toContain("kept-output");
    expect(streamText(sink, "ended-read")).toContain("kept-output");
    expect(() => live.transcript("reader", "missing")).toThrow();
    expect((live as any).terminals.get("ended-read")?.state).toBe("exited");
  });

  it("C7 a replay joins the live output", async () => {
    const c1 = client("stream1");
    await attach("stream1", "ordered");
    const script = `node -e 'process.stdout.write("ST" + "ART"); let i = 0; const t = setInterval(() => { if (i >= 30) { clearInterval(t); process.stdout.write(["E","ND"].join("")); return; } process.stdout.write("[" + i + "]" + "x".repeat(400)); i++; }, 20)'\r`;
    await live.input("stream1", "ordered", script);
    await pollUntil(
      () => streamText(c1, "ordered").includes("[3]"),
      "the program to produce output"
    );
    const c2 = client("stream2");
    const sink2 = c2;
    await attach("stream2", "ordered", { sessionId: "ordered-session" });
    await pollUntil(
      () => streamText(sink2, "ordered").includes("END"),
      "the program to produce its end marker"
    );
    const finalTranscript = (live as any).terminals.get("ordered").transcript as string;
    const joined = streamText(sink2, "ordered");
    expect(joined).toBe(finalTranscript);
    expect(joined).toContain("START");
    expect(joined).toContain("END");
    const replayIndex = sink2.events.findIndex(
      (e) => e.type === "replay" && e.id === "ordered"
    );
    const firstData = sink2.events.findIndex(
      (e) => e.type === "data" && e.id === "ordered"
    );
    expect(replayIndex).toBeGreaterThanOrEqual(0);
    if (firstData !== -1 && firstData > replayIndex) {
      expect(replayIndex).toBeLessThan(firstData);
    }

    // Replay is bounded to 1 MiB.
    client("stream-big");
    await attach("stream-big", "big");
    await live.input("stream-big", "big", bigWriterCommand(2 * 1024 * 1024));
    await pollUntil(
      () => (live as any).terminals.get("big")?.transcript.includes("DONE") === true,
      "the large write to finish",
      30000
    );
    const bigReplaySink = client("stream-big-replay");
    await attach("stream-big-replay", "big");
    const bigReplay = bigReplaySink.events.find(
      (e) => e.type === "replay" && e.id === "big"
    ) as { data: string } | undefined;
    expect(bigReplay).toBeDefined();
    expect(bigReplay!.data.length).toBeLessThanOrEqual(1024 * 1024);
    expect(bigReplay!.data.length).toBeGreaterThan(1024 * 1024 - 4096);
    expect(bigReplay!.data).toContain("DONE");
  });

  it("C10 three terminals per session", async () => {
    client("limit-client");
    const sessionId = "limit-session";
    for (const id of ["t1", "t2", "t3"]) {
      const info = await attach("limit-client", id, { sessionId });
      expect(info.sessionId).toBe(sessionId);
    }
    await expect(
      attach("limit-client", "t4", { sessionId })
    ).rejects.toMatchObject({ code: 409 });
    const agent = await live.createAgentTerminal(sessionId, {
      title: "agent",
      command: "",
    });
    expect(agent.kind).toBe("agent");
    await expect(
      attach("limit-client", "t4", { sessionId })
    ).rejects.toMatchObject({ code: 409 });
    // An ended terminal frees the quota.
    await live.input("limit-client", "t1", "exit\r");
    await pollUntil(
      () => (live as any).terminals.get("t1")?.state === "exited",
      "t1 to exit"
    );
    const fourth = await attach("limit-client", "t4", { sessionId });
    expect(fourth.id).toBe("t4");
    await live.agentClose(sessionId, agent.id);

    // Without a session id, the workspace counts as one session.
    for (const record of [...(live as any).terminals.values()]) {
      await live.close("limit-client", record.id);
    }
    for (const id of ["d1", "d2", "d3"]) {
      await attach("limit-client", id);
    }
    await expect(attach("limit-client", "d4")).rejects.toMatchObject({
      code: 409,
    });
  });

  /** Records the pid of every process the backend starts. */
  function spawnedPids(): number[] {
    const backend = (live as any).overrides.backend as NodePtyBackend;
    const pids: number[] = [];
    const original = backend.spawn.bind(backend);
    vi.spyOn(backend, "spawn").mockImplementation(async (spec) => {
      const session = await original(spec);
      pids.push(session.pid as number);
      return session;
    });
    return pids;
  }

  function alive(pid: number): boolean {
    try {
      // A zombie still answers signal 0 and is not running.
      return !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
    } catch {
      return false;
    }
  }

  it("R1 a page only looks at an agent terminal", async () => {
    const pids = spawnedPids();
    const marker = join(workspaceRoot, "marker");
    const agent = await live.createAgentTerminal("agent-session", {
      title: "agent",
      command: "echo run >> marker; exit",
    });
    await pollUntil(
      () => (live as any).terminals.get(agent.id)?.state === "exited",
      "the agent command to end"
    );
    for (const clientId of ["look1", "look2"]) {
      const sink = client(clientId);
      const seen = await attach(clientId, agent.id, {
        sessionId: "agent-session",
      });
      expect(seen.kind).toBe("agent");
      expect(seen.state).toBe("exited");
      expect(streamText(sink, agent.id)).toContain("echo run");
      expect(sink.events.some((e) => e.type === "exit" && e.id === agent.id)).toBe(true);
    }
    await delay(300);
    expect(readFileSync(marker, "utf8")).toBe("run\n");

    // A running one is joined, whatever folder the page shows.
    const running = await live.createAgentTerminal("agent-session", {
      title: "running",
      command: "",
    });
    const moved = mkdtempSync(join(tmpdir(), "terminal-live-moved-"));
    vi
      .spyOn(live as any, "resolveFolder")
      .mockResolvedValue({ root: moved, workspaceId: "other" });
    client("look3");
    const joined = await attach("look3", running.id, { workspaceId: "other" });
    expect(joined.pid).toBe(running.pid);

    // One that is gone is not brought back by a page.
    await live.agentClose("agent-session", running.id);
    await expect(attach("look3", running.id)).rejects.toMatchObject({
      code: 404,
    });
    expect(pids).toHaveLength(2);
    rmSync(moved, { recursive: true, force: true });
  });

  it("R2 a pinned terminal is joined from another workspace and session", async () => {
    const roots: Record<string, string> = {
      a: mkdtempSync(join(tmpdir(), "terminal-live-a-")),
      b: mkdtempSync(join(tmpdir(), "terminal-live-b-")),
    };
    vi
      .spyOn(live as any, "resolveFolder")
      .mockImplementation(async (...found: any[]) => ({
        root: roots[found[0]] ?? workspaceRoot,
        workspaceId: found[0] ?? null,
      }));
    client("pin");
    const first = await attach("pin", "pinned", { workspaceId: "a" });
    live.pin("pin", "pinned", "global");
    client("other");
    const joined = await attach("other", "pinned", {
      workspaceId: "b",
      sessionId: "session-b",
    });
    expect(joined.pid).toBe(first.pid);
    expect(joined.workspaceId).toBe("a");
    expect(joined.sessionId).toBeNull();

    // Unpinned, another session joins too; the same tab of the same session restarts.
    const own = await attach("pin", "own", { sessionId: "s1", workspaceId: "a" });
    const stranger = await attach("other", "own", { sessionId: "s2", workspaceId: "b" });
    expect(stranger.pid).toBe(own.pid);
    const restarted = await attach("pin", "own", { sessionId: "s1", workspaceId: "b" });
    expect(restarted.pid).not.toBe(own.pid);
    for (const root of Object.values(roots)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("R4 the id and the limit are reserved before the shell starts", async () => {
    const pids = spawnedPids();
    client("race");
    const six = await Promise.allSettled(
      [1, 2, 3, 4, 5, 6].map((n) =>
        attach("race", `r${n}`, { sessionId: "race-session" })
      )
    );
    expect(six.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(pids).toHaveLength(3);

    const twice = await Promise.all([
      attach("race", "same", { sessionId: "twice" }),
      attach("race", "same", { sessionId: "twice" }),
    ]);
    expect(twice[0].pid).toBe(twice[1].pid);
    expect(pids).toHaveLength(4);

    const closing = attach("race", "c", { sessionId: "close" });
    const closed = live.close("race", "c");
    const archiving = attach("race", "d", { sessionId: "archived" });
    const archived = live.closeSessionTerminals("archived");
    await Promise.allSettled([closing, closed, archiving, archived]);
    expect((live as any).terminals.has("c")).toBe(false);
    expect((live as any).terminals.has("d")).toBe(false);
    for (const pid of pids.slice(4)) {
      await pollUntil(() => !alive(pid), "a shell closed during its start to end", 3000);
    }

    const stopping = attach("race", "e", { sessionId: "stop" });
    await Promise.allSettled([stopping, live.dispose()]);
    expect((live as any).terminals.size).toBe(0);
    for (const pid of pids) {
      await pollUntil(() => !alive(pid), "every shell to end", 3000);
    }
  });

  it("close ends the children that ignore the hangup", async () => {
    client("reap");
    await attach("reap", "stubborn");
    const file = join(workspaceRoot, "pids");
    await live.input(
      "reap",
      "stubborn",
      `nohup sleep 30 >/dev/null 2>&1 & echo $! >> pids; sh -c "trap '' HUP; exec sleep 30" & echo $! >> pids\r`
    );
    await pollUntil(
      () => existsSync(file) && readFileSync(file, "utf8").trim().split("\n").length === 2,
      "both children to start"
    );
    const children = readFileSync(file, "utf8").trim().split("\n").map(Number);
    await delay(200);
    try {
      expect(children.every(alive)).toBe(true);
      await live.close("reap", "stubborn");
      for (const pid of children) {
        await pollUntil(() => !alive(pid), "a child to end", 2000);
      }
    } finally {
      for (const pid of children) if (alive(pid)) process.kill(pid, "SIGKILL");
    }
  });

  it("back-pressure pauses a slow page and lets a parked one finish", async () => {
    const bytes = 20 * 1024 * 1024;
    const slow = client("slow-page", (event) => event.type === "data");
    await attach("slow-page", "slow");
    await live.input("slow-page", "slow", "stty -echo\r");
    await delay(80);
    await live.input("slow-page", "slow", bigWriterCommand(bytes));
    await pollUntil(() => slow.blocked, "the reader to apply back-pressure");
    const internals = live as any;
    await pollUntil(
      () => internals.terminals.get("slow")?.paused === true,
      "the program to be paused"
    );
    await delay(120);
    const pendingBefore = internals.clients.get("slow-page").pending.length;
    await delay(250);
    const pendingAfter = internals.clients.get("slow-page").pending.length;
    expect(pendingAfter).toBeLessThanOrEqual(pendingBefore + 4);
    expect(pendingAfter).toBeLessThan(64);

    slow.drain();
    await pollUntil(
      () => streamText(slow, "slow").includes("DONE"),
      "every byte after the reader resumed",
      30000
    );
    const text = streamText(slow, "slow");
    const start = text.indexOf("Z".repeat(256));
    expect(start).toBeGreaterThanOrEqual(0);
    expect(text.slice(start, start + bytes)).toBe("Z".repeat(bytes));
    expect(text.indexOf("DONE")).toBeGreaterThanOrEqual(start + bytes);

    // A paused program goes on when that reader parks.
    const slow2 = client("slow-page-2", (event) => event.type === "data");
    await attach("slow-page-2", "slow2");
    await live.input("slow-page-2", "slow2", "stty -echo\r");
    await delay(80);
    await live.input("slow-page-2", "slow2", bigWriterCommand(bytes));
    await pollUntil(() => slow2.blocked, "the second reader to apply back-pressure");
    await pollUntil(
      () => internals.terminals.get("slow2")?.paused === true,
      "the second program to be paused"
    );
    live.park("slow-page-2", "slow2");
    await pollUntil(
      () => internals.terminals.get("slow2")?.transcript.includes("DONE") === true,
      "the parked program to finish",
      30000
    );
    expect(internals.terminals.get("slow2").transcript.length).toBeLessThanOrEqual(
      1024 * 1024
    );
  });
});


/** A TCP link that passes the server's bytes at a fixed slow rate. */
async function throttledProxy(
  url: string,
  bytes: number,
  everyMs: number
): Promise<{ url: string; close: () => Promise<void> }> {
  const target = new URL(url);
  const proxy = createNetServer();
  const sockets = new Set<NetSocket>();
  proxy.on("connection", (client) => {
    sockets.add(client);
    client.on("close", () => sockets.delete(client));
    const upstream = connectTcp(Number(target.port), target.hostname);
    sockets.add(upstream);
    upstream.on("close", () => sockets.delete(upstream));
    const queue: Buffer[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pump = (): void => {
      if (!queue.length) {
        timer = undefined;
        return;
      }
      const head = queue[0];
      const take = Math.min(bytes, head.length);
      let chunk: Buffer;
      if (take === head.length) chunk = queue.shift()!;
      else {
        chunk = head.subarray(0, take);
        queue[0] = head.subarray(take);
      }
      client.write(chunk);
      timer = setTimeout(pump, everyMs);
    };
    upstream.on("data", (part: Buffer) => {
      queue.push(part);
      timer ??= setTimeout(pump, 0);
    });
    upstream.on("close", () => client.destroy());
    upstream.on("error", () => client.destroy());
    let head = Buffer.alloc(0);
    let opened = false;
    client.on("data", (part: Buffer) => {
      if (opened) {
        upstream.write(part);
        return;
      }
      head = Buffer.concat([head, part]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      // The door judges the Host of the server it listens on, which is not the port of this proxy.
      const text = head
        .subarray(0, end)
        .toString("utf8")
        .replace(/(Host:\s*[^:\r\n]+:)\d+/i, `$1${target.port}`);
      upstream.write(Buffer.concat([Buffer.from(text, "utf8"), head.subarray(end)]));
      opened = true;
    });
    client.on("close", () => {
      clearTimeout(timer);
      upstream.destroy();
    });
    client.on("error", () => upstream.destroy());
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const port = (proxy.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        proxy.close(() => resolve());
      }),
  };
}

const TOKEN = "terminal-live-http-token";
const configuredRoot = mkdtempSync(join(tmpdir(), "terminal-live-http-root-"));

describeLive("terminal live routes over HTTP", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let port = 0;
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };
  const previousEnv: Record<string, string | undefined> = {};
  const stops: Array<() => void> = [];
  let upgrades = 0;
  let streams = 0;

  function setEnv(name: string, value: string): void {
    if (!(name in previousEnv)) previousEnv[name] = process.env[name];
    process.env[name] = value;
  }

  async function startServer(): Promise<void> {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "terminal-live-http" },
      port,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-terminal"],
    });
    baseUrl = serverUrl(server);
    port = Number(new URL(baseUrl).port);
    const http = server.app.getHttpServer();
    http.on("upgrade", (incoming: IncomingMessage) => {
      if (incoming.url?.startsWith("/updates")) upgrades += 1;
    });
    http.on("request", (incoming: IncomingMessage) => {
      if (incoming.method === "GET" && incoming.url?.startsWith("/updates")) streams += 1;
    });
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    setEnv("HARNESS__AUTH__TOKEN", TOKEN);
    setEnv("HARNESS__LLM__PROVIDER", "mock");
    setEnv("HARNESS__GUARD", "auto");
    setEnv("HARNESS__TOOLS__WORKSPACE_ROOT", configuredRoot);
    setEnv("HARNESS__X__Y", "http-secret");
    setEnv("ENCRYPTION_KEY", "http-encryption-secret");
    await startServer();
  });

  afterEach(() => {
    while (stops.length) stops.pop()!();
  });

  afterAll(async () => {
    await server?.close();
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await removeDir(configuredRoot);
  });

  interface EntryPage {
    readonly client: string;
    readonly pieces: TerminalStreamEvent[];
    readonly changed: () => number;
    readonly lost: () => number;
    readonly stop: () => void;
  }

  /** One page of the real updates entry, following the `Terminal` item of its client id. */
  function openPage(client: string, url = baseUrl): EntryPage {
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.WEBSOCKET, {
      baseUrl: url,
      token: () => TOKEN,
    });
    const pieces: TerminalStreamEvent[] = [];
    let changedCount = 0;
    let lostCount = 0;
    const stop = adapter.item(
      TERMINAL_UPDATES,
      client,
      (piece) => {
        if (piece === undefined) {
          changedCount += 1;
          return;
        }
        pieces.push(piece as TerminalStreamEvent);
      },
      {
        lost: () => {
          lostCount += 1;
        },
      }
    );
    const closing = (): void => stop();
    stops.push(closing);
    return {
      client,
      pieces,
      changed: () => changedCount,
      lost: () => lostCount,
      stop: closing,
    };
  }

  async function ready(page: EntryPage): Promise<void> {
    await pollUntil(
      () => page.changed() > 0 || page.pieces.some((piece) => piece.type === "ready"),
      "the terminal item to open"
    );
  }

  function outputOf(page: EntryPage, id: string): string {
    return page.pieces
      .filter(
        (event) =>
          (event.type === "replay" || event.type === "data") &&
          event.id === id
      )
      .map((event) => (event as { data: string }).data)
      .join("");
  }

  function latestList(page: EntryPage) {
    const lists = page.pieces.filter((piece) => piece.type === "list");
    return lists[lists.length - 1] as
      | { type: "list"; terminals: TerminalInfo[] }
      | undefined;
  }

  /** A raw updates WebSocket page, to pause its socket and read every piece. */
  async function rawPage(client: string, url = baseUrl) {
    const raw = new WebSocketClient(`${url.replace(/^http/, "ws")}/updates`);
    await new Promise<void>((resolve, reject) => {
      raw.once("open", () => resolve());
      raw.once("error", reject);
    });
    const pieces: TerminalStreamEvent[] = [];
    raw.on("message", (data) => {
      const frame = JSON.parse(String(data)) as [string, string, string, { data?: unknown }?];
      if (frame[0] !== TERMINAL_UPDATES || frame[1] !== "update" || frame[2] !== client) return;
      const piece = frame[3]?.data;
      if (piece !== undefined) pieces.push(piece as TerminalStreamEvent);
    });
    raw.send(JSON.stringify({ token: TOKEN, topics: [`${updateTopic(TERMINAL_UPDATES, client)}.*`] }));
    await delay(100);
    const socket = (raw as unknown as { _socket: { pause(): void; resume(): void } })._socket;
    const closed = new Promise<number>((resolve) => raw.on("close", (code) => resolve(code)));
    return { raw, socket, pieces, closed };
  }

  function outputPieces(pieces: TerminalStreamEvent[], id: string, from = 0): string {
    return pieces
      .slice(from)
      .filter((event) => (event.type === "replay" || event.type === "data") && event.id === id)
      .map((event) => (event as { data: string }).data)
      .join("");
  }

  function numbersIn(text: string): number[] {
    return text
      .split(/\r\n|\r|\n/)
      .map((line) => line.trim())
      .filter((line) => /^\d+$/.test(line))
      .map(Number);
  }

  async function post(path: string, body: unknown) {
    return postJson<any>(`${baseUrl}${path}`, body, bearer);
  }

  async function createWorkspace(path: string, title: string): Promise<string> {
    const created = await postJson<any>(
      `${baseUrl}/workspaces`,
      { path, title },
      bearer
    );
    expect(created.status).toBe(201);
    return (created.body.workspace?.workspaceId ??
      created.body.workspaceId) as string;
  }

  async function createSession(title: string, workspaceId?: string): Promise<string> {
    const created = await postJson<any>(
      `${baseUrl}/sessions`,
      { title, ...(workspaceId ? { workspaceId } : {}) },
      bearer
    );
    expect(created.status).toBe(201);
    return created.body.sessionId as string;
  }

  it("C3 a slow page loses no output", async () => {
    const client = "c3";
    const id = "t3";
    const raw = await rawPage(client);
    try {
      raw.socket.pause();
      expect((await post(`/terminal/live/${client}/attach`, { id })).status).toBe(200);
      await post(`/terminal/live/${client}/input`, {
        id,
        data: "stty -echo; echo READY\r",
      });
      await pollUntil(
        async () => {
          const answer = await request<any>(
            `${baseUrl}/terminal/live/${client}/transcript/${id}`,
            { headers: bearer }
          );
          return (
            answer.status === 200 &&
            String(answer.body?.transcript ?? "").includes("READY")
          );
        },
        "the shell to disable echo",
        30000
      );
      await post(`/terminal/live/${client}/input`, {
        id,
        data: "echo C3-START; seq 1 2000000\r",
      });
      const live = await libService<any>("harness-terminal-live");
      await pollUntil(
        () => (live as any).terminals?.get(id)?.paused === true,
        "the program to be paused by the slow page",
        30000
      );
      raw.socket.resume();
      await pollUntil(
        () => outputPieces(raw.pieces, id).includes("\n2000000"),
        "every numbered line",
        240000,
        250
      );
      await post(`/terminal/live/${client}/input`, { id, data: "echo C3-$((20+22))\r" });
      await pollUntil(() => outputPieces(raw.pieces, id).includes("C3-42"), "the shell after the output");
      const c3Output = outputPieces(raw.pieces, id);
      const numbers = numbersIn(
        c3Output.split("C3-START").slice(1).join("C3-START").split("C3-42")[0]
      );
      expect(numbers).toEqual(Array.from({ length: 2_000_000 }, (_, index) => index + 1));
    } finally {
      raw.raw.terminate();
    }
  }, 300_000);

  it("C43 a full history opens over a slow link", async () => {
    const historyClient = "slow-history";
    const slowClient = "slow-link";
    const id = "hist";
    const history = openPage(historyClient);
    let raw: Awaited<ReturnType<typeof rawPage>> | undefined;
    let slow: Awaited<ReturnType<typeof throttledProxy>> | undefined;
    try {
      await ready(history);
      expect((await post(`/terminal/live/${historyClient}/attach`, { id })).status).toBe(200);
      await post(`/terminal/live/${historyClient}/input`, {
        id,
        data: `stty -echo; seq 1 300000; echo HIST-DO""NE\r`,
      });
      let expected = "";
      await pollUntil(
        async () => {
          const answer = await request<any>(`${baseUrl}/terminal/live/${historyClient}/transcript/${id}`, { headers: bearer });
          expected = String(answer.body?.transcript ?? "");
          return answer.status === 200 && expected.includes("HIST-DONE");
        },
        "the history to be written",
        45000
      );
      expect(expected.length).toBeGreaterThan(100_000);
      slow = await throttledProxy(baseUrl, 1024, 50);
      raw = await rawPage(slowClient, slow.url);
      const started = Date.now();
      expect((await post(`/terminal/live/${slowClient}/attach`, { id })).status).toBe(200);
      await Promise.race([
        pollUntil(
          () => raw!.pieces.some((piece) => piece.type === "replay" && piece.id === id),
          "the full replay over the slow link",
          90000,
          100
        ),
        raw.closed.then((code) => {
          throw new Error(`the socket ended with ${code} before the replay arrived`);
        }),
      ]);
      expect(Date.now() - started).toBeGreaterThanOrEqual(45_000);
      expect(raw.raw.readyState).toBe(WebSocketClient.OPEN);
      const data = (raw.pieces.find((piece) => piece.type === "replay" && piece.id === id) as { data: string }).data;
      const numbers = numbersIn(data.split(/\r\n|\r|\n/).slice(1).join("\n"));
      expect(numbers.at(-1)).toBe(2_000_000);
      for (let index = 1; index < numbers.length; index += 1) {
        expect(numbers[index]).toBe(numbers[index - 1] + 1);
      }
      await post(`/terminal/live/${slowClient}/input`, { id, data: "echo LINK-$((20+22))\r" });
      await pollUntil(
        () => outputPieces(raw!.pieces, id).includes("LINK-42"),
        "the shell after the slow replay",
        10000
      );
    } finally {
      raw?.raw.terminate();
      history.stop();
      await slow?.close();
    }
  }, 150_000);

  it("C52 the old stream route is gone", async () => {
    const old = await fetch(`${baseUrl}/terminal/live/c52`, {
      headers: bearer,
    });
    expect(old.status).toBe(404);
    await old.text();
  });

  it("C1 a program sees a real terminal of the workspace", async () => {
    const workspacePath = mkdtempSync(join(tmpdir(), "terminal-live-ws-"));
    const workspaceId = await createWorkspace(workspacePath, "terminal ws");
    const sessionId = await createSession("terminal session", workspaceId);
    const page = openPage("c1");
    try {
      await ready(page);

      const attached = await post("/terminal/live/c1/attach", {
        id: "tab-1",
        workspaceId,
        sessionId,
        cols: 100,
        rows: 30,
        cwd: "/tmp/should-be-ignored",
      });
      expect(attached.status).toBe(200);
      expect(attached.body.id).toBe("tab-1");
      expect(attached.body.state).toBe("attached");
      expect(attached.body.shellName.length).toBeGreaterThan(0);

      const probe = [
        "echo TTY=$(test -t 0 && echo yes || echo no)",
        "echo TERM=$TERM",
        "echo COLORTERM=$COLORTERM",
        "echo PWD=$(pwd -P)",
        "echo SIZE=$(stty size)",
        "echo HARNESS=${HARNESS__X__Y-unset}",
        "echo KEY=${ENCRYPTION_KEY-unset}",
        "echo MARK_DONE",
      ].join("; ");
      const input = await post("/terminal/live/c1/input", {
        id: "tab-1",
        data: `${probe}\r`,
      });
      expect(input.status).toBe(200);
      await pollUntil(
        () => outputOf(page, "tab-1").includes("KEY=unset"),
        "probe output"
      );
      const output = outputOf(page, "tab-1");
      expect(output).toContain("TTY=yes");
      expect(output).toContain("TERM=xterm-256color");
      expect(output).toContain("COLORTERM=truecolor");
      expect(output).toContain(`PWD=${realpathSync(workspacePath)}`);
      expect(output).toContain("SIZE=30 100");
      expect(output).toContain("HARNESS=unset");
      expect(output).toContain("KEY=unset");

      // stty size follows a resize and 5000 becomes 1024.
      const resized = await post("/terminal/live/c1/resize", {
        id: "tab-1",
        cols: 5000,
        rows: 50,
      });
      expect(resized.status).toBe(200);
      expect(resized.body).toEqual({ cols: 1024, rows: 50 });
      await post("/terminal/live/c1/input", {
        id: "tab-1",
        data: `echo AFTER=$(stty size); echo SIZE_DONE\r`,
      });
      await pollUntil(
        () => outputOf(page, "tab-1").includes("AFTER=50 1024"),
        "resized size output",
        60000
      );

      // Missing terminal id is 400; unknown workspace is 404.
      const noId = await post("/terminal/live/c1/attach", {});
      expect(noId.status).toBe(400);
      const unknownWorkspace = await post("/terminal/live/c1/attach", {
        id: "tab-unknown-ws",
        workspaceId: "no-such-workspace",
      });
      expect(unknownWorkspace.status).toBe(404);

      // A session without a workspace uses the configured root.
      const plainSession = await createSession("plain session");
      const plain = await post("/terminal/live/c1/attach", {
        id: "tab-plain",
        sessionId: plainSession,
      });
      expect(plain.status).toBe(200);
      await post("/terminal/live/c1/input", {
        id: "tab-plain",
        data: `echo PLAIN=$(pwd -P); echo PLAIN_DONE\r`,
      });
      await pollUntil(
        () =>
          outputOf(page, "tab-plain").includes(
            `PLAIN=${realpathSync(configuredRoot)}`
          ),
        "configured root output"
      );

      // A shell that does not exist is 422 with its name.
      const saved = await request<any>(`${baseUrl}/terminal/settings`, {
        method: "PUT",
        headers: jsonBearer,
        body: JSON.stringify({ shell: "/no/such/shell-xyz" }),
      });
      expect(saved.status).toBe(200);
      const badShell = await post("/terminal/live/c1/attach", {
        id: "tab-bad-shell",
      });
      expect(badShell.status).toBe(422);
      expect(JSON.stringify(badShell.body)).toContain("shell-xyz");
      const reset = await request<any>(`${baseUrl}/terminal/settings`, {
        method: "PUT",
        headers: jsonBearer,
        body: JSON.stringify({ shell: "" }),
      });
      expect(reset.status).toBe(200);

      // Park and close respond 200; close is also 200 when gone.
      expect((await post("/terminal/live/c1/park", { id: "tab-plain" })).status).toBe(200);
      expect((await post("/terminal/live/c1/close", { id: "tab-plain" })).status).toBe(200);
      expect((await post("/terminal/live/c1/close", { id: "tab-plain" })).status).toBe(200);
      await post("/terminal/live/c1/close", { id: "tab-1" });
    } finally {
      page.stop();
      rmSync(workspacePath, { recursive: true, force: true });
    }
  });

  it("C1 every live route answers 401 without the token", async () => {
    const routes: Array<{
      method: string;
      path: string;
      body?: unknown;
    }> = [
      { method: "POST", path: "/terminal/live/noauth/attach", body: { id: "x" } },
      { method: "POST", path: "/terminal/live/noauth/input", body: { id: "x", data: "a" } },
      { method: "POST", path: "/terminal/live/noauth/resize", body: { id: "x", cols: 80, rows: 24 } },
      { method: "POST", path: "/terminal/live/noauth/park", body: { id: "x" } },
      { method: "POST", path: "/terminal/live/noauth/close", body: { id: "x" } },
      { method: "POST", path: "/terminal/live/noauth/watch", body: {} },
      { method: "POST", path: "/terminal/live/noauth/skip-wait", body: { id: "x" } },
      { method: "POST", path: "/terminal/live/noauth/pin", body: { id: "x", scope: null } },
      { method: "GET", path: "/terminal/status" },
      { method: "GET", path: "/terminal/settings" },
      { method: "PUT", path: "/terminal/settings", body: {} },
    ];
    for (const route of routes) {
      const response = await fetch(`${baseUrl}${route.path}`, {
        method: route.method,
        headers: route.body !== undefined ? { "content-type": "application/json" } : {},
        ...(route.body !== undefined ? { body: JSON.stringify(route.body) } : {}),
      });
      expect({
        route: `${route.method} ${route.path}`,
        status: response.status,
      }).toEqual({
        route: `${route.method} ${route.path}`,
        status: 401,
      });
      await response.text().catch(() => undefined);
    }
  });

  it("C16 a pinned terminal is shared", async () => {
    const wsA = mkdtempSync(join(tmpdir(), "terminal-pin-a-"));
    const wsB = mkdtempSync(join(tmpdir(), "terminal-pin-b-"));
    const workspaceA = await createWorkspace(wsA, "pin a");
    const workspaceB = await createWorkspace(wsB, "pin b");
    const sessionA1 = await createSession("pin a1", workspaceA);
    const sessionA2 = await createSession("pin a2", workspaceA);
    const sessionB1 = await createSession("pin b1", workspaceB);
    const c1 = openPage("pin-c1");
    const c2 = openPage("pin-c2");
    const c3 = openPage("pin-c3");
    try {
      await ready(c1);
      await ready(c2);
      await ready(c3);
      await post("/terminal/live/pin-c1/watch", { workspaceId: workspaceA, sessionId: sessionA1 });
      await post("/terminal/live/pin-c2/watch", { workspaceId: workspaceA, sessionId: sessionA2 });
      await post("/terminal/live/pin-c3/watch", { workspaceId: workspaceB, sessionId: sessionB1 });

      const attached = await post("/terminal/live/pin-c1/attach", {
        id: "pinned-tab",
        workspaceId: workspaceA,
        sessionId: sessionA1,
      });
      expect(attached.status).toBe(200);
      const pid = attached.body.pid;

      const listHas = (page: EntryPage, id: string): boolean => {
        const latest = latestList(page);
        return Boolean(
          latest?.terminals?.some((terminal: { id: string }) => terminal.id === id)
        );
      };
      const waitList = (page: EntryPage, label: string, check: (latest: { terminals: TerminalInfo[] } | undefined) => boolean) =>
        pollUntil(() => {
          const latest = latestList(page);
          return check(latest);
        }, label);

      await waitList(c1, "c1 initial list", (latest) =>
        Boolean(latest?.terminals.some((t) => t.id === "pinned-tab"))
      );
      expect(listHas(c2, "pinned-tab")).toBe(false);
      expect(listHas(c3, "pinned-tab")).toBe(false);

      // Pin to the workspace: the other session of that workspace sees it, the other workspace does not.
      const pinned = await post("/terminal/live/pin-c1/pin", {
        id: "pinned-tab",
        scope: "workspace",
      });
      expect(pinned.status).toBe(200);
      expect(pinned.body.pinned).toBe("workspace");
      await waitList(c2, "c2 sees workspace pin", (latest) =>
        Boolean(latest?.terminals.some((t) => t.id === "pinned-tab"))
      );
      await delay(100);
      expect(listHas(c3, "pinned-tab")).toBe(false);

      // The same process is attached from the other session.
      const sameProcess = await post("/terminal/live/pin-c2/attach", {
        id: "pinned-tab",
        workspaceId: workspaceA,
        sessionId: sessionA2,
      });
      expect(sameProcess.status).toBe(200);
      expect(sameProcess.body.pid).toBe(pid);
      expect(sameProcess.body.sessionId).toBe(sessionA1);

      // Pin everywhere: the other workspace sees it too.
      const globalPin = await post("/terminal/live/pin-c1/pin", {
        id: "pinned-tab",
        scope: "global",
      });
      expect(globalPin.body.pinned).toBe("global");
      await waitList(c3, "c3 sees global pin", (latest) =>
        Boolean(latest?.terminals.some((t) => t.id === "pinned-tab"))
      );

      // Unpin takes it away from the other sessions.
      const unpinned = await post("/terminal/live/pin-c1/pin", {
        id: "pinned-tab",
        scope: null,
      });
      expect(unpinned.body.pinned).toBeNull();
      await waitList(c3, "c3 list without unpinned terminal", (latest) =>
        Boolean(latest && !latest.terminals.some((t) => t.id === "pinned-tab"))
      );
      await waitList(c2, "c2 list without unpinned terminal", (latest) =>
        Boolean(latest && !latest.terminals.some((t) => t.id === "pinned-tab"))
      );
      const badScope = await post("/terminal/live/pin-c1/pin", {
        id: "pinned-tab",
        scope: "everywhere",
      });
      expect(badScope.status).toBe(400);
      const missing = await post("/terminal/live/pin-c1/pin", {
        id: "no-such-terminal",
        scope: null,
      });
      expect(missing.status).toBe(404);
      await post("/terminal/live/pin-c1/close", { id: "pinned-tab" });
    } finally {
      c1.stop();
      c2.stop();
      c3.stop();
      rmSync(wsA, { recursive: true, force: true });
      rmSync(wsB, { recursive: true, force: true });
    }
  });

  it("C44 a page that stops reading comes back: dropped by the entry, the program goes on, the replay once", async () => {
    const client = "c44";
    const id = "t44";
    const raw = await rawPage(client);
    try {
      // The page stops reading what the server sends.
      raw.socket.pause();
      const attached = await post(`/terminal/live/${client}/attach`, { id });
      expect(attached.status).toBe(200);
      await post(`/terminal/live/${client}/input`, {
        id,
        data: `stty -echo; seq 1 2000000; echo C44-DO""NE\r`,
      });
      // The program goes on: its output reaches the kept transcript while no page reads.
      await pollUntil(
        async () => {
          const answer = await request<any>(`${baseUrl}/terminal/live/${client}/transcript/${id}`, { headers: bearer });
          return answer.status === 200 && String(answer.body?.transcript ?? "").includes("C44-DONE");
        },
        "the program to finish while no page reads",
        300000,
        1000
      );
      // The entry dropped the page: its socket ended for good.
      raw.socket.resume();
      const code = await Promise.race([raw.closed, delay(20_000).then(() => -1)]);
      expect(code).not.toBe(-1);
      // The page comes back: it attaches again and receives the replay once.
      const back = openPage(client);
      try {
        await ready(back);
        const again = await post(`/terminal/live/${client}/attach`, { id });
        expect(again.status).toBe(200);
        await pollUntil(
          () => back.pieces.some((piece) => piece.type === "replay" && piece.id === id),
          "the replay"
        );
        const replays = back.pieces.filter((piece) => piece.type === "replay" && piece.id === id);
        expect(replays).toHaveLength(1);
        const replay = (replays[0] as { data: string }).data;
        const tail = replay.split(/\r?\n/).slice(1);
        const numbers = numbersIn(tail.join("\n"));
        expect(numbers.length).toBeGreaterThan(1000);
        expect(numbers.at(-1)).toBe(2_000_000);
        for (let index = 1; index < numbers.length; index += 1) {
          expect(numbers[index]).toBe(numbers[index - 1] + 1);
        }
        // Output after the replay arrives once, in order, with no gap.
        const from = back.pieces.length;
        await post(`/terminal/live/${client}/input`, {
          id,
          data: "echo C44-START; seq 1 200000; echo C44-$((38+4))\r",
        });
        await pollUntil(() => outputPieces(back.pieces, id, from).includes("C44-42"), "the live output", 60000);
        const live = numbersIn(
          outputPieces(back.pieces, id, from)
            .split("C44-START")
            .slice(1)
            .join("C44-START")
            .split("C44-42")[0]
        );
        expect(live).toEqual(Array.from({ length: 200_000 }, (_, index) => index + 1));
      } finally {
        back.stop();
      }
    } finally {
      raw.raw.terminate();
    }
  }, 420_000);

  it("C12 the connection comes back", async () => {
    const connection = liveConnection();
    const view = {
      replay: vi.fn(),
      data: vi.fn(),
      exit: vi.fn(),
      reconnected: vi.fn(),
      inputFailed: vi.fn(),
    };
    try {
      connection.watch({ sessionId: "s45" });
      connection.subscribe("t45", view);
      await connection.attach({ id: "t45", sessionId: "s45" });
      await pollUntil(() => connection.state() === "open", "the terminal stream to open");
      connection.input("t45", `echo BEFORE-$((40+2))\r`);
      const seen = (): string => view.data.mock.calls.map((call) => String(call[0])).join("");
      await pollUntil(() => seen().includes("BEFORE-42"), "the first output");

      await server.close();
      resetHarnessProcessState();
      await pollUntil(() => connection.state() === "reconnecting", "the state reconnecting", 10000);
      await startServer();
      await pollUntil(() => connection.state() === "open", "the state open again", 20000);
      await pollUntil(() => view.reconnected.mock.calls.length >= 1, "the views to be told");
      await connection.attach({ id: "t45", sessionId: "s45" });
      connection.input("t45", `echo AFTER-$((40+2))\r`);
      await pollUntil(() => seen().includes("AFTER-42"), "the output after the return");
    } finally {
      connection.stop();
    }
  });

  it("a plugin turned off and on unseen opens the stream again and a new shell answers", async () => {
    const connection = liveConnection(200);
    const view = {
      replay: vi.fn(),
      data: vi.fn(),
      exit: vi.fn(),
      reconnected: vi.fn(),
      inputFailed: vi.fn(),
    };
    const seen = (): string =>
      view.data.mock.calls.map((call) => String(call[0])).join("");
    const loader = await libService<any>("harness-plugins");
    let disabled = false;
    try {
      connection.subscribe("tF2", view);
      await connection.attach({ id: "tF2" });
      await pollUntil(() => connection.state() === "open", "the first terminal stream to open");
      connection.input("tF2", "echo FIRST-$((20+22))\r");
      await pollUntil(() => seen().includes("FIRST-42"), "the first output");

      await loader.disable("@decaf-ts/harness-terminal");
      disabled = true;
      await pollUntil(
        () => connection.state() === "reconnecting",
        "the page to see the plugin leave",
        5000
      );
      await loader.enable("@decaf-ts/harness-terminal");
      disabled = false;
      await pollUntil(
        () => connection.state() === "open",
        "the stream to open again",
        15000
      );
      await pollUntil(
        () => view.reconnected.mock.calls.length >= 1,
        "the view to be told the stream is back"
      );
      await connection.attach({ id: "tF2" });
      connection.input("tF2", "echo BACK-$((20+22))\r");
      await pollUntil(
        () => seen().includes("BACK-42"),
        "the new shell to answer",
        10000
      );
    } finally {
      connection.stop();
      if (disabled) await loader.enable("@decaf-ts/harness-terminal").catch(() => undefined);
    }
  }, 60000);

  it("the shell ends when the page is gone for longer than the grace", async () => {
    const live = await libService<any>("harness-terminal-live");
    live.configure({ graceMs: 250 });
    const connection = liveConnection();
    const view = { replay: vi.fn(), data: vi.fn(), exit: vi.fn(), reconnected: vi.fn(), inputFailed: vi.fn() };
    try {
      connection.subscribe("tG", view);
      const first = await connection.attach({ id: "tG", sessionId: "sG" });
      await pollUntil(() => connection.state() === "open", "the stream to open");
      connection.stop();
      await delay(900);
      const back = liveConnection();
      const secondView = { replay: vi.fn(), data: vi.fn(), exit: vi.fn(), reconnected: vi.fn(), inputFailed: vi.fn() };
      back.subscribe("tG", secondView);
      const again = await back.attach({ id: "tG", sessionId: "sG" });
      expect(again.pid).not.toBe(first.pid);
      back.stop();
    } finally {
      connection.stop();
    }
  });

  it("after three failures in a row, failed with its reason", async () => {
    const limits = UPDATES_LIMITS as unknown as { helloMs: number };
    const original = limits.helloMs;
    limits.helloMs = 200;
    const deadBase = baseUrl;
    await server.close();
    resetHarnessProcessState();
    const connection = liveConnection(80, deadBase);
    try {
      connection.subscribe("tF", {
        replay: vi.fn(),
        data: vi.fn(),
        exit: vi.fn(),
        reconnected: vi.fn(),
        inputFailed: vi.fn(),
      });
      await pollUntil(() => connection.state() === "failed", "the stream to fail", 15000);
      expect(connection.error() ?? "").toMatch(/lost/i);
    } finally {
      connection.stop();
      limits.helloMs = original;
      port = Number(new URL(baseUrl).port);
      await startServer();
    }
  });

  it("C50 one WebSocket of its own", async () => {
    const before = { upgrades, streams };
    const adapterFor = (connection: { type?: CONNECTION_TYPE; own?: boolean } | undefined, plugin: string) => {
      const type = connectionType(connection?.type, CONNECTION_TYPE.SSE);
      const key = connectionKey(type, plugin, connection?.own);
      return { key, type, adapter: new ConnectionAdapter(type, { baseUrl, token: () => TOKEN }) };
    };
    const terminalPlugin = new TerminalPlugin();
    const browserPlugin = new BrowserPlugin();
    expect(terminalPlugin.connection).toEqual({ type: CONNECTION_TYPE.WEBSOCKET, own: true });
    expect(browserPlugin.connection).toEqual({ type: CONNECTION_TYPE.WEBSOCKET, own: true });
    const terminal = adapterFor(terminalPlugin.connection, "terminal");
    const browser = adapterFor(browserPlugin.connection, "browser");
    const shared = adapterFor({}, "other");
    expect([terminal.key, browser.key, shared.key]).toEqual(["websocket:terminal", "websocket:browser", "sse"]);
    const stopTerminal = terminal.adapter.item(TERMINAL_UPDATES, "c50-term", () => undefined);
    const stopBrowser = browser.adapter.item(BROWSER_VIEW_UPDATES, browserViewId("c50-view"), () => undefined);
    const stopShared = shared.adapter.item(TERMINAL_UPDATES, "c50-shared", () => undefined);
    stops.push(stopTerminal, stopBrowser, stopShared);
    await pollUntil(
      () => upgrades - before.upgrades === 2 && streams - before.streams === 1,
      "two WebSockets and the shared SSE stream",
      10000
    );
    expect([upgrades - before.upgrades, streams - before.streams]).toEqual([2, 1]);
  });

  function liveConnection(reconnectMs?: number, url = baseUrl): TerminalLiveConnection {
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.WEBSOCKET, {
      baseUrl: url,
      token: () => TOKEN,
    });
    const updates: HarnessUpdates = {
      observe: (name, id, changed, options) => adapter.item(name, id, changed, options),
    };
    const transport = new TerminalPtyClient(url, { token: TOKEN, updates });
    return new TerminalLiveConnection(transport, reconnectMs);
  }
});
