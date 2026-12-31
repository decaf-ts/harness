import type { ChildProcess } from "node:child_process";
import { ProvidersError } from "../../../shared/errors";
import type {
  CliChunk,
  CliConversation,
  CliImage,
  CliRequest,
} from "../CliDriver";
import { questionUnavailable } from "../CliGate";
import { resolveWorkspaceGit } from "../git-folder";
import { hidden } from "../hidden";
import { isNarrower, type CliPermission } from "../permission";
import {
  createCodexActivityState,
  itemActivityLines,
  planActivityLines,
  type CodexActivityState,
} from "./activity";
import {
  codexDecision,
  codexElicitationAnswer,
  commandApprovalCall,
  legacyDenied,
  mcpApprovalCall,
  patchApprovalCall,
} from "./approvals";
import {
  activeCodexHome,
  codexHasRules,
  codexIsolationConfig,
  codexMcpServerNames,
  codexServerConfig,
  codexTrustsFolder,
  prepareCodexHome,
  readCodexConfig,
} from "./computer";
import { codexEnvironment } from "./environment";
import {
  codexPermissionProfile,
  codexRequestMode,
  codexThreadAccess,
  codexTurnModeOverrides,
} from "./permission";
import {
  codexAdviceAnswers,
  codexAnswers,
  codexAsyncAnswerText,
  codexAsyncQuestions,
  codexQuestions,
  NO_USER_TO_ASK,
  QUESTION_NOT_ANSWERED,
  type CodexQuestion,
} from "./questions";
import {
  CodexRequestError,
  CodexServer,
  handshake,
  type CodexServerAnswer,
  type CodexServerHandlers,
} from "./server";

/** Longest wait for a stopped turn to end by itself before its process group ends. */
const INTERRUPT_GRACE_MS = 5_000;
/** Text of the turn that goes on in the same thread after its mode got narrower. */
const CONTINUE_AFTER_MODE_CHANGE =
  "The permission mode changed. Continue from where you stopped.";
/** Why a message is refused while the home has command rules the harness cannot see. */
const RULES_REFUSAL =
  "Codex command rules in this home can approve commands without asking the harness. Use a profile of the harness, or another mode, to answer this message.";

/** Token totals of a thread as Codex reports them. */
interface Totals {
  input: number;
  cached: number;
  output: number;
  cacheWrite: number;
}

const ZERO: Totals = { input: 0, cached: 0, output: 0, cacheWrite: 0 };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Totals of one `TokenUsageBreakdown`; `undefined` when it carries no numbers. */
function totalsOf(value: unknown): Totals | undefined {
  const bag = record(value);
  const input = number(bag["inputTokens"]);
  const output = number(bag["outputTokens"]);
  const cached = number(bag["cachedInputTokens"]);
  const cacheWrite = number(bag["cacheWriteInputTokens"]);
  if (input === undefined && output === undefined && cached === undefined) return undefined;
  return {
    input: input ?? 0,
    cached: cached ?? 0,
    output: output ?? 0,
    cacheWrite: cacheWrite ?? 0,
  };
}

function minus(total: Totals, base: Totals): Totals {
  const clamp = (value: number): number => (value > 0 ? value : 0);
  return {
    input: clamp(total.input - base.input),
    cached: clamp(total.cached - base.cached),
    output: clamp(total.output - base.output),
    cacheWrite: clamp(total.cacheWrite - base.cacheWrite),
  };
}

/** The id of a thread in a `thread/start` or `thread/resume` result. */
function threadIdOf(result: unknown): string | undefined {
  return text(record(record(result)["thread"])["id"]);
}

/** A queue of chunks that ends when the turn ends. */
class ChunkQueue<T> {
  private readonly items: T[] = [];
  private readonly waiting: Array<(result: IteratorResult<T>) => void> = [];
  private done = false;

  push(item: T): void {
    if (this.done) return;
    const waiter = this.waiting.shift();
    if (waiter) waiter({ value: item, done: false });
    else this.items.push(item);
  }

  close(): void {
    if (this.done) return;
    this.done = true;
    for (const waiter of this.waiting.splice(0)) {
      waiter({ value: undefined as unknown as T, done: true });
    }
  }

  next(): Promise<IteratorResult<T>> {
    const item = this.items.shift();
    if (item !== undefined) return Promise.resolve({ value: item, done: false });
    if (this.done) return Promise.resolve({ value: undefined as unknown as T, done: true });
    return new Promise((resolve) => this.waiting.push(resolve));
  }
}

/** How one message failed. */
export interface CodexFailure {
  error: ProvidersError;
  /** Whether the person already saw something of it, or a tool of it was decided. */
  shown: boolean;
  /** Whether it was stopped, so it is not sent again. */
  stopped: boolean;
  /** Whether the stored thread was lost and a new one may take the message. */
  lost?: boolean;
}

