import { afterEach, describe, expect, it, vi } from "vitest";
import { signal } from "@angular/core";
import type { Provider } from "@angular/core";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { WorkspaceService } from "@harness/ui";
import { TerminalEmulatorComponent } from "@decaf-ts/for-angular/terminal";
import { WorkspaceRightPanelComponent } from "../workspace-right-panel/workspace-right-panel.component";
import "../workspace-panel-stubs/workspace-panel-stubs.registration";
import "./workspace-terminal.registration";
import { WorkspaceTerminalComponent } from "./workspace-terminal.component";
import { HarnessTerminalClientError } from "./terminal-pty.client";
import type {
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyTransport,
} from "./terminal-session";

const xtermHarness = vi.hoisted(() => {
  class StubTerminal {
    static instances: StubTerminal[] = [];
    options: Record<string, unknown> = {};
    cols = 80;
    rows = 24;
    textarea?: HTMLTextAreaElement;
    writes: string[] = [];
    resets = 0;
    keyHandler: ((event: KeyboardEvent) => boolean) | null = null;
    readonly parser = {
      registerOscHandler: () => ({ dispose: () => undefined }),
    };
    private readonly listeners = new Set<(data: string) => void>();

    constructor(options: Record<string, unknown> = {}) {
      this.options = { ...options };
      StubTerminal.instances.push(this);
    }

    loadAddon(): void {
      // no addon state needed
    }

    open(parent: HTMLElement): void {
      const textarea = document.createElement("textarea");
      textarea.className = "xterm-helper-textarea";
      parent.appendChild(textarea);
      this.textarea = textarea;
    }

    write(data: string): void {
      this.writes.push(data);
    }

    reset(): void {
      this.resets += 1;
      this.writes = [];
    }

    resize(cols: number, rows: number): void {
      this.cols = cols;
      this.rows = rows;
    }

    attachCustomKeyEventHandler(
      handler: (event: KeyboardEvent) => boolean
    ): void {
      this.keyHandler = handler;
    }

    onData(listener: (data: string) => void): { dispose(): void } {
      this.listeners.add(listener);
      return { dispose: () => this.listeners.delete(listener) };
    }

    onRender(): { dispose(): void } {
      return { dispose: () => undefined };
    }

    focus(): void {
      // no focus in jsdom
    }

    dispose(): void {
      // no resources to release
    }

    input(): void {
      // not exercised by the host specs
    }
  }

  class StubFitAddon {
    proposeDimensions(): { cols: number; rows: number } {
      return { cols: 80, rows: 24 };
    }
  }

  return { StubTerminal, StubFitAddon };
});

vi.mock("@xterm/xterm", () => ({ Terminal: xtermHarness.StubTerminal }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: xtermHarness.StubFitAddon }));

