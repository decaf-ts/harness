import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import type { TerminalStreamSink } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { UpdateSourceService } from "../../../../src/backend/core/updates/UpdateSourceService";
import { NodePtyBackend } from "../../../../plugins/terminal/src/backend/pty/NodePtyBackend";
import { buildTerminalEnvironment } from "../../../../plugins/terminal/src/backend/pty/environment";
import { childEnvironment, environmentWithoutInternalNames } from "../../../../src/backend/core/tools/childEnvironment";
import { createTerminalTools } from "../../../../plugins/terminal/src/backend/tools/terminal.tools";
import { terminalBundle } from "../../../../plugins/terminal/src/backend/bundle";
import type { TerminalBundleContext } from "../../../../plugins/terminal/src/shared/contracts";
import type { TerminalStreamEvent } from "../../../../plugins/terminal/src/shared/live";
import { bootTerminalUnit, resetTerminalServices } from "./support";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from "vitest";

function fakeNodePty() {
  const ptys: Array<{ paused: boolean; killed: boolean; data(text: string): void }> = [];
  const module = {
    spawn: () => {
      const listeners: Array<(text: string) => void> = [];
      const pty = {
        paused: false,
        killed: false,
        data: (text: string) => listeners.forEach((listener) => listener(text)),
      };
      ptys.push(pty);
      return {
        pid: 1000 + ptys.length,
        onData: (listener: (text: string) => void) => (listeners.push(listener), { dispose: () => undefined }),
        onExit: () => ({ dispose: () => undefined }),
        write: () => undefined,
        resize: () => undefined,
        kill: () => (pty.killed = true),
        pause: () => (pty.paused = true),
        resume: () => (pty.paused = false),
      };
    },
  };
  return { module, ptys };
}

