import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { JsonSchema } from "./types";
import type { TerminalExecution } from "./types";
import { TerminalError } from "../../shared/errors";
import {
  TerminalLiveService,
  type TerminalWaitResult,
} from "../services/TerminalLiveService";

/** Maximum UTF-8 bytes of one `terminal_read` result text. */
const READ_BYTE_LIMIT = 256 * 1024;

const ALLOWED_SIGNALS = [
  "SIGINT",
  "SIGTERM",
  "SIGKILL",
  "SIGHUP",
  "SIGTSTP",
] as const;

type AgentTerminalSignal = (typeof ALLOWED_SIGNALS)[number];

/** Structured tool output shared with the harness tool registry. */
export interface TerminalToolOutput {
  /** Model-facing content text. */
  content: string;
  /** Whether the call failed. */
  isError?: boolean;
  /** Structured failure details. */
  error?: { name: string; code?: string; message: string };
  /** Structured result metadata. */
  meta?: Record<string, any>;
}

interface SandboxLike {
  resolve(request: Record<string, unknown>): {
    mode: string;
    workspaceRoot: string;
  };
  confine?(
    argv: ReadonlyArray<string>,
    request: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<{ argv: string[]; enforcement: string }>;
}

class SandboxUnavailableError extends TerminalError {
  readonly sandboxCode = "SANDBOX_UNAVAILABLE";
  constructor(message: string) {
    super(message, "SandboxUnavailableError", 503);
  }
}

function configuredSandbox(): SandboxLike | undefined {
  try {
    const service = Service.get<any>("harness-sandbox-policy");
    if (
      service &&
      typeof service.isConfigured === "function" &&
      service.isConfigured() &&
      typeof service.resolve === "function"
    ) {
      return service as SandboxLike;
    }
  } catch {
    // No sandbox policy configured in this process.
  }
  return undefined;
}

/**
 * @description Sandbox mode each agent terminal was opened with
 * @summary Kept per live table, which every tool of the set shares. A terminal
 * keeps the confinement it was spawned with, whatever the session does later.
 */
const spawnModes = new WeakMap<TerminalLiveService, Map<string, string>>();

/** The sandbox mode of the calling session now; `undefined` without a sandbox. */
function sandboxModeOf(context: TerminalExecution): string | undefined {
  return configuredSandbox()?.resolve({
    sessionId: context.sessionId,
    workspaceRoot: context.workspaceRoot,
  }).mode;
}

async function confineCreateArgv(
  argv: string[],
  context: TerminalExecution
): Promise<string[]> {
  const sandbox = configuredSandbox();
  if (!sandbox) return argv;
  const request = {
    sessionId: context.sessionId,
    workspaceRoot: context.workspaceRoot,
  };
  const policy = sandbox.resolve(request);
  if (typeof sandbox.confine !== "function") {
    throw new SandboxUnavailableError(
      "sandbox confinement is not wired for the terminal_create tool; refusing to open an unconfined session"
    );
  }
  const confined = await sandbox.confine(argv, request, {
    toolName: "terminal_create",
    signal: context.signal,
    record: false,
  });
  if (policy.mode !== "danger-full-access" && confined.enforcement !== "full") {
    throw new SandboxUnavailableError(
      `the sandbox runner reported "${confined.enforcement}" enforcement for the confined mode "${policy.mode}"; refusing to open an unconfined session`
    );
  }
  return [...confined.argv];
}

function boundBytes(
  text: string,
  maxBytes: number
): { text: string; truncated: boolean } {
  const buf = Buffer.from(text, "utf8");
  if (buf.byteLength <= maxBytes) return { text, truncated: false };
  let end = maxBytes;
  while (end > 0 && ((buf[end] ?? 0) & 0xc0) === 0x80) end -= 1;
  return { text: buf.subarray(0, end).toString("utf8"), truncated: true };
}

function errorOutput(error: unknown): TerminalToolOutput {
  const sandboxCode = (error as { sandboxCode?: string })?.sandboxCode;
  if (
    error instanceof SandboxUnavailableError ||
    sandboxCode === "SANDBOX_UNAVAILABLE"
  ) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: message,
      isError: true,
      error: {
        name: "SandboxUnavailableError",
        code: "SANDBOX_UNAVAILABLE",
        message,
      },
    };
  }
  const numericCode = (error as { code?: unknown })?.code;
  if (typeof numericCode === "number" && numericCode >= 400) {
    const name =
      (error as { constructor?: { name?: string } }).constructor?.name ??
      "TerminalToolError";
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: message,
      isError: true,
      error: { name, code: String(numericCode), message },
    };
  }
  if (error instanceof TerminalError) {
    const name =
      (error as { constructor?: { name?: string } }).constructor?.name ??
      "TerminalError";
    return {
      content: error.message,
      isError: true,
      error: { name, code: String(error.code ?? ""), message: error.message },
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: message,
    isError: true,
    error: { name: "TerminalToolError", message },
  };
}

