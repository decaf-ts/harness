/**
 * @module app/services/control-ui.bridge
 * @description Browser client that attaches the harness UI to the backend control UI bridge.
 * @summary Observes the `ControlUi` updates item with a client id, dispatches incoming UI operation
 * request pieces to {@link createControlUiHandlers} or the storyboard adapter, and posts each
 * answer back to `/control-ui/result`. The status is refreshed from `/control-ui/status` when the
 * observation starts or is told the item opened again. Control storyboard step actions are
 * executed by posting them to `/control/v1/execute`.
 */
import { Injectable, OnDestroy, inject } from "@angular/core";
import { Router } from "@angular/router";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
} from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES, type HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import { WorkspaceService } from "@decaf-ts/harness-workspaces/ui/shell";
import {
  requestRightPanelEntry,
  rightPanelEntries,
} from "@decaf-ts/harness-side-panel/ui/shell";
import { StoryboardTutorialService } from "@decaf-ts/for-angular/storyboard";
import { createControlUiHandlers, uiError } from "./control-ui.handlers";
import {
  fillBrowserForm,
  listBrowserTargets,
  submitBrowserForm,
  triggerBrowserAction,
} from "./control-ui.runtime";
import {
  ControlStoryboardAdapter,
  type ControlStoryboardStepAction,
} from "./control-storyboard.adapter";

/** Request envelope received from the backend control UI bridge. */
interface UiRequest {
  id: string;
  op: string;
  args: Record<string, unknown>;
  context: Record<string, unknown>;
}

/** Updates source name of the backend control UI bridge; the item is the client id. */
const CONTROL_UI_UPDATES = "ControlUi";

/** Default client id when none is supplied. */
const DEFAULT_CLIENT_ID = "ui";

/** Storyboard adapter methods accepted from the control UI bridge. */
const STORYBOARD_METHODS = new Set([
  "list",
  "get",
  "start",
  "patch",
  "nav",
  "complete",
  "abort",
  "end",
  "state",
]);

