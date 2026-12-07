import { mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { HarnessError } from "../../errors";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import { isPathInside } from "./fs.tool";
import {
  resolveConfiguredSandbox,
  type SandboxPolicyResolver,
} from "../SandboxPolicy";
import { HarnessPtyService, type PtySessionViewLike } from "./pty.service";
import {
  ShellService,
  buildShellCommand,
  shellMarkers,
  type ShellDescriptor,
  type ShellMarkers,
} from "../shell.service";

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 600_000;
const DEFAULT_MAX_OUTPUT_CHARS = 60_000;
const DEFAULT_POLL_INTERVAL_MS = 25;
const SCROLLBACK_PAGE_LINES = 2_000;
const SCROLLBACK_PAGE_BYTES = 256 * 1024;

const BASH_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["command"],
  properties: {
    action: {
      type: "string",
      enum: ["run", "reset"],
      description:
        "run a command in the persistent shell (default); reset discards the shell so the next call starts fresh.",
    },
    command: {
      type: "string",
      description:
        "Shell source to evaluate in the persistent shell. Current directory and exported environment persist across calls.",
    },
    cwd: {
      type: "string",
      description:
        "Optional working directory for reset; relative to the session working directory and confined to the workspace.",
    },
    timeout_ms: {
      type: "number",
      description: "Maximum wait in milliseconds; the command is interrupted on timeout.",
    },
  },
};

interface CapturedOutput {
  text: string;
  incomplete: boolean;
  exitCode?: number;
  cwd?: string;
}

function captureCwd(
  snapshot: string,
  marker: ShellMarkers,
  from: number
): string | undefined {
  const at = snapshot.indexOf(marker.cwd, from);
  if (at < 0) return undefined;
  const rest = snapshot.slice(at + marker.cwd.length);
  const newline = rest.search(/\r?\n/);
  const value = (newline < 0 ? rest : rest.slice(0, newline)).trim();
  return value.length > 0 ? value : undefined;
}

function capture(
  snapshot: string,
  marker: ShellMarkers
): CapturedOutput | undefined {
  const end = snapshot.lastIndexOf(marker.end);
  if (end < 0) return undefined;
  const status = /^(\d+)(?:\r?\n|$)/.exec(
    snapshot.slice(end + marker.end.length)
  );
  const start = snapshot.lastIndexOf(marker.start, end);
  const body =
    start < 0
      ? snapshot.slice(0, end)
      : snapshot.slice(start + marker.start.length, end);
  return {
    text: body.replace(/^\r?\n/, "").replace(/(?:\r?\n)+$/, ""),
    incomplete: start < 0,
    exitCode: status ? Number(status[1]) : undefined,
    cwd: captureCwd(snapshot, marker, end),
  };
}

function partialCapture(
  snapshot: string,
  marker: ShellMarkers
): CapturedOutput {
  const start = snapshot.lastIndexOf(marker.start);
  if (start < 0) {
    return { text: snapshot, incomplete: true };
  }
  return {
    text: snapshot
      .slice(start + marker.start.length)
      .replace(/^\r?\n/, "")
      .replace(/(?:\r?\n)+$/, ""),
    incomplete: true,
  };
}

