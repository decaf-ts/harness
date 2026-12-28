import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Terminal as StubTerminal } from "../../testing/xterm.stub";
import { signal } from "@angular/core";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideTranslateService } from "@ngx-translate/core";
import { TerminalEmulatorComponent } from "@decaf-ts/for-angular/terminal";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { TerminalComponent } from "./terminal.component";
import {
  closeTerminal,
  resetTerminalConnections,
} from "../../transport/terminal-live.connection";
import { HarnessTerminalHttpError } from "../../transport/terminal-pty.client";
import type { TerminalPtyTransport } from "../../../shared/contracts";
import type { TerminalStreamOptions } from "../../../shared/live";

vi.mock("@xterm/xterm", async () => await import("../../testing/xterm.stub"));
vi.mock("@xterm/addon-fit", async () => await import("../../testing/xterm.stub"));

function fakeTransport() {
  const fake = {
    events: undefined as TerminalStreamOptions["onEvent"] | undefined,
    stream: vi.fn((_client: string, options: TerminalStreamOptions) => {
      fake.events = options.onEvent;
      queueMicrotask(() => options.onEvent({ type: "ready", client: "c" }));
      return new Promise<void>(() => undefined);
    }),
    attach: vi.fn(async (_client: string, request: { id: string }) => ({
      id: request.id,
      state: "attached",
      exitCode: null,
      cols: 80,
      rows: 24,
    })),
    transcript: vi.fn(async (_client: string, id: string) => ({
      info: { id, kind: "user", state: "exited", exitCode: 0, cols: 80, rows: 24 },
      transcript: "old ",
    })),
    liveInput: vi.fn().mockResolvedValue(undefined),
    liveResize: vi.fn().mockResolvedValue(undefined),
    livePark: vi.fn().mockResolvedValue(undefined),
    liveClose: vi.fn().mockResolvedValue(undefined),
    watch: vi.fn().mockResolvedValue(undefined),
    skipWait: vi.fn(),
    status: vi.fn().mockResolvedValue({ available: false, cause: "no module", command: "npm rebuild node-pty" }),
    getSettings: vi.fn().mockResolvedValue({ fontSize: 14, fontFamily: "" }),
    saveSettings: vi.fn(),
  };
  return fake;
}

const page = {
  activeSessionId: signal<string | null>("s1"),
  draftSessionId: signal<string | null>(null),
  activeWorkspaceId: signal<string | null>("w1"),
};

let sized = false;
let observeUpdates: ReturnType<typeof vi.fn>;