function requireUuid(args: Record<string, any>): string {
  if (typeof args?.uuid !== "string" || args.uuid.trim().length === 0) {
    throw new TerminalError(
      "a terminal uuid is required",
      "TerminalValidationError",
      400
    );
  }
  return args.uuid;
}

abstract class AgentTerminalToolBase {
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly parameters: JsonSchema;
  readonly requiresApproval: boolean = false;

  constructor(protected readonly live: TerminalLiveService) {}

  definition() {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  abstract run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput>;

  async execute(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    try {
      return await this.run(args ?? {}, context);
    } catch (error: unknown) {
      return errorOutput(error);
    }
  }
}

/** `terminal_create`: open an agent terminal and run a command. */
export class TerminalCreateTool extends AgentTerminalToolBase {
  readonly name = "terminal_create";
  override readonly requiresApproval = true;
  readonly description =
    'Open a persistent terminal in the terminal panel and run a command in it. Spawns an interactive shell, writes the command + Enter to its stdin, and returns a uuid handle. The terminal stays alive after the command exits; use terminal_send (submit=true to run a command), terminal_read, terminal_signal, and terminal_close. The terminal appears as a new tab titled with the title you provide.';
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["title", "command"],
    properties: {
      title: {
        type: "string",
        description: "Short human-readable label for the terminal tab.",
      },
      command: {
        type: "string",
        description:
          'Shell command to run in the freshly spawned shell; the host appends Enter. Pass "" to open a bare shell.',
      },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    if (typeof args.title !== "string" || args.title.trim().length === 0) {
      throw new TerminalError(
        "terminal_create requires a non-empty title",
        "TerminalValidationError",
        400
      );
    }
    if (typeof args.command !== "string") {
      throw new TerminalError(
        "terminal_create requires a command string",
        "TerminalValidationError",
        400
      );
    }
    const baseArgv = await this.live.resolveShellArgv();
    const mode = sandboxModeOf(context);
    const argv = await confineCreateArgv(baseArgv, context);
    const info = await this.live.createAgentTerminal(context.sessionId, {
      title: args.title,
      command: args.command,
      argv,
      workspaceRoot: context.workspaceRoot,
    });
    if (mode) {
      const modes = spawnModes.get(this.live) ?? new Map<string, string>();
      spawnModes.set(this.live, modes.set(info.id, mode));
    }
    return {
      content: `Opened terminal "${info.title}" (uuid: ${info.id}). The panel tab appears automatically; use terminal_read to see output and terminal_send (with submit=true) to run more commands.`,
      meta: { uuid: info.id, title: info.title },
    };
  }
}

/** `terminal_list`: list the agent terminals of the calling session. */
export class TerminalListTool extends AgentTerminalToolBase {
  readonly name = "terminal_list";
  readonly description =
    "List every terminal the current agent has opened in this session with its uuid, title, command and exit status.";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    properties: {},
  };

  async run(
    _args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    const terminals = this.live.agentList(context.sessionId).map((info) => ({
      uuid: info.id,
      title: info.title,
      command: info.command,
      exited: info.state === "exited" || info.state === "closed",
      exitCode: info.exitCode,
      exitSignal: info.signal,
      waiting: info.waiting,
    }));
    if (terminals.length === 0) {
      return {
        content: "No agent terminals open in this session.",
        meta: { terminals },
      };
    }
    const lines = terminals.map((terminal) => {
      const status = terminal.exited
        ? `exited (code ${terminal.exitCode ?? "?"}, signal ${terminal.exitSignal ?? "none"})`
        : "running";
      return `  ${terminal.uuid}  "${terminal.title}"  [${status}]  $ ${terminal.command}`;
    });
    return {
      content: `Agent terminals in this session:\n${lines.join("\n")}`,
      meta: { terminals },
    };
  }
}