/**
 * @description Control UI bridge client of the browser application
 * @summary Injects the router, workspace service, right-panel registry, browser target runtime,
 * optional storyboard player and the page updates entry. The handlers and targets use the live
 * application stores; the client observes the `ControlUi` updates item for its client id, refreshes
 * the bridge status on start and on each item open, and stops observing on stop or destroy.
 * Unknown operations fail with `UNKNOWN_OP` and are reported to the backend.
 * @class ControlUiBridgeClient
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class ControlUiBridgeClient implements OnDestroy {
  private readonly base = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly router = inject(Router);
  private readonly workspace = inject(WorkspaceService);
  private readonly updates: HarnessUpdates = inject(HARNESS_UPDATES);
  private readonly player = inject(StoryboardTutorialService, { optional: true });

  private stopObserving: (() => void) | undefined;
  private started = false;
  private readonly clientId = this.makeClientId();

  private readonly handlers = createControlUiHandlers({
    router: this.router,
    workspace: {
      activeWorkspaceId: () => this.workspace.activeWorkspaceId(),
      sessions: () => this.workspace.sessions().map((session) => ({
        sessionId: session.sessionId,
        workspaceId: session.workspaceId,
      })),
      openSession: (sessionId, title, workspaceId) =>
        this.workspace.openSession(sessionId, title, workspaceId),
    },
    rightPanelEntries: () => rightPanelEntries(),
    requestRightPanelEntry,
    targets: () =>
      listBrowserTargets({
        panelEntries: rightPanelEntries(),
        routerConfig: this.router.config,
        routerUrl: this.router.url,
      }),
    fillForm: fillBrowserForm,
    submitForm: submitBrowserForm,
    triggerAction: triggerBrowserAction,
  });

  private readonly storyboard = new ControlStoryboardAdapter({
    player: this.player ?? undefined,
    executeControl: (action, context) => this.executeControlAction(action, context),
  });

  /** Observe the control UI updates item and start answering backend requests. */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.refreshStatus();
    this.stopObserving = this.updates.observe(CONTROL_UI_UPDATES, this.clientId, (piece) => {
      if (piece === undefined) {
        void this.refreshStatus();
        return;
      }
      void this.handle(piece);
    });
  }

  /** Stop observing the control UI updates item and stop answering requests. */
  stop(): void {
    this.stopObserving?.();
    this.stopObserving = undefined;
    this.started = false;
  }

  /** Stop observing when the application is destroyed. */
  ngOnDestroy(): void {
    this.stop();
  }

  /** Generate the unique client id sent to the backend bridge. */
  private makeClientId(): string {
    const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    const generated = cryptoRef?.randomUUID
      ? `ui-${cryptoRef.randomUUID()}`
      : `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const clientId = generated.trim();
    return clientId || DEFAULT_CLIENT_ID;
  }

  /** Refresh the attached UI status from the backend bridge. */
  private async refreshStatus(): Promise<void> {
    const origin = this.base.replace(/\/+$/, "");
    const token = this.token?.();
    try {
      await fetch(`${origin}/control-ui/status`, {
        method: "GET",
        headers: {
          accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
    } catch {
      // Status is informational; the observation opens again by itself.
    }
  }

  /** Parse one update piece, dispatch its request and post the answer or error. */
  private async handle(raw: unknown): Promise<void> {
    let request: UiRequest | undefined;
    try {
      request =
        typeof raw === "string"
          ? (JSON.parse(raw) as UiRequest)
          : (raw as UiRequest);
      const result = await this.dispatch(request);
      await this.answer(request.id, true, result);
    } catch (error) {
      if (!request?.id) return;
      const code = (error as { code?: string })?.code ?? "INTERNAL";
      const message = error instanceof Error ? error.message : String(error);
      const details = (error as { details?: Record<string, unknown> })?.details;
      await this.answer(request.id, false, undefined, {
        code,
        message,
        ...(details ? { details } : {}),
      });
    }
  }

  /** Route a storyboard or UI operation request to its handler. */
  private async dispatch(request: UiRequest): Promise<unknown> {
    if (request.op.startsWith("storyboard.")) {
      const method = request.op.slice("storyboard.".length);
      if (!STORYBOARD_METHODS.has(method)) {
        throw uiError("UNKNOWN_OP", `unknown storyboard operation ${method}`);
      }
      const payload = (request.args ?? {}) as {
        input?: Record<string, unknown>;
        context?: Record<string, unknown>;
      };
      const fn = (this.storyboard as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[method];
      return fn.call(this.storyboard, payload.input ?? {}, payload.context ?? request.context ?? {});
    }
    const handler = this.handlers[request.op];
    if (!handler) throw uiError("UNKNOWN_OP", `unknown UI operation ${request.op}`);
    return handler(request.args ?? {}, request.context ?? {});
  }

  /** Post one operation answer or error back to the backend bridge. */
  private async answer(
    id: string,
    ok: boolean,
    result?: unknown,
    error?: { code: string; message: string; details?: Record<string, unknown> }
  ): Promise<void> {
    const origin = this.base.replace(/\/+$/, "");
    const token = this.token?.();
    try {
      await fetch(`${origin}/control-ui/result`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          clientId: this.clientId,
          id,
          ok,
          ...(ok ? { result } : { error }),
        }),
      });
    } catch {
      // The backend times the request out; nothing else to do offline.
    }
  }

  /** Execute one control storyboard step action through the control protocol. */
  private async executeControlAction(
    action: ControlStoryboardStepAction,
    context: Record<string, unknown>
  ): Promise<unknown> {
    const origin = this.base.replace(/\/+$/, "");
    const token = this.token?.();
    const response = await fetch(`${origin}/control/v1/execute`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        v: "dcp-1",
        kind: "execute",
        surface: action.surface,
        op: action.op,
        ...(action.target !== undefined ? { target: action.target } : {}),
        ...(action.args !== undefined ? { args: action.args } : {}),
        ...(typeof context['session'] === "string" ? { session: context['session'] } : {}),
      }),
    });
    const body = (await response.json().catch(() => undefined)) as
      | { ok?: boolean; result?: unknown; error?: { code?: string; message?: string; details?: Record<string, unknown> } }
      | undefined;
    if (!response.ok || body?.ok === false) {
      throw uiError(
        body?.error?.code ?? "INTERNAL",
        body?.error?.message ?? "control action failed",
        body?.error?.details
      );
    }
    return body?.result;
  }
}
