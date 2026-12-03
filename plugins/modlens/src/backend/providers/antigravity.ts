import type {
  ModlensProviderFailureContext,
  ModlensProviderOptions,
  ModlensProviderParsedOutput,
  ModlensVisionProvider,
} from "../../shared/contracts.js";
import { KILL_GRACE_MS } from "../../shared/defaults.js";
import { ModlensProviderError } from "../../shared/errors.js";
import { buildVisionPrompt } from "../../shared/prompt.js";
import { visionResultSchemaJson } from "../../shared/schema.js";
import {
  ApiKeyFailureError,
  parseResetDuration,
} from "./api-keys.js";
import { parseJsonLoose, tryParseJson } from "../../shared/util/json.js";
import { runFixedCommand } from "../util/spawn.js";
import { withIsolatedImage } from "./agent-isolation.js";

/**
 * @description Default Antigravity CLI model
 * @const {string}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const ANTIGRAVITY_DEFAULT_MODEL = "gemini-3.6-flash-low";

interface AgyPrintEnvelope {
  conversation_id?: string;
  status?: string;
  response?: string;
  structured_output?: unknown;
  duration_seconds?: number;
  usage?: unknown;
  error?: string;
  [key: string]: unknown;
}

const SWITCH_HINT = `Or switch to a provider with its own quota and no interactive login: set MODLENS__PROVIDERS__GEMINI_API__API_KEY (free key, no card: https://aistudio.google.com) and MODLENS__DEFAULTS__PROVIDER=gemini-api.`;

function parseEnvelope(stdout: string): AgyPrintEnvelope {
  const parsed = parseJsonLoose(stdout);
  if (!parsed || typeof parsed !== "object") {
    throw new ModlensProviderError(
      "Failed to parse Antigravity CLI JSON output."
    );
  }
  return parsed as AgyPrintEnvelope;
}

/**
 * @description Parse the Antigravity CLI JSON envelope
 * @summary Reads the structured output (or parses the `response` string),
 * rejects a non-success status, and maps conversation id, duration and usage
 * into the provider metadata shape.
 * @param {string} stdout - raw CLI stdout.
 * @returns {ModlensProviderParsedOutput} the structured result and metadata.
 * @throws {ModlensProviderError} when the output is not JSON, reports a non-success status or has no result.
 * @function parseAntigravityOutput
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function parseAntigravityOutput(
  stdout: string
): ModlensProviderParsedOutput {
  const envelope = parseEnvelope(stdout);

  if (envelope.status && envelope.status !== "SUCCESS") {
    throw new ModlensProviderError(
      `Antigravity CLI reported status ${envelope.status}.`
    );
  }

  const result =
    envelope.structured_output ??
    (typeof envelope.response === "string"
      ? tryParseJson(envelope.response)
      : null);

  if (result === null || result === undefined) {
    throw new ModlensProviderError(
      "Antigravity CLI output contains no structured result. Check that the model finished the task (auth, quota, timeout)."
    );
  }

  return {
    result,
    meta: {
      conversationId: envelope.conversation_id ?? null,
      durationSeconds: envelope.duration_seconds ?? null,
      usage: envelope.usage ?? null,
    },
  };
}

/**
 * @description Explain an Antigravity CLI failure from its envelope
 * @summary Recognizes quota exhaustion (returning an
 * {@link ApiKeyFailureError} with reset information), locked keyring / login
 * failures, and runs that exited with no tokens consumed, each with actionable
 * guidance and a switch-provider hint. Returns `null` when no specific advice
 * applies.
 * @param {ModlensProviderFailureContext} context - captured stdout, stderr and exit code.
 * @returns {string | Error | null} advice, a typed error, or `null`.
 * @function describeAntigravityFailure
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function describeAntigravityFailure(
  context: ModlensProviderFailureContext
): string | Error | null {
  let envelope: AgyPrintEnvelope | null;
  try {
    envelope = parseEnvelope(context.stdout);
  } catch {
    envelope = null;
  }
  if (!envelope) return null;

  const agyError =
    typeof envelope.error === "string" ? envelope.error.trim() : "";
  const evidence = `${agyError}\n${context.stderr}`.toLowerCase();

  if (evidence.includes("quota")) {
    const text = [
      agyError || "Antigravity CLI reported a quota error.",
      "agy's free tier is one weekly bucket shared by the desktop app, the CLI and the SDK, and subagents drain it in parallel. Wait for the reset or use a different provider.",
      SWITCH_HINT,
    ].join("\n\n");
    return new ApiKeyFailureError(text, {
      quotaCooldown: "default",
      resetAfterMs: parseResetDuration(`${agyError}\n${context.stderr}`),
    });
  }

  if (
    evidence.includes("not logged into antigravity") ||
    evidence.includes("getting token source") ||
    evidence.includes("keyring") ||
    evidence.includes("failed to read token store")
  ) {
    return [
      "Antigravity CLI cannot read its stored login token.",
      "On Linux this usually means the OS keyring is locked, which is normal for headless sessions. Unlock the keyring, run modlens from a desktop session, or sign in again with `agy`.",
      SWITCH_HINT,
    ].join("\n\n");
  }

  const totalTokens = (
    envelope.usage as { total_tokens?: number } | undefined
  )?.total_tokens;
  if (agyError || totalTokens === 0) {
    return [
      agyError ||
        "Antigravity CLI exited before doing any work (no tokens consumed).",
      "Usually auth or quota. Check `agy` interactively for the real reason.",
      SWITCH_HINT,
    ].join("\n\n");
  }

  return null;
}

/**
 * @description Execute one Antigravity CLI vision request
 * @summary Writes the image to an isolated 0600 temp file, runs `agy` with a
 * fixed argv (prompt, JSON output, vision schema, model, print timeout) and no
 * shell, then parses the JSON envelope. Failures are explained by
 * {@link describeAntigravityFailure}.
 * @param {ModlensProviderOptions} options - image, model, prompt and settings.
 * @returns {Promise<ModlensProviderParsedOutput>} the structured result and metadata.
 * @throws {ModlensProviderError} when the CLI cannot start, times out or returns unusable output.
 * @function executeAntigravityCli
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export async function executeAntigravityCli(
  options: ModlensProviderOptions
): Promise<ModlensProviderParsedOutput> {
  const model = options.model || ANTIGRAVITY_DEFAULT_MODEL;
  const printTimeout = `${Math.max(1, Math.ceil(options.timeoutMs / 1000))}s`;

  return withIsolatedImage(options.image, async (imagePath, workdir) => {
    const prompt = buildVisionPrompt({
      imageSource: imagePath,
      extraPrompt: options.extraPrompt,
    });
    const args = [
      "-p",
      prompt,
      "--dangerously-skip-permissions",
      "--output-format",
      "json",
      "--json-schema",
      visionResultSchemaJson(),
      "--model",
      model,
      "--print-timeout",
      printTimeout,
    ];
    const { stdout } = await runFixedCommand(
      "antigravity-cli",
      {
        command: options.providerBin || "agy",
        args,
        cwd: workdir,
      },
      options.timeoutMs + KILL_GRACE_MS,
      describeAntigravityFailure,
      options.signal
    );
    return parseAntigravityOutput(stdout);
  });
}

/**
 * @description Antigravity CLI provider descriptor
 * @summary Canonical name `antigravity-cli`; declares that the CLI enforces
 * its own print timeout.
 * @const {ModlensVisionProvider}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const antigravityCliProvider: ModlensVisionProvider = {
  name: "antigravity-cli",
  defaultModel: ANTIGRAVITY_DEFAULT_MODEL,
  execute: executeAntigravityCli,
  hasInternalTimeout: true,
};
