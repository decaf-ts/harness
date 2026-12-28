/**
 * @module harness-terminal/ui/components/terminal/terminal.component
 * @description One terminal: a tab of the right panel, or the bottom part of the Workspace page.
 * @summary Draws one live terminal through the for-angular `TerminalEmulatorComponent`. The shell
 * runs on the server; the tab attaches while its session is on screen, parks the terminal when the
 * session leaves or the view is unmounted, and draws what the server kept before the live output.
 * A terminal of the agent takes typing but is never started here. A user terminal names its panel tab after its shell.
 * All tabs share one {@link TerminalLiveConnection}. Colours and font follow the settings.
 * Shift+Escape moves the focus from the terminal to the tab of the panel.
 * @class TerminalComponent
 * @memberOf module:harness-terminal/ui/components/terminal/terminal.component
 */
import { CommonModule } from "@angular/common";
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  runInInjectionContext,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
} from "@decaf-ts/for-angular";
import { TerminalEmulatorComponent } from "@decaf-ts/for-angular/terminal";
import type {
  TerminalEmulatorDataEvent,
  TerminalEmulatorResizeEvent,
} from "@decaf-ts/for-angular/terminal";
import { DEFAULT_PALETTE_ID } from "@decaf-ts/harness/shared";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { ThemePaletteService, HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { TERMINAL_PTY_TRANSPORT } from "../../transport/terminal-pty.transport";
import {
  TerminalLiveConnection,
  TerminalViewListener,
  terminalConnectionFor,
} from "../../transport/terminal-live.connection";
import { drawReplay, whenEmulatorReady } from "../../helpers/emulator-access";
import type { EmulatorAccess } from "../../helpers/emulator-access";
import { terminalColors } from "../../helpers/terminal-colors";
import { clampFontSize, terminalFontFamily } from "../../helpers/terminal-font";
import type { TerminalPtyTransport } from "../../../shared/contracts";
import type { TerminalInfo } from "../../../shared/live";
import {
  isAgentTerminal,
  isRestoredTerminal,
  nameTerminalTab,
} from "../../panel/terminal-tabs";
import { terminalTheme } from "./theme";
import type { ITerminalTheme } from "./theme";

/** What the tab has to say besides the terminal itself. */
type TerminalPhase =
  | "starting"
  | "running"
  | "exited"
  | "failed"
  | "limit"
  | "gone"
  | "shell"
  | "unavailable";

/** Scrollback rows of the emulator. */
const SCROLLBACK = 5000;
/** Pause after the last zoom step before the size is saved. */
const ZOOM_SAVE_MS = 500;
/** Characters kept for a tab whose emulator does not exist yet. */
const BACKLOG_LIMIT = 1 << 20;
/** Longest wait pattern shown in the notice. */
const NEEDLE_LENGTH = 80;
/** Terminal ids that already received their typed text; a remounted tab of the same id types nothing. */
const typedFor = new Set<string>();
/** Most remembered terminal ids; past it the oldest ones are forgotten. */
const TYPED_MEMORY_LIMIT = 500;

/** Whether a text has a line break or another control character. */
function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Reads a host service; one whose own dependencies are absent reads as absent. */
function optional<T>(read: () => T): T | null {
  const injector = inject(Injector);
  try {
    return runInInjectionContext(injector, read);
  } catch {
    return null;
  }
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-terminal",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfIconComponent,
    TerminalEmulatorComponent,
  ],
  templateUrl: "./terminal.component.html",
  styleUrl: "./terminal.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalComponent implements AfterViewInit, OnDestroy {
  /** Tailwind class slots of the component. */
  readonly theme: ITerminalTheme = terminalTheme;
  /** Session of the tab; a draft has none until its first message. */
  readonly sessionId = input<string | undefined>(undefined);
  /** Workspace whose folder the shell starts in. */
  readonly workspaceId = input<string | undefined>(undefined);
  /** Harness API base URL passed by the host. */
  readonly apiBaseUrl = input<string>("");
  /** Bearer token passed by the host; no `Authorization` header when absent. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Terminal id of the tab; without it the tab mints one and keeps it in its saved state. */
  readonly instanceKey = input<string | undefined>(undefined);
  /** Whether the tab comes back after a reload for a program that already ended: it shows its transcript only. */
  readonly restoredEnded = input(false);
  /** Whether a terminal just opened takes the focus once its program runs. Read once, when it opens. */
  readonly takeFocus = input(true);
  /** What the tab saved before a reload. */
  readonly savedState = input<unknown>(undefined);
  /** Keeps a state with the tab. */
  readonly saveState = input<((state: unknown) => void) | undefined>(undefined);
  /**
   * Text typed into the session once the terminal is ready, with no line end, only once.
   * A text with a line break or a control character is refused. It comes only from a
   * component of the application, never from an address or from the server.
   */
  readonly typed = input<string | undefined>(undefined);
  /**
   * PTY transport of this terminal. It wins over the app-wide `TERMINAL_PTY_TRANSPORT`; without
   * either, the terminal uses {@link TerminalPtyClient} with `apiBaseUrl` and `apiToken`. It is read
   * once, when the terminal opens: a later change has no effect.
   */
  readonly transport = input<TerminalPtyTransport | undefined>(undefined);

  private readonly appTransport = inject(TERMINAL_PTY_TRANSPORT, { optional: true });
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly media = inject(NgxMediaService);
  private readonly palettes = inject(ThemePaletteService, { optional: true });
  private readonly workspaces = optional(() => inject(HARNESS_WORKSPACE_PAGE, { optional: true }));
  private readonly emulator = viewChild(TerminalEmulatorComponent);
  private readonly screen = viewChild.required<ElementRef<HTMLElement>>("screen");

  protected readonly scrollback = SCROLLBACK;
  /** The emulator is created only once its box has a size. */
  protected readonly sized = signal(false);
  protected readonly phase = signal<TerminalPhase>("starting");
  protected readonly detail = signal("");
  protected readonly command = signal("");
  protected readonly exitCode = signal<number | null>(null);
  protected readonly connection = signal<TerminalLiveConnection | null>(null);
  /** Address of the program link under the pointer. */
  protected readonly address = signal<string | null>(null);
  private readonly access = signal<EmulatorAccess | null>(null);
  private readonly started = signal(false);
  private readonly zoomed = signal<number | null>(null);
  private readonly id = signal("");

  /** Whether xterm could not be loaded. */
  protected readonly emulatorUnavailable = computed(
    () => this.emulator()?.unavailable() ?? false
  );
  /** Stream trouble, which wins over the state of the program. */
  protected readonly link = computed(() => {
    const state = this.connection()?.state();
    return state === "reconnecting" || state === "failed" ? state : null;
  });
  protected readonly statusKey = computed(() => {
    const link = this.link();
    if (link === "failed") {
      return "harness.workspace.rightPanel.terminal.disconnected";
    }
    const phase = link ?? this.phase();
    const key = phase === "running" ? "connected" : phase === "shell" ? "shellNotFound" : phase;
    return `harness.workspace.rightPanel.terminal.${key}`;
  });
  protected readonly errorText = computed(() => {
    if (this.link() !== "failed") return this.detail();
    return this.connection()?.error() ?? "";
  });
  /** The wait of the agent on this terminal, shortened. */
  protected readonly waiting = computed(() => {
    const id = this.id();
    const info = this.connection()?.terminals().find((terminal) => terminal.id === id);
    const needle = info?.waiting?.needle;
    return needle === undefined ? null : needle.slice(0, NEEDLE_LENGTH);
  });
  /** Whether the notice offers New terminal (after an exit) or Retry. */
  protected readonly action = computed<"new" | "retry" | null>(() => {
    if (this.link() === "failed") return "retry";
    if (this.link() || ["starting", "running"].includes(this.phase())) return null;
    if (this.phase() === "gone" || (this.agent() && this.phase() === "exited")) return null;
    return this.phase() === "exited" ? "new" : "retry";
  });
  protected readonly noticeShown = computed(
    () =>
      this.link() !== null ||
      this.waiting() !== null ||
      this.errorText() !== "" ||
      !["starting", "running"].includes(this.phase())
  );
  /** Prefix of the error: a running terminal with an error lost its input. */
  protected readonly alertKey = computed(() =>
    this.phase() === "running"
      ? "harness.workspace.rightPanel.terminal.disconnected"
      : this.statusKey()
  );
  protected readonly writable = computed(
    () => this.phase() === "running" && !this.emulatorUnavailable()
  );
  protected readonly fontSize = computed(() =>
    clampFontSize(this.zoomed() ?? this.connection()?.settings()?.fontSize)
  );
  protected readonly fontFamily = computed(() =>
    terminalFontFamily(
      this.connection()?.settings()?.fontFamily ?? "",
      this.sized() ? this.token("--dcf-harness-font-mono") : ""
    )
  );

  private readonly onScreen = computed(() => {
    const page = this.workspaces;
    if (!page) return true;
    const own = this.sessionId();
    // A tab of a draft has no session: it shows while no conversation is open.
    const session = own
      ? own === (page.activeSessionId() ?? page.draftSessionId?.())
      : !page.activeSessionId();
    return (
      session &&
      (this.workspaceId() ?? undefined) === (page.activeWorkspaceId() ?? undefined)
    );
  });

  /** An agent's terminal takes typing, but is never started or restarted here. */
  private readonly agent = signal(false);

  /** Output received before the emulator exists. */
  private backlog = "";
  private retained = false;
  /** A tab the user just opened takes the focus once its program runs. */
  private wantsFocus = false;
  /** A restored ended tab shows its transcript without attaching until the person asks for a new shell. */
  private readOnlyExited = false;
  /** Whether the next attach was asked for by the person. */
  private restarting = false;
  private muted = false;
  private typedSent = false;
  private destroyed = false;
  private attachSeq = 0;
  private unsubscribe: (() => void) | undefined;
  private stopWaiting: (() => void) | undefined;
  private observer: ResizeObserver | undefined;
  private zoomTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly view: TerminalViewListener = {
    replay: (data) => this.handleReplay(data),
    data: (data) => {
      const terminal = this.access()?.terminal;
      if (terminal) terminal.write(data);
      else this.backlog = (this.backlog + data).slice(-BACKLOG_LIMIT);
    },
    exit: (code) => {
      this.exitCode.set(code);
      this.phase.set("exited");
    },
    reconnected: () => {
      if (this.retained && !this.over()) void this.attach();
    },
    inputFailed: (error) => this.detail.set(error instanceof Error ? error.message : String(error)),
  };

  constructor() {
    // Attach while on screen, park when the session or workspace leaves.
    effect(() => {
      if (!this.started()) return;
      const shown = this.onScreen();
      const sessionId = this.sessionId();
      untracked(() => this.follow(shown, sessionId));
    });
    effect(() => {
      const emulator = this.emulator();
      untracked(() => this.prepare(emulator));
    });
    effect(() => {
      const access = this.access();
      const preset = this.palettes?.preset() ?? DEFAULT_PALETTE_ID;
      const dark = this.media.isDarkModeSignal();
      // After the emulator put the dark class on itself, so the tokens read the right mode.
      if (access) {
        queueMicrotask(() =>
          access.colors(
            terminalColors({ preset, dark, read: (name) => this.token(name) })
          )
        );
      }
    });
  }

  /**
   * @description Takes the tab's terminal id, joins the page's connection and measures the box
   * @returns {void}
   */
  ngAfterViewInit(): void {
    const saved = (this.savedState() as { id?: string } | undefined)?.id;
    // Without a key of its own the tab is the one terminal of its session, so a tab closed and
    // opened again finds the same shell and leaves none behind. A draft has no session to share.
    const owner = this.sessionId();
    const key = this.instanceKey();
    const id =
      key ??
      saved ??
      (owner ? `tab.${owner}` : (globalThis.crypto?.randomUUID?.() ??
        `terminal-${Math.random().toString(36).slice(2)}`));
    const connection = terminalConnectionFor(
      this.transport() ?? this.appTransport,
      this.updates,
      this.apiBaseUrl(),
      this.apiToken()
    );
    // Only a tab the person opened takes the focus: not one brought back, shared or of the agent.
    const known = connection.terminals().find((entry) => entry.id === id);
    this.wantsFocus =
      this.takeFocus() &&
      saved === undefined &&
      !isRestoredTerminal(id) &&
      !this.isForeignTerminal(known) &&
      !isAgentTerminal(id);
    this.readOnlyExited = this.restoredEnded();
    this.agent.set(isAgentTerminal(id));
    this.unsubscribe = connection.subscribe(id, this.view);
    // Signals are written after this change detection pass.
    queueMicrotask(() => {
      if (this.destroyed) return;
      if (saved !== id) this.saveState()?.({ id });
      this.id.set(id);
      this.connection.set(connection);
      this.measure();
      this.started.set(true);
    });
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => this.measure());
      this.observer.observe(this.screen().nativeElement);
    }
  }

  /**
   * @description Leaves the terminal running: the view only stops showing it
   * @summary A closed tab kills its terminal through `closeTerminal`, before the view is destroyed.
   * @returns {void}
   */
  ngOnDestroy(): void {
    this.destroyed = true;
    this.unsubscribe?.();
    this.stopWaiting?.();
    this.observer?.disconnect();
    clearTimeout(this.zoomTimer);
    if (this.retained) this.connection()?.release(this.id());
  }

  /** Sends typed input; the emulator's answers to old questions of a replay are dropped. */
  protected handleData(event: TerminalEmulatorDataEvent): void {
    if (this.muted || !this.writable()) return;
    this.detail.set("");
    this.connection()?.input(this.id(), event.data);
  }

  /** Sends the fitted grid of the emulator to the program. */
  protected handleResize(event: TerminalEmulatorResizeEvent): void {
    if (this.phase() !== "running") return;
    this.connection()?.resize(this.id(), event.cols, event.rows);
  }

  /** Ctrl or Cmd with the wheel changes the font size. */
  protected handleWheel(event: WheelEvent): void {
    if ((!event.ctrlKey && !event.metaKey) || !event.deltaY) return;
    event.preventDefault();
    this.zoom(event.deltaY < 0 ? 1 : -1);
  }

  /** Connects again, or starts a fresh shell after an exit or a failure. */
  protected handleRetry(): void {
    this.connection()?.retry();
    this.readOnlyExited = false;
    this.restarting = true;
    void this.attach();
  }

  /** Ends the agent's wait on this terminal. */
  protected handleSkipWait(): void {
    this.connection()?.skipWait(this.id());
  }

  /** Copies the repair command of missing terminal support. */
  protected handleCopyCommand(): void {
    void navigator.clipboard?.writeText(this.command());
  }

  private follow(shown: boolean, sessionId: string | undefined): void {
    const connection = this.connection();
    if (!connection) return;
    if (!shown) {
      if (this.retained) {
        connection.release(this.id());
        // The answer of an attach still on its way is not for this view any more.
        this.attachSeq++;
        this.wantsFocus = false;
      }
      this.retained = false;
      return;
    }
    if (!this.retained) connection.retain(this.id());
    this.retained = true;
    connection.watch({ workspaceId: this.workspaceId(), sessionId });
    // A visible tab waits for its emulator, so the shell starts with the right size.
    if (!this.over() && (!this.sized() || this.access())) void this.attach();
  }

  private prepare(emulator: TerminalEmulatorComponent | undefined): void {
    if (!emulator || this.stopWaiting) return;
    const hooks = {
      zoom: (step: number) => this.zoom(step),
      leave: () => this.leave(),
      hover: (address: string | null) => this.address.set(address),
    };
    this.stopWaiting = whenEmulatorReady(emulator, hooks, (access) => {
      if (this.destroyed) return;
      this.access.set(access);
      if (this.backlog) this.handleReplay(this.backlog);
      this.backlog = "";
      if (this.retained && !this.over()) void this.attach();
    });
  }

  /** Writes the typed text once, before any line end, unless it carries a line break or control character. */
  private writeTypedOnce(): void {
    if (this.typedSent || this.phase() !== "running") return;
    const text = this.typed();
    if (typeof text !== "string" || text.length === 0) return;
    if (hasControlCharacter(text)) return;
    const id = this.id();
    if (!id || typedFor.has(id)) {
      this.typedSent = true;
      return;
    }
    this.typedSent = true;
    if (typedFor.size >= TYPED_MEMORY_LIMIT) {
      const oldest = typedFor.values().next().value;
      if (oldest !== undefined) typedFor.delete(oldest);
    }
    typedFor.add(id);
    this.connection()?.input(id, text);
  }

  /** Whether the program ended or is gone, so nothing attaches on its own. */
  private over(): boolean {
    return this.phase() === "exited" || this.phase() === "gone";
  }

  /** Moves the focus to the tab of the panel that holds the terminal. */
  private leave(): void {
    const node = this.screen().nativeElement;
    const label = node.closest('[role="tabpanel"]')?.getAttribute("aria-labelledby");
    const tab = label ? node.ownerDocument.getElementById(label) : null;
    if (tab) tab.focus();
    else (node.ownerDocument.activeElement as HTMLElement | null)?.blur();
  }

  private measure(): void {
    const node = this.screen().nativeElement;
    if (node.clientWidth > 0 && node.clientHeight > 0) this.sized.set(true);
  }

  private token(name: string): string {
    const node = this.screen().nativeElement;
    return getComputedStyle(node.firstElementChild ?? node).getPropertyValue(name).trim();
  }

  private handleReplay(data: string): void {
    const terminal = this.access()?.terminal;
    if (!terminal) {
      this.backlog = data.slice(-BACKLOG_LIMIT);
      return;
    }
    this.muted = data.length > 0;
    drawReplay(terminal, data, () => (this.muted = false));
  }

  /** Whether the terminal is a pinned or agent one of another session or workspace. */
  private isForeignTerminal(info: TerminalInfo | undefined): boolean {
    return (
      !!info &&
      ((info.pinned ?? null) !== null || info.kind === "agent") &&
      ((info.sessionId ?? null) !== (this.sessionId() ?? null) ||
        (info.workspaceId ?? null) !== (this.workspaceId() ?? null))
    );
  }

  /** Draws a restored ended terminal's kept output without attaching a shell to it. */
  private async showTranscript(connection: TerminalLiveConnection, seq: number): Promise<void> {
    this.phase.set("exited");
    this.detail.set("");
    try {
      const { info, transcript } = await connection.transcript(this.id());
      if (this.destroyed || seq !== this.attachSeq) return;
      this.agent.set(info.kind === "agent");
      this.exitCode.set(info.exitCode);
      if (transcript) this.handleReplay(transcript);
    } catch (error) {
      if (this.destroyed || seq !== this.attachSeq) return;
      this.detail.set(error instanceof Error ? error.message : String(error ?? ""));
    }
  }

  private async attach(): Promise<void> {
    const connection = this.connection();
    if (!connection) return;
    const seq = ++this.attachSeq;
    const terminal = this.access()?.terminal;
    const force = this.restarting;
    this.restarting = false;
    if (!force && this.readOnlyExited) {
      this.readOnlyExited = false;
      void this.showTranscript(connection, seq);
      return;
    }
    this.phase.set("starting");
    this.detail.set("");
    try {
      // A pinned or agent terminal of elsewhere is joined as it runs: sending this tab's folder
      // would ask the server to restart it.
      const known = connection.terminals().find((entry) => entry.id === this.id());
      const foreign = this.isForeignTerminal(known);
      const info = await connection.attach({
        id: this.id(),
        ...(foreign ? {} : { workspaceId: this.workspaceId(), sessionId: this.sessionId() }),
        ...(terminal ? { cols: terminal.cols, rows: terminal.rows } : {}),
      });
      if (this.destroyed || seq !== this.attachSeq) return;
      this.agent.set(info.kind === "agent");
      this.exitCode.set(info.exitCode);
      this.phase.set(info.state === "exited" ? "exited" : "running");
      if (this.phase() === "running") this.writeTypedOnce();
      const key = this.instanceKey();
      if (key !== undefined && info.kind === "user" && !this.isForeignTerminal(info)) nameTerminalTab(info);
      if (terminal && (terminal.cols !== info.cols || terminal.rows !== info.rows)) {
        connection.resize(this.id(), terminal.cols, terminal.rows);
      }
      if (terminal && this.wantsFocus && this.phase() === "running") {
        this.wantsFocus = false;
        terminal.focus();
      }
    } catch (error) {
      if (this.destroyed || seq !== this.attachSeq) return;
      await this.explain(connection, error);
    }
  }

  private async explain(connection: TerminalLiveConnection, error: unknown): Promise<void> {
    const code = (error as { code?: number } | undefined)?.code;
    this.detail.set(error instanceof Error ? error.message : String(error ?? ""));
    // 409 is also a terminal closed while it started; only the limit says so.
    if (code === 409) {
      return this.phase.set(/terminal limit/i.test(this.detail()) ? "limit" : "failed");
    }
    if (code === 404 && (this.agent() || this.id().startsWith("agent-"))) {
      this.detail.set("");
      return this.phase.set("gone");
    }
    if (code === 422) return this.phase.set("shell");
    if (code !== 503) return this.phase.set("failed");
    const status = await connection.transport.status().catch(() => undefined);
    if (status?.cause) this.detail.set(status.cause);
    this.command.set(status?.command ?? "");
    this.phase.set("unavailable");
  }

  private zoom(step: number): void {
    const size = clampFontSize(this.fontSize() + step);
    this.zoomed.set(size);
    clearTimeout(this.zoomTimer);
    this.zoomTimer = setTimeout(() => {
      const connection = this.connection();
      void connection?.transport
        .saveSettings({ fontSize: size })
        .then((settings) => {
          connection.settings.set(settings);
          this.zoomed.set(null);
        })
        .catch(() => undefined);
    }, ZOOM_SAVE_MS);
  }
}
