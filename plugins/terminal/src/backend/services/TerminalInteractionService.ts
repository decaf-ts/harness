import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Condition,
  Context,
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  asTerminalError,
  TerminalError,
  TerminalInteractionNotFoundError,
  TerminalRequestCancelledError,
} from "../../shared/errors";
import type {
  TerminalEventBus,
  TerminalSessionLog,
  TerminalSessionSecrets,
} from "../../shared/contracts";
import {
  TerminalInteraction,
  isTerminalInteractionStatus,
  type TerminalInteractionStatus,
} from "../../shared/models/TerminalInteraction";
import type {
  TerminalApprovalAuthorization,
  TerminalInteractionCreateInput,
  TerminalInteractionSnapshot,
  TerminalInteractionSubmission,
  TerminalWaitOptions,
} from "../../shared/interactions";

/**
 * @description Timeout configuration for pending interactions
 * @interface TerminalInteractionServiceConfig
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalInteractionServiceConfig {
  /** Default legacy question wait timeout in milliseconds; `0` disables the timer. */
  questionTimeoutMs: number;
  /** Default approval wait timeout in milliseconds; `0` disables the timer. */
  approvalTimeoutMs: number;
}

interface PendingInteraction {
  row: TerminalInteraction;
  resolve: (row: TerminalInteraction) => void;
  reject: (error: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
  abortListener?: () => void;
  signal?: AbortSignal;
  settled: boolean;
}

function withTerminalContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

/**
 * @description Project a persisted row onto the wire snapshot
 * @summary Drops undefined optional fields so the serialized shape stays stable
 * for the REST routes and SSE payloads.
 * @param {TerminalInteraction} row - the persisted interaction row.
 * @returns {TerminalInteractionSnapshot} the serializable snapshot.
 * @function toTerminalInteractionSnapshot
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function toTerminalInteractionSnapshot(
  row: TerminalInteraction
): TerminalInteractionSnapshot {
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind,
    status: row.status,
    payload: row.payload ?? {},
    ...(row.answer ? { answer: row.answer } : {}),
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.actor ? { actor: row.actor } : {}),
    ...(row.credentialSource
      ? { credentialSource: row.credentialSource }
      : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(row.expiresAt ? { expiresAt: row.expiresAt } : {}),
  };
}

/**
 * @description Owns persisted terminal interactions and their pending waiters
 * @summary Creates question and approval rows, keeps an in-memory registry of
 * pending waiters with timeouts and abort signals, and settles them on submit
 * or cancel. Every state change appends a durable `terminal/*` session event;
 * questions emit `terminal/question` and `terminal/answer`, approvals emit
 * `terminal/approval` and `terminal/decision`. The service is registered as
 * `harness-terminal-interactions` and uses the harness event bus and session log
 * injected by the bundle context.
 * @class TerminalInteractionService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { TerminalInteractionService } from "@decaf-ts/harness-terminal";
 *
 * const service = Service.get<TerminalInteractionService>("harness-terminal-interactions");
 * const interaction = await service.create({
 *   sessionId: "session-1",
 *   kind: "approval",
 *   payload: { toolName: "shell" },
 * });
 * const settled = await service.wait(interaction.id, { timeoutMs: 60_000 });
 * ```
 */
@service("harness-terminal-interactions")
export class TerminalInteractionService extends Service {
  /** Harness event bus used for terminal interaction notifications. */
  @service("harness-event-bus")
  protected bus!: TerminalEventBus;

  /** Append-only harness session log that records `terminal/*` events. */
  @service("harness-sessions")
  protected sessions!: TerminalSessionLog;

  private persistence?: ModelService<TerminalInteraction>;
  private readonly pending = new Map<string, PendingInteraction>();
  /** Interactions with an answer on its way to the store. */
  private readonly submitting = new Set<string>();
  private config: TerminalInteractionServiceConfig = {
    questionTimeoutMs: 300_000,
    approvalTimeoutMs: 300_000,
  };

  constructor() {
    super();
  }

