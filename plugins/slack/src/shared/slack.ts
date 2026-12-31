/**
 * @module harness-slack/shared/slack
 * @description Pure contracts of the Slack notices: kinds, message text and failure reading.
 * @summary Framework-free: no Node, Nest or Angular import. A plugin reaches the
 * masking through `@decaf-ts/harness-plugin-sdk/shared`.
 */
import {
  redactSecrets,
  scrubSensitivePatterns,
} from "@decaf-ts/harness-plugin-sdk/shared";

/** The message that proves the settings when they are saved. */
export const SLACK_TEST_MESSAGE = "This channel hears the harness now.";

/** Longest message sent to Slack, in characters. */
export const SLACK_MESSAGE_MAX_LENGTH = 1000;

/** Window in which the same card or run and the same state make one message. */
export const SLACK_DEDUPE_WINDOW_MS = 60_000;

/** Most messages sent in one minute. */
export const SLACK_MESSAGES_PER_MINUTE = 20;

/** Delays of the three retries of a failed message: 10 seconds, 1 minute and 5 minutes. */
export const SLACK_RETRY_DELAYS_MS: readonly number[] = [10_000, 60_000, 300_000];

/** What a notice tells about. */
export type SlackNoticeKind = "waits" | "done" | "failed" | "notify";

/** Parts of one message before masking and escaping. */
export interface SlackMessageParts {
  /** `Waiting for you`, `Done`, `Failed` or the name of the workflow. */
  what: string;
  /** Title of the card, the state of the workflow or the text of its Notify block. */
  title: string;
  /** Reason shown after a line break, when there is one. */
  reason?: string;
}

/** Slack answers that will never be accepted by trying again. */
const PERMANENT_CODES = new Set([
  "invalid_auth",
  "not_in_channel",
  "channel_not_found",
]);

/** Human reason of a permanent Slack answer, in words. */
const PERMANENT_REASONS: Readonly<Record<string, string>> = {
  invalid_auth: "Slack refused the key",
  not_in_channel: "The app is not in the channel",
  channel_not_found: "The channel was not found",
};

/** What is known about a failure to send a message to Slack. */
export interface SlackFailure {
  /** Reason in words, masked, for `state` and the `400` of a refused save. */
  reason: string;
  /** Whether a later try may work: a failure of the network or a `429`. */
  retryable: boolean;
  /** Whether Slack gave an answer that trying again will never change. */
  permanent: boolean;
  /** Slack error code, when it gave one. */
  code?: string;
}

/**
 * @description Masks secrets and escapes the marks Slack reads
 * @summary Runs the masking shared by the harness (its patterns and the secret
 * assignments of the plugin SDK), then escapes `&`, `<` and `>` so a title calls
 * nobody, and caps the result at 1,000 characters.
 * @param {string} text - the text to prepare.
 * @return {string} the text safe to send to Slack.
 * @function prepareSlackText
 * @category Plugins
 */
export function prepareSlackText(text: string): string {
  const masked = scrubSensitivePatterns(redactSecrets(String(text ?? "")));
  const escaped = masked
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped.length > SLACK_MESSAGE_MAX_LENGTH
    ? `${escaped.slice(0, SLACK_MESSAGE_MAX_LENGTH - 3)}...`
    : escaped;
}

/**
 * @description Builds the one plain message of a notice
 * @summary `<what>: <title>` and, after a line break, the reason; masked,
 * escaped for Slack and capped at 1,000 characters.
 * @param {SlackMessageParts} parts - what the message says.
 * @return {string} the text of the message.
 * @function composeSlackText
 * @category Plugins
 */
export function composeSlackText(parts: SlackMessageParts): string {
  const reason = parts.reason?.trim();
  const raw = `${parts.what}: ${parts.title}${reason ? `\n${reason}` : ""}`;
  return prepareSlackText(raw);
}

/**
 * @description Formats the state that says Slack took the last message
 * @param {number | Date} at - time of the answer.
 * @return {string} `Sent, <hour>` in local time.
 * @function slackSentState
 * @category Plugins
 */
export function slackSentState(at: number | Date = Date.now()): string {
  const date = at instanceof Date ? at : new Date(at);
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `Sent, ${hour}:${minute}`;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error ?? "");
}

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const value = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    response?: { status?: unknown };
  };
  const candidates = [
    value.status,
    value.statusCode,
    value.response?.status,
    value.code,
  ];
  for (const candidate of candidates) {
    const number =
      typeof candidate === "number" ? candidate : Number(String(candidate ?? ""));
    if (Number.isInteger(number) && number >= 100 && number <= 599) return number;
  }
  const inText = /HTTP\s+(\d{3})/i.exec(messageOf(error));
  return inText ? Number(inText[1]) : undefined;
}

function bounded(text: string): string {
  const masked = scrubSensitivePatterns(redactSecrets(text)).replace(/\s+/g, " ").trim();
  return masked.length > 300 ? `${masked.slice(0, 297)}...` : masked;
}

/**
 * @description Reads a failure of Slack into a reason in words and whether it is worth trying again
 * @summary `invalid_auth`, `not_in_channel`, `channel_not_found` and other
 * answers of the API are permanent; a `429` and anything that did not reach
 * Slack are tried again.
 * @param {unknown} error - what the send threw.
 * @return {SlackFailure} the reason in words and the kind of failure.
 * @function classifySlackFailure
 * @category Plugins
 */
export function classifySlackFailure(error: unknown): SlackFailure {
  const message = messageOf(error);
  const codeMatch = /Slack API\s+\S+\s+failed:\s*([a-z0-9_]+)\b/i.exec(message);
  const code = codeMatch?.[1]?.toLowerCase();
  const status = statusOf(error);
  if (code === "ratelimited" || status === 429) {
    return {
      reason: "Slack is limiting requests; try again later",
      retryable: true,
      permanent: false,
      ...(code ? { code } : {}),
    };
  }
  if (code && PERMANENT_CODES.has(code)) {
    return {
      reason: PERMANENT_REASONS[code]!,
      retryable: false,
      permanent: true,
      code,
    };
  }
  if (status === 404) {
    return {
      reason: PERMANENT_REASONS.channel_not_found!,
      retryable: false,
      permanent: true,
    };
  }
  if (status === 401 || status === 403) {
    return {
      reason: PERMANENT_REASONS.invalid_auth!,
      retryable: false,
      permanent: true,
    };
  }
  if (code) {
    return {
      reason: bounded(`Slack refused the message: ${code}`),
      retryable: false,
      permanent: true,
      code,
    };
  }
  if (status !== undefined) {
    return {
      reason: bounded(`Slack answered with HTTP ${status}`),
      retryable: false,
      permanent: true,
    };
  }
  const detail = bounded(message || "no answer");
  return {
    reason: bounded(`Slack could not be reached: ${detail}`),
    retryable: true,
    permanent: false,
  };
}
