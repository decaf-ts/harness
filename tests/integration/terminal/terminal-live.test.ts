import "reflect-metadata";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TerminalLiveService } from "../../../plugins/terminal/src/backend/services/TerminalLiveService";
import type { TerminalStreamSink } from "../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { NodePtyBackend, resetNodePtyLoad } from "../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import type {
  TerminalInfo,
  TerminalStreamEvent,
} from "../../../plugins/terminal/src/shared/live";
import {
  resetTerminalServices,
} from "../../unit/plugins/terminal/support";
import { bootHarnessFromLib } from "../server/terminal-server-support";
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

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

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
  timeoutMs = 15000,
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

  it("C3 a slow page loses no output", async () => {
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

const TOKEN = "terminal-live-http-token";
const configuredRoot = mkdtempSync(join(tmpdir(), "terminal-live-http-root-"));

describeLive("terminal live routes over HTTP", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };
  const previousEnv: Record<string, string | undefined> = {};

  function setEnv(name: string, value: string): void {
    if (!(name in previousEnv)) previousEnv[name] = process.env[name];
    process.env[name] = value;
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    setEnv("HARNESS__AUTH__TOKEN", TOKEN);
    setEnv("HARNESS__LLM__PROVIDER", "mock");
    setEnv("HARNESS__GUARD", "auto");
    setEnv("HARNESS__TOOLS__WORKSPACE_ROOT", configuredRoot);
    setEnv("HARNESS__X__Y", "http-secret");
    setEnv("ENCRYPTION_KEY", "http-encryption-secret");
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "terminal-live-http" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-terminal"],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await removeDir(configuredRoot);
  });

  interface LocalStream {
    response: Response;
    frames: Array<{ event: string; data: any }>;
    close(): Promise<void>;
  }

  async function openStream(clientId: string): Promise<LocalStream> {
    const controller = new AbortController();
    const response = await fetch(
      `${baseUrl}/terminal/live/${encodeURIComponent(clientId)}`,
      {
        headers: { accept: "text/event-stream", ...bearer },
        signal: controller.signal,
      }
    );
    const frames: Array<{ event: string; data: any }> = [];
    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const pump = (async () => {
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            buffer = buffer.replace(/\r\n/g, "\n");
            let boundary = buffer.indexOf("\n\n");
            while (boundary >= 0) {
              const raw = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              let event = "";
              const dataLines: string[] = [];
              for (const line of raw.split("\n")) {
                if (line.startsWith("event:")) event = line.slice(6).trim();
                else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
              }
              if (event || dataLines.length) {
                frames.push({
                  event,
                  data: dataLines.length ? JSON.parse(dataLines.join("\n")) : undefined,
                });
              }
              boundary = buffer.indexOf("\n\n");
            }
          }
        } catch {
          // aborted
        }
      })();
      void pump;
    }
    return {
      response,
      frames,
      async close(): Promise<void> {
        controller.abort();
      },
    };
  }

  async function waitFrame(
    stream: LocalStream,
    predicate: (frame: { event: string; data: any }) => boolean,
    label: string,
    timeoutMs = 15000
  ): Promise<{ event: string; data: any }> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = stream.frames.find(predicate);
      if (found) return found;
      if (Date.now() >= deadline) {
        throw new Error(`timed out waiting for ${label}`);
      }
      await delay(25);
    }
  }

  function outputOf(stream: LocalStream, id: string): string {
    return stream.frames
      .filter(
        (frame) =>
          (frame.data?.type === "replay" || frame.data?.type === "data") &&
          frame.data?.id === id
      )
      .map((frame) => frame.data.data as string)
      .join("");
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

  it("the stream refuses a foreign origin and replaces the one of the same page id", async () => {
    const foreign = new AbortController();
    const refused = await fetch(`${baseUrl}/terminal/live/origin`, {
      headers: { ...bearer, origin: "http://evil.example" },
      signal: foreign.signal,
    });
    expect(refused.status).toBe(403);
    foreign.abort();

    const first = await openStream("twin");
    const second = new AbortController();
    try {
      await waitFrame(first, (frame) => frame.event === "ready", "ready");
      const again = await fetch(`${baseUrl}/terminal/live/twin`, {
        headers: bearer,
        signal: second.signal,
      });
      // It takes the first one's place: the same page came back.
      expect(again.status).toBe(200);
    } finally {
      second.abort();
      await first.close();
    }
  });

  it("C1 a program sees a real terminal of the workspace", async () => {
    const workspacePath = mkdtempSync(join(tmpdir(), "terminal-live-ws-"));
    const workspaceId = await createWorkspace(workspacePath, "terminal ws");
    const sessionId = await createSession("terminal session", workspaceId);
    const stream = await openStream("c1");
    try {
      expect(stream.response.status).toBe(200);
      await waitFrame(stream, (frame) => frame.event === "ready", "ready");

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
      await waitFrame(
        stream,
        () => outputOf(stream, "tab-1").includes("KEY=unset"),
        "probe output"
      );
      const output = outputOf(stream, "tab-1");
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
      await waitFrame(
        stream,
        () => outputOf(stream, "tab-1").includes("AFTER=50 1024"),
        "resized size output"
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
      await waitFrame(
        stream,
        () =>
          outputOf(stream, "tab-plain").includes(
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
      await stream.close();
      rmSync(workspacePath, { recursive: true, force: true });
    }
  });

  it("C1 every live route answers 401 without the token", async () => {
    const routes: Array<{
      method: string;
      path: string;
      body?: unknown;
    }> = [
      { method: "GET", path: "/terminal/live/noauth" },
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
    const c1 = await openStream("pin-c1");
    const c2 = await openStream("pin-c2");
    const c3 = await openStream("pin-c3");
    try {
      await waitFrame(c1, (f) => f.event === "ready", "c1 ready");
      await waitFrame(c2, (f) => f.event === "ready", "c2 ready");
      await waitFrame(c3, (f) => f.event === "ready", "c3 ready");
      await post("/terminal/live/pin-c1/watch", ({ workspaceId: workspaceA, sessionId: sessionA1 }));
      await post("/terminal/live/pin-c2/watch", ({ workspaceId: workspaceA, sessionId: sessionA2 }));
      await post("/terminal/live/pin-c3/watch", ({ workspaceId: workspaceB, sessionId: sessionB1 }));

      const attached = await post("/terminal/live/pin-c1/attach", {
        id: "pinned-tab",
        workspaceId: workspaceA,
        sessionId: sessionA1,
      });
      expect(attached.status).toBe(200);
      const pid = attached.body.pid;

      const listHas = (stream: LocalStream, id: string): boolean => {
        const lists = stream.frames.filter((f) => f.event === "list");
        const latest = lists[lists.length - 1];
        return Boolean(
          latest?.data?.terminals?.some((terminal: { id: string }) => terminal.id === id)
        );
      };
      await waitFrame(
        c1,
        (f) => f.event === "list" && f.data.terminals.some((t: any) => t.id === "pinned-tab"),
        "c1 initial list"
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
      await waitFrame(
        c2,
        (f) => f.event === "list" && f.data.terminals.some((t: any) => t.id === "pinned-tab"),
        "c2 sees workspace pin"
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
      await waitFrame(
        c3,
        (f) => f.event === "list" && f.data.terminals.some((t: any) => t.id === "pinned-tab"),
        "c3 sees global pin"
      );

      // Unpin takes it away from the other sessions.
      const unpinned = await post("/terminal/live/pin-c1/pin", {
        id: "pinned-tab",
        scope: null,
      });
      expect(unpinned.body.pinned).toBeNull();
      await waitFrame(
        c3,
        (f) => f.event === "list" && !f.data.terminals.some((t: any) => t.id === "pinned-tab"),
        "c3 list without unpinned terminal"
      );
      await waitFrame(
        c2,
        (f) => f.event === "list" && !f.data.terminals.some((t: any) => t.id === "pinned-tab"),
        "c2 list without unpinned terminal"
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
      await c1.close();
      await c2.close();
      await c3.close();
      rmSync(wsA, { recursive: true, force: true });
      rmSync(wsB, { recursive: true, force: true });
    }
  });
});
