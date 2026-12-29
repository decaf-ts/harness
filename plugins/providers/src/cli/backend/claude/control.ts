import type { Query, SDKUserMessage, SpawnedProcess, SpawnOptions } from "@anthropic-ai/claude-agent-sdk";
import type { ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { ProvidersError } from "../../../shared/errors";
import type { CliConfig } from "../CliDriver";
import { claudeEnvironment } from "./environment";
import { hidden } from "../hidden";

/** Longest wait for the answer to one question. */
export const CLAUDE_ASK_TIMEOUT_MS = 30_000;

/**
 * @description The Agent SDK, an optional package of the plugin
 * @return {Promise<Object>} the module.
 * @throws {ProvidersError} (503) when the package is not installed.
 * @function claudeSdk
 * @category Providers
 */
export async function claudeSdk(): Promise<typeof import("@anthropic-ai/claude-agent-sdk")> {
  try {
    return await import("@anthropic-ai/claude-agent-sdk");
  } catch {
    throw new ProvidersError(
      'Install the package "@anthropic-ai/claude-agent-sdk" to use Claude Code',
      "CliPackageError",
      503
    );
  }
}

/**
 * @description Ask the installed program something that is not a message to a model
 * @summary Starts it through `config.processes` with an input that stays open and never says
 * anything, so only a control request reaches it. It runs in a temporary folder with no settings,
 * hook or MCP server of Claude Code, and it is gone before this settles.
 * @template T What the question gives.
 * @param {CliConfig} config - how to run the program.
 * @param {string} reason - why it starts, for the log.
 * @param {Function} question - asks through the query of the Agent SDK.
 * @return {Promise<T>} the answer.
 * @throws {ProvidersError} (503) when the package is missing, or the program fails or does not
 * answer within {@link CLAUDE_ASK_TIMEOUT_MS}.
 * @function askClaude
 * @category Providers
 */
export async function askClaude<T>(
  config: CliConfig,
  reason: string,
  question: (query: Query) => Promise<T>
): Promise<T> {
  const { query } = await claudeSdk();
  let release: () => void = () => undefined;
  const over = new Promise<void>((resolve) => (release = resolve));
  const silence: AsyncIterable<SDKUserMessage> = {
    [Symbol.asyncIterator]: () => ({
      next: () => over.then(() => ({ done: true as const, value: undefined })),
    }),
  };
  let child: ChildProcess | undefined;
  let asked: Query | undefined;
  let timer: NodeJS.Timeout | undefined;
  let ended = "the question was answered";
  try {
    asked = query({
      prompt: silence,
      options: {
        cwd: tmpdir(),
        env: claudeEnvironment(config),
        pathToClaudeCodeExecutable: config.command,
        settingSources: [],
        strictMcpConfig: true,
        persistSession: false,
        spawnClaudeCodeProcess: (options: SpawnOptions) => {
          child = config.processes.start({
            cli: "claude",
            command: options.command,
            args: options.args,
            env: options.env,
            cwd: options.cwd ?? tmpdir(),
            reason,
          });
          child.stderr?.resume();
          // `start` opens the three streams, so none of them is `null`.
          return child as SpawnedProcess;
        },
      },
    });
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("it did not answer in time")),
        CLAUDE_ASK_TIMEOUT_MS
      );
    });
    return await Promise.race([question(asked), late]);
  } catch (error: unknown) {
    ended = "the question failed";
    if (error instanceof ProvidersError) throw error;
    const why = error instanceof Error ? error.message : String(error);
    throw new ProvidersError(
      `Claude Code did not answer: ${hidden(why, config).slice(0, 200)}`,
      "CliProcessError",
      503
    );
  } finally {
    clearTimeout(timer);
    release();
    asked?.close();
    if (child) await config.processes.end(child, ended);
  }
}