/** The message being answered, or the last one. */
interface Turn {
  request: CliRequest;
  queue: ChunkQueue<CliChunk>;
  shown: boolean;
  done?: boolean;
  stopped?: string;
  /** Whether the thread was started by this answer, so its history is sent. */
  fresh: boolean;
  /** Whether `thread/resume` failed, so the thread is lost. */
  lost?: boolean;
  turnId?: string;
  completion?: { status: string; error?: string };
  failure?: Error;
  lastError?: string;
  baseline?: Totals;
  baselineSet: boolean;
  latest?: Totals;
  /** `fileChange` items of this answer, by id, for a later patch approval. */
  items: Map<string, Record<string, unknown>>;
  abort: AbortController;
  signal: AbortSignal;
  interruptSent: boolean;
  interruptPending: boolean;
  grace?: NodeJS.Timeout;
  /** Per-answer activity lines and their limits. */
  activity: CodexActivityState;
  /** What the mode of the chat lets Codex do for this answer. */
  mode: CliPermission;
  /** Questions of the program waiting for the person, without blocking the turn. */
  openAsks: number;
  /** Whether the current turn of the program already completed, with questions still open. */
  turnFinished: boolean;
  /** Whether the turn is being interrupted to go on in the same thread with a narrower mode. */
  restartForMode?: boolean;
  nextMode?: CliPermission;
  /** Async question items already shown. */
  askedItems: Set<string>;
  /** Texts to steer the running turn with once its turn id is known. */
  pendingSteers: string[];
  /** Turn ids replaced after a mode change or a refused steer; their late events are ignored. */
  retiredTurns: Set<string>;
  pauseLimit(): void;
  resumeLimit(): void;
  stop(reason: string): void;
  fail(error: Error): void;
}

/**
 * Refuses a message in `read-only` and `ask` when the home in use has command rule files: Codex
 * would run a command they allow without asking the harness. The text says why and the two ways
 * out: a profile of the harness, or another approval mode.
 */
async function refuseRules(request: CliRequest): Promise<void> {
  if (!request.conversation) return;
  const mode = request.permission ?? "read-only";
  if (mode !== "read-only" && mode !== "ask") return;
  if (!(await codexHasRules(activeCodexHome(request.config)))) return;
  throw new ProvidersError(RULES_REFUSAL, "CliTurnError", 409);
}

/**
 * @description One `codex app-server` process and the thread it answers
 * @summary The first message starts or resumes the thread; the later ones send another turn to
 * it. The mode of the chat reaches Codex by the table of {@link codexThreadAccess}; every thread
 * carries `approvalsReviewer: "user"`. Deltas of the text and of the reasoning are yielded as
 * they arrive, a message of another thread (a subagent) adds no text and no tokens, and its
 * approvals go to the same gate. Deltas are accompanied by bounded activity lines (`[tool]`,
 * `[task]`, `[plan]`) from the actions of this thread. Blocking questions wait for the person;
 * asynchronous questions show the same card and their answer steers the running turn, or starts
 * one in the same thread when the turn is over. When the mode gets narrower while a message is
 * answered, the next approval follows the new mode and at the next action the turn is
 * interrupted and goes on in the same thread with the new mode. The answer ends with one `usage`
 * of the tokens of this answer alone. Stops and the time limit send `turn/interrupt` and end the
 * process group when the turn is not over five seconds later; the time of an open question does
 * not count and the time of an approval does.
 * @class CodexThread
 * @category Providers
 */
export class CodexThread {
  private threadId?: string;
  private handshaken = false;
  private started = false;
  private active?: Turn;
  private lastTotals?: Totals;
  /** Whether the thread was started with the harness permission profiles. */
  private profileStarted = false;

  /**
   * @param {CliRequest} first - the request that started the process.
   * @param {CodexServer} server - the server of the process.
   * @param {ChildProcess} child - the process, to interrupt and end it.
   */
  constructor(
    private readonly first: CliRequest,
    private readonly server: CodexServer,
    private readonly child: ChildProcess
  ) {}

