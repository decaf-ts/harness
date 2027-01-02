import { existsSync } from "node:fs";
import { join } from "node:path";
import { scrubSensitivePatterns } from "../../llm/redaction";
import { TaskError } from "../errors";
import { MAX_LOG_CHARS } from "./constants";
import type { CheckRunView } from "./interfaces";
import type { WorkspaceCheckRun } from "./models";

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Whether an error is the timeout of a managed process. */
export function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "ProcessTimeoutError";
}

/** Whether an error is the cancellation of a managed process by its signal. */
export function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "ProcessCancelledError";
}

/** Output captured by a timeout or cancellation error, when it carries one. */
export function errorOutput(error: unknown): {
  stdout: string;
  stderr: string;
  truncated: boolean;
} {
  const output = (
    error as {
      output?: {
        stdout?: string;
        stderr?: string;
        stdoutTruncated?: boolean;
        stderrTruncated?: boolean;
      };
    }
  )?.output;
  if (!output) return { stdout: "", stderr: "", truncated: false };
  return {
    stdout: output.stdout ?? "",
    stderr: output.stderr ?? "",
    truncated: Boolean(output.stdoutTruncated || output.stderrTruncated),
  };
}

export function combineOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter((part) => part.length > 0).join("\n");
}

/** What a command printed: stdout, then stderr after a blank line when both have text. */
export function printedOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter((part) => part.length > 0).join("\n\n");
}

/**
 * Scrub secrets first, then keep the last {@link MAX_LOG_CHARS} characters, so
 * a cut never leaves half a secret.
 */
export function keptLog(
  text: string,
  truncated = false
): { log: string; cut: boolean } {
  const scrubbed = scrubSensitivePatterns(text);
  const cut = truncated || scrubbed.length > MAX_LOG_CHARS;
  return {
    log: cut ? scrubbed.slice(-MAX_LOG_CHARS) : scrubbed,
    cut,
  };
}

/** Last 20 lines of a text, each cut at 500 characters and scrubbed. */
export function tailOf(text: string): string {
  const body = text.replace(/\r\n/g, "\n").replace(/\n$/, "");
  if (!body.length) return "";
  const lines = body.split("\n").slice(-20);
  return scrubSensitivePatterns(
    lines.map((line) => line.slice(0, 500)).join("\n")
  );
}

/** Whether a `bash` program exists where this platform would find it. */
export function bashAvailable(): boolean {
  if (process.platform !== "win32") return true;
  const path = process.env.PATH ?? "";
  return path
    .split(";")
    .filter(Boolean)
    .some((folder) => existsSync(join(folder, "bash.exe")));
}

/** A whole number from a query value, between 1 and `max`. */
export function pageNumber(
  value: unknown,
  name: string,
  max: number,
  absent: number
): number {
  if (value === undefined || value === "") return absent;
  const text = String(value);
  if (!/^\d+$/.test(text)) {
    throw new TaskError(`"${name}" must be a whole number from 1 to ${max}`);
  }
  const number = Number(text);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new TaskError(`"${name}" must be a whole number from 1 to ${max}`);
}

/** The view of a kept run, without its log. */
export function runView(row: WorkspaceCheckRun): CheckRunView {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    place: row.place,
    ...(row.taskId !== undefined ? { taskId: row.taskId } : {}),
    name: row.name,
    command: row.command,
    result: row.result,
    startedAt: row.startedAt,
    ...(row.seconds !== undefined ? { seconds: row.seconds } : {}),
    ...(row.cut !== undefined ? { cut: row.cut } : {}),
  };
}
