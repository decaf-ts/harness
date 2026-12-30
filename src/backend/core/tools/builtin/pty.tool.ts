import { mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { HarnessError } from "../../../../shared/errors";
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
  type SandboxExecutionPolicy,
  type SandboxPolicyResolver,
} from "../SandboxPolicy";
import { assertSandboxMkdir } from "../sandboxWrite";
import {
  HarnessPtyService,
  type PtySessionViewLike,
} from "./pty.service";

const ACTIONS = [
  "open",
  "write",
  "read",
  "screen",
  "signal",
  "resize",
  "close",
  "list",
] as const;

type PtyAction = (typeof ACTIONS)[number];

const SIGNALS = ["SIGINT", "SIGTERM", "SIGKILL", "SIGTSTP", "SIGHUP"] as const;

const DEFAULT_READ_COUNT = 500;

const PTY_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["action"],
  properties: {
    action: {
      type: "string",
      enum: ACTIONS,
      description:
        "open a persistent session; write raw input; read newest scrollback; screen for reconnect recovery; signal, resize, close, or list sessions.",
    },
    session_id: {
      type: "string",
      description: "Session id returned by action open.",
    },
    argv: {
      type: "array",
      description:
        "Interactive program and arguments for action open (default: the platform shell).",
      items: { type: "string" },
    },
    cwd: {
      type: "string",
      description:
        "Working directory for action open, relative to the session working directory and confined to the workspace.",
    },
    name: {
      type: "string",
      description: "Optional owner-local display name for the new session.",
    },
    rows: {
      type: "number",
      description: "Initial emulated terminal rows.",
    },
    cols: {
      type: "number",
      description: "Initial emulated terminal columns.",
    },
    data: {
      type: "string",
      description: "Raw UTF-8 input for action write.",
    },
    submit: {
      type: "boolean",
      description:
        "For action write, append Enter after data (default true).",
    },
    offset: {
      type: "number",
      description: "For action read, newest-relative line offset (default 0).",
    },
    count: {
      type: "number",
      description: "For action read, maximum number of lines (newest kept).",
    },
    max_bytes: {
      type: "number",
      description: "For action read, maximum UTF-8 bytes (newest kept).",
    },
    signal: {
      type: "string",
      enum: SIGNALS,
      description: "For action signal, the POSIX signal to deliver.",
    },
    reason: {
      type: "string",
      description: "For action close, a short diagnostic reason.",
    },
  },
};

function defaultInteractiveArgv(): string[] {
  if (process.platform === "win32") {
    return [process.env.COMSPEC || "cmd.exe"];
  }
  return ["/bin/bash", "--noprofile", "--norc", "-i"];
}

function requireSessionId(args: Record<string, any>): string {
  const id = args.session_id;
  if (typeof id !== "string" || id.trim().length === 0) {
    throw new HarnessError("pty requires a non-empty session_id for this action");
  }
  return id;
}

async function resolveCwd(
  workspaceRoot: string,
  workingDirectory: string,
  requested: unknown,
  beforeCreate: (target: string) => Promise<void>
): Promise<string> {
  const root = resolve(workspaceRoot);
  const target =
    typeof requested === "string" && requested.trim().length > 0
      ? resolve(workingDirectory, requested)
      : resolve(workingDirectory);
  if (!isPathInside(root, target)) {
    throw new HarnessError(
      `pty cwd "${String(requested)}" escapes the workspace root`
    );
  }
  if (requested) await beforeCreate(target);
  await mkdir(target, { recursive: true });
  const real = await realpath(target);
  if (!isPathInside(root, real)) {
    throw new HarnessError(
      `pty cwd "${String(requested)}" resolves outside the workspace root`
    );
  }
  return real;
}

function statusLine(session: PtySessionViewLike): string {
  return session.status.kind === "running"
    ? "running"
    : `exited (code ${session.status.exitCode ?? "none"}${
        session.status.signal ? `, signal ${session.status.signal}` : ""
      })`;
}

