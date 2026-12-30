import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import {
  endedBeforeReboot,
  newLockOwner,
  ownerState,
  parseLockOwner,
  type OwnerState,
} from "../persistence/lockOwner";
import { asFsStore, loadRecords } from "../persistence/fsStore";
import { randomUUID } from "node:crypto";
import {
  Adapter,
  Condition,
  ModelService,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { EventBus, SESSION_EVENT_CHANNEL } from "../events/EventBus";
import {
  INTERACTION_LIVE_CHANNEL,
  interactionEventType,
} from "../events/interaction-events";
import { SessionSecretService } from "./SessionSecretService";
import {
  ComputerOnlyError,
  asHarnessError,
  SessionNotFoundError,
} from "../../../shared/errors";
import {
  DEVICE_APPROVAL_WAIT_MESSAGE,
  approvalWidensPastDevice,
} from "./PermissionPresetService";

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
import { SERVER_CLOSING, type SessionLogService } from "../session/SessionLogService";
import { DELEGATED_SESSION_ORIGINS, type SessionEvent } from "../../../shared/session/models";
import { notifySessionLive } from "../session/liveState";
import type { ToolApprovalRequest } from "../tools/pipeline";
import {
  ApprovalUnavailableError,
  InteractionCancelledError,
  InteractionConflictError,
  InteractionDelegatedError,
  InteractionError,
  InteractionNotFoundError,
  InteractionValidationError,
  QuestionUnavailableError,
} from "./errors";
import {
  Interaction,
  toInteractionSnapshot,
} from "./models";
import {
  INTERACTION_KINDS,
  type ApprovalDecision,
  type ApprovalRequestInput,
  type InteractionAnswer,
  type InteractionAuthorization,
  type InteractionCreateInput,
  type InteractionEndReason,
  type InteractionKind,
  type InteractionQuestion,
  type InteractionQuestionResult,
  type InteractionSnapshot,
  type InteractionStatus,
  type InteractionSubmission,
  type InteractionWaitOptions,
} from "./types";
import {
  normalizeQuestions,
  validateQuestionAnswers,
} from "./validation";

export type InteractionAdapterKind = "fs" | "ram";

export interface InteractionServiceConfig {
  adapter?: InteractionAdapterKind;
  root?: string;
  alias?: string;
  watch?: boolean;
  /** Wait limit for a question in milliseconds; `0` (default) means no limit. */
  questionTimeoutMs?: number;
  /** Wait limit for an approval in milliseconds (default 5 minutes); `0` means no limit. */
  approvalTimeoutMs?: number;
}

export const DEFAULT_INTERACTION_CONFIG: Required<InteractionServiceConfig> = {
  adapter: "fs",
  root: "./harness/.harness/data",
  alias: "harness-interactions",
  watch: false,
  // No default wait limit for a question: it waits for an answer, a cancel or the end
  // of the server/turn. A caller may still pass an explicit timeoutMs.
  questionTimeoutMs: 0,
  approvalTimeoutMs: 300_000,
};

/** Total time a new interaction keeps retrying to store its pending event. */
const INTERACTION_EVENT_RETRY_WINDOW_MS = 5_000;
/** Pause between two attempts to store the pending interaction event. */
const INTERACTION_EVENT_RETRY_DELAY_MS = 100;
/** Longest wait for the end of a row that was never shown to reach a store that does not answer. */
const INTERACTION_CLOSE_GRACE_MS = 500;

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

interface PendingInteraction {
  row: Interaction;
  resolve: (row: Interaction) => void;
  reject: (error: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
  abortListener?: () => void;
  signal?: AbortSignal;
  settled: boolean;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

@service("harness-interactions")
export class InteractionService extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  @service("harness-sessions")
  protected sessions!: SessionLogService;

  @service("harness-session-secrets")
  protected secrets!: SessionSecretService;

  private config: InteractionServiceConfig = {};
  private adapter?: Adapter<any, any, any, any>;
  /** Whether the caller named an adapter kind; an existing alias keeps its own flavour otherwise. */
  private adapterRequested = false;
  private ownsAdapter = false;
  private persistence?: ModelService<Interaction>;
  private initializing?: Promise<void>;
  private readonly pending = new Map<string, PendingInteraction>();
  /** Interactions with an answer on its way to the store. */
  private readonly submitting = new Set<string>();
  /** Interactions whose end is being written; the first one to claim a row ends it. */
  private readonly ending = new Set<string>();
  /** Rows being opened; stop awaits them. */
  private readonly creating = new Set<Promise<unknown>>();
  /** Ends each opening whose event is not in the log yet, when the server stops. */
  private readonly openings = new Set<() => void>();
  /** Ends being written that nobody waits for; stop gives them a moment. */
  private readonly closing = new Set<Promise<unknown>>();
  /** Written on the rows of this run of the service; a new one after {@link dispose}. */
  private instanceToken = randomUUID();
  /** Attached surfaces through which a person can answer. */
  private surfaces = 0;
  /** Set by {@link stop}: nothing new may wait. */
  private stopping = false;
  private sweeping?: Promise<void>;

  constructor() {
    super();
  }

  async initialize(
    config: InteractionServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    this.config = { ...this.config, ...config };
    this.adapterRequested = config.adapter !== undefined;
    this.stopping = false;
    this.releasePersistence();
    log.info("Initializing harness interaction service", {
      adapter: this.config.adapter ?? DEFAULT_INTERACTION_CONFIG.adapter,
      alias: this.config.alias ?? DEFAULT_INTERACTION_CONFIG.alias,
    });
    await this.ensureReady();
    await this.sweep(...args);
  }

  /**
   * @description Declare a surface through which a person can answer questions
   * @summary The server attaches one when it serves the answer routes. Without
   * any, {@link askQuestions} fails at once instead of waiting for nobody. An
   * open page is not needed: the question stays listed until one opens.
   * @returns {function(): void} idempotent disposer that detaches the surface.
   */
  attachSurface(): () => void {
    this.surfaces += 1;
    let attached = true;
    return () => {
      if (attached) this.surfaces -= 1;
      attached = false;
    };
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  async create(
    input: InteractionCreateInput,
    ...args: MaybeContextualArg<any>
  ): Promise<Interaction> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    this.assertRunning();
    await this.ensureReady();
    if (!isNonEmptyString(input?.sessionId)) {
      throw new InteractionValidationError(
        "An interaction requires a non-empty session id"
      );
    }
    if (!INTERACTION_KINDS.includes(input.kind)) {
      throw new InteractionValidationError(
        `Unsupported interaction kind "${String(input.kind)}"`
      );
    }
    this.sessions.assertNotDeleted(input.sessionId);
    await this.sessions.getSession(input.sessionId, ...args);
    await this.sessions.assertDeviceMayWrite(input.sessionId);
    const payload = this.normalizePayload(input.kind, input.payload);
    const now = Date.now();
    const timeoutMs = this.resolveTimeout(input.kind, input.timeoutMs);
    const waiter = { ...(await newLockOwner()), token: this.instanceToken };
    const row = new Interaction({
      id: input.id ?? randomUUID(),
      sessionId: input.sessionId,
      kind: input.kind,
      status: "pending",
      payload,
      reason: input.reason,
      createdAt: now,
      updatedAt: now,
      waiter,
      ...(timeoutMs > 0 ? { expiresAt: now + timeoutMs } : {}),
    });
    const created = await this.repo().create(row, ...args);
    const opened = this.openCreated(created, input.signal, ...args);
    this.creating.add(opened);
    try {
      await opened;
    } finally {
      this.creating.delete(opened);
    }
    log.info(`Opened harness ${created.kind} interaction "${created.id}"`, {
      sessionId: created.sessionId,
    });
    return created;
  }

  async read(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Interaction> {
    const { log } = (await this.logCtx(args, "read", true)).for(this.read);
    await this.ensureReady();
    log.debug(`Reading harness interaction "${id}"`);
    if (!this.pending.has(id)) await this.loadForeignRows(id);
    try {
      return await this.repo().read(id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new InteractionNotFoundError(
          `Harness interaction "${id}" was not found`
        );
      }
      throw asHarnessError(
        error,
        `Harness interaction "${id}" could not be read`,
        "InteractionReadError"
      );
    }
  }

  async wait(
    id: string,
    options: InteractionWaitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<Interaction> {
    const { log } = (await this.logCtx(args, "wait", true)).for(this.wait);
    await this.ensureReady();
    let existing = this.pending.get(id);
    if (!existing) {
      const row = await this.read(id, ...args);
      if (row.status !== "pending") return row;
      existing = this.pendingEntry(row);
    }
    const entry = existing;
    if (entry.settled) {
      this.cleanup(entry);
      return entry.row;
    }
    if (options.signal) {
      const aborted = (): { reason: string; endReason: InteractionEndReason } =>
        this.abortEnd(options.signal);
      if (options.signal.aborted) {
        const end = aborted();
        await this.cancelInternal(id, end.reason, end.endReason, ...args).catch(
          () => undefined
        );
        throw new InteractionCancelledError(
          end.endReason === "stopped"
            ? "The server is stopping"
            : `Harness interaction "${id}" was aborted`,
          end.endReason
        );
      }
      entry.signal = options.signal;
      entry.abortListener = () => {
        const end = aborted();
        void this.cancelInternal(id, end.reason, end.endReason, ...args).catch(
          () => undefined
        );
      };
      options.signal.addEventListener("abort", entry.abortListener, {
        once: true,
      });
    }
    const timeoutMs =
      options.timeoutMs !== undefined
        ? this.resolveTimeout(entry.row.kind, options.timeoutMs)
        : entry.row.expiresAt !== undefined
          ? Math.max(0, entry.row.expiresAt - Date.now())
          : this.resolveTimeout(entry.row.kind);
    if (timeoutMs > 0) {
      entry.timer = setTimeout(() => {
        void this.cancelInternal(
          id,
          "interaction timed out",
          "timed_out",
          ...args
        ).catch(() => undefined);
      }, timeoutMs);
      entry.timer.unref?.();
    } else if (
      entry.row.expiresAt !== undefined &&
      entry.row.expiresAt <= Date.now()
    ) {
      entry.timer = setTimeout(() => {
        void this.cancelInternal(
          id,
          "interaction timed out",
          "timed_out",
          ...args
        ).catch(() => undefined);
      }, 0);
      entry.timer.unref?.();
    }
    log.debug(`Waiting for harness interaction "${id}"`, { timeoutMs });
    return new Promise<Interaction>((resolve, reject) => {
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

  async submit(
    id: string,
    submission: InteractionSubmission,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot> {
    if (this.submitting.has(id)) {
      throw new InteractionConflictError(
        `Harness interaction "${id}" is already being answered`
      );
    }
    this.submitting.add(id);
    try {
      return await this.settleWith(id, submission, ...args);
    } finally {
      this.submitting.delete(id);
    }
  }

  private async settleWith(
    id: string,
    submission: InteractionSubmission,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot> {
    const { log } = (await this.logCtx(args, "submit", true)).for(this.submit);
    const row = await this.read(id, ...args);
    if (row.status !== "pending") {
      throw new InteractionConflictError(
        `Harness interaction "${id}" is already ${row.status}`
      );
    }
    await this.sessions.assertDeviceMayWrite(row.sessionId);
    if (!this.hasLiveWaiter(id)) {
      await this.settleIfOver(row, ...args);
      throw this.waiterGone(id);
    }
    const answer = submission?.answer ?? {};
    let status: InteractionStatus;
    let storedAnswer: Record<string, any>;
    let captured: InteractionAnswer[] = [];
    if (row.kind === "approval") {
      if (typeof answer.approved !== "boolean") {
        throw new InteractionValidationError(
          `Approval interaction "${id}" requires a boolean answer.approved`
        );
      }
      const authorization = submission?.authorization;
      if (
        answer.approved &&
        authorization?.credentialSource === "device" &&
        deviceApprovalNeedsComputer(row.payload?.toolName, row.payload?.arguments)
      ) {
        throw new ComputerOnlyError(DEVICE_APPROVAL_WAIT_MESSAGE);
      }
      status = answer.approved ? "approved" : "rejected";
      storedAnswer = { approved: answer.approved };
      if (authorization) {
        const actor = authorization.actor.trim();
        if (!actor) {
          throw new InteractionValidationError(
            `Approval interaction "${id}" requires a verified actor`
          );
        }
        row.actor = actor;
        row.credentialSource = authorization.credentialSource;
      }
    } else {
      const questions = row.payload?.questions ?? [];
      captured = await this.secrets.capture(
        row.sessionId,
        questions,
        validateQuestionAnswers(questions, answer.answers),
        ...args
      );
      status = "answered";
      storedAnswer = { answers: captured };
    }
    row.status = status;
    row.answer = storedAnswer;
    // It could repeat the value.
    const secret = row.payload?.questions?.some((question) => question.secret);
    if (submission?.reason && !secret) row.reason = submission.reason;
    row.updatedAt = Date.now();
    // The waiter may have left during the capture.
    if (!this.hasLiveWaiter(id) || !this.claim(id)) {
      this.secrets.release(row.sessionId, captured);
      throw this.waiterGone(id);
    }
    let updated: Interaction;
    try {
      updated = await this.repo().update(row, ...args);
    } catch (error: unknown) {
      this.secrets.release(row.sessionId, captured);
      this.ending.delete(id);
      // An abort that came during the failed write found the row claimed.
      const abortedSignal = this.pending.get(id)?.signal;
      if (abortedSignal?.aborted) {
        const end = this.abortEnd(abortedSignal);
        await this.cancelInternal(id, end.reason, end.endReason, ...args);
      }
      throw error;
    }
    try {
      await this.record(updated, ...args);
    } finally {
      this.settle(updated);
      this.ending.delete(id);
    }
    log.info(`Settled harness ${row.kind} interaction "${id}"`, { status });
    return toInteractionSnapshot(updated);
  }

  async cancel(
    id: string,
    reason: string = "cancelled",
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot> {
    return this.cancelWith(id, reason, undefined, ...args);
  }

  /**
   * @description Remove every interaction row of a conversation
   * @summary Called before the events of a conversation deleted for good leave
   * the log. Pending waiters are cancelled and woken, then every interaction
   * row whose session is the conversation is deleted. Missing rows are ignored.
   * @param {string} sessionId - conversation whose rows leave.
   * @param {...MaybeContextualArg} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @method
   * @memberOf InteractionService
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.ensureReady();
    for (const entry of [...this.pending.values()]) {
      if (entry.row.sessionId !== sessionId) continue;
      const id = entry.row.id;
      try {
        await this.cancelInternal(id, "session deleted", "cancelled", ...args);
      } catch {
        // The row still leaves below; the waiter is woken next.
      }
      if (this.pending.has(id)) {
        this.cleanup(entry);
        entry.reject(
          new InteractionCancelledError(
            `Harness interaction "${id}" was cancelled because its conversation was deleted`,
            "cancelled"
          )
        );
      }
    }
    const rows = (await this.repo()
      .select()
      .where(Condition.attr<Interaction>("sessionId").eq(sessionId))
      .execute(...args)) as Interaction[];
    for (const row of rows) {
      try {
        await this.repo().delete(row.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
  }

  /**
   * @description Cancel a pending interaction, recording the human authorization of an approval
   * @param {string} id - the interaction id.
   * @param {string} [reason="cancelled"] - the cancellation reason.
   * @param {InteractionAuthorization} [authorization] - verified human identity for an approval cancellation.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<InteractionSnapshot>} the cancelled snapshot.
   */
  async cancelWith(
    id: string,
    reason: string = "cancelled",
    authorization?: InteractionAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot> {
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    const row = await this.read(id, ...args);
    if (row.status !== "pending") {
      return toInteractionSnapshot(row);
    }
    await this.sessions.assertDeviceMayWrite(row.sessionId);
    if (!this.hasLiveWaiter(id)) {
      await this.settleIfOver(row, ...args);
      if (row.status !== "pending") return toInteractionSnapshot(row);
      throw this.waiterGone(id);
    }
    if (!this.claim(id)) throw this.waiterGone(id);
    const snapshot = await this.cancelRow(
      row,
      reason,
      "cancelled",
      authorization,
      ...args
    );
    log.info(`Cancelled harness ${row.kind} interaction "${id}"`, { reason });
    return snapshot;
  }

  /** Store the end of a claimed row, wake its waiter, and give the claim back. */
  private async cancelRow(
    row: Interaction,
    reason: string,
    endReason: InteractionEndReason,
    authorization?: InteractionAuthorization,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot> {
    try {
      if (row.kind === "approval" && authorization) {
        const actor = authorization.actor.trim();
        if (!actor) {
          throw new InteractionValidationError(
            `Approval interaction "${row.id}" requires a verified actor`
          );
        }
        row.actor = actor;
        row.credentialSource = authorization.credentialSource;
      }
      this.endRow(row, reason, endReason);
      const updated = await this.repo().update(row, ...args);
      try {
        await this.record(updated, ...args);
      } finally {
        this.settle(updated);
      }
      return toInteractionSnapshot(updated);
    } finally {
      this.ending.delete(row.id);
    }
  }

  /** End a row this instance waits for; nothing happens when it is already ending. */
  private async cancelInternal(
    id: string,
    reason: string,
    endReason: InteractionEndReason,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot> {
    const row = await this.read(id, ...args);
    if (row.status !== "pending" || !this.hasLiveWaiter(id) || !this.claim(id)) {
      return toInteractionSnapshot(row);
    }
    return this.cancelRow(row, reason, endReason, undefined, ...args);
  }

  /** Take the right to end a row; `false` when it ended or is ending. */
  private claim(id: string): boolean {
    if (this.pending.get(id)?.settled || this.ending.has(id)) return false;
    this.ending.add(id);
    return true;
  }

  private waiterGone(id: string): InteractionConflictError {
    return new InteractionConflictError(
      `Harness interaction "${id}" has no live waiter in this server`
    );
  }

  private assertRunning(): void {
    if (!this.stopping) return;
    throw new InteractionCancelledError("The server is stopping", "stopped");
  }

  /** End reason for a request signal abort: the server closing stops the row; any other abort cancels it. */
  private abortEnd(signal: AbortSignal | undefined): { reason: string; endReason: InteractionEndReason } {
    return this.stopping || signal?.reason === SERVER_CLOSING
      ? { reason: "server stopped", endReason: "stopped" }
      : { reason: "request aborted", endReason: "aborted" };
  }

  private hasLiveWaiter(id: string): boolean {
    const entry = this.pending.get(id);
    return !!entry && !entry.settled;
  }

  /**
   * @description List the interactions this server can answer, oldest first
   * @summary Only rows this instance waits for are listed: an answer to any
   * other wakes nobody. Rows left by a dead server, or past their limit, are
   * settled on the way (see {@link sweep}).
   * @param {string} [sessionId] - restrict to one session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<InteractionSnapshot[]>} the answerable snapshots.
   */
  async listPending(
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot[]> {
    const { log } = (await this.logCtx(args, "listPending", true)).for(
      this.listPending
    );
    await this.ensureReady();
    await this.sweep(...args);
    const pending = this.answerable(sessionId);
    log.debug(`Reporting ${pending.length} pending harness interaction(s)`);
    return pending;
  }

  /**
   * @description What {@link listPending} reports, without settling the rows left behind
   * @summary Reads memory only, so it also works before the service starts and after it stops.
   * @param {string} [sessionId] - restrict to one session.
   * @returns {InteractionSnapshot[]} the answerable snapshots, oldest first.
   */
  answerable(sessionId?: string): InteractionSnapshot[] {
    return [...this.pending.values()]
      .filter((entry) => !entry.settled)
      .map((entry) => entry.row)
      .filter((row) => !sessionId || row.sessionId === sessionId)
      .sort((left, right) => left.createdAt - right.createdAt)
      .map((row) => toInteractionSnapshot(row));
  }

  /**
   * @description Ask the user and wait for the answers
   * @param {string} sessionId - session that asks.
   * @param {Array<InteractionQuestion>} questions - the questions, in order.
   * @param {InteractionWaitOptions} [options] - wait limit and abort signal.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<InteractionQuestionResult>} the ordered answers.
   * @throws {InteractionDelegatedError} when a sub-agent asks.
   * @throws {InteractionValidationError} when the questions are malformed.
   * @throws {QuestionUnavailableError} when no attached surface can answer.
   * @throws {InteractionCancelledError} when the question ends without an answer.
   */
  /**
   * @description Whether a question of this session can reach a person
   * @summary Reuses the checks of {@link askQuestions}: an attached surface must
   * be able to answer and the session must not be a live delegated child.
   * @param {string} sessionId - session that would ask.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<boolean>} true when the card can be shown and answered.
   * @method
   */
  async canAskQuestions(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = (await this.logCtx(args, "canAskQuestions", true)).for(
      this.canAskQuestions
    );
    if (this.surfaces === 0) {
      log.debug(`No surface can answer a question of session "${sessionId}"`);
      return false;
    }
    try {
      await this.assertQuestionsAllowed(sessionId, ...args);
      return true;
    } catch (error: unknown) {
      if (error instanceof InteractionDelegatedError) {
        log.debug(`Session "${sessionId}" cannot ask the user: delegated caller`);
        return false;
      }
      throw error;
    }
  }

  async askQuestions(
    sessionId: string,
    questions: InteractionQuestion[],
    options: InteractionWaitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionQuestionResult> {
    const { log } = (await this.logCtx(args, "askQuestions", true)).for(
      this.askQuestions
    );
    await this.assertQuestionsAllowed(sessionId, ...args);
    const normalized = normalizeQuestions(questions);
    if (this.surfaces === 0) throw new QuestionUnavailableError();
    const interaction = await this.create(
      {
        sessionId,
        kind: "question",
        payload: { questions: normalized },
        timeoutMs: options.timeoutMs,
        signal: options.signal,
      },
      ...args
    );
    try {
      const settled = await this.wait(interaction.id, options, ...args);
      if (settled.status === "cancelled") {
        throw new InteractionCancelledError(
          `Harness question interaction "${interaction.id}" ended: ${settled.reason ?? "cancelled"}`,
          settled.endReason ?? "cancelled"
        );
      }
      const answers = Array.isArray(settled.answer?.answers)
        ? settled.answer!.answers
        : [];
      log.info(
        `Harness question interaction "${interaction.id}" answered with ${answers.length} answer(s)`
      );
      return { answers };
    } catch (error: unknown) {
      if (error instanceof InteractionCancelledError) throw error;
      throw asHarnessError(
        error,
        `Harness question interaction "${interaction.id}" failed`,
        "QuestionError"
      );
    }
  }

  async requestApproval(
    input: ApprovalRequestInput,
    ...args: MaybeContextualArg<any>
  ): Promise<ApprovalDecision> {
    const { log } = (await this.logCtx(args, "requestApproval", true)).for(
      this.requestApproval
    );
    if (!isNonEmptyString(input?.sessionId)) {
      throw new ApprovalUnavailableError(
        "An approval request requires a session id"
      );
    }
    if (!isNonEmptyString(input.toolName)) {
      throw new InteractionValidationError(
        "An approval request requires the tool name"
      );
    }
    const interaction = await this.create(
      {
        sessionId: input.sessionId,
        kind: "approval",
        payload: {
          toolName: input.toolName,
          toolDescription: input.toolDescription,
          arguments: input.arguments ?? {},
          reason: input.reason,
        },
        timeoutMs: input.timeoutMs,
        reason: input.reason,
        signal: input.signal,
      },
      ...args
    ).catch((error: unknown) => {
      // The server is stopping: no decision will come.
      throw error instanceof InteractionCancelledError
        ? new ApprovalUnavailableError(error.message)
        : error;
    });
    try {
      const settled = await this.wait(
        interaction.id,
        { timeoutMs: input.timeoutMs, signal: input.signal },
        ...args
      );
      if (settled.status === "approved") {
        log.info(
          `Approved tool "${input.toolName}" in session "${input.sessionId}"`
        );
        return { approved: true };
      }
      if (settled.status === "rejected") {
        log.info(
          `Rejected tool "${input.toolName}" in session "${input.sessionId}"`
        );
        return {
          approved: false,
          reason: settled.reason ?? "approval rejected by the user",
        };
      }
      throw new ApprovalUnavailableError(
        `Approval interaction "${interaction.id}" ended as ${settled.status}`
      );
    } catch (error: unknown) {
      if (error instanceof ApprovalUnavailableError) throw error;
      throw new ApprovalUnavailableError(
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  async handleApproval(
    request: ToolApprovalRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ApprovalDecision> {
    if (!isNonEmptyString(request?.sessionId)) {
      throw new ApprovalUnavailableError(
        `Cannot request approval for tool "${request?.tool?.name}" without a session id`
      );
    }
    return this.requestApproval(
      {
        sessionId: request.sessionId,
        toolName: request.tool.name,
        toolDescription: request.tool.description,
        arguments: request.call?.args ?? {},
        reason: `tool "${request.tool.name}" requires approval`,
        signal: request.signal,
      },
      ...args
    );
  }

  /**
   * @description End every open interaction as `stopped` and refuse new ones
   * @summary The first step of a server close, so that nothing the close waits
   * for is itself waiting for a person. {@link initialize} accepts again.
   * @returns {Promise<void>} resolves once every waiter was woken.
   */
  async stop(): Promise<void> {
    const { log } = (await this.logCtx([], "stop", true)).for(this.stop);
    this.stopping = true;
    for (const end of [...this.openings]) end();
    for (const entry of [...this.pending.values()]) {
      const { id } = entry.row;
      try {
        await this.cancelInternal(id, "server stopped", "stopped");
      } catch (error: unknown) {
        log.warn(`Failed to settle harness interaction "${id}" on stop`, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      // An answer being stored wakes its waiter by itself.
      if (this.hasLiveWaiter(id) && !this.ending.has(id)) this.abandon(entry);
    }
    if (this.creating.size > 0) {
      await Promise.allSettled([...this.creating]);
    }
    if (this.closing.size > 0) {
      await this.within(Promise.allSettled([...this.closing]));
      this.closing.clear();
    }
  }

  async dispose(): Promise<void> {
    await this.stop();
    for (const entry of [...this.pending.values()]) this.abandon(entry);
    this.pending.clear();
    this.instanceToken = randomUUID();
    this.releasePersistence();
  }

  /** Wake a waiter whose row could not be settled. */
  private abandon(entry: PendingInteraction): void {
    entry.settled = true;
    this.cleanup(entry);
    entry.reject(
      new InteractionCancelledError(
        `Harness interaction "${entry.row.id}" stopped because the server stopped`,
        "stopped"
      )
    );
  }

  private async assertQuestionsAllowed(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    let session;
    try {
      session = await this.sessions.getSession(sessionId, ...args);
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) return;
      throw error;
    }
    if (
      session?.origin &&
      DELEGATED_SESSION_ORIGINS.has(session.origin)
    ) {
      throw new InteractionDelegatedError(
        "human interaction is unavailable while the calling agent is owned by another live agent; include the unresolved question or decision in the child agent's final result for its parent"
      );
    }
  }

  /**
   * Read what other servers of the data root stored; the fs adapter reads the
   * disk at boot only. A settled row never changes again and a row waited for
   * here changes only here, so both are skipped, before and after the read: a
   * write of this process during it must not be undone in the cache.
   */
  private async loadForeignRows(idPrefix = ""): Promise<void> {
    const store = asFsStore(this.adapter);
    if (!store) return;
    const table = Model.tableName(Interaction);
    await loadRecords(store, table, idPrefix, (id) => {
      const status = store.client.get(table)?.get(id)?.status;
      return this.pending.has(id) || (!!status && status !== "pending");
    });
  }

  /**
   * Settle the pending rows that are over, whichever server opened them. Calls
   * at the same time share one run, and a failure never hides the open rows.
   */
  private sweep(...args: MaybeContextualArg<any>[]): Promise<void> {
    this.sweeping ??= this.settleOverRows(...args).finally(() => {
      this.sweeping = undefined;
    });
    return this.sweeping;
  }

  private async settleOverRows(
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "sweep", true)).for(
      this.settleOverRows
    );
    const warn = (what: string, error: unknown): void =>
      log.warn(what, {
        error: error instanceof Error ? error.message : String(error),
      });
    let rows: Interaction[];
    try {
      await this.loadForeignRows();
      rows = await this.pendingRows(...args);
    } catch (error: unknown) {
      warn("Could not read pending interactions", error);
      return;
    }
    for (const row of rows) {
      try {
        await this.settleIfOver(row, ...args);
      } catch (error: unknown) {
        warn(`Failed to settle harness interaction "${row.id}"`, error);
      }
    }
  }

  private async pendingRows(
    ...args: MaybeContextualArg<any>[]
  ): Promise<Interaction[]> {
    const cached = asFsStore(this.adapter)?.client.get(
      Model.tableName(Interaction)
    );
    if (!cached) {
      return (await this.repo()
        .select()
        .where(Condition.attr<Interaction>("status").eq("pending"))
        .execute(...args)) as Interaction[];
    }
    // A query of the fs adapter rebuilds every row, and the page lists every 1.5 s.
    const ids = [...cached]
      .filter(([, record]) => record.status === "pending")
      .map(([id]) => String(id));
    return Promise.all(ids.map((id) => this.repo().read(id, ...args)));
  }

  /**
   * Settle a pending row whose waiter is proven dead or whose limit passed.
   * A row alive in another server is left to it, also past its limit: its own
   * timer ends it. A row nobody can judge ends only by its limit.
   * ponytail: two servers may settle one dead row at the same moment and log its
   * end twice; harmless, a claim file would prevent it.
   */
  private async settleIfOver(
    row: Interaction,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const expired = row.expiresAt !== undefined && row.expiresAt <= Date.now();
    if (this.pending.has(row.id)) {
      if (!expired) return;
      await this.cancelInternal(
        row.id,
        "interaction timed out",
        "timed_out",
        ...args
      );
      return;
    }
    const state = await this.waiterState(row);
    if (state === "alive" || (state === "unknown" && !expired)) return;
    if (!this.claim(row.id)) return;
    if (state === "dead") {
      await this.cancelRow(row, "server stopped", "stopped", undefined, ...args);
    } else {
      await this.cancelRow(
        row,
        "interaction timed out",
        "timed_out",
        undefined,
        ...args
      );
    }
  }

  /** What can be proven about the server that waits for a row. */
  private async waiterState(row: Interaction): Promise<OwnerState> {
    // A row of an older version has no waiter, or one without the boot and the
    // pid namespace: it proves nothing.
    const owner = parseLockOwner(JSON.stringify(row.waiter ?? null));
    if (!owner) return "unknown";
    // Being opened right now, not yet in the pending map.
    if (owner.token === this.instanceToken) return "alive";
    const state = await ownerState(owner);
    if (state === "unknown") {
      const store = asFsStore(this.adapter);
      const folder = store?.getTablePath(Model.tableName(Interaction));
      return folder && (await endedBeforeReboot(owner, folder))
        ? "dead"
        : "unknown";
    }
    // This very process, but a run of the service that was disposed.
    return state === "alive" && owner.pid === process.pid ? "dead" : state;
  }

  private normalizePayload(
    kind: InteractionKind,
    payload: InteractionCreateInput["payload"]
  ): InteractionCreateInput["payload"] {
    if (kind === "question") {
      return { questions: normalizeQuestions(payload?.questions) };
    }
    if (!isNonEmptyString(payload?.toolName)) {
      throw new InteractionValidationError(
        "An approval interaction requires the tool name"
      );
    }
    return {
      toolName: payload.toolName,
      ...(payload.toolDescription !== undefined
        ? { toolDescription: payload.toolDescription }
        : {}),
      arguments: payload.arguments ?? {},
      ...(payload.reason !== undefined ? { reason: payload.reason } : {}),
    };
  }

  private resolveTimeout(
    kind: InteractionKind,
    requested?: number
  ): number {
    if (requested !== undefined) {
      if (!Number.isFinite(requested) || requested < 0) {
        throw new InteractionValidationError(
          "Interaction timeoutMs must be a non-negative number"
        );
      }
      return requested;
    }
    const config = { ...DEFAULT_INTERACTION_CONFIG, ...this.config };
    return kind === "approval"
      ? config.approvalTimeoutMs
      : config.questionTimeoutMs;
  }

  /**
   * Store the pending event of a newly created row, trying again for a short
   * window, and show the row from the moment the event is in the log: the log
   * publishes it before anyone can ask for the list, whatever its listeners take.
   * Until then nothing lists the row or marks the session as waiting. The end of
   * the window, a cancel or a stop ends the opening at once, also with an append
   * running; an event that is, or may be, in the log is then closed there.
   */
  private async openCreated(
    row: Interaction,
    signal: AbortSignal | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    let state: "storing" | "shown" | "over" = "storing";
    let logged = false;
    let wake = (): void => undefined;
    let finish!: (error?: Error) => void;
    const outcome = new Promise<void>((resolve, reject) => {
      finish = (error) => (error ? reject(error) : resolve());
    });
    const giveUp = (error: Error, reason: string, endReason: InteractionEndReason): void => {
      if (state !== "storing") return;
      state = "over";
      this.endRow(row, reason, endReason);
      wake();
      finish(error);
    };
    const inLog = (): void => {
      if (logged) return;
      logged = true;
      if (state === "over") {
        this.settleLater(this.record(row, ...args));
        return;
      }
      state = "shown";
      this.pendingEntry(row);
      this.publishInteractionEvent(row, ...args);
      finish();
    };
    const onStop = (): void =>
      giveUp(new InteractionCancelledError("The server is stopping", "stopped"), "server stopped", "stopped");
    const onAbort = (): void => {
      const end = this.abortEnd(signal);
      giveUp(
        new InteractionCancelledError(
          end.endReason === "stopped"
            ? "The server is stopping"
            : "The interaction request was aborted",
          end.endReason
        ),
        end.reason,
        end.endReason
      );
    };
    const timer = setTimeout(
      () => giveUp(this.eventNotStored(row.kind), "interaction event could not be stored", "cancelled"),
      INTERACTION_EVENT_RETRY_WINDOW_MS
    );
    this.openings.add(onStop);
    signal?.addEventListener("abort", onAbort, { once: true });
    const published = this.bus
      .observable<SessionEvent>(SESSION_EVENT_CHANNEL)
      .subscribe((event) => {
        if (this.opensRow(event, row)) inLog();
      });
    const store = async (): Promise<void> => {
      // `undefined`: the log could not be read, so the event may be there and is never appended again.
      let stored: boolean | undefined = false;
      while (state === "storing") {
        if (stored === false) {
          try {
            await this.appendInteractionEvent(row, ...args);
            return inLog();
          } catch {
            // The append may have reached the log and only its reply failed.
          }
        }
        if (logged) return;
        stored = await this.interactionEventStored(row, ...args);
        if (stored) return inLog();
        if (state !== "storing") break;
        await new Promise<void>((resolve) => {
          const pause = setTimeout(resolve, INTERACTION_EVENT_RETRY_DELAY_MS);
          wake = () => {
            clearTimeout(pause);
            resolve();
          };
        });
      }
      if (stored === undefined) inLog();
    };
    if (this.stopping) onStop();
    else if (signal?.aborted) onAbort();
    const storing = store().finally(() => published.unsubscribe());
    try {
      await outcome;
    } catch (error: unknown) {
      this.settleLater(storing);
      const forgotten = this.forgetCreated(row, ...args);
      this.settleLater(forgotten);
      await this.within(forgotten);
      throw error;
    } finally {
      clearTimeout(timer);
      this.openings.delete(onStop);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  private eventNotStored(kind: InteractionKind): Error {
    return kind === "approval"
      ? new ApprovalUnavailableError(
          "The approval request could not be shown to the user, nobody approved it."
        )
      : new InteractionError(
          "The question could not be shown to the user, nobody answered.",
          "InteractionEventError",
          503
        );
  }

  /** Follow work that nobody waits for; {@link stop} gives it a moment. */
  private settleLater(work: Promise<unknown>): void {
    const settled: Promise<unknown> = work
      .catch(() => undefined)
      .finally(() => this.closing.delete(settled));
    this.closing.add(settled);
  }

  /** Wait for work, but not longer than a store that does not answer deserves. */
  private async within(work: Promise<unknown>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      work.catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, INTERACTION_CLOSE_GRACE_MS);
      }),
    ]);
    clearTimeout(timer);
  }

  /** Whether an event of the log is the one that opens this row. */
  private opensRow(event: SessionEvent, row: Interaction): boolean {
    return (
      event.type === interactionEventType(row.kind, "pending") &&
      (event.payload as Record<string, any> | undefined)?.interaction?.id === row.id
    );
  }

  /** Whether the pending event of the row is in the log; `undefined` when the log cannot be read. */
  private async interactionEventStored(
    row: Interaction,
    ...args: MaybeContextualArg<any>[]
  ): Promise<boolean | undefined> {
    try {
      const events = await this.sessions.history(row.sessionId, ...args);
      return events.some((event) => this.opensRow(event, row));
    } catch (error: unknown) {
      return error instanceof SessionNotFoundError ? false : undefined;
    }
  }

  private endRow(row: Interaction, reason: string, endReason: InteractionEndReason): void {
    row.status = "cancelled";
    row.reason = reason;
    row.endReason = endReason;
    row.answer = { cancelled: true };
    row.updatedAt = Date.now();
  }

  /** Stores the end of a row that was never shown, so that a restart does not list it. */
  private async forgetCreated(
    row: Interaction,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    try {
      await this.repo().update(row, ...args);
    } catch {
      try {
        await this.repo().delete(row.id, ...args);
      } catch {
        // Neither works; the next start of the server ends it.
      }
    }
    notifySessionLive(this.bus, row.sessionId);
  }

  private async appendInteractionEvent(
    row: Interaction,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const type = interactionEventType(row.kind, row.status);
    const snapshot = toInteractionSnapshot(row);
    try {
      await this.sessions.append(
        row.sessionId,
        type,
        { interaction: snapshot },
        ...args
      );
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        `Failed to append harness interaction event "${type}"`,
        "InteractionEventError"
      );
    }
  }

  private publishInteractionEvent(
    row: Interaction,
    ...args: MaybeContextualArg<any>[]
  ): void {
    const type = interactionEventType(row.kind, row.status);
    const snapshot = toInteractionSnapshot(row);
    void this.bus
      .dispatch(
        INTERACTION_LIVE_CHANNEL,
        { type, sessionId: row.sessionId, interaction: snapshot },
        ...args
      )
      .catch(() => undefined);
  }

  private async record(
    row: Interaction,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    await this.appendInteractionEvent(row, ...args);
    this.publishInteractionEvent(row, ...args);
  }

  private pendingEntry(row: Interaction): PendingInteraction {
    const existing = this.pending.get(row.id);
    if (existing) return existing;
    const entry: PendingInteraction = {
      row,
      resolve: () => undefined,
      reject: () => undefined,
      settled: false,
    };
    this.pending.set(row.id, entry);
    notifySessionLive(this.bus, row.sessionId);
    return entry;
  }

  private settle(row: Interaction): void {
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
    if (this.pending.delete(entry.row.id)) {
      notifySessionLive(this.bus, entry.row.sessionId);
    }
  }

  private repo(): ModelService<Interaction> {
    if (!this.persistence) {
      throw new InteractionError(
        "Harness interaction service is not initialized"
      );
    }
    return this.persistence;
  }

  private async ensureReady(): Promise<void> {
    if (this.persistence) return;
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error: unknown) => {
        this.initializing = undefined;
        throw error;
      });
    }
    await this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const config = { ...DEFAULT_INTERACTION_CONFIG, ...this.config };
    if (config.adapter !== "fs" && config.adapter !== "ram") {
      throw new InteractionError(
        `Unsupported interaction adapter "${config.adapter}"; expected "fs" or "ram"`,
        "InteractionConfigError",
        400
      );
    }
    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(config.alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    if (
      adapter &&
      this.adapterRequested &&
      adapter.flavour !== config.adapter
    ) {
      throw new InteractionError(
        `Adapter alias "${config.alias}" is already bound to flavour "${adapter.flavour}", not "${config.adapter}"`,
        "InteractionConfigError",
        400
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(config);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;
    const repository = Repository.forModel<Interaction, Repo<Interaction>>(
      Interaction,
      adapter.alias
    );
    this.persistence = new AdapterBoundModelService(Interaction, repository);
  }

  private async createAdapter(
    config: Required<InteractionServiceConfig>
  ): Promise<Adapter<any, any, any, any>> {
    if (config.adapter === "ram") {
      const { RamAdapter } = await import("@decaf-ts/core/ram");
      const adapter = new RamAdapter({ user: "harness" }, config.alias);
      await adapter.initialize();
      return adapter;
    }
    const { HarnessFilesystemAdapter } = await import(
      "../persistence/HarnessFilesystemAdapter"
    );
    const adapter = new HarnessFilesystemAdapter(
      {
        user: "harness",
        rootDir: config.root,
        watch: config.watch,
      },
      config.alias
    );
    await adapter.initialize();
    return adapter;
  }

  private releasePersistence(): void {
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.persistence = undefined;
    this.initializing = undefined;
  }
}
