import "reflect-metadata";
import { mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { HarnessError } from "../../../../shared/errors";
import { sessionSecrets } from "../../interaction/SessionSecretService";
import { normalizeStringArray } from "../string-array";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool";
import { isPathInside } from "./fs.tool";
import {
  assertSandboxEnforced,
  resolveConfiguredSandbox,
  type SandboxPolicyResolver,
} from "../SandboxPolicy";
import { assertSandboxMkdir } from "../sandboxWrite";
import {
  ESCALATION_PARAMETERS,
  grantedMode,
  withEscalationHint,
} from "../escalation";
import { DEFAULT_SHELL_ENV_ALLOWLIST } from "./shell.tool";
import {
  HarnessJobService,
  type JobChunkLike,
  type JobViewLike,
} from "./job.service";

const DEFAULT_ALLOWED_COMMANDS = [
  "node",
  "npm",
  "npx",
  "git",
  "ls",
  "cat",
  "pwd",
  "echo",
  "mkdir",
  "grep",
  "find",
  "cp",
  "mv",
  "sed",
  "awk",
];

const DEFAULT_WAIT_MS = 30_000;
const MAX_WAIT_MS = 600_000;

/**
 * @description Configuration for the background job tools
 * @summary `workspaceRoot` is the default containment root for job working
 * directories, `allowedCommands` is the `job_create` executable allowlist
 * (common inspection and build commands by default), `waitTimeoutMs` is the
 * default `job_output` wait, and `maxWaitTimeoutMs` caps a requested wait.
 * @interface JobToolsConfig
 * @category Tools
 */
export interface JobToolsConfig {
  workspaceRoot: string;
  allowedCommands?: string[];
  waitTimeoutMs?: number;
  maxWaitTimeoutMs?: number;
  /**
   * @description Optional sandbox resolver; when omitted the tool uses the
   * configured `harness-sandbox-policy` singleton from a booted bundle.
   */
  sandbox?: SandboxPolicyResolver;
}

function assertArgv(argv: unknown, allowed: ReadonlySet<string>): string[] {
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    !argv.every((item) => typeof item === "string")
  ) {
    throw new HarnessError("job_create requires a non-empty argv array of strings");
  }
  const [command, ...rest] = argv as string[];
  if (!command || command.trim().length === 0) {
    throw new HarnessError("job_create argv[0] must be a program name");
  }
  if (!allowed.has(command)) {
    throw new HarnessError(
      `job_create command "${command}" is not in the configured allowlist`
    );
  }
  return [command, ...rest];
}

function scrubbedEnvironment(allowlist: readonly string[]): NodeJS.ProcessEnv {
  const allowed = new Set(allowlist.map((key) => key.toUpperCase()));
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (allowed.has(key.toUpperCase())) result[key] = value;
  }
  return result;
}

async function resolveCwd(
  workspaceRoot: string,
  workingDirectory: string,
  requested: unknown,
  beforeCreate: (target: string) => Promise<void>
): Promise<string> {
  const root = resolve(workspaceRoot);
  const base = workingDirectory;
  const target =
    typeof requested === "string" && requested.trim().length > 0
      ? resolve(base, requested)
      : resolve(base);
  if (!isPathInside(root, target)) {
    throw new HarnessError(
      `job_create cwd "${String(requested)}" escapes the workspace root`
    );
  }
  if (requested) await beforeCreate(target);
  await mkdir(target, { recursive: true });
  const real = await realpath(target);
  if (!isPathInside(root, real)) {
    throw new HarnessError(
      `job_create cwd "${String(requested)}" resolves outside the workspace root`
    );
  }
  return real;
}

function statusLine(job: JobViewLike): string {
  return job.detail !== undefined
    ? `[status: ${job.status}, ${job.detail}]`
    : `[status: ${job.status}]`;
}