/**
 * Model-facing tool over the persistent PTY seam.
 *
 * Unlike the one-shot `shell` tool, `pty` keeps an interactive program alive
 * across calls, streams raw input, exposes bounded scrollback, and can replay
 * the current screen after a detach/reconnect. Every call is scoped to the
 * calling durable session as the owner. Opening a session resolves the working
 * directory against `context.workspaceRoot` when set (falling back to the
 * configured root) and confines the argv before spawn when a sandbox resolver
 * is configured.
 */
export class PtyTool extends Tool {
  /** Sandbox mode each open terminal was confined with. */
  private readonly modes = new Map<string, string>();
  /** Command environment filter each open terminal was spawned with. */
  private readonly envFilters = new Map<string, string>();
  readonly name = "pty";
  readonly description =
    "Open and control a persistent interactive terminal session. State survives across calls: open a program once, then write input, read scrollback, or fetch the current screen after reconnecting. Use bash_persistent when you only need shell commands.";
  readonly parameters = PTY_PARAMETERS;
  override readonly requiresApproval = true;

  private readonly workspaceRoot: string;
  private readonly sandbox: SandboxPolicyResolver | undefined;

  /**
   * @description Build the `pty` tool
   * @summary When `config.sandbox` is supplied, a resolved sandbox policy is
   * confined onto the argv before the PTY is spawned. A resolver that cannot
   * confine fails closed with `SANDBOX_UNAVAILABLE` rather than opening an
   * unconfined interactive session.
   * @param {HarnessPtyService} pty - the PTY session service.
   * @param {object} config - tool configuration; `workspaceRoot` bounds the
   * session and optional `sandbox` applies confinement before spawn.
   * @return {PtyTool} the tool instance.
   * @constructor
   * @category Tools
   */
  constructor(
    private readonly pty: HarnessPtyService,
    config: { workspaceRoot: string; sandbox?: SandboxPolicyResolver }
  ) {
    super();
    this.workspaceRoot = resolve(config.workspaceRoot);
    this.sandbox = config.sandbox;
  }