  /**
   * @description Merge timeout overrides into the service configuration
   * @param {Partial<TerminalInteractionServiceConfig>} config - timeout values to apply.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  configure(
    config: Partial<TerminalInteractionServiceConfig>,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withTerminalContext(args), this.configure);
    this.config = { ...this.config, ...config };
    log.debug("Configured terminal interaction service", this.config);
  }

  /**
   * @description Create and persist a pending terminal interaction
   * @summary Generates the id, resolves the timeout from the input or the
   * kind-specific default, stores the row, appends the opening `terminal/*`
   * event, and registers a pending waiter when `wait` is called later.
   * @param {TerminalInteractionCreateInput} input - interaction to create.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteraction>} the persisted pending row.
   * @throws {TerminalError} when the session id is missing.
   * @throws {SessionNotFoundError} `404` when the conversation does not exist or was deleted; no row is left.
   */
  async create(
    input: TerminalInteractionCreateInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteraction> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    if (!input.sessionId) {
      throw new TerminalError("A terminal interaction requires a session id");
    }
    await this.assertDeviceMayWrite(input.sessionId);
    await this.sessions.getSession?.(input.sessionId, ...args);
    const now = Date.now();
    const timeoutMs =
      input.timeoutMs ??
      (input.kind === "approval"
        ? this.config.approvalTimeoutMs
        : this.config.questionTimeoutMs);
    const row = new TerminalInteraction({
      id: randomUUID(),
      sessionId: input.sessionId,
      kind: input.kind,
      status: "pending",
      payload: input.payload ?? {},
      reason: input.reason,
      createdAt: now,
      updatedAt: now,
      ...(timeoutMs > 0 ? { expiresAt: now + timeoutMs } : {}),
    });
    const created = await this.repo().create(row, ...args);
    const entry = this.pendingEntry(created);
    try {
      await this.appendEvent(
        created.kind === "approval" ? "terminal/approval" : "terminal/question",
        created,
        ...args
      );
    } catch (error: unknown) {
      // Nobody can answer what the conversation does not have, as when it is deleted meanwhile.
      this.cleanup(entry);
      await this.repo().delete(created.id, ...args);
      throw error;
    }
    log.info(`Opened terminal ${created.kind} interaction "${created.id}"`, {
      sessionId: created.sessionId,
    });
    return created;
  }