function renderChunks(chunks: readonly JobChunkLike[], lossy: boolean): string {
  const stdout = chunks
    .filter((chunk) => chunk.channel !== "stderr" && chunk.channel !== "log")
    .map((chunk) => chunk.text)
    .join("");
  const stderr = chunks
    .filter((chunk) => chunk.channel === "stderr")
    .map((chunk) => chunk.text)
    .join("");
  const separator = stdout.length > 0 && !stdout.endsWith("\n") ? "\n" : "";
  const body = stdout + (stderr.length > 0 ? `${separator}[stderr]\n${stderr}` : "");
  if (!lossy) return body;
  const notice = "[some output was dropped from memory]";
  return `${body}${body.length > 0 && !body.endsWith("\n") ? "\n" : ""}${notice}`;
}

const JOB_ID_PARAMETER = {
  job_id: {
    type: "string",
    description: "Job id returned by job_create.",
  },
} as const;

const CREATE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["argv"],
  properties: {
    argv: {
      type: "array",
      description:
        "Command and arguments as an argv array. No shell is involved.",
      items: { type: "string" },
    },
    cwd: {
      type: "string",
      description:
        "Optional working directory relative to the session working directory; must stay inside the workspace.",
    },
    label: {
      type: "string",
      description: "Optional one-line label shown for the job.",
    },
    ...ESCALATION_PARAMETERS,
  },
};

const LIST_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

const OUTPUT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["job_id"],
  properties: {
    ...JOB_ID_PARAMETER,
    wait: {
      type: "boolean",
      description:
        "Block until the job settles or the timeout expires; a timed-out wait leaves the job running.",
    },
    timeout_ms: {
      type: "number",
      description: "Maximum wait in milliseconds when wait is true.",
    },
  },
};

const KILL_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["job_id"],
  properties: {
    ...JOB_ID_PARAMETER,
    reason: {
      type: "string",
      description: "Optional short reason recorded with the cancellation.",
    },
  },
};

/**
 * @description Built-in `job_create` tool for starting background jobs
 * @summary Validates the argv array against the configured executable
 * allowlist, resolves the working directory against `context.workspaceRoot`
 * (falling back to the configured root) with `realpath` containment, scrubs
 * the environment to `DEFAULT_SHELL_ENV_ALLOWLIST`, and starts a background
 * command job owned by the calling session. Returns immediately with the job
 * id; the process keeps running after the tool call.
 * @class JobCreateTool
 * @extends Tool
 * @category Tools
 */
export class JobCreateTool extends Tool {
  readonly name = "job_create";
  readonly description =
    "Start a background job running an allowlisted executable with an argv array. Returns immediately with a job id; the command keeps running after the tool call and its output is delivered through job events and job_output.";
  readonly parameters = CREATE_PARAMETERS;
  override readonly requiresApproval = true;

  private readonly workspaceRoot: string;
  private readonly allowedCommands: string[];
  private readonly sandbox: SandboxPolicyResolver | undefined;

  /**
   * @description Create a background job tool bound to a workspace
   * @param {HarnessJobService} jobs - the job service that owns the process.
   * @param {JobToolsConfig} config - default workspace root and allowlist.
   */
  constructor(
    private readonly jobs: HarnessJobService,
    config: JobToolsConfig
  ) {
    super();
    this.workspaceRoot = resolve(config.workspaceRoot);
    this.allowedCommands = normalizeStringArray(
      config.allowedCommands ?? DEFAULT_ALLOWED_COMMANDS
    );
    this.sandbox = config.sandbox;
  }

