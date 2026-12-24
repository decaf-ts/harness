import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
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
import { EventBus } from "../events/EventBus";
import {
  INTERACTION_LIVE_CHANNEL,
  interactionEventType,
} from "../events/interaction-events";
import { SessionSecretService } from "./SessionSecretService";
import { asHarnessError } from "../../../shared/errors";
import type { SessionLogService } from "../session/SessionLogService";
import type { ToolApprovalRequest } from "../tools/pipeline";
import {
  ApprovalUnavailableError,
  InteractionCancelledError,
  InteractionConflictError,
  InteractionError,
  InteractionNotFoundError,
  InteractionValidationError,
} from "./errors";
import {
  Interaction,
  toInteractionSnapshot,
} from "./models";
import {
  INTERACTION_KINDS,
  type ApprovalDecision,
  type ApprovalRequestInput,
  type InteractionAuthorization,
  type InteractionCreateInput,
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
  questionTimeoutMs?: number;
  approvalTimeoutMs?: number;
}

export const DEFAULT_INTERACTION_CONFIG: Required<InteractionServiceConfig> = {
  adapter: "fs",
  root: "./harness/.harness/data",
  alias: "harness-interactions",
  watch: false,
  questionTimeoutMs: 300_000,
  approvalTimeoutMs: 300_000,
};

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
    this.releasePersistence();
    log.info("Initializing harness interaction service", {
      adapter: this.config.adapter ?? DEFAULT_INTERACTION_CONFIG.adapter,
      alias: this.config.alias ?? DEFAULT_INTERACTION_CONFIG.alias,
    });
    await this.ensureReady();
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  async create(
    input: InteractionCreateInput,
    ...args: MaybeContextualArg<any>
  ): Promise<Interaction> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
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
    const payload = this.normalizePayload(input.kind, input.payload);
    const now = Date.now();
    const timeoutMs = this.resolveTimeout(input.kind, input.timeoutMs);
    const row = new Interaction({
      id: input.id ?? randomUUID(),
      sessionId: input.sessionId,
      kind: input.kind,
      status: "pending",
      payload,
      reason: input.reason,
      createdAt: now,
      updatedAt: now,
      ...(timeoutMs > 0 ? { expiresAt: now + timeoutMs } : {}),
    });
    const created = await this.repo().create(row, ...args);
    this.pendingEntry(created);
    await this.record(created, ...args);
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
      if (options.signal.aborted) {
        await this.cancel(id, "request aborted", ...args).catch(() => undefined);
        throw new InteractionCancelledError(
          `Harness interaction "${id}" was aborted`
        );
      }
      entry.signal = options.signal;
      entry.abortListener = () => {
        void this.cancel(id, "request aborted", ...args).catch(() => undefined);
      };
      options.signal.addEventListener("abort", entry.abortListener, {
        once: true,
      });
    }
    const timeoutMs = this.resolveTimeout(entry.row.kind, options.timeoutMs);
    if (timeoutMs > 0) {
      entry.timer = setTimeout(() => {
        void this.cancel(id, "interaction timed out", ...args).catch(
          () => undefined
        );
      }, timeoutMs);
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
    const answer = submission?.answer ?? {};
    let status: InteractionStatus;
    let storedAnswer: Record<string, any>;
    if (row.kind === "approval") {
      if (typeof answer.approved !== "boolean") {
        throw new InteractionValidationError(
          `Approval interaction "${id}" requires a boolean answer.approved`
        );
      }
      status = answer.approved ? "approved" : "rejected";
      storedAnswer = { approved: answer.approved };
      const authorization = submission?.authorization;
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
      const answers = await this.secrets.capture(
        row.sessionId,
        questions,
        validateQuestionAnswers(questions, answer.answers),
        ...args
      );
      status = "answered";
      storedAnswer = { answers };
    }
    row.status = status;
    row.answer = storedAnswer;
    // It could repeat the value.
    const secret = row.payload?.questions?.some((question) => question.secret);
    if (submission?.reason && !secret) row.reason = submission.reason;
    row.updatedAt = Date.now();
    const updated = await this.repo().update(row, ...args);
    await this.record(updated, ...args);
    this.settle(updated);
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
    if (row.kind === "approval" && authorization) {
      const actor = authorization.actor.trim();
      if (!actor) {
        throw new InteractionValidationError(
          `Approval interaction "${id}" requires a verified actor`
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
    await this.record(updated, ...args);
    this.settle(updated);
    log.info(`Cancelled harness ${row.kind} interaction "${id}"`, { reason });
    return toInteractionSnapshot(updated);
  }

  async listPending(
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionSnapshot[]> {
    const { log } = (await this.logCtx(args, "listPending", true)).for(
      this.listPending
    );
    await this.ensureReady();
    const query = this.repo().select();
    const rows = (await (sessionId
      ? query
          .where(Condition.attr<Interaction>("sessionId").eq(sessionId))
          .execute(...args)
      : query.execute(...args))) as Interaction[];
    const pending = rows
      .filter((row) => row.status === "pending")
      .sort((left, right) => left.createdAt - right.createdAt)
      .map((row) => toInteractionSnapshot(row));
    log.debug(`Reporting ${pending.length} pending harness interaction(s)`);
    return pending;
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
    const normalized = normalizeQuestions(questions);
    const interaction = await this.create(
      {
        sessionId,
        kind: "question",
        payload: { questions: normalized },
        timeoutMs: options.timeoutMs,
      },
      ...args
    );
    try {
      const settled = await this.wait(interaction.id, options, ...args);
      if (settled.status === "cancelled") {
        throw new InteractionCancelledError(
          `Harness question interaction "${interaction.id}" ended: ${settled.reason ?? "cancelled"}`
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
      },
      ...args
    );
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
      },
      ...args
    );
  }

  async dispose(): Promise<void> {
    for (const entry of [...this.pending.values()]) {
      this.cleanup(entry);
      entry.reject(
        new InteractionCancelledError(
          `Harness interaction "${entry.row.id}" was disposed`
        )
      );
    }
    this.pending.clear();
    this.releasePersistence();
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

  private async record(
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
    void this.bus
      .dispatch(
        INTERACTION_LIVE_CHANNEL,
        { type, sessionId: row.sessionId, interaction: snapshot },
        ...args
      )
      .catch(() => undefined);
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
    this.pending.delete(entry.row.id);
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
    const { FilesystemAdapter } = await import("@decaf-ts/core/fs");
    const adapter = rehydrateAdapterDates(
      new FilesystemAdapter(
        {
          user: "harness",
          rootDir: config.root,
          watch: config.watch,
        },
        config.alias
      )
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
