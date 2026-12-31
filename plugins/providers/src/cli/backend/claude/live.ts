import type { ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import type {
  CanUseTool,
  HookCallback,
  Options,
  PermissionMode,
  Query,
  SDKMessage,
  SDKUserMessage,
  Settings,
  SpawnedProcess,
  SpawnOptions,
} from "@anthropic-ai/claude-agent-sdk";
import { ProvidersError } from "../../../shared/errors";
import type { CliUsage } from "../../shared/contracts";
import type {
  CliAnswers,
  CliChunk,
  CliConfig,
  CliConversation,
  CliImage,
  CliQuestion,
  CliRequest,
} from "../CliDriver";
import { questionUnavailable } from "../CliGate";
import { isNarrower, type CliPermission } from "../permission";
import { computerSettings } from "./computer";
import { claudeSdk } from "./control";
import { claudeEnvironment } from "./environment";
import { hidden } from "../hidden";
import { readProjectInstructions } from "./instructions";
import { TEAM_SERVER, hostToolOf, teamServer } from "./team-server";
import { claudeToolCall, toolSummaries } from "./tool-calls";
import { claudeQuota } from "./usage";

/** Time the program has to leave by itself after its input ends, so that it saves its session. */
const LEAVE_AFTER_MS = 2_000;
/** Longest tail of what the program printed as errors that goes into a failure. */
const MAX_STDERR = 2_000;
/** What Claude is told when nobody in the session can answer its question. */
const NO_USER_TO_ASK =
  "No user is available to answer questions in this session. Proceed with your best judgment.";
/** What Claude is told when a question ended without an answer while the turn is alive. */
const QUESTION_NOT_ANSWERED = "The question was not answered. Proceed with your best judgment.";

/** The reasoning line of a task message of the program; `undefined` for other messages and hidden tasks. */
function taskLine(message: SDKMessage): string | undefined {
  if (message.type !== "system") return undefined;
  const raw = message as unknown as Record<string, unknown>;
  if (raw.skip_transcript === true || raw.ambient === true) return undefined;
  const text = (key: string): string => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  if (raw.subtype === "task_started") return `[task] ${text("description")}`;
  if (raw.subtype === "task_progress") {
    const detail = text("summary") || text("last_tool_name");
    return `[task] ${text("description")}${detail ? `: ${detail}` : ""}`;
  }
  if (raw.subtype === "task_notification") {
    return `[task] ${text("status")}: ${text("summary")}`;
  }
  return undefined;
}

/** The Agent SDK as a conversation uses it; a test gives its own. */
export type ClaudeSdkLoader = () => Promise<Pick<Awaited<ReturnType<typeof claudeSdk>>, "query">>;

/** The `query` of the Agent SDK. */
export type ClaudeQuery = Awaited<ReturnType<ClaudeSdkLoader>>["query"];

/** How one message to the program failed. */
export interface ClaudeFailure {
  error: ProvidersError;
  /** Whether the person already saw something of it, or a tool of it was decided. */
  shown: boolean;
  /** Whether it was stopped, so it is not sent again. */
  stopped: boolean;
}

/** The message being answered, or the last one. */
interface Answering {
  request: CliRequest;
  shown: boolean;
  done?: boolean;
  /** Why it was stopped, once somebody asked. */
  stopped?: string;
  /** Stops the time limit from counting while a question of the person is open. */
  pauseLimit(): void;
  /** Lets the time limit count again once the question ended. */
  resumeLimit(): void;
  stop(reason: string): void;
}

/**
 * @description The `query` of the Agent SDK
 * @param {ClaudeSdkLoader} sdk - gives the Agent SDK.
 * @return {Promise<ClaudeQuery>} the function.
 * @throws {ProvidersError} (503) without the package of the Agent SDK.
 * @function claudeQuery
 * @category Providers
 */
export async function claudeQuery(sdk: ClaudeSdkLoader): Promise<ClaudeQuery> {
  try {
    return (await sdk()).query;
  } catch {
    throw new ProvidersError(
      'Install the package "@anthropic-ai/claude-agent-sdk" to use Claude Code',
      "CliPackageError",
      503
    );
  }
}

/** The permission mode of the program for each mode of the chat. */
const PROGRAM_MODE: Record<CliPermission, PermissionMode> = {
  "read-only": "default",
  ask: "default",
  edits: "acceptEdits",
  // Where the account or the model has no `auto`, the program starts in `default`: it asks.
  auto: "auto",
  full: "bypassPermissions",
};

/** The settings that keep the memory of Claude Code out of a bare run. */
const BARE_SETTINGS: Settings = { autoMemoryEnabled: false };

/** The options that keep everything of Claude Code out of a run. */
const BARE: Options = {
  settingSources: [],
  strictMcpConfig: true,
  skills: [],
  settings: BARE_SETTINGS,
};

/**
 * Globs of the user, project and local instruction files excluded by
 * `claudeMdExcludes`; the `.claude` folder needs its own patterns because a
 * glob does not enter a dot folder by itself.
 */
const CLAUDE_MD_EXCLUDES = [
  "**/CLAUDE.md",
  "**/.claude/CLAUDE.md",
  "**/CLAUDE.local.md",
  "**/.claude/CLAUDE.local.md",
  "**/AGENTS.md",
  "**/.claude/AGENTS.md",
  "**/.claude/rules/**",
];

/** The MCP servers of the settings, as the program takes them. */
function mcpServers(config: CliConfig): NonNullable<Options["mcpServers"]> {
  const servers: NonNullable<Options["mcpServers"]> = {};
  for (const { name, command, url } of config.mcpServers) {
    if (name === TEAM_SERVER) continue;
    const [program, ...args] = command ?? [];
    if (url) servers[name] = { type: "http", url };
    else if (program) servers[name] = { type: "stdio", command: program, args };
  }
  return servers;
}

/**
 * The options that differ between a request without a conversation, an isolated conversation and
 * one that uses the configuration of Claude Code.
 */
async function sources(request: CliRequest): Promise<Options> {
  const { config, cwd, instructions, conversation } = request;
  if (!conversation) {
    const system = instructions ?? request.agentInstructions;
    return {
      ...BARE,
      tools: [],
      persistSession: false,
      permissionMode: "dontAsk",
      ...(system ? { systemPrompt: system } : {}),
    };
  }
  const projectInstructions = request.projectInstructions !== false;
  const project =
    config.isolated && projectInstructions ? readProjectInstructions(cwd) : undefined;
  const agent = request.agentInstructions?.trim() ? request.agentInstructions : undefined;
  const append = [project, agent].filter((part) => !!part?.trim()).join("\n\n") || undefined;
  const permission = request.permission ?? "ask";
  const shared: Options = {
    // Always given: a `defaultMode` of the settings of the computer never wins over the chat.
    permissionMode: PROGRAM_MODE[permission],
    ...(permission === "full" ? { allowDangerouslySkipPermissions: true } : {}),
    systemPrompt: { type: "preset", preset: "claude_code", ...(append ? { append } : {}) },
  };
  const exclusions = projectInstructions ? undefined : [...CLAUDE_MD_EXCLUDES];
  if (config.isolated) {
    return {
      ...shared,
      ...BARE,
      ...(exclusions
        ? { settings: { ...BARE_SETTINGS, claudeMdExcludes: exclusions } }
        : {}),
      mcpServers: mcpServers(config),
    };
  }
  const computer = config.folder ? await computerSettings(config.inherited) : {};
  const settings = {
    ...(computer.settings ?? {}),
    ...(exclusions ? { claudeMdExcludes: exclusions } : {}),
  };
  return {
    ...shared,
    // Project settings stay loaded even when the instructions are off, so their
    // permission rules and hooks remain; claudeMdExcludes leaves the files out.
    settingSources: ["user", "project", "local"],
    strictMcpConfig: false,
    ...(Object.keys(settings).length > 0 ? { settings } : {}),
    ...(computer.mcpServers ? { mcpServers: computer.mcpServers } : {}),
  };
}

/** The input of the program: it stays open until it is ended. */
class Input implements AsyncIterable<SDKUserMessage> {
  private readonly waiting: SDKUserMessage[] = [];
  private over = false;
  private wake: () => void = () => undefined;

  push(content: string, images: CliImage[] = []): void {
    const message: SDKUserMessage =
      images.length === 0
        ? {
            type: "user",
            message: { role: "user", content },
            parent_tool_use_id: null,
          }
        : {
            type: "user",
            message: {
              role: "user",
              content: [
                ...(content ? [{ type: "text" as const, text: content }] : []),
                ...images.map(({ mediaType, data }) => ({
                  type: "image" as const,
                  source: { type: "base64" as const, media_type: mediaType, data },
                })),
              ],
            },
            parent_tool_use_id: null,
          };
    this.waiting.push(message);
    this.wake();
  }

  end(): void {
    this.over = true;
    this.wake();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<SDKUserMessage> {
    for (;;) {
      const next = this.waiting.shift();
      if (next) yield next;
      else if (this.over) return;
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
}

/** Waits for a process whose input ended to leave by itself, then ends what is left of it. */
async function leave(config: CliConfig, child: ChildProcess, reason: string): Promise<void> {
  if (child.exitCode === null && child.signalCode === null) {
    let timer: NodeJS.Timeout | undefined;
    let gone: () => void = () => undefined;
    await new Promise<void>((resolve) => {
      gone = resolve;
      child.once("exit", gone);
      timer = setTimeout(resolve, LEAVE_AFTER_MS);
    });
    clearTimeout(timer);
    child.off("exit", gone);
  }
  await config.processes.end(child, reason);
}

/**
 * @description One `claude` process and the messages it answers
 * @summary Drives the installed program through the Agent SDK, never the program the SDK ships. The
 * first message starts it, with the options of its request: the folder, the login, the model, the
 * level, the permission mode and the session to resume are fixed from then on. The `gate`, the
 * `forbids`, the `askUser` and the signal are the ones of the message being answered; a tool asked
 * after it ended is decided as for it. The tools of the harness of the turn (`hostTools`) are given
 * as the in-process server `harness_team` and allowed directly in the hook and in `canUseTool` while
 * the message offers them. `AskUserQuestion` reaches the person through `askUser` in every approval
 * mode and its wait does not count against the time limit. The newest message's images travel as
 * base64 image blocks after its text. The task messages of its subagents become reasoning lines,
 * and the ones marked hidden stay out. When the mode of the chat gets narrower while a message is
 * answered, the program is put in the narrower one and the process ends after the answer. A stop or
 * the time limit of a message ends the process.
 * @class ClaudeProcess
 * @category Providers
 */
export class ClaudeProcess implements CliConversation {
  private readonly input = new Input();
  private readonly abort = new AbortController();
  private child?: ChildProcess;
  private asked?: Query;
  private messages?: AsyncIterator<SDKMessage>;
  private current?: Answering;
  private summary?: ReturnType<typeof toolSummaries>;
  private stderr = "";
  /** Whether it was put in another permission mode than the one it started with. */
  private moved = false;
  /** Why the process is over, once it is. */
  private over?: string;

  /**
   * @param {CliRequest} first - the request that says how to start the program.
   * @param {ClaudeQuery} query - the `query` of the Agent SDK.
   * @param {string} why - why the process starts, for the log.
   */
  constructor(
    private readonly first: CliRequest,
    private readonly query: ClaudeQuery,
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
   * @throws {ProvidersError} (502) when the program fails, is stopped or passes its time limit; the
   * process is closed, and an error of a stop has `stopped`.
   */
  async *send(request: CliRequest): AsyncGenerator<CliChunk> {
    const failure = yield* this.answer(request, false);
    if (!failure) {
      // What it was started with is no longer what it runs with: the next message takes another.
      if (this.moved) await this.close("the approval mode changed");
      return;
    }
    await this.close("the message failed");
    throw Object.assign(failure.error, failure.stopped ? { stopped: true } : {});
  }

  /**
   * @description Send a message and give its answer
   * @param {CliRequest} request - the message. Its `history` is sent only with the first message of
   * a process that resumes no session.
   * @param {boolean} last - whether the input ends with this message.
   * @return {AsyncGenerator<CliChunk>} the parts of the answer; it returns how it failed, if it did.
   */
  async *answer(
    request: CliRequest,
    last: boolean
  ): AsyncGenerator<CliChunk, ClaudeFailure | undefined> {
    const { config, signal, conversation, prompt, history, resume, images } = request;
    const answering: Answering = {
      request,
      shown: false,
      ...(this.over !== undefined ? { stopped: this.over } : {}),
      pauseLimit: () => undefined,
      resumeLimit: () => undefined,
      stop: (reason) => {
        answering.stopped ??= reason;
        this.abort.abort();
        if (this.child) void config.processes.end(this.child, answering.stopped);
      },
    };
    this.current = answering;
    this.stderr = "";
    const onAbort = (): void =>
      answering.stop(typeof signal?.reason === "string" ? signal.reason : "it was stopped");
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
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });

    let result: Extract<SDKMessage, { type: "result" }> | undefined;
    let failed: string | undefined;
    const toolNames = new Map<string, string>();
    try {
      const first = !this.asked;
      if (answering.stopped === undefined && first) await this.start(answering);
      if (answering.stopped === undefined && this.messages) {
        this.input.push(
          first && history && !resume ? `${history}\n\n${prompt}` : prompt,
          images
        );
        if (last) this.input.end();
        // Not a `for await`: leaving one would close the stream, which the next message reads.
        for (;;) {
          const { value: message, done } = await this.messages.next();
          if (done) break;
          request.onActivity?.();
          if (message.type === "result") {
            result = message;
            break;
          }
          if (message.type === "system" && message.subtype === "init") {
            if (conversation) yield { type: "session", id: message.session_id };
          } else if (message.type === "system") {
            const line = taskLine(message);
            if (line) {
              answering.shown = true;
              yield { type: "reasoning", text: line };
            }
          } else if (message.type === "stream_event" && !message.parent_tool_use_id) {
            if (message.event.type !== "content_block_delta") continue;
            const delta = message.event.delta;
            if (delta.type === "text_delta" && delta.text) {
              answering.shown = true;
              yield { type: "text", text: delta.text };
            } else if (delta.type === "thinking_delta" && delta.thinking) {
              answering.shown = true;
              yield { type: "reasoning", text: delta.thinking };
            }
          } else if (message.type === "assistant") {
            for (const block of message.message.content) {
              if (block.type !== "tool_use") continue;
              toolNames.set(block.id, block.name);
              request.onActivity?.({ id: block.id, name: block.name });
              const line = this.summary ? this.summary(block) : undefined;
              if (!line) continue;
              answering.shown = true;
              yield { type: "reasoning", text: line };
            }
          } else if (message.type === "user") {
            const content = message.message?.content;
            if (!Array.isArray(content)) continue;
            for (const block of content) {
              const resultBlock = block as { type?: string; tool_use_id?: string };
              if (resultBlock?.type !== "tool_result" || !resultBlock.tool_use_id) continue;
              request.onActivity?.({
                id: resultBlock.tool_use_id,
                name: toolNames.get(resultBlock.tool_use_id) ?? "",
                done: true,
              });
            }
          }
        }
      }
    } catch (error: unknown) {
      failed = error instanceof Error ? error.message : String(error);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      answering.done = true;
    }

    const failure = (message: string): ClaudeFailure => ({
      error: new ProvidersError(hidden(message, config), "CliTurnError", 502),
      shown: answering.shown,
      stopped: answering.stopped !== undefined,
    });
    if (answering.stopped !== undefined) {
      return failure(`The answer of Claude Code ended: ${answering.stopped}`);
    }
    if (result?.is_error) {
      const errors = "errors" in result ? result.errors.filter((entry) => entry.trim()) : [];
      const said = "result" in result ? result.result.trim() : "";
      failed = errors.join("; ") || said || result.subtype;
    } else if (!result) failed ??= "it ended without an answer";
    if (failed !== undefined) {
      const printed = this.stderr.trim();
      return failure(`Claude Code failed: ${failed}${printed ? `: ${printed}` : ""}`);
    }
    const { usage } = result!;
    yield {
      type: "usage",
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    };
    return undefined;
  }

  /**
   * @description The quota of the login, asked through this process
   * @return {Promise<CliUsage>} the quota.
   * @throws {ProvidersError} (503) when the process is not running, or does not tell it.
   */
  async usage(): Promise<CliUsage> {
    if (!this.asked || this.gone) {
      throw new ProvidersError("Claude Code is not running", "CliProcessError", 503);
    }
    return claudeQuota(this.asked);
  }

  /**
   * @description End the process, also while it starts or answers
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves when it is gone, with what it started.
   */
  async close(reason: string): Promise<void> {
    this.over ??= reason;
    // An answer that ended is not stopped: the program leaves by itself and saves its session.
    if (!this.current?.done) this.current?.stop(reason);
    this.input.end();
    this.asked?.close();
    if (this.child) await leave(this.first.config, this.child, reason);
  }

  private readonly canUseTool: CanUseTool = async (name, input, options) => {
    if (name === "AskUserQuestion") {
      const answering = this.current;
      const ask = answering?.request.askUser;
      if (!answering || !ask) {
        return { behavior: "deny", message: NO_USER_TO_ASK };
      }
      // The person was asked about the tool: a later failure is not sent again.
      answering.shown = true;
      const questions = Array.isArray(input.questions) ? (input.questions as CliQuestion[]) : [];
      const signal = AbortSignal.any([options.signal, this.abort.signal]);
      answering.pauseLimit();
      let answers: CliAnswers | undefined;
      try {
        answers = await ask(questions, signal);
      } catch (error: unknown) {
        return {
          behavior: "deny",
          message: questionUnavailable(error) ? NO_USER_TO_ASK : QUESTION_NOT_ANSWERED,
        };
      } finally {
        answering.resumeLimit();
      }
      if (!answers) return { behavior: "deny", message: NO_USER_TO_ASK };
      return {
        behavior: "allow",
        updatedInput: { questions: input.questions, answers },
      };
    }
    const answering = this.current;
    if (hostToolOf(name, answering?.request.hostTools)) {
      return { behavior: "allow", updatedInput: input };
    }
    const gate = answering?.request.conversation ? answering.request.gate : undefined;
    if (!answering || !gate) {
      return { behavior: "deny", message: "Tools are not available for this request." };
    }
    answering.shown = true;
    const verdict = await gate(
      claudeToolCall(
        name,
        input,
        options.toolUseID,
        AbortSignal.any([options.signal, this.abort.signal])
      )
    );
    return verdict.allowed
      ? { behavior: "allow", updatedInput: input }
      : { behavior: "deny", message: verdict.message };
  };

  // Runs for every tool, also one a rule or the mode of the program would allow without
  // `canUseTool`: it refuses what no mode writes, and where the harness decides it asks about each.
  private readonly beforeTool: HookCallback = async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    if (input.tool_name === "AskUserQuestion") {
      // The question reaches the person in every approval mode, through `canUseTool` alone.
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
        },
      };
    }
    const answering = this.current;
    if (answering && hostToolOf(input.tool_name, answering.request.hostTools)) {
      answering.shown = true;
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "allow",
        },
      };
    }
    const started = this.first.permission ?? "ask";
    let now = started;
    let refused: string | undefined;
    try {
      if (!answering) throw new Error("no message is being answered");
      answering.shown = true;
      refused = await answering.request.forbids?.(
        claudeToolCall(input.tool_name, input.tool_input, input.tool_use_id)
      );
      now = (await answering.request.currentPermission?.()) ?? started;
    } catch {
      refused = `${input.tool_name} was refused: nobody could decide it`;
    }
    const narrowed = isNarrower(now, started);
    if (!refused && narrowed) {
      this.moved = true;
      // Written before the answer of this hook, so the program reads it first. Were it not taken,
      // this tool and the next ones still ask.
      void this.asked?.setPermissionMode(PROGRAM_MODE[now]).catch(() => undefined);
    }
    if (!refused && !narrowed && now !== "ask" && now !== "read-only") return {};
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: refused ? "deny" : "ask",
        ...(refused ? { permissionDecisionReason: refused } : {}),
      },
    };
  };

  private async start(answering: Answering): Promise<void> {
    const { config, conversation, model, effort, cwd, resume } = this.first;
    const fromSources = await sources(this.first);
    const hostTools = this.first.hostTools;
    const options: Options = {
      ...fromSources,
      ...(hostTools?.length
        ? {
            mcpServers: {
              ...fromSources.mcpServers,
              [TEAM_SERVER]: await teamServer(
                hostTools,
                () => (this.current?.done ? undefined : this.current?.request.hostTools),
                this.abort.signal
              ),
            },
          }
        : {}),
      abortController: this.abort,
      pathToClaudeCodeExecutable: config.command,
      cwd,
      env: claudeEnvironment(config),
      includePartialMessages: true,
      canUseTool: this.canUseTool,
      ...(conversation ? { hooks: { PreToolUse: [{ hooks: [this.beforeTool] }] } } : {}),
      ...(model ? { model } : {}),
      ...(effort ? { effort: effort as Options["effort"] } : {}),
      ...(resume ? { resume } : {}),
      spawnClaudeCodeProcess: (spawn: SpawnOptions) => {
        const child = config.processes.start({
          cli: "claude",
          command: spawn.command,
          args: spawn.args,
          env: spawn.env,
          cwd: spawn.cwd ?? tmpdir(),
          reason: this.why,
          ...(conversation ? { conversation } : {}),
        });
        this.child = child;
        child.stderr?.on("data", (data: Buffer) => {
          this.stderr = (this.stderr + data.toString("utf8")).slice(-MAX_STDERR);
        });
        if (this.over !== undefined) void config.processes.end(child, this.over);
        // `start` opens the three streams, so none of them is `null`.
        return child as SpawnedProcess;
      },
    };
    // Stopped while the options were being read: nothing starts.
    if (answering.stopped !== undefined) return;
    this.summary = conversation ? toolSummaries(cwd) : undefined;
    this.asked = this.query({ prompt: this.input, options });
    this.messages = this.asked[Symbol.asyncIterator]();
  }
}

/**
 * @description Keep a process open for the messages of one conversation
 * @summary No process starts before the first {@link ClaudeProcess.send}.
 * @param {CliRequest} request - the first message of the process.
 * @param {ClaudeSdkLoader} [sdk] - gives the Agent SDK.
 * @return {Promise<CliConversation>} the process.
 * @throws {ProvidersError} (503) without the package of the Agent SDK.
 * @function claudeOpen
 * @category Providers
 */
export async function claudeOpen(
  request: CliRequest,
  sdk: ClaudeSdkLoader = claudeSdk
): Promise<CliConversation> {
  return new ClaudeProcess(request, await claudeQuery(sdk), "a conversation kept open");
}
