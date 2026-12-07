import type { LlmStreamChunk } from "../core/llm/LlmService";
import type { Session } from "../core/session/models";
import type { SessionLogService } from "../core/session/SessionLogService";
import { asCliError, CliError } from "./errors";
import { extractMessageText, printJson, writeErr, writeOut } from "./output";
import {
  activateModel,
  cliServices,
  withCliRuntime,
  type CliRuntimeOptions,
} from "./runtime";

export const HEADLESS_PROFILE = "headless";

export interface HeadlessRunOptions extends CliRuntimeOptions {
  prompt: string;
  sessionId?: string;
  title?: string;
  provider?: string;
  model?: string;
  maxSteps?: number;
  json?: boolean;
  stream?: boolean;
  createSession?: boolean;
}

export interface HeadlessRunOutcome {
  sessionId: string;
  turnId: string;
  steps: number;
  finishReason: string;
  usage: Record<string, unknown>;
  text: string;
  events: number;
}

export function defaultSessionTitle(prompt: string): string {
  const firstLine = prompt.split(/\r?\n/u).find((line) => line.trim().length > 0);
  const title = (firstLine ?? "headless session").trim();
  return title.length > 80 ? `${title.slice(0, 77)}...` : title;
}

async function ensureSession(
  sessions: SessionLogService,
  options: HeadlessRunOptions
): Promise<Session> {
  const model = options.model;
  if (options.sessionId) {
    try {
      return await sessions.getSession(options.sessionId);
    } catch (error) {
      if (options.createSession === false) {
        throw asCliError(
          error,
          `Session "${options.sessionId}" was not found`,
          "CliSessionNotFound",
          404
        );
      }
      return await sessions.createSession({
        sessionId: options.sessionId,
        title: options.title ?? defaultSessionTitle(options.prompt),
        model,
      });
    }
  }
  return await sessions.createSession({
    title: options.title ?? defaultSessionTitle(options.prompt),
    model,
  });
}

export async function executeHeadless(
  options: HeadlessRunOptions
): Promise<HeadlessRunOutcome> {
  if (!options.prompt || !options.prompt.trim()) {
    throw new CliError(
      "The headless run needs a non-empty prompt",
      "CliUsageError",
      2
    );
  }
  const runtime: CliRuntimeOptions = {
    profile: options.profile ?? HEADLESS_PROFILE,
    persistence: options.persistence,
    persistenceRoot: options.persistenceRoot,
    alias: options.alias,
    pluginRoots: options.pluginRoots,
    enabledPlugins: options.enabledPlugins,
    disabledPlugins: options.disabledPlugins,
    patchPath: options.patchPath,
  };
  return withCliRuntime(runtime, async () => {
    const { sessions, agents, llm } = cliServices();
    await activateModel(llm, options.provider, options.model);
    const model = options.model ?? llm.modelName;
    const session = await ensureSession(sessions, { ...options, model });
    const stream = options.stream !== false && options.json !== true;
    let streamed = false;
    const onChunk =
      stream
        ? (chunk: LlmStreamChunk): void => {
            if (chunk.type === "text-delta" && chunk.text) {
              streamed = true;
              process.stdout.write(chunk.text);
            }
          }
        : undefined;
    const result = await agents.runTurn(session.sessionId, options.prompt, {
      model,
      maxSteps: options.maxSteps,
      onChunk,
    });
    const text = extractMessageText(result.response?.message);
    if (stream && streamed) {
      process.stdout.write("\n");
    } else if (!options.json) {
      writeOut(text);
    }
    const outcome: HeadlessRunOutcome = {
      sessionId: session.sessionId,
      turnId: result.turnId,
      steps: result.steps,
      finishReason: result.finishReason,
      usage: result.usage as unknown as Record<string, unknown>,
      text,
      events: result.events.length,
    };
    if (options.json) {
      printJson(outcome);
    } else {
      writeErr(
        `harness: session ${outcome.sessionId} (${outcome.finishReason}, ${outcome.steps} step(s))`
      );
    }
    return outcome;
  });
}