  /**
   * @description Wait for a pending interaction to settle
   * @summary Resolves with the settled row when a submit or cancel arrives. A
   * timeout or an aborted signal cancels the interaction and rejects with
   * {@link TerminalRequestCancelledError}. A row that is already settled is
   * returned immediately, and an unknown or non-pending id rejects with
   * {@link TerminalInteractionNotFoundError}.
   * @param {string} id - the interaction id.
   * @param {TerminalWaitOptions} [options] - wait timeout and abort signal.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteraction>} the settled row.
   * @throws {TerminalRequestCancelledError} when the wait times out or is aborted.
   * @throws {TerminalInteractionNotFoundError} when the id is not pending.
   */
  async wait(
    id: string,
    options: TerminalWaitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteraction> {
    const { log } = (await this.logCtx(args, "wait", true)).for(this.wait);
    const entry = this.pending.get(id);
    if (!entry) {
      const existing = await this.read(id, ...args);
      if (existing.status !== "pending") return existing;
      throw new TerminalInteractionNotFoundError(
        `Terminal interaction "${id}" is not pending`
      );
    }
    if (entry.settled) {
      this.cleanup(entry);
      return entry.row;
    }
    if (options.signal) {
      if (options.signal.aborted) {
        await this.cancel(id, "request aborted", undefined, ...args).catch(
          () => undefined
        );
        throw new TerminalRequestCancelledError(
          `Terminal interaction "${id}" was aborted`
        );
      }
      entry.signal = options.signal;
      entry.abortListener = () => {
        void this.cancel(id, "request aborted", undefined, ...args).catch(
          (error) => this.abandon(id, error, ...args)
        );
      };
      options.signal.addEventListener("abort", entry.abortListener, {
        once: true,
      });
    }
    const timeoutMs =
      options.timeoutMs ??
      (entry.row.kind === "approval"
        ? this.config.approvalTimeoutMs
        : this.config.questionTimeoutMs);
    if (timeoutMs > 0) {
      entry.timer = setTimeout(() => {
        void this.cancel(id, "interaction timed out", undefined, ...args).catch(
          (error) => this.abandon(id, error, ...args)
        );
      }, timeoutMs);
      entry.timer.unref?.();
    }
    log.debug(`Waiting for terminal interaction "${id}"`, { timeoutMs });
    return new Promise<TerminalInteraction>((resolve, reject) => {
      entry.resolve = (row) => {
        this.cleanup(entry);
        resolve(row);
      };
      entry.reject = (error) => {
        this.cleanup(entry);
        reject(error);
      };
      if (entry.settled) {
        this.cleanup(entry);
        resolve(entry.row);
      }
    });
  }

  /**
   * @description Read one persisted interaction by id
   * @param {string} id - the interaction id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteraction>} the persisted row.
   * @throws {TerminalInteractionNotFoundError} when the row cannot be read.
   */
  async read(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteraction> {
    const { log } = (await this.logCtx(args, "read", true)).for(this.read);
    log.debug(`Reading terminal interaction "${id}"`);
    try {
      return await this.repo().read(id, ...args);
    } catch (error) {
      throw asTerminalError(
        error,
        `Terminal interaction "${id}" could not be read`,
        "TerminalInteractionNotFoundError"
      );
    }
  }

  /**
   * @description Settle a pending interaction with an answer
   * @summary Validates the answer for the interaction kind (`approved` for
   * approvals, `answers` for questions), sets the terminal status, persists the
   * row, appends the settlement event, and wakes the pending waiter. Approval
   * answers are sanitized to the boolean decision and record only the
   * server-derived authorization actor, never client-supplied identity fields.
   * @param {string} id - the interaction id.
   * @param {TerminalInteractionSubmission} submission - the answer body.
   * @param {TerminalApprovalAuthorization} [authorization] - the verified human identity for approval decisions.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the settled snapshot.
   * @throws {TerminalError} when the interaction is already settled, the answer
   * does not match the kind, or the status is invalid.
   */
  async submit(
    id: string,
    submission: TerminalInteractionSubmission,
    authorization?: TerminalApprovalAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    if (this.submitting.has(id)) {
      throw new TerminalError(
        `Terminal interaction "${id}" is already being answered`,
        "TerminalInteractionConflictError",
        409
      );
    }
    this.submitting.add(id);
    try {
      return await this.settleWith(id, submission, authorization, ...args);
    } finally {
      this.submitting.delete(id);
    }
  }

  private async settleWith(
    id: string,
    submission: TerminalInteractionSubmission,
    authorization?: TerminalApprovalAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    const { log } = (await this.logCtx(args, "submit", true)).for(this.submit);
    const row = await this.read(id, ...args);
    if (row.status !== "pending") {
      throw new TerminalError(
        `Terminal interaction "${id}" is already ${row.status}`,
        "TerminalInteractionConflictError",
        409
      );
    }
    await this.assertDeviceMayWrite(row.sessionId);
    const answer = submission.answer ?? {};
    let status: TerminalInteractionStatus;
    if (row.kind === "approval") {
      if (typeof answer.approved !== "boolean") {
        throw new TerminalError(
          `Approval interaction "${id}" requires a boolean answer.approved`,
          "TerminalValidationError",
          400
        );
      }
      if (answer.approved && authorization?.credentialSource === "device") {
        const permissions = Service.get<any>("harness-permissions");
        if (
          typeof permissions?.countsAsDeviceWidening === "function" &&
          permissions.countsAsDeviceWidening(
            row.payload?.toolName,
            row.payload?.arguments
          ) === true
        ) {
          throw new TerminalError(
            permissions.deviceApprovalWaitMessage ??
              "This approval would let the conversation go past the mode a device may use. Wait for the person at the computer to approve it.",
            "ComputerOnlyError",
            403
          );
        }
      }
      status = answer.approved ? "approved" : "rejected";
    } else {
      if (
        !Array.isArray(answer.answers) ||
        !answer.answers.every(
          (item) => !!item && typeof item === "object" && Array.isArray((item as any).selected)
        )
      ) {
        throw new TerminalError(
          `Question interaction "${id}" requires answer.answers to be an array of { selected: string[] }`,
          "TerminalValidationError",
          400
        );
      }
      status = "answered";
    }
    let stored = row.kind === "approval" ? { approved: answer.approved } : answer;
    const questions = Array.isArray(row.payload?.questions) ? row.payload.questions : [];
    const secret =
      row.kind === "question" && questions.some((question) => question?.secret);
    if (secret) {
      // Only the answers: any other field of the body, `reason` too, could repeat the value.
      stored = {
        answers: await Service.get<TerminalSessionSecrets & Service>(
          "harness-session-secrets"
        ).capture(row.sessionId, questions, answer.answers, ...args),
      };
    }
    if (!isTerminalInteractionStatus(status)) {
      throw new TerminalError(
        `Invalid terminal interaction status "${String(status)}"`
      );
    }
    row.status = status;
    row.answer = stored;
    if (submission.reason && !secret) row.reason = submission.reason;
    if (row.kind === "approval" && authorization) {
      const actor =
        typeof authorization.actor === "string"
          ? authorization.actor.trim()
          : "";
      if (!actor) {
        throw new TerminalError(
          `Approval interaction "${id}" requires a verified actor`,
          "TerminalValidationError",
          400
        );
      }
      row.actor = actor;
      row.credentialSource = authorization.credentialSource;
    }
    row.updatedAt = Date.now();
    const updated = await this.repo().update(row, ...args);
    await this.recordSettlement(updated, ...args);
    this.settle(updated);
    log.info(`Settled terminal ${row.kind} interaction "${id}"`, {
      status,
      ...(row.actor ? { actor: row.actor } : {}),
      ...(row.credentialSource
        ? { credentialSource: row.credentialSource }
        : {}),
    });
    return toTerminalInteractionSnapshot(updated);
  }

  /**
   * @description Cancel a pending interaction
   * @summary Marks the row `cancelled`, records the reason and a
   * `{ cancelled: true }` answer, appends the settlement event, and wakes the
   * pending waiter. An already-settled interaction is returned unchanged.
   * Approval cancellations record the server-derived authorization actor when
   * one is supplied.
   * @param {string} id - the interaction id.
   * @param {string} [reason="cancelled"] - the cancellation reason.
   * @param {TerminalApprovalAuthorization} [authorization] - the verified human identity for approval cancellations.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInteractionSnapshot>} the cancelled snapshot.
   */
  async cancel(
    id: string,
    reason: string = "cancelled",
    authorization?: TerminalApprovalAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInteractionSnapshot> {
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    const row = await this.read(id, ...args);
    if (row.status !== "pending") {
      return toTerminalInteractionSnapshot(row);
    }
    await this.assertDeviceMayWrite(row.sessionId);
    if (row.kind === "approval" && authorization) {
      const actor =
        typeof authorization.actor === "string"
          ? authorization.actor.trim()
          : "";
      if (!actor) {
        throw new TerminalError(
          `Approval interaction "${id}" requires a verified actor`,
          "TerminalValidationError",
          400
        );
      }
      row.actor = actor;
      row.credentialSource = authorization.credentialSource;
    }
    row.status = "cancelled";
    row.reason = reason;
    row.answer = { cancelled: true };
    row.updatedAt = Date.now();
    const updated = await this.repo().update(row, ...args);
    await this.recordSettlement(updated, ...args);
    this.settle(updated);
    log.info(`Cancelled terminal ${row.kind} interaction "${id}"`, { reason });
    return toTerminalInteractionSnapshot(updated);
  }

  /**
   * @description List pending interactions, oldest first
   * @param {string} [sessionId] - restrict to one durable session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Array<TerminalInteractionSnapshot>} pending snapshots in creation order.
   */
  pendingFor(
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): TerminalInteractionSnapshot[] {
    const { log } = this.logCtx(withTerminalContext(args), this.pendingFor);
    const rows = [...this.pending.values()]
      .map((entry) => entry.row)
      .filter((row) => row.status === "pending")
      .filter((row) => !sessionId || row.sessionId === sessionId)
      .sort((left, right) => left.createdAt - right.createdAt);
    log.debug(`Reporting ${rows.length} pending terminal interaction(s)`);
    return rows.map(toTerminalInteractionSnapshot);
  }

  private pendingEntry(row: TerminalInteraction): PendingInteraction {
    const existing = this.pending.get(row.id);
    if (existing) return existing;
    const entry: PendingInteraction = {
      row,
      resolve: () => undefined,
      reject: () => undefined,
      settled: false,
    };
    this.pending.set(row.id, entry);
    return entry;
  }

  private settle(row: TerminalInteraction): void {
    const entry = this.pending.get(row.id);
    if (!entry) return;
    entry.row = row;
    entry.settled = true;
    entry.resolve(row);
    this.cleanup(entry);
  }

  private cleanup(entry: PendingInteraction): void {
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
    }
    if (entry.signal && entry.abortListener) {
      entry.signal.removeEventListener("abort", entry.abortListener);
      entry.abortListener = undefined;
    }
    this.pending.delete(entry.row.id);
  }

  /**
   * Appends the settlement event of an already updated row. When that fails the
   * row is no longer pending, so nothing else would wake the waiter.
   */
  private async recordSettlement(
    row: TerminalInteraction,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.appendEvent(
        row.kind === "approval" ? "terminal/decision" : "terminal/answer",
        row,
        ...args
      );
    } catch (error) {
      this.abandon(row.id, error, ...args);
      throw error;
    }
  }

  /**
   * Rejects the waiter of an interaction that could not be settled: the caller
   * gets a {@link TerminalRequestCancelledError}, a denial for approvals.
   */
  private abandon(
    id: string,
    error: unknown,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withTerminalContext(args), this.abandon);
    log.error(
      `Failed to settle terminal interaction "${id}": ${error instanceof Error ? error.message : String(error)}`
    );
    this.pending.get(id)?.reject(
      new TerminalRequestCancelledError(
        `Terminal interaction "${id}" could not be settled`
      )
    );
  }