/** A page stream; `stalled` is one that stops reading. */
class Sink implements TerminalStreamSink {
  events: TerminalStreamEvent[] = [];
  dropped = false;
  private closes: Array<() => void> = [];
  constructor(public stalled = false) {}
  send(event: TerminalStreamEvent): boolean {
    this.events.push(event);
    return !this.stalled;
  }
  onDrain(): () => void {
    return () => undefined;
  }
  onClose(listener: () => void): void {
    this.closes.push(listener);
  }
  destroy(): void {
    this.dropped = true;
    this.closes.forEach((listener) => listener());
  }
  got(text: string): boolean {
    return this.events.some((e) => (e.type === "data" || e.type === "replay") && e.data.includes(text));
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("terminal live review", () => {
  let root: string;
  let live: TerminalLiveService;
  let ptys: ReturnType<typeof fakeNodePty>["ptys"];

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "terminal-review-"));
    await bootTerminalUnit("terminal-review-unit");
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  beforeEach(() => {
    resetTerminalServices();
    new UpdateSourceService();
    const fake = fakeNodePty();
    ptys = fake.ptys;
    live = new TerminalLiveService();
    live.configure({
      backend: new NodePtyBackend({ loader: async () => ({ ok: true, module: fake.module as any }) }),
      workspaceRoot: root,
      stallBytes: 1000,
      maxPerSession: 5,
    });
  });

  afterEach(async () => {
    await live.dispose().catch(() => undefined);
    resetTerminalServices();
  });

  describe("the terminal of the bottom part", () => {
    const ids = () => [...(live as any).terminals.keys()];

    it("survives the archive of the conversation it was opened in, also while it starts", async () => {
      live.connect("a", new Sink());
      await live.attach("a", { id: "bottom.w", sessionId: "s" });
      await live.attach("a", { id: "tab", sessionId: "s" });
      await live.closeSessionTerminals("s");
      expect(ids()).toEqual(["bottom.w"]);
      expect(ptys.map(({ killed }) => killed)).toEqual([false, true]);

      const starting = live.attach("a", { id: "bottom.w2", sessionId: "s" });
      await live.closeSessionTerminals("s");
      await starting;
      expect(ids()).toEqual(["bottom.w", "bottom.w2"]);
    });

    it("takes no place of the conversation and needs none", async () => {
      live.configure({ maxPerSession: 1 });
      live.connect("a", new Sink());
      await live.attach("a", { id: "bottom.w", sessionId: "s" });
      await live.attach("a", { id: "tab", sessionId: "s" });
      await expect(live.attach("a", { id: "tab2", sessionId: "s" })).rejects.toThrow(/limit/);
      await live.attach("a", { id: "bottom.w2", sessionId: "s" });
      expect(ids()).toEqual(["bottom.w", "tab", "bottom.w2"]);
    });

    it("ends with its workspace, and with the plugin", async () => {
      const handlers = new Map<string, (payload: unknown) => void>();
      const disposers: Array<() => void> = [];
      const undo = () => () => undefined;
      const find = Service.get.bind(Service);
      const get = vi
        .spyOn(Service, "get")
        .mockImplementation(((key: any) => (key === "harness-terminal-live" ? live : find(key))) as any);
      await terminalBundle.register({
        bus: { register: (event: string, _mode: string, handler: any) => (handlers.set(event, handler), () => undefined) },
        tools: { register: undo, configure: () => undefined, settings: () => ({}) },
        registerModel: undo,
        registerController: undo,
        effect: (disposer: () => void) => disposers.push(disposer),
      } as unknown as TerminalBundleContext);
      get.mockRestore();

      live.connect("a", new Sink());
      for (const id of ["bottom.w", "bottom.w2", "tab"]) await live.attach("a", { id, sessionId: "s" });
      handlers.get("workspace/registry")!({ type: "upsert", workspace: { workspaceId: "w" } });
      handlers.get("workspace/registry")!({ type: "remove", workspaceId: "w" });
      await delay(20);
      expect(ids()).toEqual(["bottom.w2", "tab"]);
      handlers.get("workspace/session-archived")!({ sessionId: "s" });
      await delay(20);
      expect(ids()).toEqual(["bottom.w2"]);
      disposers.reverse().forEach((dispose) => dispose());
      await delay(20);
      expect(ids()).toEqual([]);
    });
  });

  it("C3 one stalled page does not stop the program or the others, and is dropped", async () => {
    const slow = new Sink();
    const other = new Sink();
    live.connect("a", slow);
    live.connect("b", other);
    await live.attach("a", { id: "t", sessionId: "s" });
    live.pin("a", "t", "global");
    await live.attach("b", { id: "t" });
    slow.stalled = true;
    ptys[0].data("first ");
    ptys[0].data("second ");
    expect(ptys[0].paused).toBe(false);
    expect(other.got("second")).toBe(true);
    // Too much waiting: the page is dropped, the terminal stays.
    ptys[0].data("x".repeat(2000));
    await delay(10);
    expect(slow.dropped).toBe(true);
    expect(ptys[0].killed).toBe(false);
  });

  it("C3 a page that never drains is dropped at its output bound and the program goes on", async () => {
    const slow = new Sink();
    live.connect("a", slow);
    await live.attach("a", { id: "t" });
    slow.stalled = true;
    ptys[0].data("burst ");
    expect(ptys[0].paused).toBe(true);
    ptys[0].data("x".repeat(2000));
    await delay(10);
    expect(slow.dropped).toBe(true);
    expect(ptys[0].paused).toBe(false);
    // Back, it gets what it missed.
    const back = new Sink();
    live.connect("a", back);
    await live.attach("a", { id: "t" });
    expect(back.got("burst")).toBe(true);
  });

  it("C3 a page that reads slowly keeps its stream; one that never drains loses it at its output bound", async () => {
    live.configure({ stallBytes: 64 << 20 });
    /** A sink with the back-pressure contract of the updates entry: full while it does not drain. */
    class PacedSink implements TerminalStreamSink {
      events: TerminalStreamEvent[] = [];
      blocked = false;
      private readonly drains = new Set<() => void>();
      send(event: TerminalStreamEvent): boolean {
        this.events.push(event);
        return !this.blocked;
      }
      onDrain(listener: () => void): () => void {
        this.drains.add(listener);
        return () => this.drains.delete(listener);
      }
      onClose(): void {
        // The stream of the test ends with the service; nothing to wait for.
      }
      drain(): void {
        this.blocked = false;
        for (const listener of [...this.drains]) listener();
      }
    }
    const slow = new PacedSink();
    live.connect("slow", slow);
    await live.attach("slow", { id: "t" });
    slow.blocked = true;
    // One write that takes many times the bound to leave, with a reader that waits and closes.
    ptys[0].data("x".repeat(24 << 20));
    await delay(50);
    slow.drain();
    await delay(600);
    expect(slow.events.some((event) => event.type === "data")).toBe(true);

    live.configure({ stallBytes: 1000 });
    const dead = new PacedSink();
    live.connect("dead", dead);
    await live.attach("dead", { id: "t2" });
    dead.blocked = true;
    const drop = vi.spyOn(live as any, "drop");
    ptys[1].data("a");
    ptys[1].data("x".repeat(2000));
    await delay(20);
    expect(drop).toHaveBeenCalled();
    drop.mockRestore();
  });

  it("C3 a slow page is not dropped by a fixed timer while the entry owns the slow page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      live.configure({ stallBytes: 64 << 20 });
      class PacedSink implements TerminalStreamSink {
        events: TerminalStreamEvent[] = [];
        dropped = false;
        blocked = false;
        private readonly drains = new Set<() => void>();
        private readonly closes = new Set<() => void>();
        send(event: TerminalStreamEvent): boolean {
          this.events.push(event);
          return !this.blocked;
        }
        onDrain(listener: () => void): () => void {
          this.drains.add(listener);
          return () => this.drains.delete(listener);
        }
        onClose(listener: () => void): void {
          this.closes.add(listener);
        }
        destroy(): void {
          this.dropped = true;
          for (const listener of [...this.closes]) listener();
        }
        drain(): void {
          this.blocked = false;
          for (const listener of [...this.drains]) listener();
        }
      }
      const slow = new PacedSink();
      live.connect("slow", slow);
      await live.attach("slow", { id: "t" });
      slow.blocked = true;
      ptys[0].data("a");
      ptys[0].data("x".repeat(24 << 20));
      expect(ptys[0].paused).toBe(true);
      await vi.advanceTimersByTimeAsync(10_500);
      expect(slow.dropped).toBe(false);
      expect(ptys[0].paused).toBe(true);
      slow.drain();
      await vi.advanceTimersByTimeAsync(10);
      expect(slow.events.some((event) => event.type === "data")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("C6 a stream with the same client id replaces the old one", async () => {
    const old = new Sink();
    live.connect("a", old);
    await live.attach("a", { id: "t" });
    const next = new Sink();
    live.connect("a", next);
    expect(old.dropped).toBe(true);
    ptys[0].data("after");
    expect(next.got("after")).toBe(true);
    expect(ptys[0].paused).toBe(false);
  });

  it("C15 a terminal the user closed says so to the agent", async () => {
    const tools = createTerminalTools(live);
    const tool = (name: string) => tools.find((item) => item.name === name)!;
    const context = { sessionId: "s", workspaceRoot: root, workingDirectory: root };
    const logged = vi.spyOn(live as any, "logCtx");
    const made = await tool("terminal_create").execute({ title: "build", command: "" }, context);
    expect(logged.mock.calls.map((call) => call[1])).toContain("resolveShellArgv");
    const uuid = made.meta!.uuid as string;
    await live.close("page", uuid);
    for (const [name, args] of [
      ["terminal_send", { uuid, text: "ls" }],
      ["terminal_read", { uuid }],
      ["terminal_close", { uuid }],
    ] as const) {
      const out = await tool(name).execute(args, context);
      expect(out.content).toContain("closed by the user");
    }
    // Another session still learns nothing.
    const foreign = await tool("terminal_read").execute({ uuid }, { ...context, sessionId: "z" });
    expect(foreign.content).toContain("not found");
  });

  it("C10 the list names the server's limit", async () => {
    const page = new Sink();
    live.connect("a", page);
    live.watch("a", { sessionId: "s" });
    expect(page.events.filter((e) => e.type === "list").at(-1)).toMatchObject({ limit: 5 });
  });

  it("[C7-child-env] C2 both terminals receive the server variables except the internal names", () => {
    const source = {
      PATH: "/bin",
      GH_TOKEN: "gh-user-token-123",
      NPM_TOKEN: "npm-user-token-1",
      OPENAI_API_KEY: "sk-provider-123456",
      DEEPSEEK_API_KEY: "sk-deepseek-123456",
      COPY_OF_KEY: "sk-provider-123456",
      HARNESS__LLM__API_KEY: "sk-harness-123456",
      HARNESS_PROVIDER_AB_API_KEY: "sk-bound-123456",
      ALSO: "sk-harness-123456",
      ENCRYPTION_KEY: "enc-key-123456",
    };
    const expected = ["ALSO", "COLORTERM", "COPY_OF_KEY", "DEEPSEEK_API_KEY", "GH_TOKEN", "NPM_TOKEN", "OPENAI_API_KEY", "PATH", "TERM"];
    expect(
      Object.keys(
        buildTerminalEnvironment(
          source,
          {},
          "user",
          undefined,
          environmentWithoutInternalNames
        )
      ).sort()
    ).toEqual(expected);
    expect(Object.keys(buildTerminalEnvironment(source, {}, "agent", childEnvironment)).sort()).toEqual(expected);
  });

  it("C2 both terminals hide the internal names of the server", () => {
    const source: NodeJS.ProcessEnv = {
      PATH: "/bin",
      HARNESS__PROVIDERS__ENV_CREDENTIALS: "ACME_KEY, MINIMAX_API_KEY",
      ACME_KEY: "acme-secret-123456",
      MINIMAX_API_KEY: "minimax-secret-1234",
      COPY: "acme-secret-123456",
      ZED_PROVIDER: "zed-secret-123456",
      ZED_API_KEY: "zed-secret-654321",
    };
    for (const kind of ["user", "agent"] as const) {
      expect(
        Object.keys(
          buildTerminalEnvironment(
            source,
            {},
            kind,
            kind === "agent" ? childEnvironment : undefined,
            kind === "user" ? environmentWithoutInternalNames : undefined
          )
        ).sort()
      ).toEqual(["ACME_KEY", "COLORTERM", "COPY", "MINIMAX_API_KEY", "PATH", "TERM", "ZED_API_KEY", "ZED_PROVIDER"]);
    }
  });

  it("C15 a wait pending on a terminal the user closes says so", async () => {
    const tools = createTerminalTools(live);
    const tool = (name: string) => tools.find((item) => item.name === name)!;
    const context = { sessionId: "s", workspaceRoot: root, workingDirectory: root };
    const made = await tool("terminal_create").execute({ title: "build", command: "" }, context);
    const uuid = made.meta!.uuid as string;
    const waiting = tool("terminal_wait_for").execute({ uuid, needle: "never" }, context);
    await delay(60);
    await live.close("page", uuid);
    expect((await waiting).content).toContain("closed by the user");
  });

  it("C5 the repair command installs a missing package and rebuilds a broken one", async () => {
    for (const [cause, command] of [
      ["Cannot find module 'node-pty'", "npm install node-pty@^1.1.0"],
      ["Cannot find module '../build/Release/pty.node'", "npm rebuild node-pty"],
      ["was compiled against a different Node.js version", "npm rebuild node-pty"],
    ]) {
      live.configure({ backend: new NodePtyBackend({ loader: async () => ({ ok: false, cause }) }) });
      expect((await live.status()).command).toBe(command);
    }
  });
});