  /**
   * @description Dispatch one persistent PTY action for the calling session
   * @summary Validates `action` against the supported set (`open`, `write`,
   * `read`, `screen`, `signal`, `resize`, `close`, `list`) and scopes every
   * session lookup and mutation to `context.sessionId` as owner.
   * @param {Record<string, any>} args - the action-specific arguments,
   * including required `action`.
   * @param {ToolExecutionContext} context - the calling tool context.
   * @returns {Promise<ToolOutput>} the action result (session descriptor,
   * scrollback, status, or session list).
   * @throws {HarnessError} when `action` is unsupported or the action's
   * required fields are missing or invalid.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const action = args.action as PtyAction;
    if (!ACTIONS.includes(action)) {
      throw new HarnessError(
        `pty action must be one of ${ACTIONS.join(", ")}`
      );
    }
    const owner = context.sessionId;
    switch (action) {
      case "open":
        return this.open(args, context, owner);
      case "write":
        return this.write(args, owner, context);
      case "read":
        return this.read(args, owner);
      case "screen":
        return this.screen(args, owner);
      case "signal":
        return this.signal(args, owner);
      case "resize":
        return this.resize(args, owner);
      case "close":
        return this.close(args, owner);
      case "list": {
        const sessions = await this.pty.list(owner);
        return {
          content:
            sessions.length === 0
              ? "(no persistent terminal sessions)"
              : sessions
                  .map(
                    (session) =>
                      `${session.sessionId} [${session.type}] ${statusLine(session)}${
                        session.name ? ` — ${session.name}` : ""
                      }`
                  )
                  .join("\n"),
          meta: { sessions },
        };
      }
      default:
        throw new HarnessError(`unhandled pty action ${String(action)}`);
    }
  }

  /**
   * @description Open a new persistent PTY session
   * @summary Resolves and validates the working directory against the
   * workspace root, then, when a sandbox resolver is configured, confines the
   * interactive argv *before* spawning. Missing confinement support is a
   * fail-closed `SANDBOX_UNAVAILABLE` error; the resolved mode is echoed on the
   * result metadata.
   * @param {Record<string, any>} args - the `pty` action arguments.
   * @param {ToolExecutionContext} context - the calling tool context.
   * @param {string} owner - the durable session id that owns the PTY.
   * @return {Promise<ToolOutput>} the opened session descriptor.
   * @method open
   * @category Tools
   */
  private async open(
    args: Record<string, any>,
    context: ToolExecutionContext,
    owner: string
  ): Promise<ToolOutput> {
    let argv: string[] | undefined;
    if (args.argv !== undefined) {
      if (
        !Array.isArray(args.argv) ||
        args.argv.length === 0 ||
        !args.argv.every((item: unknown) => typeof item === "string")
      ) {
        throw new HarnessError("pty open argv must be a non-empty array of strings");
      }
      argv = [...(args.argv as string[])];
    }
    const workspaceRoot = context.workspaceRoot || this.workspaceRoot;
    const cwd = await resolveCwd(
      workspaceRoot,
      context.workingDirectory,
      args.cwd,
      (target) =>
        assertSandboxMkdir(
          this.sandbox,
          { sessionId: context.sessionId, workspaceRoot },
          target
        )
    );
    const sandbox = resolveConfiguredSandbox(this.sandbox);
    let policy: SandboxExecutionPolicy | undefined;
    let spawnArgv = argv;
    if (sandbox) {
      policy = sandbox.resolve({
        sessionId: context.sessionId,
        workspaceRoot,
      });
      if (!sandbox.confine) {
        throw new HarnessError(
          "sandbox confinement is not wired for the pty tool; refusing to open an unconfined session",
          "SANDBOX_UNAVAILABLE",
          503
        );
      }
      const confined = await sandbox.confine(
        argv ?? defaultInteractiveArgv(),
        {
          sessionId: context.sessionId,
          workspaceRoot,
        },
        { toolName: this.name, signal: context.signal, record: false }
      );
      assertSandboxEnforced(policy, confined);
      spawnArgv = [...confined.argv];
    }
    const session = await this.pty.spawn(owner, {
      ...(spawnArgv ? { argv: spawnArgv } : {}),
      cwd,
      env: isolatedEnvironment(
        childEnvironment({
          ...sessionSecrets().environment(context.sessionId),
          ...commandMark(),
        })
      ),
      ...(typeof args.name === "string" && args.name.length > 0
        ? { name: args.name }
        : {}),
      ...(typeof args.rows === "number" ? { rows: args.rows } : {}),
      ...(typeof args.cols === "number" ? { cols: args.cols } : {}),
      ...(context.signal ? { signal: context.signal } : {}),
    });
    if (policy) this.modes.set(session.sessionId, policy.mode);
    this.envFilters.set(session.sessionId, commandEnvironmentFilter().join("\n"));
    return {
      content: `opened pty session ${session.sessionId} (${session.type}) in ${cwd}\n${session.motd ?? ""}`.trimEnd(),
      meta: {
        sessionId: session.sessionId,
        type: session.type,
        pid: session.pid,
        status: session.status,
        ...(policy === undefined ? {} : { sandbox: policy.mode }),
      },
    };
  }

