import type {
  ModlensProviderOptions,
  ModlensProviderParsedOutput,
  ModlensVisionProvider,
} from "../../shared/contracts.js";
import { ModlensProviderError } from "../../shared/errors.js";
import { buildVisionPrompt } from "../../shared/prompt.js";
import { visionResultSchemaJson } from "../../shared/schema.js";
import { extractJson, parseJsonLoose, truncate } from "../../shared/util/json.js";
import { runFixedCommand } from "../util/spawn.js";
import { withIsolatedImage } from "./agent-isolation.js";

/**
 * @description Default Claude Code CLI model
 * @const {string}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const CLAUDE_CLI_DEFAULT_MODEL = "haiku";

interface ClaudePrintEnvelope {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  session_id?: string;
  duration_ms?: number;
  usage?: unknown;
  [key: string]: unknown;
}

function parseEnvelope(stdout: string): ClaudePrintEnvelope {
  const parsed = parseJsonLoose(stdout);
  if (!parsed || typeof parsed !== "object") {
    throw new ModlensProviderError(
      "Failed to parse Claude CLI JSON output."
    );
  }
  return parsed as ClaudePrintEnvelope;
}

/**
 * @description Parse the Claude Code CLI JSON envelope
 * @summary Rejects error envelopes, reads the structured output (or extracts
 * JSON from the `result` string), and maps session id, duration and usage into
 * the provider metadata shape.
 * @param {string} stdout - raw CLI stdout.
 * @returns {ModlensProviderParsedOutput} the structured result and metadata.
 * @throws {ModlensProviderError} when the output is not JSON, reports an error or has no usable result.
 * @function parseClaudeCliOutput
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function parseClaudeCliOutput(
  stdout: string
): ModlensProviderParsedOutput {
  const envelope = parseEnvelope(stdout);

  if (envelope.is_error || (envelope.subtype && envelope.subtype !== "success")) {
    throw new ModlensProviderError(
      `Claude CLI reported ${envelope.subtype ?? "an error"}: ${truncate(envelope.result ?? "")}`
    );
  }

  if (
    envelope.structured_output === undefined &&
    (typeof envelope.result !== "string" || !envelope.result.trim())
  ) {
    throw new ModlensProviderError(
      "Claude CLI output contains no result. Check login state (run: claude)."
    );
  }

  const result: unknown =
    envelope.structured_output ??
    (typeof envelope.result === "string" ? extractJson(envelope.result) : null);
  if (result === null || result === undefined) {
    throw new ModlensProviderError(
      `Claude CLI returned non-JSON result: ${truncate(envelope.result ?? "")}`
    );
  }

  return {
    result,
    meta: {
      conversationId: envelope.session_id ?? null,
      durationSeconds:
        typeof envelope.duration_ms === "number"
          ? envelope.duration_ms / 1000
          : null,
      usage: envelope.usage ?? null,
    },
  };
}

/**
 * @description Execute one Claude Code CLI vision request
 * @summary Writes the image to an isolated 0600 temp file, runs `claude` with a
 * fixed argv (prompt, JSON output, vision schema, `Read` tool only, model) and
 * no shell, then parses the JSON envelope.
 * @param {ModlensProviderOptions} options - image, model, prompt and settings.
 * @returns {Promise<ModlensProviderParsedOutput>} the structured result and metadata.
 * @throws {ModlensProviderError} when the CLI cannot start, times out or returns unusable output.
 * @function executeClaudeCli
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function executeClaudeCli(
  options: ModlensProviderOptions
): Promise<ModlensProviderParsedOutput> {
  const model =
    options.model || options.settings?.model || CLAUDE_CLI_DEFAULT_MODEL;

  return withIsolatedImage(options.image, async (imagePath, workdir) => {
    const prompt = buildVisionPrompt({
      imageSource: imagePath,
      extraPrompt: options.extraPrompt,
    });
    const args = [
      "-p",
      prompt,
      "--output-format",
      "json",
      "--json-schema",
      visionResultSchemaJson(),
      "--allowedTools",
      "Read",
      "--model",
      model,
    ];
    const { stdout } = await runFixedCommand(
      "claude-cli",
      {
        command: options.providerBin || "claude",
        args,
        cwd: workdir,
      },
      options.timeoutMs,
      undefined,
      options.signal
    );
    return parseClaudeCliOutput(stdout);
  });
}

/**
 * @description Claude Code CLI provider descriptor
 * @summary Canonical name `claude-cli`; uses {@link CLAUDE_CLI_DEFAULT_MODEL}
 * when no model is configured.
 * @const {ModlensVisionProvider}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const claudeCliProvider: ModlensVisionProvider = {
  name: "claude-cli",
  defaultModel: CLAUDE_CLI_DEFAULT_MODEL,
  execute: executeClaudeCli,
};