  /**
   * @description Send a message and give its answer
   * @param {CliRequest} request - the message.
   * @return {AsyncGenerator<CliChunk, CodexFailure | undefined>} the parts of the answer; it
   * returns how it failed, if it did.
   */
  async *answer(request: CliRequest): AsyncGenerator<CliChunk, CodexFailure | undefined> {
    const { config, signal, conversation, prompt, history, images } = request;
    const abort = new AbortController();
    const queue = new ChunkQueue<CliChunk>();
    const answering: Turn = {
      request,
      queue,
      shown: false,
      fresh: false,
      baselineSet: false,
      items: new Map(),
      abort,
      signal: signal ? AbortSignal.any([signal, abort.signal]) : abort.signal,
      interruptSent: false,
      interruptPending: false,
      activity: createCodexActivityState(),
      mode: request.permission ?? "read-only",
      openAsks: 0,
      turnFinished: false,
      askedItems: new Set(),
      pendingSteers: [],
      retiredTurns: new Set(),
      pauseLimit: () => undefined,
      resumeLimit: () => undefined,
      stop: (reason) => {
        if (answering.stopped === undefined) answering.stopped = reason;
        abort.abort(reason);
        queueMicrotask(() => this.interrupt(answering));
      },
      fail: (error) => {
        if (answering.done || answering.completion) return;
        answering.failure ??= error;
        queue.close();
      },
    };
    this.active = answering;
    const minutes = Math.round(config.timeLimitMs / 60_000);
    const overLimit = (): void =>
      answering.stop(`it took longer than its time limit of ${minutes} minutes`);
    let timer: NodeJS.Timeout | undefined;
    let left = config.timeLimitMs;
    let from = 0;
    /** Questions open at the same time: the limit counts again only when the last one ends. */
    let openQuestions = 0;
    const arm = (): void => {
      from = Date.now();
      timer = setTimeout(overLimit, Math.max(0, left));
    };
    const pause = (): void => {
      openQuestions += 1;
      if (openQuestions > 1 || timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      left -= Date.now() - from;
    };
    const resumeLimit = (): void => {
      if (openQuestions > 0) openQuestions -= 1;
      if (openQuestions > 0 || timer !== undefined || answering.done || answering.stopped !== undefined) {
        return;
      }
      if (left <= 0) {
        overLimit();
        return;
      }
      arm();
    };
    answering.pauseLimit = pause;
    answering.resumeLimit = resumeLimit;
    arm();
    const onAbort = (): void =>
      answering.stop(typeof signal?.reason === "string" ? signal.reason : "it was stopped");
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });

    let thrown: string | undefined;
    try {
      if (answering.stopped === undefined && !this.handshaken) {
        await handshake(this.server);
        this.handshaken = true;
      }
      if (answering.stopped === undefined && !this.started) {
        await this.openThread(answering);
        if (conversation && this.threadId) yield { type: "session", id: this.threadId };
      }
      if (answering.stopped === undefined && this.threadId) {
        const content = answering.fresh && history ? `${history}\n\n${prompt}` : prompt;
        this.startTurn(answering, content, images ?? []);
        // Not a `for await`: leaving one early must not end the queue of the next message.
        for (;;) {
          const { value, done } = await queue.next();
          if (done) break;
          if (value.type === "text" || value.type === "reasoning") answering.shown = true;
          yield value;
        }
      }
    } catch (error: unknown) {
      answering.failure ??= error instanceof Error ? error : new Error(String(error));
      thrown = error instanceof Error ? error.message : String(error);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (answering.grace !== undefined) clearTimeout(answering.grace);
      signal?.removeEventListener("abort", onAbort);
      answering.done = true;
      if (this.active === answering) this.active = undefined;
    }

