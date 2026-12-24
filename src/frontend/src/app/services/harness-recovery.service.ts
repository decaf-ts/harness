import { Injectable, computed, inject, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import {
  recoveryHasWork,
  recoveryUndecidedItems,
  type SessionAutoResumeDecision,
  type SessionAutoResumeItem,
  type SessionAutoResumeView,
} from "@harness/ui";
import { HARNESS_RECOVERY_PLUGIN_ID } from "./harness-recovery.contract";
import { asError } from "../utils/errors";
import {
  HarnessApiClient,
  type HarnessEventStream,
} from "./harness-api.client";

/**
 * @description Shared client state for the session auto-resume recovery card
 * @summary Owns the plugin gate, the recovery view, the in-flight decision
 * flag, the last error, and the live view stream, so the sidebar **Recoverable**
 * group (app shell) and the inline recovery card (chat page) share one fetch and
 * one stream.
 *
 * **Plugin gate.** `ensureStarted()` probes the `session-auto-resume` plugin
 * exactly once with `isPluginEnabled` (idempotent; repeat calls share one start
 * promise). When disabled it issues no other request, keeps `view` null, leaves
 * `enabled` false, and exposes no items — so no card, group, or placeholder can
 * render. `refresh()` and every decision are no-ops while disabled or disposed.
 *
 * **Shared decisions.** `resume`/`dismiss`/`resumeAll`/`dismissAll`/
 * `acknowledge` are the only mutations. Each sets `busy`, clears `error`, POSTs
 * one `SessionAutoResumeDecision` through `autoResumeDecide`, stores the
 * returned view, and resolves `true` on acceptance or `false` on failure (with
 * `error` set). They are called only from a user action; the service never
 * continues a session on its own.
 *
 * **Live stream lifecycle.** After the first successful fetch it opens the
 * plugin's SSE stream (`startRecoveryStream`) and replaces `view` with every
 * whole frame it receives. A stream error is debug-logged and leaves the last
 * good view intact; `dispose()` aborts the stream, clears it, and ignores later
 * frames. Fetch/refresh failures are debug-logged and never clear the view.
 * @class HarnessRecoveryService
 * @example
 * ```typescript
 * readonly recovery = inject(HarnessRecoveryService);
 *
 * ngOnInit(): void {
 *   void this.recovery.ensureStarted();
 * }
 * ```
 * @mermaid
 * ```mermaid
 * %%{init: {'theme':'base','themeVariables':{'primaryColor':'#e8f0fe','primaryTextColor':'#1a1a1a','primaryBorderColor':'#7aa7d9','actorBkg':'#e8f0fe','actorBorder':'#7aa7d9','signalColor':'#333333','signalTextColor':'#333333','activationBkgColor':'#e8f0fe','activationBorderColor':'#7aa7d9','noteBkgColor':'#fff7d6','noteBorderColor':'#d4a72c'}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Host as Host (shell / chat)
 *   participant Svc as HarnessRecoveryService
 *   participant Api as HarnessApiClient
 *   participant Plugin as session-auto-resume
 *   Host->>Svc: ensureStarted()
 *   activate Svc
 *   Svc->>Api: isPluginEnabled(id)
 *   activate Api
 *   Api-->>Svc: enabled
 *   deactivate Api
 *   alt enabled
 *     Svc->>Api: autoResumeView()
 *     activate Api
 *     Api->>Plugin: GET /session-auto-resume
 *     activate Plugin
 *     Plugin-->>Api: SessionAutoResumeView
 *     deactivate Plugin
 *     Api-->>Svc: view
 *     deactivate Api
 *     Svc->>Api: startRecoveryStream(handlers)
 *     activate Api
 *     Api->>Plugin: GET /session-auto-resume/stream
 *     activate Plugin
 *     Plugin-->>Api: view frames
 *     Api-->>Svc: onView(view)
 *     deactivate Plugin
 *     deactivate Api
 *   else disabled
 *     Svc-->>Host: no view, no stream
 *   end
 *   deactivate Svc
 *   Host->>Svc: resume(sessionId)
 *   activate Svc
 *   Svc->>Api: autoResumeDecide({ resume })
 *   activate Api
 *   Api->>Plugin: POST /session-auto-resume/decide
 *   activate Plugin
 *   Plugin-->>Api: next view
 *   deactivate Plugin
 *   Api-->>Svc: view
 *   deactivate Api
 *   Svc-->>Host: true / false
 *   deactivate Svc
 * ```
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class HarnessRecoveryService {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessRecoveryService");
  private startPromise?: Promise<void>;
  private stream?: HarnessEventStream;
  private disposed = false;

  /** Whether the `session-auto-resume` plugin is installed, enabled, and healthy. */
  readonly enabled = signal(false);
  /** The current recovery view, or `null` while loading, disabled, or empty. */
  readonly view = signal<SessionAutoResumeView | null>(null);
  /** Whether a decision request is in flight. */
  readonly busy = signal(false);
  /** The last decision error text, or `null`. */
  readonly error = signal<string | null>(null);

  /** Undecided (`awaiting-decision`) sessions for the sidebar group and actions. */
  readonly undecided = computed<readonly SessionAutoResumeItem[]>(() =>
    recoveryUndecidedItems(this.view()),
  );

  /** Whether the card has anything to render at all. */
  readonly hasWork = computed(() => recoveryHasWork(this.view()));

  /**
   * Probe the plugin once, load the view, and follow the live stream.
   * @summary Idempotent: repeated calls share one start promise. Callers invoke
   * it from `ngOnInit`; it is a no-op after the first start.
   * @return {Promise<void>} resolves once the initial probe/fetch settles.
   * @method
   */
  ensureStarted(): Promise<void> {
    if (!this.startPromise) this.startPromise = this.start();
    return this.startPromise;
  }

  /**
   * Re-read the recovery view while the plugin stays enabled.
   * @summary Called after navigation and after a decision; the live stream
   * normally keeps the view current, so a failure here is logged at debug level
   * and never clears the last good view.
   * @return {Promise<void>} resolves when the refresh attempt settles.
   * @method
   */
  async refresh(): Promise<void> {
    if (!this.enabled() || this.disposed) return;
    try {
      const view = await this.api.autoResumeView();
      if (!this.disposed) this.view.set(view);
    } catch (error: unknown) {
      this.log.debug(
        `Recovery view unavailable: ${asError(error).message}`,
      );
    }
  }

  /**
   * Resume one interrupted session (a user decision).
   * @param {string} sessionId - the undecided session id.
   * @return {Promise<boolean>} true when the server accepted the decision.
   * @method
   */
  resume(sessionId: string): Promise<boolean> {
    return this.decide({ resume: [sessionId] });
  }

  /**
   * Dismiss/forget one session (a user decision; the `off` outcome for it).
   * @param {string} sessionId - the session id to forget or clear from the report.
   * @return {Promise<boolean>} true when the server accepted the decision.
   * @method
   */
  dismiss(sessionId: string): Promise<boolean> {
    return this.decide({ dismiss: [sessionId] });
  }

  /**
   * Resume every undecided session.
   * @return {Promise<boolean>} true when the server accepted the decision.
   * @method
   */
  resumeAll(): Promise<boolean> {
    return this.decideUndecided("resume");
  }

  /**
   * Dismiss every undecided session (the `off` outcome for the current backlog).
   * @return {Promise<boolean>} true when the server accepted the decision.
   * @method
   */
  dismissAll(): Promise<boolean> {
    return this.decideUndecided("dismiss");
  }

  /**
   * Acknowledge and delete an earlier run's report.
   * @param {string} runId - the earlier run id from `earlierRuns`.
   * @return {Promise<boolean>} true when the server accepted the decision.
   * @method
   */
  acknowledge(runId: string): Promise<boolean> {
    return this.decide({ acknowledge: [runId] });
  }

  /**
   * Abort the live stream and stop accepting updates.
   * @summary Called from the app shell's destroy path; the root service usually
   * lives as long as the app, so this is a defensive cleanup.
   * @return {void}
   * @method
   */
  dispose(): void {
    this.disposed = true;
    this.stream?.controller.abort();
    this.stream = undefined;
  }

  private decideUndecided(kind: "resume" | "dismiss"): Promise<boolean> {
    const ids = this.undecided().map((item) => item.sessionId);
    if (!ids.length) return Promise.resolve(false);
    return this.decide(
      kind === "resume" ? { resume: ids } : { dismiss: ids },
    );
  }

  private async decide(decision: SessionAutoResumeDecision): Promise<boolean> {
    if (!this.enabled() || this.disposed) return false;
    this.busy.set(true);
    this.error.set(null);
    try {
      const view = await this.api.autoResumeDecide(decision);
      if (!this.disposed) this.view.set(view);
      return true;
    } catch (error: unknown) {
      const mapped = asError(error);
      if (!this.disposed) this.error.set(mapped.message);
      this.log.error("Session recovery decision failed", mapped);
      return false;
    } finally {
      if (!this.disposed) this.busy.set(false);
    }
  }

  private async start(): Promise<void> {
    const enabled = await this.api.isPluginEnabled(
      HARNESS_RECOVERY_PLUGIN_ID,
    );
    if (this.disposed) return;
    this.enabled.set(enabled);
    if (!enabled) {
      this.view.set(null);
      return;
    }
    await this.refresh();
    this.openStream();
  }

  private openStream(): void {
    if (!this.enabled() || this.disposed || this.stream) return;
    try {
            // PERSISTENT-CONNECTION: one, for the recovery card, until the card closes or the service stops.
      const stream = this.api.startRecoveryStream({
        onView: (view) => {
          if (!this.disposed && this.enabled()) this.view.set(view);
        },
        onError: (error) => {
          this.log.debug(
            `Recovery stream unavailable: ${asError(error).message}`,
          );
        },
      });
      this.stream = stream;
      void stream.ready.catch((error: unknown) => {
        this.log.debug(
          `Recovery stream did not connect: ${asError(error).message}`,
        );
      });
    } catch (error: unknown) {
      this.log.debug(
        `Recovery stream could not start: ${asError(error).message}`,
      );
    }
  }
}