  private async write(
    args: Record<string, any>,
    owner: string,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const sessionId = requireSessionId(args);
    const spawned = this.modes.get(sessionId);
    const current = resolveConfiguredSandbox(this.sandbox)?.resolve({
      sessionId: context.sessionId,
      workspaceRoot: context.workspaceRoot || this.workspaceRoot,
    }).mode;
    if (spawned && current && spawned !== current) {
      await this.pty.kill(owner, sessionId, "pty sandbox mode changed");
      this.modes.delete(sessionId);
      this.envFilters.delete(sessionId);
      throw new HarnessError(
        `pty session ${sessionId} was closed: the sandbox mode changed; open a new one`
      );
    }
    const filter = commandEnvironmentFilter().join("\n");
    if (this.envFilters.has(sessionId) && this.envFilters.get(sessionId) !== filter) {
      await this.pty.kill(owner, sessionId, "pty environment filter changed");
      this.modes.delete(sessionId);
      this.envFilters.delete(sessionId);
      throw new HarnessError(
        `pty session ${sessionId} was closed: the command environment filter changed; open a new one`
      );
    }
    const data = args.data;
    if (typeof data !== "string") {
      throw new HarnessError("pty write requires a string data field");
    }
    const submit = args.submit === undefined ? true : Boolean(args.submit);
    await this.pty.write(owner, sessionId, `${data}${submit ? "\n" : ""}`);
    return {
      content: `wrote ${data.length} byte(s) to pty session ${sessionId}`,
      meta: { sessionId, bytes: data.length, submit },
    };
  }

  private async read(
    args: Record<string, any>,
    owner: string
  ): Promise<ToolOutput> {
    const sessionId = requireSessionId(args);
    const read = await this.pty.read(owner, sessionId, {
      offset: typeof args.offset === "number" ? args.offset : 0,
      count:
        typeof args.count === "number" ? args.count : DEFAULT_READ_COUNT,
      ...(typeof args.max_bytes === "number"
        ? { maxBytes: args.max_bytes }
        : {}),
    });
    return {
      content: read.text,
      meta: {
        sessionId,
        totalLines: read.totalLines,
        lineBegin: read.lineBegin,
        lineEnd: read.lineEnd,
        truncated: read.truncated,
      },
    };
  }

  private async screen(
    args: Record<string, any>,
    owner: string
  ): Promise<ToolOutput> {
    const sessionId = requireSessionId(args);
    const view = await this.pty.screen(owner, sessionId);
    return {
      content: view.screen,
      meta: {
        sessionId,
        sequence: view.sequence,
        totalLines: view.totalLines,
        status: view.status,
      },
    };
  }

  private async signal(
    args: Record<string, any>,
    owner: string
  ): Promise<ToolOutput> {
    const sessionId = requireSessionId(args);
    const signal = args.signal;
    if (
      typeof signal !== "string" ||
      !SIGNALS.includes(signal as (typeof SIGNALS)[number])
    ) {
      throw new HarnessError(
        `pty signal must be one of ${SIGNALS.join(", ")}`
      );
    }
    const result = await this.pty.signal(owner, sessionId, signal);
    return {
      content: `delivered ${signal} to pty session ${sessionId}`,
      meta: { sessionId, signal, targetPgid: result.targetPgid },
    };
  }

  private async resize(
    args: Record<string, any>,
    owner: string
  ): Promise<ToolOutput> {
    const sessionId = requireSessionId(args);
    const cols = args.cols;
    const rows = args.rows;
    if (!Number.isInteger(cols) || (cols as number) < 2) {
      throw new HarnessError("pty resize requires an integer cols >= 2");
    }
    if (!Number.isInteger(rows) || (rows as number) < 1) {
      throw new HarnessError("pty resize requires an integer rows >= 1");
    }
    await this.pty.resize(owner, sessionId, cols as number, rows as number);
    return {
      content: `resized pty session ${sessionId} to ${cols}x${rows}`,
      meta: { sessionId, cols, rows },
    };
  }

  private async close(
    args: Record<string, any>,
    owner: string
  ): Promise<ToolOutput> {
    const sessionId = requireSessionId(args);
    const reason =
      typeof args.reason === "string" && args.reason.length > 0
        ? args.reason
        : "model request";
    const closed = await this.pty.kill(owner, sessionId, reason);
    return {
      content: closed
        ? `closed pty session ${sessionId}`
        : `pty session ${sessionId} was already closing`,
      meta: { sessionId, closed },
    };
  }
}
