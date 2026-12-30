import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  ApprovalUnavailableError,
  TerminalError,
  TerminalRequestCancelledError,
} from "../../shared/errors";
import type {
  TerminalApprovalDecision,
  TerminalApprovalRequest,
  TerminalWaitOptions,
} from "../../shared/interactions";
import { TerminalInteractionService } from "./TerminalInteractionService";

/**
 * @description Tool-guard request handed to the interactive approval handler
 * @interface TerminalApprovalGuardRequest
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalApprovalGuardRequest {
  /** The pending tool call. */
  call: { id: string; name: string; args: Record<string, any> };
  /** The tool definition awaiting approval. */
  tool: { name: string; description?: string };
  /** Durable session that owns the call; required to obtain an approval. */
  sessionId?: string;
  /** Reason to show with the prompt, for example that the call runs without isolation. */
  reason?: string;
  /** Aborted when the turn of the call is stopped; the approval then ends. */
  signal?: AbortSignal;
}

/**
 * @description Configuration of the interactive approval service
 * @interface TerminalApprovalServiceConfig
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalApprovalServiceConfig {
  /** Whether interactive approvals are available. */
  enabled: boolean;
  /** Default approval wait timeout in milliseconds. */
  timeoutMs: number;
}

function withTerminalContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

/**
 * @description Interactive approval backend for the harness tool guard
 * @summary Creates a pending approval interaction for an approval-requiring
 * tool call and waits for the web surface to decide. It is fail-closed: a
 * disabled approval surface, a missing session id, a timeout, an abort, or a
 * cancellation raises {@link ApprovalUnavailableError}, which the tool guard
 * treats as a denial. The service is registered as
 * `harness-terminal-approvals`.
 * @class TerminalApprovalService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { TerminalApprovalService } from "@decaf-ts/harness-terminal";
 *
 * const approvals = Service.get<TerminalApprovalService>("harness-terminal-approvals");
 * const decision = await approvals.request("session-1", { toolName: "shell" });
 * console.log(decision.approved, decision.reason);
 * ```
 */
@service("harness-terminal-approvals")
export class TerminalApprovalService extends Service {
  /** Interaction service that persists the approval round-trip. */
  @service("harness-terminal-interactions")
  protected interactions!: TerminalInteractionService;

  private settings: TerminalApprovalServiceConfig = {
    enabled: true,
    timeoutMs: 300_000,
  };

  constructor() {
    super();
  }

  /**
   * @description Merge approval settings into the service configuration
   * @param {Partial<TerminalApprovalServiceConfig>} config - settings to apply.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  configure(
    config: Partial<TerminalApprovalServiceConfig>,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withTerminalContext(args), this.configure);
    this.settings = { ...this.settings, ...config };
    log.debug("Configured terminal approval service", this.settings);
  }

  /**
   * @description Whether interactive approvals are enabled
   * @returns {boolean} the configured `enabled` flag.
   */
  get enabled(): boolean {
    return this.settings.enabled;
  }

  /**
   * @description Request an interactive decision for a tool call
   * @summary Creates a pending approval interaction, waits for the web surface,
   * and maps the settled status: `approved` allows, `rejected` denies with the
   * recorded reason. Every other outcome raises
   * {@link ApprovalUnavailableError} so the guard fails closed.
   * @param {string} sessionId - durable session that owns the call.
   * @param {TerminalApprovalRequest} request - the tool approval request.
   * @param {TerminalWaitOptions} [options] - wait timeout and abort signal.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalApprovalDecision>} the recorded decision.
   * @throws {ApprovalUnavailableError} when approvals are disabled, the session
   * id is missing, or the interaction does not settle as approved or rejected.
   * @throws {TerminalError} when the request has no tool name.
   */
  async request(
    sessionId: string,
    request: TerminalApprovalRequest,
    options: TerminalWaitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalApprovalDecision> {
    const { log } = (await this.logCtx(args, "request", true)).for(this.request);
    if (!this.settings.enabled) {
      throw new ApprovalUnavailableError(
        "Interactive terminal approvals are disabled"
      );
    }
    if (!sessionId) {
      throw new ApprovalUnavailableError(
        "Interactive terminal approvals require a session id"
      );
    }
    if (!request?.toolName) {
      throw new TerminalError(
        "An approval request requires the tool name",
        "ApprovalRequestError",
        400
      );
    }
    const interaction = await this.interactions.create(
      {
        sessionId,
        kind: "approval",
        payload: {
          toolName: request.toolName,
          toolDescription: request.toolDescription,
          arguments: request.arguments ?? {},
          reason: request.reason,
        },
        timeoutMs: options.timeoutMs,
        reason: request.reason,
      },
      ...args
    );
    try {
      const settled = await this.interactions.wait(
        interaction.id,
        options,
        ...args
      );
      if (settled.status === "approved") {
        log.info(`Approved tool "${request.toolName}" in session "${sessionId}"`);
        return { approved: true };
      }
      if (settled.status === "rejected") {
        log.info(`Rejected tool "${request.toolName}" in session "${sessionId}"`);
        return {
          approved: false,
          reason: settled.reason ?? "approval rejected by the user",
        };
      }
      throw new ApprovalUnavailableError(
        `Approval interaction "${interaction.id}" ended as ${settled.status}`
      );
    } catch (error) {
      if (error instanceof ApprovalUnavailableError) throw error;
      if (error instanceof TerminalRequestCancelledError) {
        throw new ApprovalUnavailableError(
          `Approval interaction "${interaction.id}" was cancelled`
        );
      }
      log.error(`Approval interaction "${interaction.id}" failed`, error);
      throw new ApprovalUnavailableError(
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  /**
   * @description Tool-guard approval handler
   * @summary Adapts a {@link TerminalApprovalGuardRequest} to
   * {@link request}, forwarding the tool name, description, every argument of
   * the call and, when the registry gives one, its reason: the person has to
   * read what really runs and why it asks. A request without a session id or with disabled approvals raises
   * {@link ApprovalUnavailableError} so the guard denies the call.
   * @param {TerminalApprovalGuardRequest} request - the guard request.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalApprovalDecision>} the decision.
   * @throws {ApprovalUnavailableError} when no interactive approval is possible.
   */
  async handle(
    request: TerminalApprovalGuardRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalApprovalDecision> {
    const { log } = (await this.logCtx(args, "handle", true)).for(this.handle);
    if (!request.sessionId) {
      throw new ApprovalUnavailableError(
        `Cannot request interactive approval for tool "${request.tool.name}" without a session id`
      );
    }
    if (!this.settings.enabled) {
      throw new ApprovalUnavailableError(
        "Interactive terminal approvals are disabled"
      );
    }
    log.debug(`Tool "${request.tool.name}" is waiting for interactive approval`);
    return this.request(
      request.sessionId,
      {
        toolName: request.tool.name,
        toolDescription: request.tool.description,
        arguments: request.call?.args ?? {},
        sessionId: request.sessionId,
        reason: request.reason || `tool "${request.tool.name}" requires approval`,
      },
      request.signal ? { signal: request.signal } : {},
      ...args
    );
  }
}
