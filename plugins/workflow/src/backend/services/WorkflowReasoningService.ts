import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withWorkflowContext } from "../../shared/context";
import type { WorkflowEventBus } from "../../shared/contracts";

/**
 * @description Waterfall channel used to attach a per-turn reasoning effort
 */
export const WORKFLOW_REASONING_EFFORT_EVENT = "agent/pre-step";

interface PreStepPayload {
  sessionId?: string;
  request?: Record<string, any>;
  [key: string]: any;
}

/**
 * @description Per-session reasoning-effort forwarding
 * @summary The workflow delegation tool accepts a `reasoning_effort` token but
 * the harness `runTurn` seam has no per-turn argument for it. This service
 * records the effort for a child session and registers an `agent/pre-step`
 * waterfall that copies it onto the outgoing `LlmRequest.reasoning`. The
 * provider body builder emits `reasoning_effort` for providers that support it,
 * so the token the model asked for reaches the provider request. The entry is
 * cleared when the child turn finishes so the effort cannot leak to another
 * turn or session.
 * @class WorkflowReasoningService
 * @extends Service
 * @category Plugins
 */
@service("harness-workflow-reasoning")
export class WorkflowReasoningService extends Service {
  @service("harness-event-bus")
  protected bus!: WorkflowEventBus;

  private readonly efforts = new Map<string, string>();
  private disposer?: () => void;

  constructor() {
    super();
  }

  /**
   * @description Register or clear the reasoning effort for one session
   * @param {string} sessionId - the child session id.
   * @param {string | undefined} effort - the effort token; undefined clears it.
   * @category Plugins
   */
  set(sessionId: string, effort: string | undefined): void {
    if (!sessionId) return;
    const normalized = normalizeEffort(effort);
    if (normalized === undefined) this.efforts.delete(sessionId);
    else this.efforts.set(sessionId, normalized);
  }

  /**
   * @description Drop any recorded effort for a session
   * @param {string} sessionId - the session id.
   * @category Plugins
   */
  clear(sessionId: string): void {
    if (sessionId) this.efforts.delete(sessionId);
  }

  /**
   * @description Read the recorded effort for a session
   * @param {string} sessionId - the session id.
   * @return {string | undefined} the effort token, when one is recorded.
   * @category Plugins
   */
  reasoningFor(sessionId: string): string | undefined {
    return this.efforts.get(sessionId);
  }

  /**
   * @description Install the pre-step waterfall
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer.
   * @category Plugins
   */
  install(...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withWorkflowContext(args), this.install);
    if (this.disposer) return this.disposer;
    this.disposer = this.bus.register<PreStepPayload>(
      WORKFLOW_REASONING_EFFORT_EVENT,
      "waterfall",
      (payload, next) => this.preStep(payload, next),
      ...args
    );
    log.info("Installed the workflow reasoning-effort pre-step");
    return this.disposer;
  }

  /**
   * @description Apply a recorded effort to one outgoing request
   * @summary Exposed for direct testing; the installed waterfall calls it.
   * @param {PreStepPayload} payload - the step pre payload.
   * @param {function} next - the waterfall continuation.
   * @return {unknown} the continuation result.
   * @category Plugins
   */
  preStep(
    payload: PreStepPayload,
    next: (value?: PreStepPayload) => unknown
  ): unknown {
    const sessionId = payload?.sessionId;
    const effort = sessionId ? this.efforts.get(sessionId) : undefined;
    if (effort === undefined) return next();
    const request = payload.request;
    if (!request || typeof request !== "object") return next();
    return next({
      ...payload,
      request: {
        ...request,
        reasoning: {
          ...(request.reasoning as Record<string, unknown> | undefined),
          effort,
        },
      },
    });
  }
}

function normalizeEffort(effort: string | undefined): string | undefined {
  if (typeof effort !== "string") return undefined;
  const trimmed = effort.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}