  /**
   * @description Start one background command job
   * @summary Rejects malformed argv or a command outside the allowlist, and
   * refuses a `cwd` that escapes the workspace before or after `realpath`.
   * @param {Record<string, any>} args - required `argv` array; optional `cwd`
   * and `label`.
   * @param {ToolExecutionContext} context - session id, working directory, and
   * workspace root.
   * @returns {Promise<ToolOutput>} the new job id, status, and label.
   * @throws {HarnessError} when argv is invalid or not allowlisted, the working
   * directory escapes the workspace, the sandbox cannot confine the command
   * (`SANDBOX_UNAVAILABLE`), or a missing `cwd` may not be created
   * (`SANDBOX_DENIED`).
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const argv = assertArgv(args.argv, new Set(this.allowedCommands));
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
    let spawnArgv = argv;
    if (sandbox) {
      const base = { sessionId: context.sessionId, workspaceRoot };
      const mode = grantedMode(args, context, sandbox, base);
      const request = { ...base, ...(mode ? { mode } : {}) };
      const policy = sandbox.resolve(request);
      if (!sandbox.confine) {
        throw new HarnessError(
          "sandbox confinement is not wired for job_create; refusing to run unconfined",
          "SANDBOX_UNAVAILABLE",
          503
        );
      }
      try {
        const confined = await sandbox.confine(argv, request, {
          toolName: this.name,
          signal: context.signal,
          record: false,
        });
        assertSandboxEnforced(policy, confined);
        spawnArgv = [...confined.argv];
      } catch (error: unknown) {
        throw withEscalationHint(error);
      }
    }
    const job = await this.jobs.createCommandJob(
      {
        argv: spawnArgv,
        cwd,
        env: {
          ...scrubbedEnvironment(DEFAULT_SHELL_ENV_ALLOWLIST),
          ...sessionSecrets().environment(context.sessionId),
        },
        label:
          typeof args.label === "string" && args.label.trim().length > 0
            ? args.label
            : argv.join(" "),
      },
      context.sessionId
    );
    return {
      content: `started background job ${job.id} (${job.kind}): ${job.label}\n${statusLine(job)}. Read its output with job_output; stop it with job_kill.`,
      meta: { jobId: job.id, status: job.status, label: job.label },
    };
  }
}

/**
 * @description Built-in `job_list` tool for listing a session's background jobs
 * @summary Returns every running and finished job visible to the calling
 * session, formatted with id, kind, status, and label.
 * @class JobListTool
 * @extends Tool
 * @category Tools
 */
export class JobListTool extends Tool {
  readonly name = "job_list";
  readonly description =
    "List the background jobs this session can see (running and finished) with their ids, kinds, and statuses.";
  readonly parameters = LIST_PARAMETERS;

  /**
   * @description Create a job-list tool
   * @param {HarnessJobService} jobs - the job service queried per call.
   */
  constructor(private readonly jobs: HarnessJobService) {
    super();
  }

  /**
   * @description List background jobs owned by or visible to the session
   * @param {Record<string, any>} _args - unused; no parameters are accepted.
   * @param {ToolExecutionContext} context - session id used to scope the list.
   * @returns {Promise<ToolOutput>} one line per job, or a no-jobs message, plus
   * the job count in `meta`.
   */
  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const jobs = await this.jobs.list(context.sessionId);
    const content =
      jobs.length === 0
        ? "(no background jobs)"
        : jobs
            .map(
              (job) =>
                `${job.id} [${job.kind}] ${job.status} — ${job.label}`
            )
            .join("\n");
    return { content, meta: { count: jobs.length } };
  }
}

/**
 * @description Built-in `job_output` tool for reading background job output
 * @summary Returns new stdout/stderr chunks since the previous read plus the
 * job's terminal result once finished. With `wait: true` it blocks until the
 * job settles, the clamped timeout expires, or the call is aborted; a timed-out
 * wait still returns the output read so far and leaves the job running.
 * @class JobOutputTool
 * @extends Tool
 * @category Tools
 */
export class JobOutputTool extends Tool {
  readonly name = "job_output";
  readonly description =
    "Read a background job's output since the previous read, and its terminal result once it has finished.";
  readonly parameters = OUTPUT_PARAMETERS;

  private readonly waitTimeoutMs: number;
  private readonly maxWaitTimeoutMs: number;