    const failure = (message: string): CodexFailure => ({
      error: new ProvidersError(hidden(message, config), "CliTurnError", 502),
      shown: answering.shown,
      stopped: answering.stopped !== undefined,
      ...(answering.lost ? { lost: true } : {}),
    });
    if (answering.stopped !== undefined) {
      const failed = failure(`The answer of Codex ended: ${answering.stopped}`);
      Object.assign(failed.error, { stopped: true });
      return failed;
    }
    if (answering.failure !== undefined) {
      return failure(`Codex failed: ${answering.failure.message.slice(0, 2_000)}`);
    }
    if (thrown !== undefined) return failure(`Codex failed: ${thrown.slice(0, 2_000)}`);
    const completion = answering.completion;
    if (!completion) return failure("Codex failed: it ended without an answer");
    if (completion.status === "failed") {
      return failure(`Codex failed: ${(completion.error ?? "the turn failed").slice(0, 2_000)}`);
    }
    if (completion.status !== "completed") {
      return failure(`Codex failed: the turn was ${completion.status}`);
    }
    if (answering.latest) this.lastTotals = answering.latest;
    const delta = minus(answering.latest ?? ZERO, answering.baseline ?? ZERO);
    yield {
      type: "usage",
      inputTokens: Math.max(0, delta.input - delta.cached),
      outputTokens: delta.output,
      cacheReadTokens: delta.cached,
      cacheWriteTokens: delta.cacheWrite,
    };
    return undefined;
  }

  /** Ends the answer in progress at once, also while a question or an approval is open. */
  dispose(reason: string): void {
    const active = this.active;
    if (!active || active.done) return;
    active.stopped ??= reason;
    active.abort.abort(reason);
    active.fail(new CodexRequestError(reason));
  }

  /** A notification of the program. */
  onNotification(method: string, params: Record<string, unknown>): void {
    const active = this.active;
    if (!active || active.done) return;
    const item = record(params["item"]);
    if ((method === "item/started" || method === "item/completed") && item["type"] === "fileChange") {
      const id = text(item["id"]);
      if (id) active.items.set(id, item);
    }
    const from = text(params["threadId"]);
    if (from && from !== this.threadId) return;
    switch (method) {
      case "item/started": {
        for (const line of itemActivityLines(item, active.request.cwd, active.activity)) {
          active.shown = true;
          active.queue.push({ type: "reasoning", text: line });
        }
        if (item["type"] === "agentMessage") this.asyncQuestions(active, item);
        if (
          item["type"] === "commandExecution" ||
          item["type"] === "fileChange" ||
          item["type"] === "mcpToolCall" ||
          item["type"] === "webSearch" ||
          item["type"] === "collabAgentToolCall"
        ) {
          this.checkMode(active);
        }
        return;
      }
      case "item/completed": {
        if (item["type"] === "agentMessage") this.asyncQuestions(active, item);
        return;
      }
      case "turn/plan/updated": {
        for (const line of planActivityLines(params, active.activity)) {
          active.shown = true;
          active.queue.push({ type: "reasoning", text: line });
        }
        return;
      }
      case "item/agentMessage/delta": {
        const delta = text(params["delta"]);
        if (delta) active.queue.push({ type: "text", text: delta });
        return;
      }
      case "item/reasoning/summaryTextDelta":
      case "item/reasoning/textDelta": {
        const delta = text(params["delta"]);
        if (delta) active.queue.push({ type: "reasoning", text: delta });
        return;
      }
      case "thread/tokenUsage/updated": {
        const usage = record(params["tokenUsage"]);
        const total = totalsOf(usage["total"]);
        if (!total) return;
        if (!active.baselineSet) {
          const last = totalsOf(usage["last"]);
          active.baseline = this.lastTotals ?? (last ? minus(total, last) : ZERO);
          active.baselineSet = true;
        }
        active.latest = total;
        return;
      }
      case "turn/started": {
        const id = text(record(params["turn"])["id"]) ?? text(params["turnId"]);
        if (id && !active.retiredTurns.has(id) && (!active.turnId || active.turnId === id)) {
          this.setTurnId(active, id);
        }
        return;
      }
      case "turn/completed": {
        const turn = record(params["turn"]);
        const id = text(turn["id"]) ?? text(params["turnId"]);
        if (id) {
          if (active.retiredTurns.has(id)) return;
          if (active.turnId && active.turnId !== id) return;
          if (!active.turnId) active.turnId = id;
        }
        const status = typeof turn["status"] === "string" ? turn["status"] : "completed";
        const message = text(record(turn["error"])["message"]) ?? active.lastError;
        if (active.grace !== undefined) {
          clearTimeout(active.grace);
          active.grace = undefined;
        }
        if (status === "interrupted" && active.restartForMode) {
          this.restartTurn(active);
          return;
        }
        active.completion = { status, ...(message ? { error: message } : {}) };
        active.turnFinished = true;
        if (active.openAsks === 0) active.queue.close();
        return;
      }
      case "error": {
        if (params["willRetry"] === true) return;
        const message = text(record(params["error"])["message"]);
        if (message) active.lastError = message;
        return;
      }
      default:
        return;
    }
  }

  /** A request of the program; `undefined` answers `-32601`. */
  onRequest(
    method: string,
    params: Record<string, unknown>
  ): CodexServerAnswer | Promise<CodexServerAnswer> | undefined {
    switch (method) {
      case "item/commandExecution/requestApproval":
        return this.commandApproval(params);
      case "item/fileChange/requestApproval":
        return this.patchApproval(params);
      case "item/permissions/requestApproval":
        return { result: { permissions: {}, scope: "turn" } };
      case "mcpServer/elicitation/request":
        return this.mcpElicitation(params);
      case "execCommandApproval":
      case "applyPatchApproval":
        return legacyDenied();
      case "item/tool/requestUserInput":
        return this.userInput(params);
      default:
        return undefined;
    }
  }

  /** The process ended: a turn that was in progress fails with the same reason. */
  onClosed(error: CodexRequestError): void {
    this.active?.fail(error);
  }

  private async commandApproval(params: Record<string, unknown>): Promise<CodexServerAnswer> {
    const active = this.active;
    const gate = active?.request.conversation ? active.request.gate : undefined;
    if (!active || !gate) return { result: { decision: "decline" } };
    // `read-only` and `ask` ask before each command under `untrusted`, without promising that the
    // isolation is removed; `edits` and `auto` under `on-request` only ask for a sandbox retry.
    const withoutIsolation = active.mode === "edits" || active.mode === "auto";
    const call = commandApprovalCall(params, active.signal, withoutIsolation);
    active.shown = true;
    const allowed = await gate(call).then(
      (verdict) => verdict.allowed,
      () => false
    );
    return {
      result: {
        decision: codexDecision(
          allowed,
          active.stopped !== undefined || call.signal?.aborted === true
        ),
      },
    };
  }

  private async patchApproval(params: Record<string, unknown>): Promise<CodexServerAnswer> {
    const active = this.active;
    const itemId = text(params["itemId"]) ?? "";
    const item = active?.items.get(itemId);
    if (!active || !item) return { result: { decision: "decline" } };
    const gate = active.request.conversation ? active.request.gate : undefined;
    if (!gate) return { result: { decision: "decline" } };
    const call = patchApprovalCall(itemId, item, active.signal);
    active.shown = true;
    const allowed = await gate(call).then(
      (verdict) => verdict.allowed,
      () => false
    );
    return {
      result: {
        decision: codexDecision(
          allowed,
          active.stopped !== undefined || call.signal?.aborted === true
        ),
      },
    };
  }

  /**
   * An MCP server request: the MCP tool approval template reaches the gate as a tool and gets
   * its answer back; any other form of an MCP server is cancelled.
   */
  private async mcpElicitation(params: Record<string, unknown>): Promise<CodexServerAnswer> {
    const active = this.active;
    const gate = active?.request.conversation ? active.request.gate : undefined;
    const call = mcpApprovalCall(params, active?.signal);
    if (!active || !call || !gate) {
      return { result: { action: "cancel", content: null, _meta: null } };
    }
    active.shown = true;
    const allowed = await gate(call).then(
      (verdict) => verdict.allowed,
      () => false
    );
    return codexElicitationAnswer(
      allowed,
      active.stopped !== undefined || call.signal?.aborted === true
    );
  }

  private async userInput(params: Record<string, unknown>): Promise<CodexServerAnswer> {
    const listed = codexQuestions(params);
    const advice = (message: string): CodexServerAnswer => ({
      result: { answers: codexAdviceAnswers(listed, message) },
    });
    const active = this.active;
    const ask = active?.request.askUser;
    const blocking = params["isBlocking"] !== false;
    if (!blocking) {
      if (!active || !ask) return advice(NO_USER_TO_ASK);
      active.shown = true;
      this.askAsync(active, listed);
      return { result: { answers: {} } };
    }
    if (!active || !ask) return advice(NO_USER_TO_ASK);
    active.shown = true;
    active.pauseLimit();
    try {
      const answers = await ask(
        listed.map(({ question }) => question),
        active.signal
      );
      if (!answers) return advice(NO_USER_TO_ASK);
      return { result: { answers: codexAnswers(listed, answers) } };
    } catch (error: unknown) {
      return advice(questionUnavailable(error) ? NO_USER_TO_ASK : QUESTION_NOT_ANSWERED);
    } finally {
      active.resumeLimit();
    }
  }

  /** Shows the card of an asynchronous question once for each `agentMessage` item. */
  private asyncQuestions(active: Turn, item: Record<string, unknown>): void {
    const raw = Array.isArray(item["questions"]) ? item["questions"] : [];
    if (raw.length === 0) return;
    const id = text(item["id"]);
    if (id) {
      if (active.askedItems.has(id)) return;
      active.askedItems.add(id);
    }
    const listed = codexAsyncQuestions(item);
    if (listed.length > 0) this.askAsync(active, listed);
  }

  /**
   * Asks the person the questions of a turn that does not wait, without blocking the program, and
   * delivers the answer as input to the running turn (or starts one when the turn is over).
   */
  private askAsync(active: Turn, listed: readonly CodexQuestion[]): void {
    const ask = active.request.askUser;
    if (!ask) {
      void this.deliverAnswer(active, NO_USER_TO_ASK);
      return;
    }
    active.openAsks += 1;
    active.pauseLimit();
    void (async () => {
      let answerText: string;
      try {
        const answers = await ask(
          listed.map(({ question }) => question),
          active.signal
        );
        answerText = answers ? codexAsyncAnswerText(listed, answers) : NO_USER_TO_ASK;
      } catch (error: unknown) {
        answerText = questionUnavailable(error) ? NO_USER_TO_ASK : QUESTION_NOT_ANSWERED;
      }
      try {
        await this.deliverAnswer(active, answerText);
      } finally {
        active.openAsks -= 1;
        active.resumeLimit();
        this.maybeFinish(active);
      }
    })();
  }

  /**
   * Sends the answer of an asynchronous question to the turn, or starts one in the same thread.
   * A refused `turn/steer` means the turn is over: the answer goes to the turn that replaced it,
   * waits for the continuation after a mode change, or starts a new turn itself. Late events of a
   * retired turn are ignored, so its completion cannot close or fail the turn that replaced it.
   */
  private async deliverAnswer(active: Turn, text: string, retried = false): Promise<void> {
    if (!this.threadId || active.done || active.stopped !== undefined) return;
    if (!active.turnFinished && active.turnId) {
      const steering = active.turnId;
      try {
        await this.server.request("turn/steer", {
          threadId: this.threadId,
          expectedTurnId: steering,
          input: [{ type: "text", text }],
        });
        return;
      } catch {
        if (active.done || active.stopped !== undefined) return;
        if (active.restartForMode) {
          active.pendingSteers.push(text);
          return;
        }
        active.retiredTurns.add(steering);
        if (!retried && active.turnId && active.turnId !== steering && !active.turnFinished) {
          return this.deliverAnswer(active, text, true);
        }
      }
    }
    if (!active.turnFinished && !active.turnId) {
      active.pendingSteers.push(text);
      return;
    }
    if (active.turnId) active.retiredTurns.add(active.turnId);
    active.turnFinished = false;
    active.completion = undefined;
    active.turnId = undefined;
    this.startTurn(active, text, [], {});
  }

  private maybeFinish(active: Turn): void {
    if (active.done || active.restartForMode) return;
    if (active.turnFinished && active.openAsks === 0) active.queue.close();
  }

  /** Reads the mode of the chat while a message is answered and follows a narrower one. */
  private checkMode(answering: Turn): void {
    const current = answering.request.currentPermission;
    if (!current || answering.restartForMode) return;
    void current()
      .then((now) => {
        if (answering.done || answering.stopped !== undefined || answering.restartForMode) return;
        if (!isNarrower(now, answering.mode)) return;
        answering.restartForMode = true;
        answering.nextMode = now;
        this.interruptForMode(answering);
      })
      .catch(() => undefined);
  }

  /** Sends `turn/interrupt` once for a mode change, keeping the process. */
  private interruptForMode(answering: Turn): void {
    if ((this.child.exitCode ?? this.child.signalCode) !== null) return;
    if (!answering.turnId) {
      answering.interruptPending = true;
      return;
    }
    if (!answering.interruptSent && this.threadId) {
      answering.interruptSent = true;
      this.server
        .request("turn/interrupt", { threadId: this.threadId, turnId: answering.turnId })
        .catch(() => undefined);
    }
  }

  /** Starts the continuation turn in the same thread with the narrower mode. */
  private restartTurn(answering: Turn): void {
    const next = answering.nextMode;
    if (!next) return;
    if (answering.turnId) answering.retiredTurns.add(answering.turnId);
    answering.restartForMode = false;
    answering.nextMode = undefined;
    answering.completion = undefined;
    answering.turnId = undefined;
    answering.turnFinished = false;
    answering.mode = next;
    const overrides = codexTurnModeOverrides(next, this.profileStarted);
    this.startTurn(answering, CONTINUE_AFTER_MODE_CHANGE, [], overrides);
  }

  private async openThread(answering: Turn): Promise<void> {
    const request = answering.request;
    await prepareCodexHome(request.config);
    const params = await this.threadParams(request);
    this.profileStarted = codexThreadAccess(request).permissions !== undefined;
    if (request.resume) {
      try {
        const result = await this.server.request("thread/resume", {
          threadId: request.resume,
          ...params,
        });
        this.threadId = threadIdOf(result) ?? request.resume;
        this.started = true;
        answering.fresh = false;
      } catch (error: unknown) {
        answering.lost = true;
        throw error;
      }
      return;
    }
    const result = await this.server.request("thread/start", params);
    const id = threadIdOf(result);
    if (!id) throw new CodexRequestError("Codex gave no thread id");
    this.threadId = id;
    this.started = true;
    answering.fresh = true;
  }

  /** What starts or resumes a thread: its cwd, model, access and configuration. */
  private async threadParams(request: CliRequest): Promise<Record<string, unknown>> {
    const { config, cwd, model, agentInstructions, conversation, instructions } = request;
    const access = codexThreadAccess(request);
    const params: Record<string, unknown> = {
      cwd,
      ...(model ? { model } : {}),
      approvalPolicy: access.approvalPolicy,
      approvalsReviewer: "user",
      ...(access.permissions ? { permissions: access.permissions } : {}),
      ...(access.sandbox ? { sandbox: access.sandbox } : {}),
    };
    if (!conversation) {
      const system =
        (instructions?.trim() ? instructions : undefined) ??
        (agentInstructions?.trim() ? agentInstructions : undefined);
      params["ephemeral"] = true;
      params["environments"] = [];
      if (system) params["developerInstructions"] = system;
    } else {
      const developer = agentInstructions?.trim() ? agentInstructions : undefined;
      if (developer) params["developerInstructions"] = developer;
    }
    const overrides: Record<string, unknown> = {};
    if (request.projectInstructions === false) overrides["project_doc_max_bytes"] = 0;
    const homeConfig = await readCodexConfig(activeCodexHome(config));
    if (!codexTrustsFolder(homeConfig, cwd)) {
      overrides["projects"] = { [cwd]: { trust_level: "untrusted" } };
    }
    if (config.isolated) {
      Object.assign(
        overrides,
        codexIsolationConfig(homeConfig, conversation ? config.mcpServers : [])
      );
    }
    if (access.permissions) {
      const git = await resolveWorkspaceGit(cwd).catch(() => undefined);
      Object.assign(overrides, codexPermissionProfile(request.protectedFolders, git));
    }
    this.addMcpApprovalConfig(overrides, homeConfig, request, conversation);
    if (Object.keys(overrides).length) params["config"] = overrides;
    return params;
  }

  /**
   * Adds the `prompt` approval mode of MCP tools: to every server of the home and of the settings
   * in `read-only` and `ask`, and to the servers of the settings in every mode.
   */
  private addMcpApprovalConfig(
    overrides: Record<string, unknown>,
    homeConfig: string | undefined,
    request: CliRequest,
    conversation: string | undefined
  ): void {
    const mode = codexRequestMode(request);
    if (!conversation || !mode) return;
    const homeNames = codexMcpServerNames(homeConfig);
    const promptHome = mode === "read-only" || mode === "ask";
    if (request.config.isolated) {
      const servers = record(overrides["mcp_servers"]);
      for (const name of homeNames) {
        if (!promptHome) continue;
        servers[name] = {
          ...record(servers[name]),
          default_tools_approval_mode: "prompt",
        };
      }
      for (const server of request.config.mcpServers) {
        servers[server.name] = {
          ...record(servers[server.name]),
          default_tools_approval_mode: "prompt",
        };
      }
      if (Object.keys(servers).length > 0) overrides["mcp_servers"] = servers;
      return;
    }
    const servers: Record<string, unknown> = {};
    if (promptHome) {
      for (const name of homeNames) servers[name] = { default_tools_approval_mode: "prompt" };
    }
    for (const server of request.config.mcpServers) {
      servers[server.name] = {
        ...codexServerConfig(server),
        default_tools_approval_mode: "prompt",
      };
    }
    if (Object.keys(servers).length > 0) overrides["mcp_servers"] = servers;
  }

  private startTurn(
    answering: Turn,
    content: string,
    images: readonly CliImage[],
    extras: Record<string, unknown> = {}
  ): void {
    const request = answering.request;
    const input: Array<Record<string, unknown>> = [
      { type: "text", text: content },
      ...images.map(({ mediaType, data }) => ({
        type: "image",
        url: `data:${mediaType};base64,${data}`,
      })),
    ];
    const params: Record<string, unknown> = {
      threadId: this.threadId,
      input,
      ...(request.effort ? { effort: request.effort } : {}),
      ...(request.conversation ? { summary: "auto" } : {}),
      ...extras,
    };
    if (answering.turnId) answering.retiredTurns.add(answering.turnId);
    answering.completion = undefined;
    answering.turnFinished = false;
    answering.turnId = undefined;
    answering.interruptSent = false;
    answering.interruptPending = false;
    this.server.request("turn/start", params).then(
      (result) => {
        const id = text(record(record(result)["turn"])["id"]);
        if (id) this.setTurnId(answering, id);
      },
      (error: unknown) =>
        answering.fail(error instanceof Error ? error : new Error(String(error)))
    );
  }

  private setTurnId(answering: Turn, id: string): void {
    if (!answering.turnId) answering.turnId = id;
    if (answering.stopped !== undefined) {
      this.interrupt(answering);
    } else if (answering.restartForMode) {
      this.interruptForMode(answering);
    } else if (answering.interruptPending) {
      this.interrupt(answering);
    }
    if (answering.turnId === id && answering.pendingSteers.length > 0) {
      const texts = answering.pendingSteers.splice(0);
      for (const text of texts) void this.deliverAnswer(answering, text);
    }
  }

  /** Sends `turn/interrupt` once and gives the turn five seconds before its group ends. */
  private interrupt(answering: Turn): void {
    if ((this.child.exitCode ?? this.child.signalCode) !== null) return;
    if (!answering.turnId) {
      answering.interruptPending = true;
      return;
    }
    if (answering.grace === undefined) {
      answering.grace = setTimeout(() => {
        void this.first.config.processes.end(
          this.child,
          answering.stopped ?? "it was stopped"
        );
      }, INTERRUPT_GRACE_MS);
    }
    if (!answering.interruptSent && this.threadId) {
      answering.interruptSent = true;
      this.server
        .request("turn/interrupt", { threadId: this.threadId, turnId: answering.turnId })
        .catch(() => undefined);
    }
  }
}

