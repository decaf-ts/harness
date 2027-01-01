import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { EventBus } from "../events/EventBus";
import { ComputerOnlyError, HarnessError } from "../../../shared/errors";
import {
  DEVICE_APPROVAL_WAIT_MESSAGE,
  approvalWidensPastDevice,
} from "../interaction/PermissionPresetService";

function deviceApprovalNeedsComputer(toolName: unknown, args: unknown): boolean {
  try {
    const presets = Service.get<any>("harness-permissions");
    if (typeof presets?.countsAsDeviceWidening === "function") {
      return presets.countsAsDeviceWidening(toolName, args) === true;
    }
  } catch {
    // fall through to the default catalog
  }
  return approvalWidensPastDevice(toolName, args);
}
import { withHarnessContext } from "../context";
import { notifySessionLive } from "../session/liveState";
import type {
  ToolApprovalAnswer,
  ToolApprovalRequest,
} from "./pipeline";
import type { ToolDefinition } from "./Tool";

/**
 * @description Event channel emitted when a tool approval request is opened
 * @const APPROVAL_REQUESTED_CHANNEL
 * @category Tools
 */
export const APPROVAL_REQUESTED_CHANNEL = "approval/requested";
/**
 * @description Event channel emitted when a tool approval request is resolved
 * @summary Without a `decision` the request ended with no answer: it expired or was cancelled.
 * @const APPROVAL_RESOLVED_CHANNEL
 * @category Tools
 */
export const APPROVAL_RESOLVED_CHANNEL = "approval/resolved";

/**
 * @description Pending human approval request for a guarded tool call
 * @interface ApprovalRequest
 * @category Tools
 */
export interface ApprovalRequest {
  id: string;
  tool: string;
  args: unknown;
  binding?: Record<string, unknown>;
  sessionId?: string;
  /** Reason to show with the prompt, for example the one a hook returned with `ask`. */
  reason?: string;
  createdAt: number;
}

/**
 * @description Explicit human decision resolving an approval request
 * @interface ApprovalDecision
 * @category Tools
 */
export interface ApprovalDecision {
  id: string;
  approved: boolean;
  actor: string;
  /** How the actor was verified (`device` for an admitted remote device). */
  via?: string;
  reason?: string;
  at: number;
}

/**
 * @description Contract for opening, listing, and resolving tool approvals
 * @interface ApprovalBroker
 * @category Tools
 */
export interface ApprovalBroker {
  request(req: ToolApprovalRequest): Promise<ToolApprovalAnswer>;
  respond(id: string, decision: ApprovalDecision): Promise<ApprovalDecision>;
  consume(id: string): Promise<void>;
  pending(): ApprovalRequest[];
}

/**
 * @description Current state of an approval request for UI and REST consumers
 * @interface ApprovalSnapshot
 * @category Tools
 */
export interface ApprovalSnapshot {
  id: string;
  status: "pending" | "approved" | "rejected" | "consumed";
  request: ApprovalRequest;
  tool: {
    name: string;
    description?: string;
    parameters?: Record<string, any>;
  };
  decision?: ApprovalDecision;
}

interface PendingRecord {
  request: ApprovalRequest;
  tool: ToolDefinition;
  status: "pending" | "approved" | "rejected" | "consumed";
  decision?: ApprovalDecision;
  resolve: (answer: ToolApprovalAnswer) => void;
  reject: (error: unknown) => void;
  timer?: NodeJS.Timeout;
  /** Ends the request when its turn is stopped. */
  signal?: AbortSignal;
  onAbort?: () => void;
}

/**
 * @description Configuration for the approval broker
 * @interface ApprovalBrokerConfig
 * @category Tools
 */
export interface ApprovalBrokerConfig {
  timeoutMs: number;
}

/**
 * @description Minimal host surface the broker configures to install its handler
 * @interface ApprovalHandlerHost
 * @category Tools
 */
export interface ApprovalHandlerHost {
  settings(...args: any[]): { approvalHandler?: unknown };
  configure(config: Record<string, unknown>, ...args: any[]): void;
}

/**
 * @description Decaf service that brokers human approvals for guarded tool calls
 * @summary Opens pending requests, publishes requested/resolved events, awaits
 * an explicit human decision with a timeout, and installs itself as the tool
 * pipeline's approval handler.
 * @class ApprovalBrokerService
 * @category Tools
 */
@service("harness-approval-broker")
export class ApprovalBrokerService extends Service implements ApprovalBroker {
  @service("harness-event-bus")
  protected bus!: EventBus;

  private settings: ApprovalBrokerConfig = { timeoutMs: 300_000 };
  private readonly records = new Map<string, PendingRecord>();

