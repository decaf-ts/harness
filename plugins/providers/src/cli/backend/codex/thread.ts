import type { ChildProcess } from "node:child_process";
import { ProvidersError } from "../../../shared/errors";
import type {
  CliChunk,
  CliConversation,
  CliImage,
  CliRequest,
} from "../CliDriver";
import { questionUnavailable } from "../CliGate";
import { hidden } from "../hidden";
import {
  codexDecision,
  commandApprovalCall,
  legacyDenied,
  patchApprovalCall,
} from "./approvals";
import {
  activeCodexHome,
  codexIsolationConfig,
  codexTrustsFolder,
  prepareCodexHome,
  readCodexConfig,
} from "./computer";
import { codexEnvironment } from "./environment";
import { codexThreadAccess } from "./permission";
import {
  codexAdviceAnswers,
  codexAnswers,
  codexQuestions,
  NO_USER_TO_ASK,
  QUESTION_NOT_ANSWERED,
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
  pauseLimit(): void;
  resumeLimit(): void;
  stop(reason: string): void;
  fail(error: Error): void;
}

/**
 * @description One `codex app-server` process and the thread it answers
 * @summary The first message starts or resumes the thread; the later ones send another turn to
 * it. A message is answered `read-only` with approval policy `never` until the approvals slice
 * maps the modes; every thread carries `approvalsReviewer: "user"`. Deltas of the text and of the
 * reasoning are yielded as they arrive, a message of another thread (a subagent) adds no text and
 * no tokens, and its approvals go to the same gate. The answer ends with one `usage` of the
 * tokens of this answer alone. Stops and the time limit send `turn/interrupt` and end the process
 * group when the turn is not over five seconds later; the time of an open question does not count
 * and the time of an approval does.
 * @class CodexThread
 * @category Providers
 */
export class CodexThread {
  private threadId?: string;
  private handshaken = false;
  private started = false;
  private active?: Turn;
  private lastTotals?: Totals;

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
      pauseLimit: () => undefined,
      resumeLimit: () => undefined,
      stop: (reason) => {
        if (answering.stopped === undefined) answering.stopped = reason;
        abort.abort(reason);
        this.interrupt(answering);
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
    if (method === "item/started" || method === "item/completed") {
      const item = record(params["item"]);
      if (item["type"] === "fileChange") {
        const id = text(item["id"]);
        if (id) active.items.set(id, item);
      }
    }
    const from = text(params["threadId"]);
    if (from && from !== this.threadId) return;
    switch (method) {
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
        if (id) this.setTurnId(active, id);
        return;
      }
      case "turn/completed": {
        const turn = record(params["turn"]);
        const status = typeof turn["status"] === "string" ? turn["status"] : "completed";
        const message = text(record(turn["error"])["message"]) ?? active.lastError;
        active.completion = { status, ...(message ? { error: message } : {}) };
        active.queue.close();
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
        return { result: { action: "cancel", content: null, _meta: null } };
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
    const call = commandApprovalCall(params, active.signal);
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

  private async userInput(params: Record<string, unknown>): Promise<CodexServerAnswer> {
    const listed = codexQuestions(params);
    const advice = (message: string): CodexServerAnswer => ({
      result: { answers: codexAdviceAnswers(listed, message) },
    });
    const active = this.active;
    const ask = active?.request.askUser;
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

  private async openThread(answering: Turn): Promise<void> {
    const request = answering.request;
    await prepareCodexHome(request.config);
    const params = await this.threadParams(request);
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
    if (Object.keys(overrides).length) params["config"] = overrides;
    return params;
  }

  private startTurn(answering: Turn, content: string, images: readonly CliImage[]): void {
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
    };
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
    if (answering.stopped !== undefined || answering.interruptPending) {
      this.interrupt(answering);
    }
  }

  /** Sends `turn/interrupt` once and gives the turn five seconds before its group ends. */
  private interrupt(answering: Turn): void {
    if ((this.child.exitCode ?? this.child.signalCode) !== null) return;
    if (answering.grace === undefined) {
      answering.grace = setTimeout(() => {
        void this.first.config.processes.end(
          this.child,
          answering.stopped ?? "it was stopped"
        );
      }, INTERRUPT_GRACE_MS);
    }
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