/**
 * @description One `codex app-server` process kept open for the messages of one conversation
 * @summary No process starts before the first {@link CodexProcess.send}. A failure closes the
 * process; the next message takes another one, as {@link CliConversations} decides.
 * @class CodexProcess
 * @category Providers
 */
export class CodexProcess implements CliConversation {
  private child?: ChildProcess;
  private server?: CodexServer;
  private thread?: CodexThread;
  private over?: string;

  /**
   * @param {CliRequest} first - the request that says how to start the program.
   * @param {string} why - why the process starts, for the log.
   */
  constructor(
    private readonly first: CliRequest,
    private readonly why: string
  ) {}

  /** Whether it can answer no other message. */
  get gone(): boolean {
    const { child } = this;
    return this.over !== undefined || (!!child && (child.exitCode ?? child.signalCode) !== null);
  }

  /**
   * @description Send a message and give its answer, keeping the process open
   * @param {CliRequest} request - the message.
   * @return {AsyncGenerator<CliChunk>} the parts of the answer, the last one its tokens.
   * @throws {ProvidersError} (502) when the program fails, is stopped or passes its time limit.
   */
  async *send(request: CliRequest): AsyncGenerator<CliChunk> {
    await refuseRules(request);
    let failure: CodexFailure | undefined;
    try {
      if (!this.thread) await this.start();
      if (this.over !== undefined) {
        throw new ProvidersError(
          `The answer of Codex ended: ${this.over}`,
          "CliTurnError",
          502
        );
      }
      failure = yield* this.thread!.answer(request);
    } catch (error: unknown) {
      await this.close("the message failed");
      if (error instanceof ProvidersError) throw error;
      const why = error instanceof Error ? error.message : String(error);
      throw new ProvidersError(
        hidden(`Codex failed: ${why.slice(0, 2_000)}`, request.config),
        "CliTurnError",
        502
      );
    }
    if (!failure) return;
    await this.close("the message failed");
    throw failure.error;
  }

