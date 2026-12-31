import { existsSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { scrubSensitivePatterns } from "../llm/redaction";
import {
  childEnvironment,
  isolatedEnvironment,
} from "../tools/childEnvironment";
import type { SubprocessService } from "../tools/SubprocessService";
import { WorkflowRunError } from "./errors";
import { readPath } from "./executor";
import {
  DEFAULT_COMMAND_MINUTES,
  WORKFLOW_LIMIT_RANGES,
  parseLimitNumber,
} from "./limits";
import type { WorkflowBlock, WorkflowDocument } from "./types";

/** Longest text of one value of the run placed in the environment, in characters. */
const VALUE_MAX_CHARS = 32_000;
/** Longest standard output kept as the output of the block, the last characters. */
const OUTPUT_MAX_CHARS = 20_000;
/** Most lines of the failure text kept, the last ones. */
const TAIL_LINES = 20;
/** Longest one line of the failure text, in characters. */
const LINE_MAX_CHARS = 500;

const VALUE_PATTERN = /\{\{\s*([\w.-]+)\s*\}\}/g;

/**
 * @description What {@link runCommandBlock} needs to run a command
 * @summary The runner of long commands with its sandbox; without one the block
 * fails.
 * @interface CommandBlockDeps
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface CommandBlockDeps {
  /** The subprocess seam with its sandbox, the runner of long commands. */
  subprocess?: SubprocessService;
}

/**
 * @description Input of one run of a `command` block
 * @summary The run, the block, the folder to run in (absent fails the block),
 * the variables and the texts of the run given as `WF_*` environment values,
 * the limit in minutes and the run's abort signal.
 * @interface CommandBlockRequest
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface CommandBlockRequest {
  /** The run whose command this is; names the session of the command. */
  runId: string;
  /** The block whose `command` runs. */
  block: WorkflowBlock;
  /** Folder the command runs in; absent fails the block. */
  folder?: string;
  /** Variables of the run; each `{{path}}` of the command reads one. */
  values?: Record<string, any>;
  /** Output of the previous block, given as `WF_LAST` and `{{last}}`. */
  lastOutput?: string;
  /** The data that entered the block, read by `{{last.<path>}}`. */
  lastData?: unknown;
  /** Input of the run, given as `WF_INPUT` and `{{input}}`. */
  input?: string;
  /** Limit in minutes, 1 to 60, 10 when absent or not a number. */
  minutes?: number;
  /** Abort signal of the run; ends the command and what it started. */
  signal?: AbortSignal;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "ProcessTimeoutError";
}

function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "ProcessCancelledError";
}

function bashAvailable(): boolean {
  const exe = process.platform === "win32" ? "bash.exe" : "bash";
  const path = process.env.PATH ?? "";
  return path
    .split(delimiter)
    .filter(Boolean)
    .some((folder) => {
      const file = join(folder, exe);
      try {
        return existsSync(file) && statSync(file).isFile();
      } catch {
        return false;
      }
    });
}

function isFolder(path: string | undefined): path is string {
  if (!path || !existsSync(path)) return false;
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function textValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.slice(0, VALUE_MAX_CHARS);
}

/**
 * @description Whether a workflow document has a block with a command text
 * @summary A `command` block with a non-blank `command` runs it when a runner
 * is given; a block with only a `message` answers the message.
 * @param {WorkflowDocument} [document] - the document to inspect.
 * @return {boolean} `true` when at least one block has a command text.
 * @function hasCommandBlock
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function hasCommandBlock(document?: WorkflowDocument): boolean {
  return (document?.nodes ?? []).some(
    (node) =>
      node.kind === "command" &&
      typeof node.command === "string" &&
      node.command.trim().length > 0
  );
}

/**
 * @description Minutes a `command` block may run
 * @summary Reads `config.timeoutMinutes`, a whole number from 1 to 600; absent
 * or not a number is 10, out of range is kept at the nearest end.
 * @param {WorkflowBlock} [block] - the command block.
 * @return {number} the limit in minutes.
 * @function commandMinutes
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function commandMinutes(
  block: Pick<WorkflowBlock, "config"> | undefined
): number {
  const parsed = parseLimitNumber((block?.config ?? {})["timeoutMinutes"]);
  if (parsed === undefined) return DEFAULT_COMMAND_MINUTES;
  const whole = Math.trunc(parsed);
  const { min, max } = WORKFLOW_LIMIT_RANGES.timeoutMinutes;
  if (whole < min) return min;
  if (whole > max) return max;
  return whole;
}

/**
 * @description Replace each `{{path}}` of a command with an environment variable
 * @summary Each path gets the name `WF_<n>` (the same path keeps the same
 * name), and its value goes in the environment, cut at 32,000 characters.
 * `{{input}}` is `WF_INPUT` and `{{last}}` is `WF_LAST`, always present. No
 * value ever enters the command text.
 * @param {string} text - the command text.
 * @param {object} source - input, last output, `last` answer data and variables of the run.
 * @return {{ command: string; env: Record<string, string> }} the command with `${WF_*}` references and the environment entries.
 * @function commandLiteral
 * @memberOf module:harness/core/workflow
 */