  /**
   * @description Create a job-output tool
   * @param {HarnessJobService} jobs - the job service queried per call.
   * @param {Object} [config={}] - optional wait timeouts.
   */
  constructor(
    private readonly jobs: HarnessJobService,
    config: Pick<JobToolsConfig, "waitTimeoutMs" | "maxWaitTimeoutMs"> = {}
  ) {
    super();
    this.waitTimeoutMs = config.waitTimeoutMs ?? DEFAULT_WAIT_MS;
    this.maxWaitTimeoutMs = config.maxWaitTimeoutMs ?? MAX_WAIT_MS;
  }

  /**
   * @description Read output for a background job, optionally waiting first
   * @summary A requested `timeout_ms` is clamped to `maxWaitTimeoutMs`; an
   * aborted wait is ignored so the current output can still be returned.
   * @param {Record<string, any>} args - required `job_id`; optional `wait` and
   * `timeout_ms`.
   * @param {ToolExecutionContext} context - session id and abort signal.
   * @returns {Promise<ToolOutput>} rendered output plus job status metadata.
   * @throws {HarnessError} when `job_id` is missing or the job is unknown to
   * the session.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const id = String(args.job_id ?? "");
    if (id.length === 0) {
      throw new HarnessError("job_output requires a non-empty job_id");
    }
    if (args.wait === true) {
      const requested =
        Number.isFinite(args.timeout_ms) && args.timeout_ms > 0
          ? (args.timeout_ms as number)
          : this.waitTimeoutMs;
      const timeout = Math.min(requested, this.maxWaitTimeoutMs);
      try {
        await this.jobs.wait(id, timeout, context.sessionId, context.signal);
      } catch (error: unknown) {
        if ((error as Error)?.name !== "AbortError") throw error;
      }
    }
    const read = await this.jobs.output(id, context.sessionId);
    const body = renderChunks(read.chunks, read.lossy);
    const result =
      read.result !== undefined
        ? `${body}${body.length > 0 && !body.endsWith("\n") ? "\n" : ""}${read.result}`
        : body;
    const content = `${result.length > 0 ? result : "(no new output)"}\n${statusLine(read.job)}`;
    return {
      content,
      meta: {
        jobId: read.job.id,
        status: read.job.status,
        lossy: read.lossy,
        total: read.job.output.total,
      },
    };
  }
}

/**
 * @description Built-in `job_kill` tool for cancelling background jobs
 * @summary Requests cancellation of a job owned by the calling session and
 * reports whether it was cancelled or had already finished.
 * @class JobKillTool
 * @extends Tool
 * @category Tools
 */
export class JobKillTool extends Tool {
  readonly name = "job_kill";
  readonly description =
    "Request cancellation of a running background job.";
  readonly parameters = KILL_PARAMETERS;

  /**
   * @description Create a job-kill tool
   * @param {HarnessJobService} jobs - the job service that performs the kill.
   */
  constructor(private readonly jobs: HarnessJobService) {
    super();
  }

  /**
   * @description Request cancellation of one background job
   * @param {Record<string, any>} args - required `job_id`; optional `reason`.
   * @param {ToolExecutionContext} context - session id used to authorize the
   * request.
   * @returns {Promise<ToolOutput>} cancellation outcome and job status.
   * @throws {HarnessError} when `job_id` is missing or the job is unknown to
   * the session.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const id = String(args.job_id ?? "");
    if (id.length === 0) {
      throw new HarnessError("job_kill requires a non-empty job_id");
    }
    const reason =
      typeof args.reason === "string" && args.reason.length > 0
        ? args.reason
        : undefined;
    const outcome = await this.jobs.kill(id, context.sessionId, reason);
    const job = await this.jobs.get(id, context.sessionId);
    return {
      content:
        outcome === "already-finished"
          ? `job ${job.id} had already finished ${statusLine(job)}`
          : `requested cancellation of job ${job.id}\n${statusLine(job)}`,
      meta: { jobId: job.id, outcome, status: job.status },
    };
  }
}