describe("TerminalComponent", () => {
  beforeEach(() => {
    sized = false;
    observeUpdates = vi.fn(() => () => undefined);
    StubTerminal.instances = [];
    page.activeSessionId.set("s1");
    for (const name of ["clientWidth", "clientHeight"]) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get: () => (sized ? 400 : 0),
      });
    }
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
        { provide: HARNESS_UPDATES, useValue: { observe: observeUpdates } },
      ],
    });
  });

  afterEach(() => {
    resetTerminalConnections();
    Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
    Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
  });

  function mount(fake: ReturnType<typeof fakeTransport>): ComponentFixture<TerminalComponent> {
    const fixture = TestBed.createComponent(TerminalComponent);
    for (const [name, value] of Object.entries({
      transport: fake as unknown as TerminalPtyTransport,
      sessionId: "s1",
      workspaceId: "w1",
      instanceKey: "t1",
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture;
  }

  const settle = async (fixture: ComponentFixture<unknown>, check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    });

  it("C8 the tab decides attach park and close", async () => {
    const fake = fakeTransport();
    const fixture = mount(fake);
    // Not in front: no size, attached anyway.
    await settle(fixture, () => expect(fake.attach).toHaveBeenCalledOnce());
    expect(fake.attach.mock.calls[0][1]).not.toHaveProperty("cols");

    page.activeSessionId.set("s2");
    await settle(fixture, () => expect(fake.livePark).toHaveBeenCalledOnce());
    page.activeSessionId.set("s1");
    await settle(fixture, () => expect(fake.attach).toHaveBeenCalledTimes(2));

    // Shown: the emulator opens and the size is sent.
    sized = true;
    (fixture.componentInstance as unknown as { measure(): void }).measure();
    await settle(fixture, () => expect(fake.attach).toHaveBeenCalledTimes(3));
    expect(fake.attach.mock.calls[2][1]).toMatchObject({ id: "t1", cols: 80, rows: 24 });

    const terminal = StubTerminal.instances[0];
    const emulator = fixture.debugElement.query(By.directive(TerminalEmulatorComponent))
      .componentInstance as TerminalEmulatorComponent;
    terminal.holdWrites = true;
    fake.events?.({ type: "replay", id: "t1", data: "old" });
    expect(terminal.writes.at(-1)).toBe("\u001bcold");
    emulator.dataEvent.emit({ data: "\u001b[1;1R", typed: false });
    expect(fake.liveInput).not.toHaveBeenCalled();
    terminal.written.shift()?.();
    emulator.dataEvent.emit({ data: "ls", typed: true });
    await settle(fixture, () => expect(fake.liveInput).toHaveBeenCalledWith(expect.any(String), "t1", "ls"));

    closeTerminal("t1");
    fixture.destroy();
    expect(fake.liveClose).toHaveBeenCalledOnce();
    expect(fake.livePark).toHaveBeenCalledOnce();
  });

  it("never restarts an ended agent terminal and joins it without its own folder", async () => {
    const fake = fakeTransport();
    (fake.attach as ReturnType<typeof vi.fn>).mockImplementation(async (_client: string, request: { id: string }) => ({
      id: request.id,
      kind: "agent",
      state: "exited",
      exitCode: 0,
      cols: 80,
      rows: 24,
    }));
    const fixture = mount(fake);
    await settle(fixture, () =>
      expect(fixture.nativeElement.querySelector('[data-testid="terminal-status"]')?.textContent).toContain("(0)")
    );
    expect(fixture.nativeElement.querySelector('[data-testid="terminal-retry"]')).toBeNull();
    fake.events?.({
      type: "list",
      terminals: [{ id: "t1", kind: "agent", pinned: null, sessionId: "other", workspaceId: "w2" }],
    } as never);
    page.activeSessionId.set("s2");
    fixture.componentRef.setInput("sessionId", "s2");
    await settle(fixture, () => expect(fake.watch).toHaveBeenCalledTimes(2));
    await (fixture.componentInstance as unknown as { attach(): Promise<void> }).attach();
    expect(fake.attach.mock.lastCall?.[1]).toEqual({ id: "t1" });
  });

  it("shows a restored ended terminal's transcript without attaching and starts a new shell only on request", async () => {
    sized = true;
    const fake = fakeTransport();
    const fixture = TestBed.createComponent(TerminalComponent);
    for (const [name, value] of Object.entries({
      transport: fake as unknown as TerminalPtyTransport,
      sessionId: "s1",
      workspaceId: "w1",
      instanceKey: "t1",
      restoredEnded: true,
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await settle(fixture, () => expect(StubTerminal.instances[0]?.writes.at(-1)).toBe("\u001bcold "));
    expect(fake.attach).not.toHaveBeenCalled();
    expect(fake.transcript).toHaveBeenCalledWith(expect.any(String), "t1");
    expect(fixture.nativeElement.querySelector('[data-testid="terminal-status"]')?.textContent).toContain("exited");

    const retry = fixture.nativeElement.querySelector('[data-testid="terminal-retry"]') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.click();
    await settle(fixture, () => expect(fake.attach).toHaveBeenCalledOnce());
  });

  it("draws what arrived before the emulator existed", async () => {
    const fake = fakeTransport();
    const fixture = mount(fake);
    await settle(fixture, () => expect(fake.attach).toHaveBeenCalledOnce());
    fake.events?.({ type: "replay", id: "t1", data: "old " });
    fake.events?.({ type: "data", id: "t1", data: "end" });
    fake.events?.({ type: "exit", id: "t1", exitCode: 0, signal: null });
    sized = true;
    (fixture.componentInstance as unknown as { measure(): void }).measure();
    await settle(fixture, () => expect(StubTerminal.instances[0]?.writes).toEqual(["\u001bcold end"]));
    expect(fake.attach).toHaveBeenCalledOnce();
  });

  it("parks on destroy and says how to repair a missing native module", async () => {
    const fake = fakeTransport();
    fake.attach.mockRejectedValue(new HarnessTerminalHttpError("unavailable", 503));
    const fixture = mount(fake);
    await settle(fixture, () =>
      expect(fixture.nativeElement.querySelector('[data-testid="terminal-command"]')?.textContent).toContain(
        "npm rebuild node-pty"
      )
    );
    fixture.destroy();
    expect(fake.livePark).toHaveBeenCalledOnce();
  });

  async function shown(fake: ReturnType<typeof fakeTransport>, savedState?: unknown, takeFocus = true) {
    sized = true;
    const fixture = TestBed.createComponent(TerminalComponent);
    for (const [name, value] of Object.entries({
      transport: fake as unknown as TerminalPtyTransport,
      sessionId: "s1",
      workspaceId: "w1",
      instanceKey: "t1",
      savedState,
      takeFocus,
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await settle(fixture, () => expect(StubTerminal.instances[0]?.keyHandler).toBeTruthy());
    return { fixture, terminal: StubTerminal.instances[0] };
  }

  it("Shift+Escape moves the focus to the tab of the panel", async () => {
    const { fixture, terminal } = await shown(fakeTransport());
    const tab = document.body.appendChild(document.createElement("button"));
    tab.id = "tab-of-terminal";
    const panel = document.body.appendChild(document.createElement("div"));
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.appendChild(fixture.nativeElement);
    const event = new KeyboardEvent("keydown", { key: "Escape", shiftKey: true, cancelable: true });
    expect(terminal.keyHandler?.(event)).toBe(false);
    expect(document.activeElement).toBe(tab);
    tab.remove();
    panel.remove();
  });

  it("a program's link opens only with Ctrl or Cmd and shows its address", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { fixture, terminal } = await shown(fakeTransport());
    const handler = terminal.options["linkHandler"] as {
      activate(event: object, text: string): void;
      hover(event: object, text: string): void;
      leave(): void;
    };
    handler.activate({ ctrlKey: false, metaKey: false }, "https://a.test/");
    handler.activate({ ctrlKey: true, metaKey: false }, "file:///etc/passwd");
    expect(open).not.toHaveBeenCalled();
    handler.activate({ ctrlKey: true, metaKey: false }, "https://a.test/");
    expect(open).toHaveBeenCalledOnce();
    handler.hover({}, "https://real.test/");
    await settle(fixture, () =>
      expect(fixture.nativeElement.querySelector('[title="https://real.test/"]')).not.toBeNull()
    );
    open.mockRestore();
  });

  it("takes the focus only when the user opened the tab", async () => {
    const focus = vi.spyOn(StubTerminal.prototype, "focus");
    const restored = await shown(fakeTransport(), { id: "t1" });
    await settle(restored.fixture, () => expect(restored.fixture.nativeElement.textContent).toContain("connected"));
    expect(focus).not.toHaveBeenCalled();
    restored.fixture.destroy();
    resetTerminalConnections();
    StubTerminal.instances = [];
    // The host says nobody asked for it, for example after a reload.
    const quiet = await shown(fakeTransport(), undefined, false);
    await settle(quiet.fixture, () => expect(quiet.fixture.nativeElement.textContent).toContain("connected"));
    expect(focus).not.toHaveBeenCalled();
    quiet.fixture.destroy();
    resetTerminalConnections();
    StubTerminal.instances = [];
    const opened = await shown(fakeTransport());
    await settle(opened.fixture, () => expect(focus).toHaveBeenCalledOnce());
    focus.mockRestore();
  });

  it("offers nothing for an agent terminal that is gone, and no limit for a closed start", async () => {
    const status = (fixture: ComponentFixture<unknown>) =>
      fixture.nativeElement.querySelector('[data-testid="terminal-status"]')?.textContent;
    const gone = fakeTransport();
    gone.attach.mockRejectedValue(new HarnessTerminalHttpError("terminal not found", 404));
    const fixture = TestBed.createComponent(TerminalComponent);
    fixture.componentRef.setInput("transport", gone as unknown as TerminalPtyTransport);
    fixture.componentRef.setInput("sessionId", "s1");
    fixture.componentRef.setInput("workspaceId", "w1");
    fixture.componentRef.setInput("instanceKey", "agent-1");
    fixture.detectChanges();
    await settle(fixture, () => expect(status(fixture)).toContain("terminal.gone"));
    expect(fixture.nativeElement.querySelector('[data-testid="terminal-retry"]')).toBeNull();
    fixture.destroy();
    resetTerminalConnections();

    const closed = fakeTransport();
    closed.attach.mockRejectedValue(new HarnessTerminalHttpError('"t1" was closed while it started', 409));
    const second = mount(closed);
    await settle(second, () => expect(status(second)).toContain("terminal.failed"));
  });

  it("C49 shows the reason of a Node without a WebSocket, with no repair command", async () => {
    const reason = "Node v22.17.0 cannot filter WebSocket upgrades; the terminal and the live image need Node ^22.21.0 || >=24.9.0";
    const fake = fakeTransport();
    fake.status.mockResolvedValue({ available: false, cause: reason, shell: "/bin/bash", shellName: "bash" });
    fake.attach.mockRejectedValue(new HarnessTerminalHttpError("unavailable", 503));
    const fixture = mount(fake);
    await settle(fixture, () =>
      expect(fixture.nativeElement.querySelector('[data-testid="terminal-alert"]')?.textContent).toContain(reason)
    );
    expect(fixture.nativeElement.querySelector('[data-testid="terminal-command"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="terminal-copy"]')).toBeNull();
  });

  it("C50 the terminal component follows the item through the injected updates entry", async () => {
    const fixture = TestBed.createComponent(TerminalComponent);
    for (const [name, value] of Object.entries({
      sessionId: "s1",
      workspaceId: "w1",
      instanceKey: "t1",
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(observeUpdates).toHaveBeenCalledWith(
        "Terminal",
        expect.any(String),
        expect.any(Function),
        expect.objectContaining({ lost: expect.any(Function) })
      )
    );
    fixture.destroy();
  });

  it("writes the typed text once when ready and refuses a line break or control character", async () => {
    const fake = fakeTransport();
    const fixture = TestBed.createComponent(TerminalComponent);
    for (const [name, value] of Object.entries({
      transport: fake as unknown as TerminalPtyTransport,
      sessionId: "s1",
      workspaceId: "w1",
      instanceKey: "t1",
      typed: "sudo apt-get install -y tailscale",
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await settle(fixture, () =>
      expect(fake.liveInput).toHaveBeenCalledWith(expect.any(String), "t1", "sudo apt-get install -y tailscale")
    );
    const calls = fake.liveInput.mock.calls.length;
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.liveInput).toHaveBeenCalledTimes(calls);
  });

  it("M3 types the text once for each request, also when the tab of the same terminal is mounted again", async () => {
    resetTerminalConnections();
    const fake = fakeTransport();
    const mount = () => {
      const fixture = TestBed.createComponent(TerminalComponent);
      for (const [name, value] of Object.entries({
        transport: fake as unknown as TerminalPtyTransport,
        sessionId: "s1",
        workspaceId: "w1",
        instanceKey: "typed-once",
        typed: "sudo apt-get install -y tailscale",
      })) {
        fixture.componentRef.setInput(name, value);
      }
      fixture.detectChanges();
      return fixture;
    };
    const first = mount();
    await settle(first, () =>
      expect(fake.liveInput).toHaveBeenCalledWith(expect.any(String), "typed-once", "sudo apt-get install -y tailscale")
    );
    expect(fake.liveInput).toHaveBeenCalledTimes(1);
    first.destroy();

    const second = mount();
    await settle(second, () => expect(fake.attach).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fake.liveInput).toHaveBeenCalledTimes(1);
    second.destroy();
  });

  it("refuses a typed text with a line break, carriage return or control character", async () => {
    for (const bad of ["one\ntwo", "one\r", "one\u0007two", "one\u001b[D"]) {
      resetTerminalConnections();
      const fake = fakeTransport();
      const fixture = TestBed.createComponent(TerminalComponent);
      for (const [name, value] of Object.entries({
        transport: fake as unknown as TerminalPtyTransport,
        sessionId: "s1",
        workspaceId: "w1",
        instanceKey: "t1",
        typed: bad,
      })) {
        fixture.componentRef.setInput(name, value);
      }
      fixture.detectChanges();
      await settle(fixture, () => expect(fake.attach).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fake.liveInput, JSON.stringify(bad)).not.toHaveBeenCalled();
      fixture.destroy();
    }
  });
});