/** `terminal_send`: write raw text to an agent terminal. */
export class TerminalSendTool extends AgentTerminalToolBase {
  readonly name = "terminal_send";
  override readonly requiresApproval = true;
  readonly description =
    "Send raw text (keystrokes) to a terminal opened with terminal_create. Set submit=true to append an Enter key; do not include trailing newlines. Use terminal_signal with SIGINT to interrupt a running command.";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["uuid", "text"],
    properties: {
      uuid: { type: "string", description: "Terminal uuid." },
      text: {
        type: "string",
        description: "UTF-8 text to write verbatim to the stdin.",
      },
      submit: {
        type: "boolean",
        description: "Append an Enter key after the text. Default: false.",
      },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    const uuid = requireUuid(args);
    if (typeof args.text !== "string") {
      throw new TerminalError(
        "terminal_send requires a text string",
        "TerminalValidationError",
        400
      );
    }
    const spawned = spawnModes.get(this.live)?.get(uuid);
    const current = sandboxModeOf(context);
    if (spawned && current && spawned !== current) {
      await this.live.agentClose(context.sessionId, uuid);
      spawnModes.get(this.live)?.delete(uuid);
      throw new TerminalError(
        `terminal ${uuid} was closed: the sandbox mode changed; open a new one`,
        "TerminalSandboxModeChangedError",
        409
      );
    }
    const bytes = await this.live.agentSend(
      context.sessionId,
      uuid,
      args.text,
      args.submit === true
    );
    return {
      content: `Sent ${bytes} byte(s) to terminal ${uuid}.`,
      meta: { uuid, bytes },
    };
  }
}

/** `terminal_read`: read a bounded page of an agent terminal transcript. */
export class TerminalReadTool extends AgentTerminalToolBase {
  readonly name = "terminal_read";
  readonly description =
    "Read a bounded page of retained output from an agent terminal without sending input. Use offset to paginate from the start (negative reads from the end); returns totalLines and at most 256 KiB per call.";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["uuid"],
    properties: {
      uuid: { type: "string", description: "Terminal uuid." },
      offset: {
        type: "number",
        description:
          "0-based line offset from the start; negative reads from the end. Default 0.",
      },
      count: {
        type: "number",
        description: "Maximum lines to return (default 500, cap 500).",
      },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    const uuid = requireUuid(args);
    const offset =
      typeof args.offset === "number" ? Math.trunc(args.offset) : undefined;
    const count =
      typeof args.count === "number" ? Math.trunc(args.count) : undefined;
    const result = this.live.agentRead(context.sessionId, uuid, offset, count);
    const bounded = boundBytes(result.text, READ_BYTE_LIMIT);
    return {
      content: bounded.text,
      meta: {
        uuid,
        totalLines: result.totalLines,
        lineBegin: result.lineBegin,
        lineEnd: result.lineEnd,
        truncated: bounded.truncated,
      },
    };
  }
}

/** `terminal_wait_for`: wait for a pattern in an agent terminal transcript. */
export class TerminalWaitForTool extends AgentTerminalToolBase {
  readonly name = "terminal_wait_for";
  readonly description =
    'Block until a pattern appears in an agent terminal\'s retained transcript, until the timeout elapses, or until the terminal exits. The needle is a JavaScript regular expression (invalid patterns fall back to verbatim matching). Returns found with line/column/match, timeout, exited or skipped. Default timeout is 10 seconds; the user can skip the wait from the terminal tab.';
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["uuid", "needle"],
    properties: {
      uuid: { type: "string", description: "Terminal uuid." },
      needle: {
        type: "string",
        description:
          "JavaScript regular expression to wait for (case-sensitive); must be non-empty.",
      },
      timeout_ms: {
        type: "number",
        description: "Maximum wait in milliseconds (default 10000, minimum 100).",
      },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    const uuid = requireUuid(args);
    if (typeof args.needle !== "string" || args.needle.length === 0) {
      throw new TerminalError(
        "terminal_wait_for requires a non-empty needle",
        "TerminalValidationError",
        400
      );
    }
    const timeoutMs =
      typeof args.timeout_ms === "number" ? args.timeout_ms : undefined;
    const result: TerminalWaitResult = await this.live.agentWaitFor(
      context.sessionId,
      uuid,
      args.needle,
      timeoutMs,
      context.signal
    );
    return {
      content: JSON.stringify(result),
      meta: { ...result },
    };
  }
}