  /**
   * @description End the process, also while it starts or answers
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves when it is gone, with what it started.
   */
  async close(reason: string): Promise<void> {
    this.over ??= reason;
    this.thread?.dispose(reason);
    if (this.child) await this.first.config.processes.end(this.child, reason);
  }

  private async start(): Promise<void> {
    const { config, cwd, conversation } = this.first;
    await prepareCodexHome(config);
    const child = config.processes.start({
      cli: "codex",
      command: config.command,
      args: ["app-server"],
      env: codexEnvironment(config),
      cwd,
      reason: this.why,
      ...(conversation ? { conversation } : {}),
    });
    this.child = child;
    const handlers: CodexServerHandlers = {
      notification: (method, params) => this.thread?.onNotification(method, params),
      request: (method, params) => this.thread?.onRequest(method, params),
      close: (error) => this.thread?.onClosed(error),
    };
    this.server = new CodexServer(child, handlers);
    this.thread = new CodexThread(this.first, this.server, child);
    if (this.over !== undefined) {
      const reason = this.over;
      this.thread.dispose(reason);
      await config.processes.end(child, reason);
    }
  }
}

/**
 * One run of the program for one message. A failure is returned, so that the caller may send the
 * message once more on a new thread when the stored one was lost.
 */
async function* attempt(
  request: CliRequest,
  why: string
): AsyncGenerator<CliChunk, CodexFailure | undefined> {
  const { config } = request;
  await prepareCodexHome(config);
  const child = config.processes.start({
    cli: "codex",
    command: config.command,
    args: ["app-server"],
    env: codexEnvironment(config),
    cwd: request.cwd,
    reason: why,
    ...(request.conversation ? { conversation: request.conversation } : {}),
  });
  const handlers: CodexServerHandlers = {};
  const server = new CodexServer(child, handlers);
  const thread = new CodexThread(request, server, child);
  Object.assign(handlers, {
    notification: (method: string, params: Record<string, unknown>) =>
      thread.onNotification(method, params),
    request: (method: string, params: Record<string, unknown>) =>
      thread.onRequest(method, params),
    close: (error: CodexRequestError) => thread.onClosed(error),
  });
  let reason = "the turn failed";
  try {
    const failure = yield* thread.answer(request);
    if (!failure) reason = "it answered";
    else if (failure.stopped) reason = "it was stopped";
    return failure;
  } catch (error: unknown) {
    const whyText = error instanceof Error ? error.message : String(error);
    return {
      error: new ProvidersError(
        hidden(`Codex failed: ${whyText.slice(0, 2_000)}`, config),
        "CliTurnError",
        502
      ),
      shown: false,
      stopped: false,
    };
  } finally {
    await config.processes.end(child, reason);
  }
}