const TERMINAL_TRANSLATIONS = {
  harness: {
    workspace: {
      inspector: { title: "Session info" },
      rightPanel: {
        newTab: "New tab",
        tabList: "Right panel tabs",
        addTab: "Open a new tab",
        closeTab: "Close {title}",
        open: "Open",
        searchLabel: "Search panel plugins",
        noEntries: "No panels match the search.",
        noTabs: "No open tabs.",
        noTabsHint: "Open a tab from the launcher.",
        inspector: { description: "Session info, model and usage." },
        browser: {
          label: "Browser",
          description: "Browse websites and preview apps.",
        },
        files: {
          label: "Files",
          description: "Select a file from the navigation.",
        },
        terminal: {
          label: "Terminal",
          description: "Run commands and view output.",
          starting: "Starting terminal…",
          connected: "Connected",
          disconnected: "Disconnected",
          exited: "Exited",
          failed: "Terminal failed",
          new: "New terminal",
          reconnect: "Reconnect",
          emulatorLabel: "Terminal",
        },
        review: {
          label: "Review",
          description: "Review code changes and diffs.",
        },
        sites: {
          label: "Sites",
          description: "View sites, deployments, and usage.",
        },
        sideConversation: {
          label: "Side conversation",
          description: "Continue a conversation in the side pane.",
        },
        stub: {
          title: "Not available yet.",
          hint: "This panel has no plugin installed.",
        },
      },
    },
  },
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(reason?: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakeTransport {
  open: ReturnType<typeof vi.fn>;
  reconnect: ReturnType<typeof vi.fn>;
  input: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

function makeTransport(): FakeTransport {
  return {
    open: vi.fn().mockResolvedValue(snapshot()),
    reconnect: vi.fn().mockResolvedValue(snapshot()),
    input: vi.fn().mockResolvedValue({
      type: "ack",
      sessionId: "pty-1",
      accepted: true,
    }),
    resize: vi.fn().mockResolvedValue(stateFrame()),
    close: vi.fn().mockResolvedValue(stateFrame()),
  };
}

function asTransport(transport: FakeTransport): TerminalPtyTransport {
  return transport as unknown as TerminalPtyTransport;
}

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

function exitedSnapshot(
  exitCode: number | null,
  sequence = 1
): TerminalPtySnapshotFrame {
  return snapshot({
    sequence,
    screen: "prompt$\ndone",
    lines: ["prompt$", "done"],
    totalLines: 2,
    info: {
      sessionId: "pty-1",
      type: "shell",
      status: { kind: "exited", state: "exited", exitCode, signal: null },
    },
  });
}

function stateFrame(): TerminalPtyStateFrame {
  return {
    type: "state",
    info: {
      sessionId: "pty-1",
      type: "shell",
      status: { kind: "running", state: "running" },
    },
    writable: true,
  };
}

function fakeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
  } as unknown as Response;
}

interface RecordedCall {
  url: string;
  init?: RequestInit;
}

function installFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response
): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      return handler(url, init);
    }
  );
  Object.defineProperty(globalThis, "fetch", {
    value: fetchMock,
    configurable: true,
    writable: true,
  });
  return calls;
}

const activeFixtures: ComponentFixture<WorkspaceTerminalComponent>[] = [];

function configureTestBed(extraProviders: Provider[] = []): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      provideRouter([]),
      ...extraProviders,
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", TERMINAL_TRANSLATIONS);
  translate.use("en");
}

function mount(inputs: {
  sessionId?: string;
  apiBaseUrl?: string;
  transport?: FakeTransport;
}): {
  fixture: ComponentFixture<WorkspaceTerminalComponent>;
  el: HTMLElement;
} {
  configureTestBed();
  const fixture = TestBed.createComponent(WorkspaceTerminalComponent);
  if (inputs.transport) {
    fixture.componentRef.setInput("transport", asTransport(inputs.transport));
  }
  if (inputs.sessionId !== undefined) {
    fixture.componentRef.setInput("sessionId", inputs.sessionId);
  }
  if (inputs.apiBaseUrl !== undefined) {
    fixture.componentRef.setInput("apiBaseUrl", inputs.apiBaseUrl);
  }
  activeFixtures.push(fixture);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

function destroyFixture(fixture: ComponentFixture<WorkspaceTerminalComponent>): void {
  const index = activeFixtures.indexOf(fixture);
  if (index >= 0) activeFixtures.splice(index, 1);
  fixture.destroy();
}

async function settle(
  fixture: ComponentFixture<unknown>,
  rounds = 8
): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
}

function emulatorOf(
  fixture: ComponentFixture<WorkspaceTerminalComponent>
): TerminalEmulatorComponent {
  const debug = fixture.debugElement.query(By.directive(TerminalEmulatorComponent));
  expect(debug, "terminal emulator mounted").toBeTruthy();
  return debug.componentInstance as TerminalEmulatorComponent;
}

function statusText(el: HTMLElement): string {
  return (
    el.querySelector('[data-testid="workspace-terminal-status"]')?.textContent?.trim() ??
    ""
  );
}

function buttonByTestId(el: HTMLElement, testId: string): HTMLButtonElement {
  const host = el.querySelector(`[data-testid="${testId}"]`);
  const button = host?.querySelector("button") ?? host;
  if (!button) throw new Error(`missing button ${testId}`);
  return button as HTMLButtonElement;
}

function headersOf(call: RecordedCall | undefined): Record<string, string> {
  return (call?.init?.headers ?? {}) as Record<string, string>;
}

