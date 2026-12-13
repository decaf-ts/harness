import { Component, OnDestroy, OnInit, inject, signal } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import {
  TerminalSurfaceComponent,
  type TerminalAnswerSubmission,
  type TerminalCancelRequest,
  type TerminalInteractionSnapshot,
} from "@decaf-ts/for-angular/terminal";
import { Logging } from "@decaf-ts/logging";
import { Subscription } from "rxjs";
import {
  HarnessApiClient,
  type HarnessSession,
  type HarnessSseFrame,
} from "../../services/harness-api.client";
import { asError } from "../../utils/errors";
import { HarnessTerminalTabsComponent } from "./terminal-tabs.component";

type TerminalPageStatus = "loading" | "ready" | "error";

/**
 * @description Terminal route of the harness client
 * @summary Lists durable sessions and renders their pending terminal
 * interactions through {@link TerminalSurfaceComponent}. The page keeps the
 * interaction list in sync from two sources: the REST snapshot loaded for the
 * selected session and live `terminal/*` frames on the session SSE stream.
 * Answers, approvals, and cancellations are submitted through
 * {@link HarnessApiClient}; the active interaction is cleared when it settles.
 * @class TerminalPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-terminal-page",
  templateUrl: "./terminal.page.html",
  styleUrls: ["./terminal.page.scss"],
  imports: [DecafTranslatePipe, TerminalSurfaceComponent, HarnessTerminalTabsComponent],
  standalone: true,
})
export class TerminalPage implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessTerminalPage");
  private readonly subscriptions = new Subscription();

  /**
   * @description Durable sessions available to the terminal
   * @type {Signal<Array<HarnessSession>>}
   */
  readonly sessions = signal<HarnessSession[]>([]);

  /**
   * @description Selected session id, or `null` when the route has none
   * @type {Signal<string | null>}
   */
  readonly sessionId = signal<string | null>(null);

  /**
   * @description Pending interactions of the selected session, oldest first
   * @type {Signal<Array<TerminalInteractionSnapshot>>}
   */
  readonly interactions = signal<TerminalInteractionSnapshot[]>([]);

  /**
   * @description Id of the interaction shown in the surface
   * @type {Signal<string | null>}
   */
  readonly activeId = signal<string | null>(null);

  /**
   * @description Loading state of the page
   * @summary One of `"loading"`, `"ready"`, or `"error"`.
   * @type {Signal<TerminalPageStatus>}
   */
  readonly status = signal<TerminalPageStatus>("loading");

  /**
   * @description Id of the interaction currently being answered or cancelled
   * @summary `null` when no request is in flight.
   * @type {Signal<string | null>}
   */
  readonly busy = signal<string | null>(null);

  /**
   * @description Whether the session SSE stream is connected
   * @type {Signal<boolean>}
   */
  readonly streaming = signal(false);

  /**
   * @description Transient confirmation message key
   * @summary Set to an i18n key after a successful answer or cancellation.
   * @type {Signal<string | null>}
   */
  readonly notice = signal<string | null>(null);

  private stream?: { controller: AbortController; ready: Promise<void> };

  /**
   * @description Angular lifecycle hook that binds the page to the route
   * @summary Watches the `sessionId` parameter, resets and reloads the
   * interaction list when it changes, and starts the initial session load.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    this.subscriptions.add(
      this.route.paramMap.subscribe((params) => {
        const id = params.get("sessionId");
        this.sessionId.set(id);
        this.activeId.set(null);
        this.notice.set(null);
        this.stopStream();
        this.interactions.set([]);
        if (id) {
          void this.activate(id);
        } else {
          this.status.set("loading");
        }
      }),
    );
    void this.loadSessions();
  }

  /**
   * @description Angular lifecycle hook that releases the page resources
   * @summary Unsubscribes from the route and stops the session SSE stream.
   * @returns {void}
   * @method
   */
  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.stopStream();
  }

  /**
   * @description Display title of the selected session
   * @returns {string} the session title, falling back to the session id.
   * @method
   */
  selectedTitle(): string {
    const id = this.sessionId();
    if (!id) return "";
    const session = this.sessions().find((entry) => entry.sessionId === id);
    return session?.title || id;
  }

  /**
   * @description Navigate to another session selected in the page picker
   * @param {Event} event - the change event of the session select.
   * @returns {void}
   * @method
   */
  selectSession(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!value || value === this.sessionId()) return;
    void this.router.navigate(["/terminal", value]);
  }

  /**
   * @description Activate one interaction in the surface
   * @param {string} id - the interaction id.
   * @returns {void}
   * @method
   */
  select(id: string): void {
    this.activeId.set(id);
  }

  /**
   * @description Submit an answer or approval decision
   * @summary Calls the API, removes the settled interaction, and shows a
   * confirmation notice. A failure marks the page as errored.
   * @param {TerminalAnswerSubmission} submission - the interaction id and answer.
   * @returns {Promise<void>} resolves when the request settles.
   * @method
   */
  async answer(submission: TerminalAnswerSubmission): Promise<void> {
    this.busy.set(submission.id);
    this.notice.set(null);
    try {
      await this.api.answerTerminalInteraction(
        submission.id,
        submission.answer,
        submission.reason,
      );
      this.remove(submission.id);
      this.notice.set("harness.terminal.answered");
    } catch (error) {
      this.log.error(`Failed to answer terminal interaction "${submission.id}"`, asError(error));
      this.status.set("error");
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * @description Cancel a pending interaction
   * @summary Calls the API, removes the cancelled interaction, and shows a
   * confirmation notice. A failure marks the page as errored.
   * @param {TerminalCancelRequest} request - the interaction id and optional reason.
   * @returns {Promise<void>} resolves when the request settles.
   * @method
   */
  async cancel(request: TerminalCancelRequest): Promise<void> {
    this.busy.set(request.id);
    this.notice.set(null);
    try {
      await this.api.cancelTerminalInteraction(request.id, request.reason);
      this.remove(request.id);
      this.notice.set("harness.terminal.cancelled");
    } catch (error) {
      this.log.error(`Failed to cancel terminal interaction "${request.id}"`, asError(error));
      this.status.set("error");
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * @description Reload the interactions of the selected session
   * @returns {Promise<void>} resolves when the snapshot reload settles.
   * @method
   */
  async refresh(): Promise<void> {
    const id = this.sessionId();
    if (!id) return;
    await this.loadInteractions(id);
  }

  private async loadSessions(): Promise<void> {
    try {
      const sessions = await this.api.listSessions();
      this.sessions.set(sessions);
      if (!this.sessionId() && sessions.length) {
        await this.router.navigate(["/terminal", sessions[0].sessionId], { replaceUrl: true });
      } else if (!this.sessionId()) {
        this.status.set("ready");
      }
    } catch (error) {
      this.log.error("Failed to load harness sessions for the terminal page", asError(error));
      this.status.set("error");
    }
  }

  private async activate(sessionId: string): Promise<void> {
    this.status.set("loading");
    this.startStream(sessionId);
    await this.loadInteractions(sessionId);
  }

  private async loadInteractions(sessionId: string): Promise<void> {
    try {
      const response = await this.api.terminalInteractions(sessionId);
      if (this.sessionId() !== sessionId) return;
      const interactions = Array.isArray(response) ? response : [];
      this.interactions.set(interactions);
      if (!interactions.some((interaction) => interaction.id === this.activeId())) {
        this.activeId.set(interactions[0]?.id ?? null);
      }
      this.status.set("ready");
    } catch (error) {
      this.log.error(
        `Failed to load terminal interactions for session "${sessionId}"`,
        asError(error),
      );
      if (this.sessionId() === sessionId) this.status.set("error");
    }
  }

  private startStream(sessionId: string): void {
    this.stopStream();
    const stream = this.api.startEventStream(sessionId, {
      onFrame: (frame) => this.onFrame(sessionId, frame),
      onError: (error) => {
        this.log.error("Terminal event stream failed", asError(error));
        this.streaming.set(false);
      },
      onClose: () => this.streaming.set(false),
    });
    this.stream = stream;
    stream.ready
      .then(() => {
        if (this.sessionId() === sessionId) this.streaming.set(true);
      })
      .catch((error) => {
        this.log.error("Failed to open the terminal event stream", asError(error));
      });
  }

  private stopStream(): void {
    this.stream?.controller.abort();
    this.stream = undefined;
    this.streaming.set(false);
  }

  private onFrame(sessionId: string, frame: HarnessSseFrame): void {
    if (frame.channel !== "session/event") return;
    const type = typeof frame.data["type"] === "string" ? frame.data["type"] : "";
    if (!type.startsWith("terminal/")) return;
    const payload = frame.data["payload"];
    if (!payload || typeof payload !== "object") return;
    const interaction = (payload as Record<string, unknown>)["interaction"];
    if (!interaction || typeof interaction !== "object") return;
    const snapshot = interaction as TerminalInteractionSnapshot;
    if (snapshot.sessionId !== sessionId) return;
    this.apply(snapshot);
  }

  private apply(snapshot: TerminalInteractionSnapshot): void {
    const next = this.interactions().filter((entry) => entry.id !== snapshot.id);
    if (snapshot.status === "pending") next.push(snapshot);
    next.sort((left, right) => left.createdAt - right.createdAt);
    this.interactions.set(next);

    const active = this.activeId();
    if (snapshot.status !== "pending" && active === snapshot.id) {
      this.activeId.set(next[0]?.id ?? null);
    } else if (!active && next.length) {
      this.activeId.set(next[0].id);
    }
  }

  private remove(id: string): void {
    const next = this.interactions().filter((entry) => entry.id !== id);
    this.interactions.set(next);
    if (this.activeId() === id) {
      this.activeId.set(next[0]?.id ?? null);
    }
  }
}