  private async assertDeviceMayWrite(sessionId: string): Promise<void> {
    const sessions = this.sessions as TerminalSessionLog & {
      assertDeviceMayWrite?(id: string): Promise<void>;
    };
    if (typeof sessions.assertDeviceMayWrite === "function") {
      await sessions.assertDeviceMayWrite(sessionId);
    }
  }

  private async appendEvent(
    type: string,
    row: TerminalInteraction,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.sessions.append(
        row.sessionId,
        type,
        { interaction: toTerminalInteractionSnapshot(row) },
        ...args
      );
    } catch (error) {
      throw asTerminalError(
        error,
        `Failed to append terminal event "${type}"`,
        "TerminalEventError"
      );
    }
  }

  /**
   * @description Remove every terminal interaction row of a conversation
   * @summary Called when a conversation is deleted for good. Pending waiters of
   * the conversation are rejected as cancelled and every stored row whose
   * session is the conversation is deleted.
   * @param {string} sessionId - conversation whose rows leave.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>}
   * @method
   * @memberOf TerminalInteractionService
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    for (const entry of [...this.pending.values()]) {
      if (entry.row.sessionId !== sessionId) continue;
      this.cleanup(entry);
      entry.reject(
        new TerminalRequestCancelledError(
          `Terminal interaction "${entry.row.id}" was cancelled because its conversation was deleted`
        )
      );
    }
    const rows = (await this.repo()
      .select()
      .where(Condition.attr<TerminalInteraction>("sessionId").eq(sessionId))
      .execute(...args)) as TerminalInteraction[];
    for (const row of rows) {
      try {
        await this.repo().delete(row.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
  }

  private repo(): ModelService<TerminalInteraction> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        TerminalInteraction,
        ModelService<TerminalInteraction>
      >(TerminalInteraction);
    }
    return this.persistence;
  }
}