describe("WorkspaceTerminalComponent", () => {
  afterEach(() => {
    vi.useRealTimers();
    for (const fixture of activeFixtures.splice(0)) {
      try {
        fixture.destroy();
      } catch {
        // already destroyed by the test
      }
    }
    TestBed.resetTestingModule();
    delete (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"];
    vi.restoreAllMocks();
  });

  it("C1 the terminal card mounts the terminal panel with the emulator", async () => {
    configureTestBed([
      {
        provide: WorkspaceService,
        useValue: { activeSessionId: signal<string | null>(null) },
      },
    ]);
    installFetch((url) => {
      if (url.includes("/close")) return fakeResponse(stateFrame());
      return fakeResponse(snapshot());
    });
    const fixture = TestBed.createComponent(WorkspaceRightPanelComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector(
      '[data-testid="workspace-right-panel-card-terminal.panel"]'
    ) as HTMLButtonElement | null;
    expect(card).not.toBeNull();
    card?.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector("app-workspace-terminal")).not.toBeNull();
    });
    expect(
      el.querySelector("app-workspace-terminal ngx-decaf-terminal-emulator")
    ).not.toBeNull();
    expect(el.querySelector("app-workspace-panel-stub")).toBeNull();
    expect(el.querySelector('[data-testid="workspace-panel-stub"]')).toBeNull();
    fixture.destroy();
  });

  it("C3 opens the PTY session for the resolved owner with the bearer token", async () => {
    (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"] = "tok-123";
    const calls = installFetch((url) => {
      if (url.includes("/close")) return fakeResponse(stateFrame());
      return fakeResponse(snapshot());
    });
    const first = mount({
      sessionId: "  session-1  ",
      apiBaseUrl: "http://127.0.0.1:3999",
    });
    await vi.waitFor(() => {
      first.fixture.detectChanges();
      expect(calls.length).toBeGreaterThan(0);
    });
    const openCall = calls.find((call) =>
      call.url.includes("/terminal/pty/sessions?owner=")
    );
    expect(openCall?.url).toBe(
      "http://127.0.0.1:3999/terminal/pty/sessions?owner=session-1"
    );
    expect(openCall?.init?.method).toBe("POST");
    expect(JSON.parse(String(openCall?.init?.body))).toEqual({});
    expect(headersOf(openCall)["Authorization"]).toBe("Bearer tok-123");
    destroyFixture(first.fixture);

    delete (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"];
    calls.length = 0;
    const second = mount({
      sessionId: "   ",
      apiBaseUrl: "http://127.0.0.1:3999",
    });
    await vi.waitFor(() => {
      second.fixture.detectChanges();
      expect(calls.length).toBeGreaterThan(0);
    });
    const defaultCall = calls.find((call) =>
      call.url.includes("/terminal/pty/sessions?owner=")
    );
    expect(defaultCall?.url).toBe(
      "http://127.0.0.1:3999/terminal/pty/sessions?owner=default"
    );
    expect(headersOf(defaultCall)["Authorization"]).toBeUndefined();
    destroyFixture(second.fixture);
  });

  it("C4 shows the starting status and keeps the input read-only while opening", () => {
    const transport = makeTransport();
    const pending = deferred<TerminalPtySnapshotFrame>();
    transport.open.mockReturnValue(pending.promise);
    const { fixture, el } = mount({
      sessionId: "session-1",
      transport,
    });
    expect(statusText(el)).toContain("Starting terminal");
    const status = el.querySelector('[data-testid="workspace-terminal-status"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(emulatorOf(fixture).writable()).toBe(false);
    expect(buttonByTestId(el, "workspace-terminal-new").disabled).toBe(true);
    pending.resolve(snapshot());
  });

  it("C5 applies the snapshot screen with CRLF lines and enables input", async () => {
    const transport = makeTransport();
    transport.open.mockResolvedValue(
      snapshot({
        lines: ["prompt$", "out"],
        screen: "prompt$\nout",
      })
    );
    const first = mount({ sessionId: "session-1", transport });
    const emulator = emulatorOf(first.fixture);
    const resetSpy = vi.spyOn(emulator, "reset");
    await settle(first.fixture);
    expect(resetSpy).toHaveBeenCalledWith({ screen: "prompt$\r\nout" });
    expect(emulator.writable()).toBe(true);
    expect(statusText(first.el)).toContain("Connected");
    expect(buttonByTestId(first.el, "workspace-terminal-new").disabled).toBe(false);
    destroyFixture(first.fixture);

    const exitedTransport = makeTransport();
    exitedTransport.open.mockResolvedValue(exitedSnapshot(0));
    const second = mount({ sessionId: "session-1", transport: exitedTransport });
    await settle(second.fixture);
    expect(emulatorOf(second.fixture).writable()).toBe(false);
    destroyFixture(second.fixture);
  });

  it("C6 open failures show an alert and a read-only terminal", async () => {
    for (const status of [401, 404, 500]) {
      installFetch(() =>
        fakeResponse({ error: `[TerminalError][${status}] denied` }, status)
      );
      const { fixture, el } = mount({
        sessionId: "session-1",
        apiBaseUrl: "http://127.0.0.1:3999",
      });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(el.querySelector('[role="alert"]')).not.toBeNull();
      });
      const alert = el.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain(String(status));
      expect(buttonByTestId(el, "workspace-terminal-new")).toBeTruthy();
      expect(buttonByTestId(el, "workspace-terminal-new").disabled).toBe(false);
      expect(emulatorOf(fixture).writable()).toBe(false);
      destroyFixture(fixture);
    }

    installFetch(() => Promise.reject(new TypeError("network down")));
    const { fixture, el } = mount({
      sessionId: "session-1",
      apiBaseUrl: "http://127.0.0.1:3999",
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[role="alert"]')).not.toBeNull();
    });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "network down"
    );
    expect(emulatorOf(fixture).writable()).toBe(false);
    destroyFixture(fixture);
  });

  it("C7 data events send raw input without submit and poll immediately", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(snapshot());
    transport.reconnect.mockResolvedValue(snapshot());
    transport.input.mockResolvedValue({
      type: "ack",
      sessionId: "pty-1",
      accepted: true,
    });
    const { fixture } = mount({ sessionId: "session-1", transport });
    await settle(fixture);
    const emulator = emulatorOf(fixture);

    emulator.dataEvent.emit({ data: "ls\r", typed: true });
    await settle(fixture);
    expect(transport.input).toHaveBeenCalledWith(
      "session-1",
      "pty-1",
      "ls\r",
      false
    );
    expect(transport.reconnect).toHaveBeenCalledTimes(1);

    emulator.dataEvent.emit({ data: "ls\r", typed: false });
    await settle(fixture);
    expect(transport.input).toHaveBeenCalledTimes(2);
    expect(transport.input).toHaveBeenLastCalledWith(
      "session-1",
      "pty-1",
      "ls\r",
      false
    );
    expect(transport.reconnect).toHaveBeenCalledTimes(2);
  });

  it("C8 resize events send cols and rows while running", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(snapshot());
    const first = mount({ sessionId: "session-1", transport });
    await settle(first.fixture);
    emulatorOf(first.fixture).resizeEvent.emit({ cols: 120, rows: 40 });
    await settle(first.fixture);
    expect(transport.resize).toHaveBeenCalledWith(
      "session-1",
      "pty-1",
      120,
      40
    );
    destroyFixture(first.fixture);

    const exitedTransport = makeTransport();
    exitedTransport.open.mockResolvedValue(exitedSnapshot(0));
    const second = mount({ sessionId: "session-1", transport: exitedTransport });
    await settle(second.fixture);
    emulatorOf(second.fixture).resizeEvent.emit({ cols: 120, rows: 40 });
    await settle(second.fixture);
    expect(exitedTransport.resize).not.toHaveBeenCalled();
    destroyFixture(second.fixture);

    const pendingTransport = makeTransport();
    pendingTransport.open.mockReturnValue(
      deferred<TerminalPtySnapshotFrame>().promise
    );
    const third = mount({ sessionId: "session-1", transport: pendingTransport });
    emulatorOf(third.fixture).resizeEvent.emit({ cols: 120, rows: 40 });
    await settle(third.fixture);
    expect(pendingTransport.resize).not.toHaveBeenCalled();
  });

  it("C9 polls sequentially and resets on a changed sequence or status", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(
      snapshot({ sequence: 0, lines: ["line0"], screen: "line0" })
    );
    const polls = [
      deferred<TerminalPtySnapshotFrame>(),
      deferred<TerminalPtySnapshotFrame>(),
      deferred<TerminalPtySnapshotFrame>(),
    ];
    let pollIndex = 0;
    transport.reconnect.mockImplementation(
      () => polls[pollIndex++].promise
    );
    const { fixture, el } = mount({ sessionId: "session-1", transport });
    const resetSpy = vi.spyOn(emulatorOf(fixture), "reset");
    await settle(fixture);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(statusText(el)).toContain("Connected");

    await vi.advanceTimersByTimeAsync(700);
    fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(700);
    fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(1);

    polls[0].resolve(
      snapshot({ sequence: 0, lines: ["line0"], screen: "line0" })
    );
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(statusText(el)).toContain("Connected");

    await vi.advanceTimersByTimeAsync(700);
    fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(2);

    polls[1].resolve(
      snapshot({ sequence: 1, lines: ["line1"], screen: "line1" })
    );
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(resetSpy).toHaveBeenCalledTimes(2);
    expect(resetSpy).toHaveBeenLastCalledWith({ screen: "line1" });

    await vi.advanceTimersByTimeAsync(700);
    fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(3);

    polls[2].resolve(exitedSnapshot(5, 2));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(resetSpy).toHaveBeenCalledTimes(3);
    expect(resetSpy).toHaveBeenLastCalledWith({ screen: "prompt$\r\ndone" });
    expect(emulatorOf(fixture).writable()).toBe(false);
    expect(statusText(el)).toContain("Exited");
    expect(statusText(el)).toContain("5");

    await vi.advanceTimersByTimeAsync(1400);
    fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(3);
  });

  it("C10 poll failures mark disconnected and stop polling", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(
      snapshot({ sequence: 0, lines: ["last screen"], screen: "last screen" })
    );
    transport.reconnect.mockRejectedValue(
      new HarnessTerminalClientError("poll failed")
    );
    const { fixture, el } = mount({ sessionId: "session-1", transport });
    const resetSpy = vi.spyOn(emulatorOf(fixture), "reset");
    await settle(fixture);
    expect(resetSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(700);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(statusText(el)).toContain("Disconnected");
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("poll failed");
    expect(buttonByTestId(el, "workspace-terminal-reconnect")).toBeTruthy();
    expect(emulatorOf(fixture).writable()).toBe(false);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(el.querySelector("ngx-decaf-terminal-emulator")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(1400);
    fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(1);
  });

  it("C11 reconnect restores the snapshot or stays disconnected", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(snapshot());
    let reconnectCalls = 0;
    transport.reconnect.mockImplementation(async () => {
      reconnectCalls += 1;
      if (reconnectCalls === 1) {
        throw new HarnessTerminalClientError("poll failed");
      }
      return snapshot({ sequence: 2, lines: ["restored"], screen: "restored" });
    });
    const first = mount({ sessionId: "session-1", transport });
    const resetSpy = vi.spyOn(emulatorOf(first.fixture), "reset");
    await settle(first.fixture);
    await vi.advanceTimersByTimeAsync(700);
    await vi.advanceTimersByTimeAsync(0);
    first.fixture.detectChanges();
    expect(statusText(first.el)).toContain("Disconnected");

    buttonByTestId(first.el, "workspace-terminal-reconnect").click();
    await vi.advanceTimersByTimeAsync(0);
    first.fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(2);
    expect(resetSpy).toHaveBeenLastCalledWith({ screen: "restored" });
    expect(statusText(first.el)).toContain("Connected");
    await vi.advanceTimersByTimeAsync(700);
    first.fixture.detectChanges();
    expect(transport.reconnect).toHaveBeenCalledTimes(3);
    destroyFixture(first.fixture);

    const failedTransport = makeTransport();
    failedTransport.open.mockResolvedValue(snapshot());
    failedTransport.reconnect.mockRejectedValue(
      new HarnessTerminalClientError("still down")
    );
    const second = mount({ sessionId: "session-1", transport: failedTransport });
    await settle(second.fixture);
    await vi.advanceTimersByTimeAsync(700);
    await vi.advanceTimersByTimeAsync(0);
    second.fixture.detectChanges();
    buttonByTestId(second.el, "workspace-terminal-reconnect").click();
    await vi.advanceTimersByTimeAsync(0);
    second.fixture.detectChanges();
    expect(statusText(second.el)).toContain("Disconnected");
    expect(second.el.querySelector('[role="alert"]')?.textContent).toContain(
      "still down"
    );
    expect(buttonByTestId(second.el, "workspace-terminal-reconnect")).toBeTruthy();
  });

  it("C12 exited snapshots stop polling and show the exit code", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(exitedSnapshot(0));
    const first = mount({ sessionId: "session-1", transport });
    await settle(first.fixture);
    expect(statusText(first.el)).toContain("Exited");
    expect(statusText(first.el)).toContain("0");
    expect(emulatorOf(first.fixture).writable()).toBe(false);
    expect(buttonByTestId(first.el, "workspace-terminal-new").disabled).toBe(false);
    await vi.advanceTimersByTimeAsync(1400);
    expect(transport.reconnect).not.toHaveBeenCalled();
    destroyFixture(first.fixture);

    const polledTransport = makeTransport();
    polledTransport.open.mockResolvedValue(snapshot());
    polledTransport.reconnect.mockResolvedValue(exitedSnapshot(null, 1));
    const second = mount({ sessionId: "session-1", transport: polledTransport });
    await settle(second.fixture);
    await vi.advanceTimersByTimeAsync(700);
    await vi.advanceTimersByTimeAsync(0);
    second.fixture.detectChanges();
    expect(statusText(second.el)).toContain("Exited");
    expect(statusText(second.el)).toContain("-");
    expect(emulatorOf(second.fixture).writable()).toBe(false);
    await vi.advanceTimersByTimeAsync(1400);
    expect(polledTransport.reconnect).toHaveBeenCalledTimes(1);
  });

  it("C13 new terminal closes the current session and opens a fresh one", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    const secondOpen = deferred<TerminalPtySnapshotFrame>();
    transport.open
      .mockResolvedValueOnce(snapshot())
      .mockImplementationOnce(() => secondOpen.promise);
    transport.close.mockRejectedValue(
      new HarnessTerminalClientError("close failed")
    );
    const { fixture, el } = mount({ sessionId: "session-1", transport });
    const resetSpy = vi.spyOn(emulatorOf(fixture), "reset");
    await settle(fixture);
    resetSpy.mockClear();

    buttonByTestId(el, "workspace-terminal-new").click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(transport.close).toHaveBeenCalledWith("session-1", "pty-1");
    expect(transport.open).toHaveBeenCalledTimes(2);
    expect(transport.open).toHaveBeenLastCalledWith("session-1", {});
    expect(statusText(el)).toContain("Starting terminal");
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(resetSpy.mock.calls[0]).toEqual([]);
    expect(emulatorOf(fixture).writable()).toBe(false);

    secondOpen.resolve(
      snapshot({
        info: {
          sessionId: "pty-2",
          type: "shell",
          status: { kind: "running", state: "running" },
        },
        lines: ["fresh"],
        screen: "fresh",
      })
    );
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(statusText(el)).toContain("Connected");
    expect(resetSpy).toHaveBeenLastCalledWith({ screen: "fresh" });
  });

  it("C14 destroy clears the timer ignores late responses and closes once", async () => {
    vi.useFakeTimers();
    const transport = makeTransport();
    transport.open.mockResolvedValue(snapshot());
    const poll = deferred<TerminalPtySnapshotFrame>();
    transport.reconnect.mockReturnValue(poll.promise);
    transport.close.mockResolvedValue(stateFrame());
    const { fixture } = mount({ sessionId: "session-1", transport });
    const resetSpy = vi.spyOn(emulatorOf(fixture), "reset");
    await settle(fixture);
    await vi.advanceTimersByTimeAsync(700);
    expect(transport.reconnect).toHaveBeenCalledTimes(1);

    destroyFixture(fixture);
    expect(transport.close).toHaveBeenCalledTimes(1);
    expect(transport.close).toHaveBeenCalledWith("session-1", "pty-1");

    poll.resolve(snapshot({ sequence: 9, lines: ["late"], screen: "late" }));
    await vi.advanceTimersByTimeAsync(1400);
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(transport.reconnect).toHaveBeenCalledTimes(1);
    expect(transport.close).toHaveBeenCalledTimes(1);

    const pendingTransport = makeTransport();
    const pendingOpen = deferred<TerminalPtySnapshotFrame>();
    pendingTransport.open.mockReturnValue(pendingOpen.promise);
    const second = mount({ sessionId: "session-1", transport: pendingTransport });
    const secondReset = vi.spyOn(emulatorOf(second.fixture), "reset");
    destroyFixture(second.fixture);
    pendingOpen.resolve(snapshot({ lines: ["late open"], screen: "late open" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(secondReset).not.toHaveBeenCalled();
    expect(pendingTransport.close).not.toHaveBeenCalled();
    expect(pendingTransport.open).toHaveBeenCalledTimes(1);
    expect(pendingTransport.reconnect).not.toHaveBeenCalled();
  });

  it("C15 unavailable xterm keeps the shell chrome and shows the emulator status", async () => {
    const transport = makeTransport();
    transport.open.mockResolvedValue(snapshot());
    const { fixture, el } = mount({ sessionId: "session-1", transport });
    await settle(fixture);
    const emulator = emulatorOf(fixture);
    emulator.unavailable.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="workspace-terminal"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="workspace-terminal-status"]')).not.toBeNull();
    expect(buttonByTestId(el, "workspace-terminal-new")).toBeTruthy();
    const unavailable = el.querySelector(
      "[data-terminal-emulator-unavailable][role='status']"
    );
    expect(unavailable).not.toBeNull();
    expect(emulator.writable()).toBe(false);
    emulator.dataEvent.emit({ data: "ignored", typed: true });
    await settle(fixture);
    expect(transport.input).not.toHaveBeenCalled();
  });

  it("C16 the emulator and toolbar keep accessible names and keyboard exit", async () => {
    const transport = makeTransport();
    transport.open.mockResolvedValue(snapshot());
    transport.reconnect.mockRejectedValue(
      new HarnessTerminalClientError("poll failed")
    );
    const { fixture, el } = mount({ sessionId: "session-1", transport });
    await vi.waitFor(() => {
      fixture.detectChanges();
      const textarea = (fixture.nativeElement as HTMLElement).querySelector(
        "textarea.xterm-helper-textarea"
      );
      expect(textarea).not.toBeNull();
    });
    const textarea = el.querySelector(
      "textarea.xterm-helper-textarea"
    ) as HTMLTextAreaElement;
    expect(textarea.getAttribute("aria-label")).toBe("Terminal");
    const xterm = xtermHarness.StubTerminal.instances.at(-1);
    expect(xterm?.keyHandler).not.toBeNull();
    expect(
      xterm?.keyHandler?.(new KeyboardEvent("keydown", { key: "Tab" }))
    ).toBe(false);
    expect(
      xterm?.keyHandler?.(
        new KeyboardEvent("keydown", { key: "Tab", shiftKey: true })
      )
    ).toBe(false);
    expect(
      xterm?.keyHandler?.(new KeyboardEvent("keydown", { key: "a" }))
    ).toBe(true);

    const status = el.querySelector('[data-testid="workspace-terminal-status"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(
      buttonByTestId(el, "workspace-terminal-new").getAttribute("aria-label")
    ).toBe("New terminal");

    await vi.waitFor(
      () => {
        fixture.detectChanges();
        expect(el.querySelector('[data-testid="workspace-terminal-reconnect"]')).not.toBeNull();
      },
      { timeout: 2500 }
    );
    expect(
      buttonByTestId(el, "workspace-terminal-reconnect").getAttribute("aria-label")
    ).toBe("Reconnect");
  });
});
