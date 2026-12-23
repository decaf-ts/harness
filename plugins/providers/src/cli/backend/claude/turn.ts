import type { ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import type {
  CanUseTool,
  HookCallback,
  Options,
  Query,
  SDKMessage,
  SDKUserMessage,
  SpawnedProcess,
  SpawnOptions,
} from "@anthropic-ai/claude-agent-sdk";
import { ProvidersError } from "../../../shared/errors";
import type { CliChunk, CliConfig, CliRequest } from "../CliDriver";
import { computerSettings } from "./computer";
import { claudeSdk } from "./control";
import { claudeEnvironment } from "./environment";
import { readProjectInstructions } from "./instructions";
import { claudeToolCall, toolSummaries } from "./tool-calls";

/** Time the program has to leave by itself after its answer, so that it saves its session. */
const LEAVE_AFTER_MS = 2_000;
/** Longest tail of what the program printed as errors that goes into a failure. */
const MAX_STDERR = 2_000;
/** Shortest value hidden from a failure; a shorter one may be a switch. */
const MIN_SECRET = 8;

/** The Agent SDK as a turn uses it; a test gives its own. */
export type ClaudeSdkLoader = () => Promise<Pick<Awaited<ReturnType<typeof claudeSdk>>, "query">>;

/** How one run of the program failed. */
interface Failure {
  error: ProvidersError;
  /** Whether the person already saw something of it, or a tool of it was decided. */
  shown: boolean;
  /** Whether it was stopped, so it is not sent again. */
  stopped: boolean;
}

/** The text without the login token and the values of the variables of the user. */
function hidden(text: string, config: CliConfig): string {
  return [config.token, ...Object.values(config.variables)].reduce<string>(
    (clean, value) =>
      value && value.length >= MIN_SECRET ? clean.split(value).join("[hidden]") : clean,
    text
  );
}

/** The options that keep everything of Claude Code out of a run. */
const BARE: Options = {
  settingSources: [],
  strictMcpConfig: true,
  skills: [],
  settings: { autoMemoryEnabled: false },
};

/** The MCP servers of the settings, as the program takes them. */
function mcpServers(config: CliConfig): NonNullable<Options["mcpServers"]> {
  const servers: NonNullable<Options["mcpServers"]> = {};
  for (const { name, command, url } of config.mcpServers) {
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
    return {
      ...BARE,
      tools: [],
      persistSession: false,
      permissionMode: "dontAsk",
      ...(instructions ? { systemPrompt: instructions } : {}),
    };
  }
  const append = config.isolated ? readProjectInstructions(cwd) : undefined;
  const shared: Options = {
    permissionMode: "default",
    systemPrompt: { type: "preset", preset: "claude_code", ...(append ? { append } : {}) },
  };
  if (config.isolated) return { ...shared, ...BARE, mcpServers: mcpServers(config) };
  return {
    ...shared,
    settingSources: ["user", "project", "local"],
    strictMcpConfig: false,
    ...(config.folder ? await computerSettings(config.inherited) : {}),
  };
}

/** Waits for a process that answered to leave by itself, then ends what is left of it. */
async function leave(request: CliRequest, child: ChildProcess, reason: string): Promise<void> {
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
  await request.config.processes.end(child, reason);
}

/** One run of the program. A failure is returned, so that the caller may send the message again. */
async function* attempt(
  request: CliRequest,
  query: Awaited<ReturnType<ClaudeSdkLoader>>["query"],
  resume: string | undefined,
  history: string | undefined,
  why: string
): AsyncGenerator<CliChunk, Failure | undefined> {
  const { config, conversation, signal, model, effort, cwd } = request;
  const abort = new AbortController();
  let child: ChildProcess | undefined;
  let asked: Query | undefined;
  let stderr = "";
  let shown = false;
  let stopped: string | undefined;
  const stop = (reason: string): void => {
    stopped ??= reason;
    abort.abort();
    if (child) void config.processes.end(child, stopped);
  };
  const onAbort = (): void =>
    stop(typeof signal?.reason === "string" ? signal.reason : "it was stopped");
  const minutes = Math.round(config.timeLimitMs / 60_000);
  const timer = setTimeout(
    () => stop(`it took longer than its time limit of ${minutes} minutes`),
    config.timeLimitMs
  );
  if (signal?.aborted) onAbort();
  else signal?.addEventListener("abort", onAbort, { once: true });

  const canUseTool: CanUseTool = async (name, input, options) => {
    if (name === "AskUserQuestion") {
      return {
        behavior: "deny",
        message:
          "No user is available to answer questions in this session. Proceed with your best judgment.",
      };
    }
    if (!conversation || !request.gate) {
      return { behavior: "deny", message: "Tools are not available for this request." };
    }
    shown = true;
    const verdict = await request.gate(
      claudeToolCall(
        name,
        input,
        options.toolUseID,
        AbortSignal.any([options.signal, abort.signal])
      )
    );
    return verdict.allowed
      ? { behavior: "allow", updatedInput: input }
      : { behavior: "deny", message: verdict.message };
  };

  // Runs for every tool, also one a rule or the mode of the program would allow without
  // `canUseTool`: an isolated program asks the harness about each one.
  const beforeTool: HookCallback = async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    shown = true;
    let refused: string | undefined;
    try {
      refused = await request.forbids?.(
        claudeToolCall(input.tool_name, input.tool_input, input.tool_use_id)
      );
    } catch {
      refused = `${input.tool_name} was refused: nobody could decide it`;
    }
    if (!refused && !config.isolated) return {};
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: refused ? "deny" : "ask",
        ...(refused ? { permissionDecisionReason: refused } : {}),
      },
    };
  };

  const summary = conversation ? toolSummaries(cwd) : undefined;
  let result: Extract<SDKMessage, { type: "result" }> | undefined;
  let failed: string | undefined;
  try {
    if (stopped === undefined) {
      const content = history ? `${history}\n\n${request.prompt}` : request.prompt;
      const options: Options = {
        ...(await sources(request)),
        abortController: abort,
        pathToClaudeCodeExecutable: config.command,
        cwd,
        env: claudeEnvironment(config),
        includePartialMessages: true,
        canUseTool,
        ...(conversation ? { hooks: { PreToolUse: [{ hooks: [beforeTool] }] } } : {}),
        ...(model ? { model } : {}),
        ...(effort ? { effort: effort as Options["effort"] } : {}),
        ...(resume ? { resume } : {}),
        spawnClaudeCodeProcess: (spawn: SpawnOptions) => {
          child = config.processes.start({
            cli: "claude",
            command: spawn.command,
            args: spawn.args,
            env: spawn.env,
            cwd: spawn.cwd ?? tmpdir(),
            reason: why,
            ...(conversation ? { conversation } : {}),
          });
          child.stderr?.on("data", (data: Buffer) => {
            stderr = (stderr + data.toString("utf8")).slice(-MAX_STDERR);
          });
          if (stopped) void config.processes.end(child, stopped);
          // `start` opens the three streams, so none of them is `null`.
          return child as SpawnedProcess;
        },
      };
      asked = query({
        prompt: (async function* (): AsyncGenerator<SDKUserMessage> {
          yield { type: "user", message: { role: "user", content }, parent_tool_use_id: null };
        })(),
        options,
      });
      for await (const message of asked) {
        if (message.type === "result") {
          result = message;
          break;
        }
        if (message.type === "system" && message.subtype === "init") {
          if (conversation) yield { type: "session", id: message.session_id };
        } else if (message.type === "stream_event" && !message.parent_tool_use_id) {
          if (message.event.type !== "content_block_delta") continue;
          const delta = message.event.delta;
          if (delta.type === "text_delta" && delta.text) {
            shown = true;
            yield { type: "text", text: delta.text };
          } else if (delta.type === "thinking_delta" && delta.thinking) {
            shown = true;
            yield { type: "reasoning", text: delta.thinking };
          }
        } else if (message.type === "assistant" && summary) {
          for (const block of message.message.content) {
            const line = block.type === "tool_use" ? summary(block) : undefined;
            if (!line) continue;
            shown = true;
            yield { type: "reasoning", text: line };
          }
        }
      }
    }
  } catch (error: unknown) {
    failed = error instanceof Error ? error.message : String(error);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    asked?.close();
    if (child) {
      const answered = result && !result.is_error;
      await leave(request, child, stopped ?? (answered ? "it answered" : "the turn failed"));
    }
  }

  const failure = (message: string): Failure => ({
    error: new ProvidersError(hidden(message, config), "CliTurnError", 502),
    shown,
    stopped: stopped !== undefined,
  });
  if (stopped !== undefined) return failure(`The answer of Claude Code ended: ${stopped}`);
  if (result?.is_error) {
    const errors = "errors" in result ? result.errors.filter((entry) => entry.trim()) : [];
    const said = "result" in result ? result.result.trim() : "";
    failed = errors.join("; ") || said || result.subtype;
  } else if (!result) failed ??= "it ended without an answer";
  if (failed !== undefined) {
    const printed = stderr.trim();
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
 * @description Answer one message with a process of its own
 * @summary Drives the installed `claude` through the Agent SDK, never the program the SDK ships. A
 * conversation resumes its session and sends only the new message; a session that cannot be resumed
 * is replaced once, with the earlier conversation, when nothing was shown yet. Isolated, the program
 * takes nothing of Claude Code and every tool of it is decided by the `gate`; otherwise it loads the
 * configuration of the computer, whose rules decide first. A request without a conversation has no
 * tool and keeps no session. The process and what it started are gone when this settles.
 * @param {CliRequest} request - the message.
 * @param {ClaudeSdkLoader} [sdk] - gives the Agent SDK.
 * @return {AsyncGenerator<CliChunk>} the parts of the answer, the last one its tokens.
 * @throws {ProvidersError} (503) without the package of the Agent SDK, (502) when the program fails,
 * is stopped or passes its time limit.
 * @function claudeTurn
 * @category Providers
 */
export async function* claudeTurn(
  request: CliRequest,
  sdk: ClaudeSdkLoader = claudeSdk
): AsyncGenerator<CliChunk> {
  let query: Awaited<ReturnType<ClaudeSdkLoader>>["query"];
  try {
    query = (await sdk()).query;
  } catch {
    throw new ProvidersError(
      'Install the package "@anthropic-ai/claude-agent-sdk" to use Claude Code',
      "CliPackageError",
      503
    );
  }
  const { resume, history, conversation } = request;
  const why = conversation ? "message of a conversation" : "request without a conversation";
  let failure = yield* attempt(request, query, resume, resume ? undefined : history, why);
  if (failure && resume && !failure.shown && !failure.stopped) {
    failure = yield* attempt(
      request,
      query,
      undefined,
      history,
      "the session could not be resumed"
    );
  }
  if (failure) throw failure.error;
}