/**
 * @description Answer one message with a process of its own
 * @summary Drives the installed `codex` through its `app-server`, JSON lines over stdio. A
 * conversation resumes its thread and sends only the new message; a thread that cannot be resumed
 * is replaced once, with the earlier conversation in the text of the new thread. A request
 * without a conversation has no tool, is ephemeral and keeps no session. The process and what it
 * started are gone when this settles.
 * @param {CliRequest} request - the message.
 * @return {AsyncGenerator<CliChunk>} the parts of the answer, the last one its tokens.
 * @throws {ProvidersError} (502) when the program fails, is stopped or passes its time limit.
 * @function codexTurn
 * @category Providers
 */
export async function* codexTurn(request: CliRequest): AsyncGenerator<CliChunk> {
  await refuseRules(request);
  const why = request.conversation
    ? "message of a conversation"
    : "request without a conversation";
  let failure = yield* attempt(request, why);
  if (failure?.lost && !failure.shown && !failure.stopped) {
    failure = yield* attempt({ ...request, resume: undefined }, why);
  }
  if (failure) throw failure.error;
}

/**
 * @description Keep a process open for the messages of one conversation
 * @summary No process starts before the first {@link CodexProcess.send}.
 * @param {CliRequest} request - the first message of the process.
 * @return {Promise<CliConversation>} the process.
 * @function codexOpen
 * @category Providers
 */
export async function codexOpen(request: CliRequest): Promise<CliConversation> {
  return new CodexProcess(request, "a conversation kept open");
}
