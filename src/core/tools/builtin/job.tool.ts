import "reflect-metadata";
import { mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { HarnessError } from "../../errors";
import { normalizeStringArray } from "../string-array";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool";
import { isPathInside } from "./fs.tool";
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

export interface JobToolsConfig {
  workspaceRoot: string;
  allowedCommands?: string[];
  waitTimeoutMs?: number;
  maxWaitTimeoutMs?: number;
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
  requested: unknown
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

export class JobCreateTool extends Tool {
  readonly name = "job_create";
  readonly description =
    "Start a background job running an allowlisted executable with an argv array. Returns immediately with a job id; the command keeps running after the tool call and its output is delivered through job events and job_output.";
  readonly parameters = CREATE_PARAMETERS;
  override readonly requiresApproval = true;

  private readonly workspaceRoot: string;
  private readonly allowedCommands: string[];

  constructor(
    private readonly jobs: HarnessJobService,
    config: JobToolsConfig
  ) {
    super();
    this.workspaceRoot = resolve(config.workspaceRoot);
    this.allowedCommands = normalizeStringArray(
      config.allowedCommands ?? DEFAULT_ALLOWED_COMMANDS
    );
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const argv = assertArgv(args.argv, new Set(this.allowedCommands));
    const cwd = await resolveCwd(
      this.workspaceRoot,
      context.workingDirectory,
      args.cwd
    );
    const job = await this.jobs.createCommandJob(
      {
        argv,
        cwd,
        env: scrubbedEnvironment(DEFAULT_SHELL_ENV_ALLOWLIST),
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

export class JobListTool extends Tool {
  readonly name = "job_list";
  readonly description =
    "List the background jobs this session can see (running and finished) with their ids, kinds, and statuses.";
  readonly parameters = LIST_PARAMETERS;

  constructor(private readonly jobs: HarnessJobService) {
    super();
  }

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

export class JobOutputTool extends Tool {
  readonly name = "job_output";
  readonly description =
    "Read a background job's output since the previous read, and its terminal result once it has finished.";
  readonly parameters = OUTPUT_PARAMETERS;

  private readonly waitTimeoutMs: number;
  private readonly maxWaitTimeoutMs: number;

  constructor(
    private readonly jobs: HarnessJobService,
    config: Pick<JobToolsConfig, "waitTimeoutMs" | "maxWaitTimeoutMs"> = {}
  ) {
    super();
    this.waitTimeoutMs = config.waitTimeoutMs ?? DEFAULT_WAIT_MS;
    this.maxWaitTimeoutMs = config.maxWaitTimeoutMs ?? MAX_WAIT_MS;
  }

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

export class JobKillTool extends Tool {
  readonly name = "job_kill";
  readonly description =
    "Request cancellation of a running background job.";
  readonly parameters = KILL_PARAMETERS;

  constructor(private readonly jobs: HarnessJobService) {
    super();
  }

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