function truncateChars(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${Array.from(text).slice(0, maxChars).join("")}\n[output truncated]`;
}

function resolveTimeout(value: unknown): number {
  if (value === undefined) return DEFAULT_TIMEOUT_MS;
  if (
    !Number.isInteger(value) ||
    (value as number) <= 0 ||
    (value as number) > MAX_TIMEOUT_MS
  ) {
    throw new HarnessError(
      `bash_persistent timeout_ms must be an integer between 1 and ${MAX_TIMEOUT_MS}`
    );
  }
  return value as number;
}

/**
 * Persistent shell tool.
 *
 * Commands run in one long-lived `bash` process scoped to the durable session,
 * so the working directory and exported environment survive across tool calls.
 * Completion is detected with nonce-delimited markers in the shell output, which
 * keeps the result deterministic on the pipe-backed PTY transport.
 */
export class PersistentBashTool extends Tool {
  readonly name = "bash_persistent";
  readonly description =
    "Run shell commands in a persistent bash shell. The current directory and exported environment persist across calls for this session. State is reset only by action reset or when the shell exits.";
  readonly parameters = BASH_PARAMETERS;
  override readonly requiresApproval = true;

  private readonly workspaceRoot: string;
  private readonly maxOutputChars: number;
  private readonly pollIntervalMs: number;
  private readonly configuredShell?: string;
  private readonly sandbox: SandboxPolicyResolver | undefined;
  private readonly sessions = new Map<string, string>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private descriptorCache: ShellDescriptor | undefined;

  /**
   * @description Build the `bash_persistent` tool
   * @summary When `config.sandbox` is supplied, the persistent shell argv is
   * confined before the PTY is spawned. A resolver that cannot confine fails
   * closed with `SANDBOX_UNAVAILABLE` rather than starting an unconfined shell.
   * @param {HarnessPtyService} pty - the PTY session service.
   * @param {object} config - tool configuration; `workspaceRoot` bounds the
   * session and optional `sandbox` applies confinement before spawn.
   * @param {ShellService} [shell] - shell discovery/environment helper.
   * @return {PersistentBashTool} the tool instance.
   * @constructor
   * @category Tools
   */
  constructor(
    private readonly pty: HarnessPtyService,
    config: {
      workspaceRoot: string;
      maxOutputChars?: number;
      pollIntervalMs?: number;
      shell?: string;
      sandbox?: SandboxPolicyResolver;
    },
    private readonly shell: ShellService = new ShellService()
  ) {
    super();
    this.workspaceRoot = resolve(config.workspaceRoot);
    this.maxOutputChars =
      config.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;
    this.pollIntervalMs =
      config.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.configuredShell = config.shell;
    this.sandbox = config.sandbox;
  }

  private descriptor(): ShellDescriptor {
    if (this.descriptorCache === undefined) {
      this.descriptorCache = this.shell.discover({
        ...(this.configuredShell !== undefined
          ? { configured: this.configuredShell }
          : {}),
      });
    }
    return this.descriptorCache;
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const action = args.action ?? "run";
    if (action !== "run" && action !== "reset") {
      throw new HarnessError("bash_persistent action must be run or reset");
    }
    return this.enqueue(context.sessionId, () =>
      action === "reset"
        ? this.reset(args, context)
        : this.run(args, context)
    );
  }

  private enqueue<T>(
    owner: string,
    operation: () => Promise<T>
  ): Promise<T> {
    const previous = this.queues.get(owner) ?? Promise.resolve();
    const next = previous.then(operation, operation);
    this.queues.set(
      owner,
      next.then(
        () => undefined,
        () => undefined
      )
    );
    return next;
  }

  private async reset(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const owner = context.sessionId;
    const id = this.sessions.get(owner);
    if (id !== undefined) {
      this.sessions.delete(owner);
      await this.pty.kill(owner, id, "bash_persistent reset").catch(() => false);
    }
    this.shell.reset(owner);
    const cwd = await this.resolveCwd(context, args.cwd);
    await this.ensureSession(owner, cwd, context);
    return {
      content:
        "Persistent bash shell reset; the next call starts from the session working directory with a fresh environment.",
      meta: { shell: this.descriptor().kind, cwd, reset: true },
    };
  }

  /**
   * @description Run one command in the persistent shell
   * @summary On first use the shell argv is confined through the configured
   * sandbox resolver *before* the process starts; a resolver without
   * `confine` fails closed with `SANDBOX_UNAVAILABLE` instead of running an
   * unconfined shell. Subsequent calls reuse the same confined session.
   * @param {Record<string, any>} args - the `bash_persistent` action arguments.
   * @param {ToolExecutionContext} context - the calling tool context.
   * @return {Promise<ToolOutput>} the command output and metadata.
   * @method run
   * @category Tools
   */
  private async run(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const command = args.command;
    if (typeof command !== "string" || command.trim().length === 0) {
      throw new HarnessError(
        "bash_persistent requires a non-empty command string"
      );
    }
    const timeoutMs = resolveTimeout(args.timeout_ms);
    const owner = context.sessionId;
    const descriptor = this.descriptor();
    const cwd = await this.resolveCwd(context, undefined);
    const session = await this.ensureSession(owner, cwd, context);
    const marker = shellMarkers("HARNESS_BASH");
    const startedAt = Date.now();
    await this.pty.write(
      owner,
      session.sessionId,
      `${buildShellCommand(descriptor, command, marker)}\n`
    );

    let snapshot = "";
    let captured: CapturedOutput | undefined;
    while (Date.now() - startedAt < timeoutMs) {
      if (context.signal?.aborted) {
        throw context.signal.reason instanceof Error
          ? context.signal.reason
          : new HarnessError("bash_persistent cancelled", "AbortError", 499);
      }
      snapshot = await this.readScrollback(owner, session.sessionId);
      captured = capture(snapshot, marker);
      if (captured !== undefined) break;
      const status = await this.pty.list(owner).then((sessions) =>
        sessions.find((item) => item.sessionId === session.sessionId)
      );
      if (status?.status.kind === "exited") {
        // The shell died before reporting completion; surface what it produced.
        this.sessions.delete(owner);
        const remainder = capture(snapshot, marker);
        if (remainder?.cwd !== undefined) this.shell.setCwd(owner, remainder.cwd);
        return this.render(
          remainder ?? partialCapture(snapshot, marker),
          status,
          { timedOut: false }
        );
      }
      await new Promise((resolvePromise) =>
        setTimeout(resolvePromise, this.pollIntervalMs)
      );
    }

    if (captured === undefined) {
      // Interrupt a still-running command so it cannot corrupt the next call.
      await this.pty.signal(owner, session.sessionId, "SIGINT").catch(() => undefined);
      const status = await this.pty
        .list(owner)
        .then((sessions) =>
          sessions.find((item) => item.sessionId === session.sessionId)
        );
      const partial = capture(snapshot, marker);
      return this.render(
        partial ?? partialCapture(snapshot, marker),
        status,
        { timedOut: true }
      );
    }
    if (captured.cwd !== undefined) this.shell.setCwd(owner, captured.cwd);
    return this.render(captured, session, { timedOut: false });
  }

  private render(
    captured: CapturedOutput,
    session: PtySessionViewLike | undefined,
    options: { timedOut: boolean }
  ): ToolOutput {
    const body = truncateChars(captured.text, this.maxOutputChars);
    const trailer = options.timedOut
      ? "[Command timed out]"
      : captured.exitCode !== undefined
        ? `[Command finished with exit code ${captured.exitCode}]`
        : session?.status.kind === "exited"
          ? `[shell exited: code ${session.status.exitCode ?? "none"}${
              session.status.signal ? `, signal ${session.status.signal}` : ""
            }]`
          : "[Command finished]";
    const content =
      captured.incomplete && body.length > 0
        ? `[earlier output was dropped from scrollback]\n${body}\n${trailer}`
        : body.length > 0
          ? `${body}\n${trailer}`
          : trailer;
    return {
      content,
      meta: {
        shell: this.descriptor().kind,
        exitCode: captured.exitCode,
        incomplete: captured.incomplete,
        timedOut: options.timedOut,
        ...(captured.cwd !== undefined ? { cwd: captured.cwd } : {}),
      },
    };
  }

  private async ensureSession(
    owner: string,
    cwd: string,
    context: ToolExecutionContext
  ): Promise<PtySessionViewLike> {
    const descriptor = this.descriptor();
    const existing = this.sessions.get(owner);
    if (existing !== undefined) {
      const sessions = await this.pty.list(owner);
      const live = sessions.find(
        (item) =>
          item.sessionId === existing && item.status.kind === "running"
      );
      if (live !== undefined) return live;
      this.sessions.delete(owner);
    }
    const retained = this.shell.state(owner);
    const restoreCwd = retained.cwd ?? cwd;
    if (retained.cwd === undefined) this.shell.setCwd(owner, cwd);
    const sandbox = resolveConfiguredSandbox(this.sandbox);
    let spawnArgv = descriptor.interactiveArgv;
    if (sandbox) {
      if (!sandbox.confine) {
        throw new HarnessError(
          "sandbox confinement is not wired for bash_persistent; refusing to start an unconfined shell",
          "SANDBOX_UNAVAILABLE",
          503
        );
      }
      const confined = await sandbox.confine(
        descriptor.interactiveArgv,
        { sessionId: owner, workspaceRoot: this.workspaceRoot },
        { toolName: this.name, signal: context.signal, record: false }
      );
      spawnArgv = [...confined.argv];
    }
    const spawned = await this.pty.spawn(owner, {
      type: "shell",
      name: "bash_persistent",
      argv: spawnArgv,
      cwd,
      env: this.shell.environmentFor(owner, {
        TERM: "dumb",
        PAGER: "cat",
        GIT_PAGER: "cat",
        NO_COLOR: "1",
        BASH_SILENCE_DEPRECATION_WARNING: "1",
      }),
      ...(context.signal ? { signal: context.signal } : {}),
    });
    this.sessions.set(owner, spawned.sessionId);
    const startup = this.shell.startupScript(descriptor, {
      cwd: restoreCwd,
      env: retained.env,
    });
    if (startup.length > 0) {
      await this.pty.write(owner, spawned.sessionId, `${startup}\n`);
    }
    return spawned;
  }

  private async readScrollback(owner: string, id: string): Promise<string> {
    const pages: string[] = [];
    let offset = 0;
    let totalBytes = 0;
    let totalLines = Number.POSITIVE_INFINITY;
    while (offset < totalLines && totalBytes < SCROLLBACK_PAGE_BYTES) {
      const page = await this.pty.read(owner, id, {
        offset,
        count: SCROLLBACK_PAGE_LINES,
        maxBytes: SCROLLBACK_PAGE_BYTES,
      });
      totalLines = page.totalLines;
      if (page.text.length === 0) break;
      pages.unshift(page.text);
      totalBytes += Buffer.byteLength(page.text, "utf8");
      if (page.lineEnd <= offset) break;
      offset = page.lineEnd;
    }
    return pages.join("\n");
  }

  private async resolveCwd(
    context: ToolExecutionContext,
    requested: unknown
  ): Promise<string> {
    const root = resolve(this.workspaceRoot);
    const base = context.workingDirectory;
    const target =
      typeof requested === "string" && requested.trim().length > 0
        ? resolve(base, requested)
        : resolve(base);
    if (!isPathInside(root, target)) {
      throw new HarnessError(
        `bash_persistent cwd "${String(requested)}" escapes the workspace root`
      );
    }
    await mkdir(target, { recursive: true });
    const real = await realpath(target);
    if (!isPathInside(root, real)) {
      throw new HarnessError(
        `bash_persistent cwd "${String(requested)}" resolves outside the workspace root`
      );
    }
    return real;
  }
}