  /**
   * @description Updates broker configuration such as the request timeout
   * @param {Partial<ApprovalBrokerConfig>} config - partial configuration to merge.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @method
   */
  configure(
    config: Partial<ApprovalBrokerConfig>,
    ...args: MaybeContextualArg<any>[]
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.configure);
    this.settings = { ...this.settings, ...config };
    log.debug("Configured approval broker", this.settings);
  }

  /**
   * @description Lists currently pending approval requests in creation order
   * @return {ApprovalRequest[]} shallow copies of pending requests.
   * @method
   */
  pending(): ApprovalRequest[] {
    return [...this.records.values()]
      .filter((record) => record.status === "pending")
      .map((record) => ({ ...record.request }))
      .sort((left, right) => left.createdAt - right.createdAt);
  }

  /**
   * @description Returns one approval snapshot by id
   * @param {string} id - approval request id.
   * @return {ApprovalSnapshot | undefined} the snapshot, when found.
   * @method
   */
  get(id: string): ApprovalSnapshot | undefined {
    const record = this.records.get(id);
    if (!record) return undefined;
    return this.snapshot(record);
  }

  /**
   * @description Lists every known approval snapshot in creation order
   * @return {ApprovalSnapshot[]} pending, approved, and rejected snapshots.
   * @method
   */
  list(): ApprovalSnapshot[] {
    return [...this.records.values()]
      .map((record) => this.snapshot(record))
      .sort((left, right) => left.request.createdAt - right.request.createdAt);
  }

  /**
   * @description Opens a pending approval request and waits for a decision
   * @param {ToolApprovalRequest} req - tool definition, call, and session context.
   * @return {Promise<ToolApprovalAnswer>} resolves with the human decision.
   * @throws {HarnessError} when the request is malformed or times out.
   * @method
   */
  async request(req: ToolApprovalRequest): Promise<ToolApprovalAnswer> {
    if (!req?.tool?.name || !req?.call?.id) {
      throw new HarnessError(
        "An approval request requires a tool definition and call id",
        "ApprovalRequestError",
        400
      );
    }
    if (req.signal?.aborted) {
      throw new HarnessError(
        `Approval request for tool "${req.tool.name}" was cancelled`,
        "ApprovalUnavailableError",
        503
      );
    }
    if (
      req.binding !== undefined &&
      (!req.binding ||
        typeof req.binding !== "object" ||
        Array.isArray(req.binding))
    ) {
      throw new HarnessError(
        "Approval request bindings must be a plain object",
        "ApprovalValidationError",
        400
      );
    }
    const id = randomUUID();
    const request: ApprovalRequest = {
      id,
      tool: req.tool.name,
      args: req.call.args ?? {},
      ...(req.binding ? { binding: { ...req.binding } } : {}),
      ...(req.sessionId ? { sessionId: req.sessionId } : {}),
      ...(typeof req.reason === "string" && req.reason.length > 0
        ? { reason: req.reason }
        : {}),
      createdAt: Date.now(),
    };
    const promise = new Promise<ToolApprovalAnswer>((resolve, reject) => {
      const record: PendingRecord = {
        request,
        tool: req.tool,
        status: "pending",
        resolve,
        reject,
      };
      this.records.set(id, record);
      if (this.settings.timeoutMs > 0) {
        record.timer = setTimeout(() => {
          this.abandon(record, "timed out");
        }, this.settings.timeoutMs);
        record.timer.unref?.();
      }
      if (req.signal) {
        record.signal = req.signal;
        record.onAbort = () => this.abandon(record, "was cancelled");
        req.signal.addEventListener("abort", record.onAbort, { once: true });
      }
    });
    this.publish(APPROVAL_REQUESTED_CHANNEL, {
      id,
      request,
      tool: {
        name: req.tool.name,
        description: req.tool.description,
        parameters: req.tool.parameters,
      },
    });
    notifySessionLive(this.bus, request.sessionId);
    return promise;
  }

  /**
   * @description Approval-handler entry point delegating to {@link request}
   * @param {ToolApprovalRequest} req - guarded tool call awaiting approval.
   * @return {Promise<ToolApprovalAnswer>} resolves with the human decision.
   * @method
   */
  async handle(req: ToolApprovalRequest): Promise<ToolApprovalAnswer> {
    return this.request(req);
  }

  /**
   * @description Resolves a pending approval request with a human decision
   * @param {string} id - approval request id.
   * @param {ApprovalDecision} decision - explicit approval or rejection.
   * @return {Promise<ApprovalDecision>} the normalized stored decision.
   * @throws {HarnessError} when the request is missing, already resolved, or invalid.
   * @method
   */
  async respond(
    id: string,
    decision: ApprovalDecision
  ): Promise<ApprovalDecision> {
    const record = this.records.get(id);
    if (!record) {
      throw new HarnessError(
        `Approval request "${id}" was not found`,
        "ApprovalNotFoundError",
        404
      );
    }
    if (record.status !== "pending") {
      throw new HarnessError(
        `Approval request "${id}" is already ${record.status}`,
        "ApprovalAlreadyResolvedError",
        409
      );
    }
    if (!decision || typeof decision.approved !== "boolean") {
      throw new HarnessError(
        "Approval decisions require an explicit boolean approved flag",
        "ApprovalValidationError",
        400
      );
    }
    if (typeof decision.actor !== "string" || !decision.actor.trim().length) {
      throw new HarnessError(
        "Approval decisions require a verified actor",
        "ApprovalValidationError",
        400
      );
    }
    const actor = decision.actor.trim();
    if (record.request.sessionId) {
      let sessions: any;
      try {
        sessions = Service.get("harness-sessions");
      } catch {
        sessions = undefined;
      }
      if (typeof sessions?.assertDeviceMayWrite === "function") {
        await sessions.assertDeviceMayWrite(record.request.sessionId);
      }
    }
    if (
      decision.approved &&
      typeof decision.via === "string" &&
      decision.via.trim() === "device" &&
      deviceApprovalNeedsComputer(record.request.tool, record.request.args)
    ) {
      throw new ComputerOnlyError(DEVICE_APPROVAL_WAIT_MESSAGE);
    }
    const resolved: ApprovalDecision = {
      id,
      approved: decision.approved,
      actor,
      ...(typeof decision.via === "string" && decision.via.trim().length
        ? { via: decision.via.trim() }
        : {}),
      ...(typeof decision.reason === "string" && decision.reason.trim().length
        ? { reason: decision.reason.trim() }
        : {}),
      at:
        typeof decision.at === "number" && Number.isFinite(decision.at)
          ? decision.at
          : Date.now(),
    };
    this.release(record);
    record.status = resolved.approved ? "approved" : "rejected";
    record.decision = resolved;
    record.resolve({
      approved: resolved.approved,
      ...(resolved.reason ? { reason: resolved.reason } : {}),
      approvalId: id,
    });
    this.publish(APPROVAL_RESOLVED_CHANNEL, {
      id,
      request: record.request,
      decision: resolved,
      tool: {
        name: record.tool.name,
        description: record.tool.description,
        parameters: record.tool.parameters,
      },
    });
    notifySessionLive(this.bus, record.request.sessionId);
    return resolved;
  }

  async consume(id: string): Promise<void> {
    const record = this.records.get(id);
    if (!record) {
      throw new HarnessError(
        `Approval request "${id}" was not found`,
        "ApprovalNotFoundError",
        404
      );
    }
    if (record.status === "consumed") {
      throw new HarnessError(
        `Approval request "${id}" is already consumed`,
        "ApprovalAlreadyConsumedError",
        409
      );
    }
    if (record.status !== "approved") {
      throw new HarnessError(
        `Approval request "${id}" is not approved`,
        "ApprovalNotApprovedError",
        409
      );
    }
    record.status = "consumed";
  }

  /**
   * @description Installs the broker as a tool host's approval handler
   * @param {ApprovalHandlerHost} tools - host exposing settings and configure.
   * @param {...any} args - optional arguments forwarded to the host's `settings` and `configure` calls.
   * @return {function(): void} idempotent disposer restoring the prior handler.
   * @method
   */
  install(tools: ApprovalHandlerHost, ...args: any[]): () => void {
    const previous = tools.settings(...args).approvalHandler;
    const handler = (request: ToolApprovalRequest) => this.handle(request);
    tools.configure({ approvalHandler: handler }, ...args);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      tools.configure({ approvalHandler: previous }, ...args);
    };
  }

  /**
   * @description Ends every pending request without a decision and clears every stored record
   * @return {void}
   * @method
   */
  clear(): void {
    for (const record of [...this.records.values()]) {
      this.abandon(record, "was cancelled");
    }
    this.records.clear();
  }

  /** Drops what ends a request by itself: its limit and the stop of its turn. */
  private release(record: PendingRecord): void {
    if (record.timer) clearTimeout(record.timer);
    if (record.onAbort) record.signal?.removeEventListener("abort", record.onAbort);
  }

  /** Ends a pending request nobody answered: its caller fails and the listeners learn that it is over. */
  private abandon(record: PendingRecord, how: string): void {
    if (record.status !== "pending") return;
    const { id, sessionId } = record.request;
    this.release(record);
    this.records.delete(id);
    record.reject(
      new HarnessError(
        `Approval request "${id}" ${how}`,
        "ApprovalUnavailableError",
        503
      )
    );
    this.publish(APPROVAL_RESOLVED_CHANNEL, {
      id,
      request: record.request,
      tool: {
        name: record.tool.name,
        description: record.tool.description,
        parameters: record.tool.parameters,
      },
    });
    notifySessionLive(this.bus, sessionId);
  }

  private snapshot(record: PendingRecord): ApprovalSnapshot {
    return {
      id: record.request.id,
      status: record.status,
      request: {
        ...record.request,
        ...(record.request.binding
          ? { binding: { ...record.request.binding } }
          : {}),
      },
      tool: {
        name: record.tool.name,
        ...(record.tool.description
          ? { description: record.tool.description }
          : {}),
        parameters: record.tool.parameters,
      },
      ...(record.decision ? { decision: { ...record.decision } } : {}),
    };
  }

  private publish(channel: string, payload: Record<string, unknown>): void {
    try {
      if (!this.bus || typeof this.bus.dispatch !== "function") return;
      void this.bus.dispatch(channel, payload).catch(() => undefined);
    } catch {
      // Event publication is best-effort; the pending record still resolves.
    }
  }
}