/** `terminal_resize`: resize an agent terminal (clamped 2..1024). */
export class TerminalResizeTool extends AgentTerminalToolBase {
  readonly name = "terminal_resize";
  readonly description =
    "Resize an agent terminal's grid (cols x rows), clamped to a 2..1024 range. Returns the dimensions actually applied.";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["uuid", "cols", "rows"],
    properties: {
      uuid: { type: "string", description: "Terminal uuid." },
      cols: { type: "number", description: "New column count." },
      rows: { type: "number", description: "New row count." },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    const uuid = requireUuid(args);
    if (
      typeof args.cols !== "number" ||
      typeof args.rows !== "number" ||
      !Number.isFinite(args.cols) ||
      !Number.isFinite(args.rows)
    ) {
      throw new TerminalError(
        "terminal_resize requires numeric cols and rows",
        "TerminalValidationError",
        400
      );
    }
    const dims = this.live.agentResize(
      context.sessionId,
      uuid,
      args.cols,
      args.rows
    );
    return {
      content: `Resized terminal ${uuid} to ${dims.cols}x${dims.rows}.`,
      meta: { uuid, ...dims },
    };
  }
}

/** `terminal_signal`: send a POSIX signal to an agent terminal foreground. */
export class TerminalSignalTool extends AgentTerminalToolBase {
  readonly name = "terminal_signal";
  readonly description =
    'Send a POSIX signal to an agent terminal foreground program: SIGINT (Ctrl+C), SIGTERM, SIGKILL, SIGHUP or SIGTSTP (Ctrl+Z). Use terminal_signal instead of sending control characters as text.';
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["uuid", "signal"],
    properties: {
      uuid: { type: "string", description: "Terminal uuid." },
      signal: {
        type: "string",
        enum: [...ALLOWED_SIGNALS],
        description: "Signal to deliver.",
      },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    const uuid = requireUuid(args);
    if (
      typeof args.signal !== "string" ||
      !(ALLOWED_SIGNALS as readonly string[]).includes(args.signal)
    ) {
      throw new TerminalError(
        `terminal_signal requires one of ${ALLOWED_SIGNALS.join(", ")}`,
        "TerminalValidationError",
        400
      );
    }
    await this.live.agentSignal(
      context.sessionId,
      uuid,
      args.signal as AgentTerminalSignal
    );
    return {
      content: `Sent ${args.signal} to terminal ${uuid}.`,
      meta: { uuid, signal: args.signal },
    };
  }
}

/** `terminal_close`: close an agent terminal and release its process. */
export class TerminalCloseTool extends AgentTerminalToolBase {
  readonly name = "terminal_close";
  readonly description =
    "Close an agent terminal and release its process. The terminal's panel tab is removed automatically. Close terminals you no longer need.";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["uuid"],
    properties: {
      uuid: { type: "string", description: "Terminal uuid." },
    },
  };

  async run(
    args: Record<string, any>,
    context: TerminalExecution
  ): Promise<TerminalToolOutput> {
    context.signal?.throwIfAborted();
    const uuid = requireUuid(args);
    const closed = await this.live.agentClose(context.sessionId, uuid);
    return {
      content: closed
        ? `Closed terminal ${uuid}.`
        : `Terminal ${uuid} was already closed.`,
      meta: { uuid, closed },
    };
  }
}

/**
 * @description Build the eight agent terminal tools
 * @param {TerminalLiveService} live - the live terminal table the tools drive.
 * @returns {AgentTerminalToolBase[]} the tools in fixed order.
 */
export function createTerminalTools(
  live: TerminalLiveService
): AgentTerminalToolBase[] {
  return [
    new TerminalCreateTool(live),
    new TerminalListTool(live),
    new TerminalSendTool(live),
    new TerminalReadTool(live),
    new TerminalWaitForTool(live),
    new TerminalResizeTool(live),
    new TerminalSignalTool(live),
    new TerminalCloseTool(live),
  ];
}
