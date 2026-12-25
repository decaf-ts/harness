import { randomBytes } from "node:crypto";
import { mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { HarnessError } from "../../../../shared/errors";
import { SECRET_MASK } from "../../interaction/secretScrubber";
import { sessionSecrets } from "../../interaction/SessionSecretService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import { isPathInside } from "./fs.tool";
import { childEnvironment, commandEnvironmentFilter, isolatedEnvironment } from "../childEnvironment";
import { commandMark } from "../processTree";
import {
  assertSandboxEnforced,
  resolveConfiguredSandbox,
  type SandboxPolicyResolver,
} from "../SandboxPolicy";
import { assertSandboxMkdir } from "../sandboxWrite";
import { HarnessPtyService, type PtySessionViewLike } from "./pty.service";
import {
  ShellService,
  buildShellCommand,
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

/** Parsed tail of the persistent shell scrollback for one command. */
interface CapturedOutput {
  /** Command output with the leading/trailing marker frames stripped. */
  text: string;
  /** Whether the start marker was not found, so `text` may be a partial tail. */
  incomplete: boolean;
  /** Exit code reported by the completion marker, when the command finished. */
  exitCode?: number;
  /** Working directory reported by the completion marker, when present. */
  cwd?: string;
}

/** Letters only: a PIN never matches them. */
function randomMark(): string {
  return Array.from(randomBytes(32), (byte) =>
    String.fromCharCode((byte & 32) + 65 + (byte % 26))
  ).join("");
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
 * keeps the result deterministic on the pipe-backed PTY transport. Each call is
 * bounded by `context.workspaceRoot` when set (falling back to the configured
 * root); when a session's resolved workspace root changes, its previous shell
 * session is killed and recreated under the new root.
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
  /** Sandbox mode each shell was confined with. */
  private readonly modes = new Map<string, string>();
  /** Names of the session secrets each shell started with. */
  private readonly secretNames = new Map<string, string>();
  /** Command environment filter each shell started with. */
  private readonly envFilters = new Map<string, string>();
  private readonly sessionRoots = new Map<string, string>();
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

  /**
   * @description Run a command or reset the persistent shell for this session
   * @summary Serializes calls per session, so commands execute in order. The
   * default action is `run`; `reset` discards the current session and starts a
   * fresh shell in the session workspace directory.
   * @param {Record<string, any>} args - `action` (`run` or `reset`), `command`,
   * and optional `cwd`/`timeout_ms`.
   * @param {ToolExecutionContext} context - session id, working directory,
   * workspace root, and abort signal.
   * @returns {Promise<ToolOutput>} command output plus exit code, cwd, and
   * reset metadata.
   * @throws {HarnessError} when `action` is not `run` or `reset`, or the
   * command, working directory, or timeout is invalid.
   */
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
    const workspaceRoot = this.effectiveRoot(context);
    const cwd = await this.resolveCwd(context, args.cwd, workspaceRoot);
    this.sessionRoots.set(owner, workspaceRoot);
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
   * unconfined shell. Subsequent calls reuse the same confined session. A
   * timeout interrupt abandons that session (the signal targets the whole
   * process group); the next call re-establishes a fresh shell and restores the
   * retained cwd and exported environment, so a late interrupt cannot land on
   * the next command.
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
    const workspaceRoot = this.effectiveRoot(context);
    const previousRoot = this.sessionRoots.get(owner);
    if (previousRoot !== undefined && previousRoot !== workspaceRoot) {
      const existingId = this.sessions.get(owner);
      if (existingId !== undefined) {
        this.sessions.delete(owner);
        await this.pty
          .kill(owner, existingId, "bash_persistent workspace changed")
          .catch(() => false);
      }
      this.shell.reset(owner);
    }
    this.sessionRoots.set(owner, workspaceRoot);
    const cwd = await this.resolveCwd(context, undefined, workspaceRoot);
    const marker = await this.markersFor(owner);
    const startedAt = Date.now();
    let session = await this.ensureSession(owner, cwd, context);
    session = await this.writeCommand(
      owner,
      session,
      `${buildShellCommand(descriptor, command, marker)}\n`,
      cwd,
      context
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
        this.saveCwd(owner, remainder?.cwd);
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
      // An interrupt targets the whole shell process group, so the shell may
      // exit (or be about to exit) while the signal is still being processed.
      // Abandon this session up front: the next call spawns a fresh shell and
      // restores the retained cwd/exported environment, so a late interrupt can
      // never land on the next command.
      this.sessions.delete(owner);
      await this.pty
        .kill(owner, session.sessionId, "bash_persistent timed out")
        .catch(() => false);
      const partial = capture(snapshot, marker);
      return this.render(
        partial ?? partialCapture(snapshot, marker),
        status,
        { timedOut: true }
      );
    }
    this.saveCwd(owner, captured.cwd);
    return this.render(captured, session, { timedOut: false });
  }

  /**
   * @description Render one command result as model-facing tool output
   * @summary Applies output truncation, then chooses the closing trailer: a
   * timeout notice when the call timed out, the exit code when the command
   * completed, shell-exit details when the process died first, or a neutral
   * completion marker. Partial captures are prefixed so dropped scrollback is
   * not mistaken for the full output. Metadata records the exit code,
   * incompleteness, timeout flag, and reported cwd.
   * @param {CapturedOutput} captured - the parsed scrollback tail for the call.
   * @param {PtySessionViewLike} [session] - the session, used to describe a
   * shell that exited before reporting completion.
   * @param {{ timedOut: boolean }} options - whether the call exceeded its timeout.
   * @return {ToolOutput} the truncated content and metadata.
   * @method render
   * @category Tools
   */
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

  /**
   * @description Write one command line to the persistent shell, recovering a
   * dead session once.
   * @summary A timeout interrupt signals the shell's process group; on a slow
   * runner that can close the shell (its stdin pipe errors with `EPIPE`) between
   * the liveness check in {@link ensureSession} and this write. The old session
   * is discarded and a fresh one spawned -- restoring the retained cwd and
   * exported environment through the shell service -- so the next call stays
   * usable instead of failing the whole tool call.
   * @param {string} owner - the session owner.
   * @param {PtySessionViewLike} session - the session resolved for this call.
   * @param {string} line - the command line, newline-terminated.
   * @param {string} cwd - the resolved working directory for a respawn.
   * @param {ToolExecutionContext} context - the calling tool context.
   * @return {Promise<PtySessionViewLike>} the session the line was written to.
   * @method writeCommand
   * @category Tools
   */
  private async writeCommand(
    owner: string,
    session: PtySessionViewLike,
    line: string,
    cwd: string,
    context: ToolExecutionContext
  ): Promise<PtySessionViewLike> {
    try {
      await this.pty.write(owner, session.sessionId, line);
      return session;
    } catch {
      this.sessions.delete(owner);
      await this.pty
        .kill(owner, session.sessionId, "bash_persistent session closed")
        .catch(() => false);
      const replacement = await this.ensureSession(owner, cwd, context);
      await this.pty.write(owner, replacement.sessionId, line);
      return replacement;
    }
  }

  /**
   * @description Resolve the session to write to, spawning a fresh shell when needed
   * @summary Reuses the tracked session only while the PTY still reports it
   * running; a stale id is forgotten and a new shell is spawned with the
   * retained cwd and exported environment so a caller can transparently recover
   * from an abandoned or exited shell. Before spawning, the configured sandbox
   * resolver must supply `confine` or the call fails closed with
   * `SANDBOX_UNAVAILABLE`.
   * @param {string} owner - the session owner.
   * @param {string} cwd - the resolved working directory for a new shell.
   * @param {ToolExecutionContext} context - the calling tool context.
   * @return {Promise<PtySessionViewLike>} a live session for the owner.
   * @method ensureSession
   * @category Tools
   */
  private async ensureSession(
    owner: string,
    cwd: string,
    context: ToolExecutionContext
  ): Promise<PtySessionViewLike> {
    const descriptor = this.descriptor();
    const secrets = sessionSecrets().environment(owner);
    const secretNames = Object.keys(secrets).join();
    const envFilter = commandEnvironmentFilter().join("\n");
    const existing = this.sessions.get(owner);
    if (existing !== undefined) {
      const sessions = await this.pty.list(owner);
      const live = sessions.find(
        (item) =>
          item.sessionId === existing && item.status.kind === "running"
      );
      // A shell keeps the confinement, secrets and filter it started with: end it when one changed.
      const mode = resolveConfiguredSandbox(this.sandbox)?.resolve({
        sessionId: owner,
        workspaceRoot: this.effectiveRoot(context),
      }).mode;
      if (
        live !== undefined &&
        mode === this.modes.get(owner) &&
        secretNames === this.secretNames.get(owner) &&
        envFilter === this.envFilters.get(owner)
      ) {
        return live;
      }
      if (live !== undefined) {
        await this.pty
          .kill(owner, existing, "bash_persistent sandbox mode, secrets or environment filter changed")
          .catch(() => false);
      }
      this.sessions.delete(owner);
    }
    const retained = this.shell.state(owner);
    const restoreCwd = retained.cwd ?? cwd;
    if (retained.cwd === undefined) this.shell.setCwd(owner, cwd);
    const sandbox = resolveConfiguredSandbox(this.sandbox);
    const workspaceRoot = this.effectiveRoot(context);
    let spawnArgv = descriptor.interactiveArgv;
    if (sandbox) {
      if (!sandbox.confine) {
        throw new HarnessError(
          "sandbox confinement is not wired for bash_persistent; refusing to start an unconfined shell",
          "SANDBOX_UNAVAILABLE",
          503
        );
      }
      const policy = sandbox.resolve({
        sessionId: owner,
        workspaceRoot,
      });
      const confined = await sandbox.confine(
        descriptor.interactiveArgv,
        { sessionId: owner, workspaceRoot },
        { toolName: this.name, signal: context.signal, record: false }
      );
      assertSandboxEnforced(policy, confined);
      spawnArgv = [...confined.argv];
      this.modes.set(owner, policy.mode);
    }
    const spawned = await this.pty.spawn(owner, {
      type: "shell",
      name: "bash_persistent",
      argv: spawnArgv,
      cwd,
      env: this.shell.environmentFor(
        owner,
        isolatedEnvironment(
          childEnvironment({
            TERM: "dumb",
            PAGER: "cat",
            GIT_PAGER: "cat",
            NO_COLOR: "1",
            BASH_SILENCE_DEPRECATION_WARNING: "1",
            ...secrets,
            ...commandMark(),
          })
        )
      ),
      ...(context.signal ? { signal: context.signal } : {}),
    });
    this.sessions.set(owner, spawned.sessionId);
    this.secretNames.set(owner, secretNames);
    this.envFilters.set(owner, envFilter);
    const startup = this.shell.startupScript(descriptor, {
      cwd: restoreCwd,
      env: retained.env,
    });
    if (startup.length > 0) {
      await this.pty.write(owner, spawned.sessionId, `${startup}\n`);
    }
    return spawned;
  }

  /** Random markers with nothing fixed in them, drawn again while a secret matches one. */
  private async markersFor(owner: string): Promise<ShellMarkers> {
    for (;;) {
      const marker = { start: randomMark(), end: `${randomMark()}:`, cwd: `${randomMark()}:` };
      const shown = await sessionSecrets().redact(owner, marker);
      if (Object.values(shown).join() === Object.values(marker).join()) return marker;
    }
  }

  /** Remembers where the shell is, unless the name it reported hides a secret. */
  private saveCwd(owner: string, cwd: string | undefined): void {
    if (cwd !== undefined && !cwd.includes(SECRET_MASK)) this.shell.setCwd(owner, cwd);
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

  private effectiveRoot(context: ToolExecutionContext): string {
    return resolve(context.workspaceRoot || this.workspaceRoot);
  }

  private async resolveCwd(
    context: ToolExecutionContext,
    requested: unknown,
    workspaceRoot: string
  ): Promise<string> {
    const root = resolve(workspaceRoot);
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
    if (requested) {
      await assertSandboxMkdir(
        this.sandbox,
        { sessionId: context.sessionId, workspaceRoot },
        target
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
