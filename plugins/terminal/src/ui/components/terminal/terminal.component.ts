/**
 * @module harness-terminal/ui/components/terminal/terminal.component
 * @description terminal panel panel.
 * @summary Mounts the for-angular `TerminalEmulatorComponent` and drives one persistent PTY
 * session through its transport (the `transport` input, then {@link TERMINAL_PTY_TRANSPORT}, then
 * {@link TerminalPtyClient}): opens a session on mount with the owner resolved from
 * the `sessionId` input, applies reconnect snapshots through `reset` with CRLF lines, forwards
 * emulator input and resize events, polls the session every 700 ms sequentially, surfaces failures
 * in a notice with a `role="alert"` and Reconnect or New terminal (the status line is screen-reader
 * only while healthy), and closes the session once on destroy. A session whose open response arrives
 * after destroy, or after a newer open, is closed as soon as it arrives. Leaving or reloading the page
 * closes the session too, and a page restored from the back/forward cache opens a new one.
 * @class TerminalComponent
 * @memberOf module:harness-terminal/ui/components/terminal/terminal.component
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  Dynamic,
} from "@decaf-ts/for-angular";
import { TerminalEmulatorComponent } from "@decaf-ts/for-angular/terminal";
import type {
  TerminalEmulatorDataEvent,
  TerminalEmulatorResizeEvent,
  TerminalEmulatorSnapshot,
} from "@decaf-ts/for-angular/terminal";
import { TerminalPtyClient } from "../../transport/terminal-pty.client";
import { TERMINAL_PTY_TRANSPORT } from "../../transport/terminal-pty.transport";
import {
  DEFAULT_PTY_OWNER,
  TERMINAL_POLL_INTERVAL_MS,
  applySnapshot,
  createTerminalSessionState,
  markDisconnected,
  resolveOwner,
  shouldResetEmulator,
  snapshotScreen,
} from "../../helpers/terminal-session";
import type {
  TerminalSessionState,
  TerminalSessionStatus,
} from "../../helpers/terminal-session";
import type {
  TerminalPtySnapshotFrame,
  TerminalPtyTransport,
} from "../../../shared/contracts";
import { terminalTheme } from "./theme";
import type { ITerminalTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-terminal",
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
export class TerminalComponent implements OnInit, OnDestroy {
  /** Tailwind class slots of the component. */
  readonly theme: ITerminalTheme = terminalTheme;
  /** Host session id passed by the host; resolves the PTY owner. */
  readonly sessionId = input<string | undefined>(undefined);
  /** Harness API base URL passed by the host. */
  readonly apiBaseUrl = input<string>("");
  /** Bearer token passed by the host; no `Authorization` header when absent. */
  readonly apiToken = input<string | undefined>(undefined);
  /**
   * PTY transport of this terminal. It wins over the app-wide `TERMINAL_PTY_TRANSPORT`; without
   * either, the terminal uses {@link TerminalPtyClient} with `apiBaseUrl` and `apiToken`. It is read
   * once, when the terminal opens: a later change has no effect.
   */
  readonly transport = input<TerminalPtyTransport | undefined>(undefined);

  private readonly translate = inject(TranslateService);
  private readonly appTransport = inject(TERMINAL_PTY_TRANSPORT, {
    optional: true,
  });
  private readonly emulator = viewChild(TerminalEmulatorComponent);

  /** Current PTY session state rendered by the toolbar and alert. */
  protected readonly state = signal<TerminalSessionState>(
    createTerminalSessionState()
  );
  /** Whether the emulator reported xterm unavailable. */
  protected readonly emulatorUnavailable = computed(
    () => this.emulator()?.unavailable() ?? false
  );
  /** Emulator writable flag: follows the session frame and turns off when xterm is unavailable. */
  protected readonly writable = computed(
    () => this.state().writable && !this.emulatorUnavailable()
  );
  /** Whether the session needs a user action; only then the notice and its buttons show. */
  protected readonly needsRecovery = computed(() =>
    ["disconnected", "exited", "failed"].includes(this.state().status)
  );
  /** Whether the connection was lost and Reconnect is offered. */
  protected readonly isDisconnected = computed(
    () => this.state().status === "disconnected"
  );
  /** Translation key of the current status line. */
  protected readonly statusKey = computed<string>(() =>
    this.keyForStatus(this.state().status)
  );
  /** Translation key of the failure alert prefix. */
  protected readonly alertKey = computed<string>(() =>
    this.state().status === "failed"
      ? "harness.workspace.rightPanel.terminal.failed"
      : "harness.workspace.rightPanel.terminal.disconnected"
  );
  /** Exit code text shown for an exited session; a dash when the code is unknown. */
  protected readonly exitCodeText = computed<string>(() =>
    this.state().exitCode === null ? "-" : String(this.state().exitCode)
  );

  private owner = DEFAULT_PTY_OWNER;
  private client: TerminalPtyTransport | undefined;
  private destroyed = false;
  private pollTimer: ReturnType<typeof setTimeout> | undefined;
  private pollInFlight = false;
  private openSeq = 0;
  private reconnectInFlight = false;
  private readonly closedSessionIds = new Set<string>();

  /**
   * @description Opens one PTY session for the resolved owner.
   * @returns {void}
   */
  ngOnInit(): void {
    this.owner = resolveOwner(this.sessionId());
    this.requireTransport();
    void this.openSession();
  }

  /**
   * @description Clears the poll timer, ignores in-flight responses and closes the open session once;
   * a session still opening is closed when its response arrives.
   * @returns {void}
   */
  ngOnDestroy(): void {
    this.destroyed = true;
    this.openSeq += 1;
    this.clearPollTimer();
    const sessionId = this.state().sessionId;
    if (sessionId) this.closeOnce(sessionId);
  }

  /**
   * @description Closes the session when the page is reloaded, left or closed, because Angular does not
   * destroy the component then. A session still opening has no known id yet and is not closed.
   * @returns {void}
   */
  @HostListener("window:pagehide")
  protected handlePageHide(): void {
    const sessionId = this.state().sessionId;
    if (sessionId) this.closeOnce(sessionId);
  }

  /**
   * @description Opens a new session when the page returns from the back/forward cache, because its old
   * one was closed when the page was left.
   * @param {PageTransitionEvent} event - Page event; `persisted` is `false` on a normal load.
   * @returns {void}
   */
  @HostListener("window:pageshow", ["$event"])
  protected handlePageShow(event: PageTransitionEvent): void {
    if (event.persisted) this.handleNewTerminal();
  }

  /**
   * @description Forwards raw emulator input to the running PTY and triggers an immediate reconnect poll.
   * @param {TerminalEmulatorDataEvent} event - Emulator data event; `data` is sent unchanged.
   * @returns {void}
   */
  protected handleData(event: TerminalEmulatorDataEvent): void {
    if (this.destroyed) return;
    const state = this.state();
    if (
      !state.sessionId ||
      state.status !== "connected" ||
      this.emulatorUnavailable()
    )
      return;
    const sessionId = state.sessionId;
    const seq = this.openSeq;
    void this.requireTransport()
      .input(this.owner, sessionId, event.data, false)
      .catch((error: unknown) => {
        if (this.destroyed || seq !== this.openSeq) return;
        this.clearPollTimer();
        this.state.set(markDisconnected(this.state(), this.errorText(error)));
      });
    if (!this.pollInFlight) {
      this.clearPollTimer();
      void this.pollSnapshot();
    }
  }

  /**
   * @description Forwards a fitted emulator grid size to a running PTY session.
   * @param {TerminalEmulatorResizeEvent} event - Grid size emitted by the emulator.
   * @returns {void}
   */
  protected handleResize(event: TerminalEmulatorResizeEvent): void {
    if (this.destroyed) return;
    const state = this.state();
    if (!state.sessionId || state.status !== "connected") return;
    const sessionId = state.sessionId;
    const seq = this.openSeq;
    void this.requireTransport()
      .resize(this.owner, sessionId, event.cols, event.rows)
      .catch((error: unknown) => {
        if (this.destroyed || seq !== this.openSeq) return;
        this.clearPollTimer();
        this.state.set(markDisconnected(this.state(), this.errorText(error)));
      });
  }

  /**
   * @description Reconnects a disconnected terminal by reading its current snapshot and restarting polling.
   * @returns {void}
   */
  protected handleReconnect(): void {
    if (this.destroyed || this.reconnectInFlight) return;
    const state = this.state();
    const sessionId = state.sessionId;
    if (state.status !== "disconnected" || !sessionId) return;
    const seq = this.openSeq;
    this.reconnectInFlight = true;
    void (async () => {
      try {
        const frame = await this.requireTransport().reconnect(
          this.owner,
          sessionId
        );
        if (this.destroyed || seq !== this.openSeq) return;
        this.applyPolledFrame(frame);
      } catch (error: unknown) {
        if (this.destroyed || seq !== this.openSeq) return;
        this.state.set(markDisconnected(this.state(), this.errorText(error)));
      } finally {
        this.reconnectInFlight = false;
      }
    })();
  }

  /**
   * @description Closes the current session (best effort), clears the emulator and opens a fresh session for the same owner.
   * @returns {void}
   */
  protected handleNewTerminal(): void {
    if (this.destroyed || this.state().status === "loading") return;
    const previousId = this.state().sessionId;
    this.openSeq += 1;
    this.clearPollTimer();
    this.state.set(createTerminalSessionState());
    this.emulator()?.reset();
    if (previousId) this.closeOnce(previousId);
    void this.openSession();
  }

  private keyForStatus(status: TerminalSessionStatus): string {
    return `harness.workspace.rightPanel.terminal.${status === "loading" ? "starting" : status}`;
  }

  private errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private requireTransport(): TerminalPtyTransport {
    if (!this.client) {
      const base = (this.apiBaseUrl() ?? "").trim();
      this.client =
        this.transport() ??
        this.appTransport ??
        new TerminalPtyClient(base, { token: this.apiToken() });
    }
    return this.client as TerminalPtyTransport;
  }

  private async openSession(): Promise<void> {
    const seq = ++this.openSeq;
    this.clearPollTimer();
    this.state.set(createTerminalSessionState());
    try {
      const frame = await this.requireTransport().open(this.owner, {});
      if (this.destroyed || seq !== this.openSeq) {
        // Nobody else knows this session: without a close its shell stays alive on the server.
        this.closeOnce(frame.info.sessionId);
        return;
      }
      this.applySnapshotFrame(frame);
    } catch (error: unknown) {
      if (this.destroyed || seq !== this.openSeq) return;
      this.clearPollTimer();
      this.state.set({
        ...createTerminalSessionState(),
        status: "failed",
        error: this.errorText(error),
      });
    }
  }

  private applySnapshotFrame(frame: TerminalPtySnapshotFrame): void {
    const next = applySnapshot(this.state(), frame);
    this.state.set(next);
    this.resetEmulator(frame);
    if (next.status === "connected") this.schedulePoll();
    else this.clearPollTimer();
  }

  private applyPolledFrame(frame: TerminalPtySnapshotFrame): void {
    if (!shouldResetEmulator(this.state(), frame)) {
      if (this.state().status === "connected") this.schedulePoll();
      return;
    }
    this.applySnapshotFrame(frame);
  }

  private resetEmulator(frame: TerminalPtySnapshotFrame): void {
    const snapshot = { screen: snapshotScreen(frame.lines) } as TerminalEmulatorSnapshot;
    this.emulator()?.reset(snapshot);
  }

  private schedulePoll(): void {
    this.clearPollTimer();
    if (this.destroyed || this.state().status !== "connected") return;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = undefined;
      void this.pollSnapshot();
    }, TERMINAL_POLL_INTERVAL_MS);
  }

  private clearPollTimer(): void {
    if (this.pollTimer === undefined) return;
    clearTimeout(this.pollTimer);
    this.pollTimer = undefined;
  }

  private async pollSnapshot(): Promise<void> {
    if (this.destroyed || this.pollInFlight) return;
    const state = this.state();
    const sessionId = state.sessionId;
    if (state.status !== "connected" || !sessionId) return;
    const seq = this.openSeq;
    this.pollInFlight = true;
    try {
      const frame = await this.requireTransport().reconnect(
        this.owner,
        sessionId
      );
      if (this.destroyed || seq !== this.openSeq) return;
      this.applyPolledFrame(frame);
    } catch (error: unknown) {
      if (this.destroyed || seq !== this.openSeq) return;
      this.clearPollTimer();
      this.state.set(markDisconnected(this.state(), this.errorText(error)));
    } finally {
      this.pollInFlight = false;
    }
  }

  private closeOnce(sessionId: string): void {
    const client = this.client;
    if (!client || this.closedSessionIds.has(sessionId)) return;
    this.closedSessionIds.add(sessionId);
    void client.close(this.owner, sessionId).catch(() => undefined);
  }
}