export function commandLiteral(
  text: string,
  source: {
    input?: string;
    lastOutput?: string;
    lastData?: unknown;
    values?: Record<string, any>;
  }
): { command: string; env: Record<string, string> } {
  const variables = source.values ?? {};
  const names = new Map<string, string>();
  let next = 1;
  const envName = (path: string): string => {
    if (path === "input") return "WF_INPUT";
    if (path === "last" || path === "lastOutput") return "WF_LAST";
    const existing = names.get(path);
    if (existing) return existing;
    const name = `WF_${next++}`;
    names.set(path, name);
    return name;
  };
  const valueOf = (path: string): unknown => {
    if (path.startsWith("last.")) {
      const data = source.lastData;
      if (data === undefined || data === null || typeof data !== "object") {
        return undefined;
      }
      return readPath(data as Record<string, any>, path.slice(5));
    }
    return readPath(variables, path);
  };
  const command = text.replace(
    VALUE_PATTERN,
    (_match, path: string) => `\${${envName(path)}}`
  );
  const env: Record<string, string> = {
    WF_INPUT: textValue(source.input ?? ""),
    WF_LAST: textValue(source.lastOutput ?? ""),
  };
  for (const [path, name] of names) {
    env[name] = textValue(valueOf(path));
  }
  return { command, env };
}

function lastChars(text: string, max: number): string {
  return text.length > max ? text.slice(-max) : text;
}

function tailOf(text: string): string {
  const body = text.replace(/\r\n/g, "\n").replace(/\n+$/, "");
  if (!body.length) return "";
  return scrubSensitivePatterns(
    body
      .split("\n")
      .slice(-TAIL_LINES)
      .map((line) => line.slice(0, LINE_MAX_CHARS))
      .join("\n")
  );
}

/**
 * @description Run the command of a `command` block, isolated, in its folder
 * @summary Runs `bash -lc` through the runner of long commands with its
 * sandbox, in `folder` (absent or not a folder fails the block with "Choose a
 * project with a workspace"). Each `{{path}}` of the command becomes
 * `${WF_<n>}` with the value in the environment; `WF_INPUT` and `WF_LAST` are
 * always given. Exit 0 answers the standard output, the last 20,000
 * characters, masked. Another code fails with `The command ended with <code>`
 * and the last 20 lines of the standard error (or of the output when it is
 * empty), each cut at 500 characters and masked. A refused or absent
 * isolation, a missing runner, a missing bash and the time limit fail the
 * block with their text; a cancelled run ends the command and what it started.
 * @param {CommandBlockDeps} deps - the subprocess seam with its sandbox.
 * @param {CommandBlockRequest} request - the run, block, folder, values and limit.
 * @return {Promise<{ output: string }>} the output of the block.
 * @throws {WorkflowRunError} when the block fails or the run is cancelled.
 * @function runCommandBlock
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export async function runCommandBlock(
  deps: CommandBlockDeps,
  request: CommandBlockRequest
): Promise<{ output: string }> {
  if (!isFolder(request.folder)) {
    throw new WorkflowRunError("Choose a project with a workspace");
  }
  const folder = request.folder;
  if (!deps?.subprocess) {
    throw new WorkflowRunError("The command runner is not available");
  }
  if (!deps.subprocess.sandboxed) {
    throw new WorkflowRunError("The command cannot run without isolation");
  }
  if (!bashAvailable()) {
    throw new WorkflowRunError("bash was not found");
  }
  if (request.signal?.aborted) {
    throw new WorkflowRunError("The command was cancelled");
  }
  const minutes = commandMinutes({ config: { timeoutMinutes: request.minutes } });
  const literal = commandLiteral(request.block.command ?? "", {
    input: request.input ?? "",
    lastOutput: request.lastOutput ?? "",
    ...(request.lastData !== undefined ? { lastData: request.lastData } : {}),
    values: request.values ?? {},
  });
  const env = isolatedEnvironment(childEnvironment({ ...literal.env }));
  try {
    const result = await deps.subprocess.run(
      ["bash", "-lc", literal.command],
      {
        sessionId: `workflow-${request.runId}`,
        workspaceRoot: folder,
        workingDirectory: folder,
        ...(request.signal ? { signal: request.signal } : {}),
      },
      {
        cwd: folder,
        timeoutMs: minutes * 60_000,
        toolName: "workflow_command",
        env,
      }
    );
    if (request.signal?.aborted) {
      throw new WorkflowRunError("The command was cancelled");
    }
    if (result.sandboxDenied) {
      const detail = `${result.stderr || result.stdout}\nThe sandbox refused this command.`.trim();
      throw new WorkflowRunError(scrubSensitivePatterns(detail));
    }
    if (result.exitCode === 0) {
      return {
        output: lastChars(
          scrubSensitivePatterns(result.stdout ?? ""),
          OUTPUT_MAX_CHARS
        ),
      };
    }
    const source =
      (result.stderr ?? "").trim().length > 0 ? result.stderr : (result.stdout ?? "");
    const tail = tailOf(source);
    const code =
      result.exitCode === null ? (result.signal ?? "no code") : result.exitCode;
    throw new WorkflowRunError(
      `The command ended with ${code}${tail ? `\n${tail}` : ""}`
    );
  } catch (error) {
    if (error instanceof WorkflowRunError) throw error;
    if (request.signal?.aborted || isCancelled(error)) {
      throw new WorkflowRunError("The command was cancelled");
    }
    if (isTimeout(error)) {
      throw new WorkflowRunError(
        `The command took more than ${minutes} minutes`
      );
    }
    throw new WorkflowRunError(scrubSensitivePatterns(messageOf(error)));
  }
}
