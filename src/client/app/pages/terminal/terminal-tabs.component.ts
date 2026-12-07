import {
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { Logging } from "@decaf-ts/logging";
import { HarnessTerminalPtyClient } from "./terminal-pty.client";
import { TerminalTabsController } from "./terminal-tabs.controller";
import type { TerminalTab, TerminalTabsState } from "./terminal-tabs";
import { asError } from "../../utils/errors";

/**
 * @description Tabbed live terminal surface for the harness `/terminal` page
 * @summary Hosts one persistent PTY session per tab. The user can open a new
 * tab, switch between tabs, close a tab, reconnect a disconnected tab (which
 * restores its full screen), and type input that is streamed to the session
 * while output refreshes from the PTY scrollback. Closing a tab stops its
 * poller and closes the server session, so no timers, listeners, or pending
 * reads outlive the tab.
 * @class HarnessTerminalTabsComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-terminal-tabs",
  templateUrl: "./terminal-tabs.component.html",
  styleUrls: ["./terminal-tabs.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class HarnessTerminalTabsComponent implements OnInit, OnChanges, OnDestroy {
  private readonly client = inject(HarnessTerminalPtyClient);
  private readonly log = Logging.for("HarnessTerminalTabs");

  /** Harness owner scoping the PTY sessions (the durable session id). */
  readonly owner = input<string>("default");

  /** Tab-strip state mirrored from the controller. */
  readonly state = signal<TerminalTabsState>({ tabs: [], activeId: null });

  /** Current typed input buffer. */
  readonly draft = signal("");

  /** Whether a create/reconnect request is in flight. */
  readonly busy = signal(false);

  /** Whether the session list could not be restored. */
  readonly restoreFailed = signal(false);

  private readonly inputField = viewChild<ElementRef<HTMLInputElement>>("terminalInput");
  private controller?: TerminalTabsController;
  private unsubscribe?: () => void;

  /** The active tab, when one exists. */
  readonly activeTab = computed<TerminalTab | undefined>(() => {
    const snapshot = this.state();
    return snapshot.tabs.find((tab) => tab.id === snapshot.activeId);
  });

  /** Rendered screen text for the active tab. */
  readonly activeScreen = computed(() => {
    const tab = this.activeTab();
    if (!tab) return "";
    return tab.lines.length ? tab.lines.join("\n") : tab.screen;
  });

  /** Whether the active tab accepts input. */
  readonly canType = computed(() => {
    const tab = this.activeTab();
    return !!tab && tab.status === "connected" && tab.writable;
  });

  /** Reconnect is offered for a disconnected tab that still has a session. */
  readonly canReconnect = computed(() => {
    const tab = this.activeTab();
    return !!tab && tab.status === "disconnected" && !!tab.sessionId;
  });

  ngOnInit(): void {
    this.teardown();
    const controller = new TerminalTabsController({
      owner: this.owner() || "default",
      transport: this.client,
    });
    this.controller = controller;
    this.restoreFailed.set(false);
    this.unsubscribe = controller.subscribe((next) => this.state.set(next));
    this.state.set(controller.getState());
    void controller.restore().catch((error: unknown) => {
      // The PTY surface may be disabled (or absent in fixture hosts); an empty
      // strip with a working "New terminal" affordance is the correct empty
      // state, so this is debug-only and never a hard page error.
      this.log.debug("Terminal PTY sessions could not be restored", {
        error: asError(error).message,
      });
      this.restoreFailed.set(true);
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Re-key the whole strip when the owning session changes so tabs never leak
    // across durable sessions.
    if (changes["owner"] && !changes["owner"].firstChange) {
      this.ngOnInit();
    }
  }

  ngOnDestroy(): void {
    this.teardown();
  }

  private teardown(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.controller?.dispose();
    this.controller = undefined;
    this.state.set({ tabs: [], activeId: null });
  }

  /** Open a new terminal tab and focus its input once live. */
  async create(): Promise<void> {
    if (!this.controller || this.busy()) return;
    this.busy.set(true);
    try {
      await this.controller.create();
      this.focusInput();
    } finally {
      this.busy.set(false);
    }
  }

  /** Make a tab active (restoring its screen when it was idle). */
  async select(id: string): Promise<void> {
    if (!this.controller) return;
    await this.controller.switch(id);
    this.focusInput();
  }

  /** Close a tab and its server session; clears the tab's poller. */
  async close(id: string, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (!this.controller) return;
    await this.controller.close(id);
  }

  /** Reconnect the active tab and restore its screen. */
  async reconnect(): Promise<void> {
    const tab = this.activeTab();
    if (!this.controller || !tab) return;
    this.busy.set(true);
    try {
      await this.controller.reconnect(tab.id);
      this.focusInput();
    } finally {
      this.busy.set(false);
    }
  }

  /** Update the input buffer. */
  onDraftInput(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
  }

  /** Submit the buffered input to the active tab. */
  async submit(event?: Event): Promise<void> {
    event?.preventDefault();
    const tab = this.activeTab();
    const text = this.draft();
    if (!this.controller || !tab || !this.canType() || text.length === 0) return;
    this.draft.set("");
    await this.controller.sendInput(tab.id, text, true);
  }

  /** Move the active tab with the arrow keys on the tab strip. */
  onTablistKey(event: KeyboardEvent): void {
    const snapshot = this.state();
    if (snapshot.tabs.length < 2) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = snapshot.tabs.findIndex((tab) => tab.id === snapshot.activeId);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = (index + delta + snapshot.tabs.length) % snapshot.tabs.length;
    void this.select(snapshot.tabs[next].id);
  }

  /** Human label for a tab status, translated with an English fallback. */
  statusKey(tab: TerminalTab): string {
    return `harness.terminal.tab.status.${tab.status}`;
  }

  private focusInput(): void {
    queueMicrotask(() => this.inputField()?.nativeElement.focus());
  }
}
