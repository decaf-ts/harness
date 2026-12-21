import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { CreatorConsoleSettings } from "./config.js";
import { CreatorBuildError } from "./errors.js";
import { redactSecrets } from "./redaction.js";
import type {
  CreatorBuildResult,
  CreatorBuildStepResult,
} from "./types.js";

/**
 * @description Confined argv returned by a creator sandbox resolver
 * @interface CreatorSandboxConfinedArgv
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorSandboxConfinedArgv {
  argv: string[];
  enforcement: "full" | "partial" | "none";
  denialSignatures?: ReadonlyArray<string>;
  runnerFailureRules?: ReadonlyArray<unknown>;
}

/**
 * @description Optional sandbox wrapper used to confine creator build commands
 * @interface CreatorSandboxResolver
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorSandboxResolver {
  confine?(
    argv: ReadonlyArray<string>,
    policy: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<CreatorSandboxConfinedArgv>;
}

const DEFAULT_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
const DEFAULT_STEP_TIMEOUT_MS = 120_000;
const DEFAULT_TOTAL_TIMEOUT_MS = 300_000;
const DEFAULT_OUTPUT_BYTES = 16_384;
const BUILD_SCRIPTS = ["build", "typecheck", "test"] as const;

/**
 * @description Builds a scrubbed environment for confined creator build commands
 * @param {NodeJS.ProcessEnv} [environment] Ignored caller environment; no caller values are forwarded.
 * @return {NodeJS.ProcessEnv} fixed minimal environment with isolated caches and disabled scripts.
 * @function sanitizedBuildEnv
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function sanitizedBuildEnv(
  environment: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  void environment;
  return {
    PATH: DEFAULT_PATH,
    HOME: "/tmp",
    TMPDIR: "/tmp",
    CI: "true",
    NODE_ENV: "production",
    npm_config_cache: "/tmp/npm-cache",
    npm_config_ignore_scripts: "true",
    npm_config_audit: "false",
    npm_config_fund: "false",
  };
}

function positive(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function appendTail(current: Buffer, chunk: Buffer, maxBytes: number): Buffer {
  const combined = current.length ? Buffer.concat([current, chunk]) : chunk;
  return combined.length > maxBytes
    ? combined.subarray(combined.length - maxBytes)
    : combined;
}

function killProcessGroup(child: ChildProcess): void {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, "SIGKILL");
    return;
  } catch {
    // Fall back to direct kill when the child has no separate process group.
  }
  try {
    child.kill("SIGKILL");
  } catch {
    // The process may already have exited.
  }
}

async function runStep(input: {
  buildDir: string;
  script: string;
  argv: string[];
  network: "none" | "host";
  timeoutMs: number;
  maxOutputBytes: number;
  environment: NodeJS.ProcessEnv;
  sandbox?: CreatorSandboxResolver;
  resultSoFar: CreatorBuildStepResult[];
}): Promise<CreatorBuildStepResult> {
  const {
    buildDir,
    script,
    argv,
    network,
    timeoutMs,
    maxOutputBytes,
    environment,
    sandbox,
    resultSoFar,
  } = input;
  if (!sandbox || typeof sandbox.confine !== "function") {
    throw new CreatorBuildError(
      "The confined build sandbox is unavailable; refusing to run build scripts unconfined",
      { commands: resultSoFar } satisfies CreatorBuildResult
    );
  }
  let confined: CreatorSandboxConfinedArgv;
  try {
    confined = await sandbox.confine(
      argv,
      {
        mode: "workspace-write",
        workspaceRoot: buildDir,
        profile: "build",
        network,
      },
      { record: false }
    );
  } catch (error: unknown) {
    const detail = redactSecrets(
      error instanceof Error ? error.message : String(error),
      environment
    );
    throw new CreatorBuildError(
      `The confined build sandbox is unavailable: ${detail}`,
      { commands: resultSoFar } satisfies CreatorBuildResult
    );
  }
  if (
    !confined ||
    !Array.isArray(confined.argv) ||
    confined.argv.length === 0 ||
    confined.enforcement !== "full"
  ) {
    throw new CreatorBuildError(
      "The confined build sandbox did not report full OS enforcement; refusing to run build scripts unconfined",
      { commands: resultSoFar } satisfies CreatorBuildResult
    );
  }
  const started = Date.now();
  const child = spawn(confined.argv[0], confined.argv.slice(1), {
    cwd: buildDir,
    env: sanitizedBuildEnv(environment),
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let stdout: Buffer = Buffer.alloc(0);
  let stderr: Buffer = Buffer.alloc(0);
  let timedOut = false;
  child.stdout?.on("data", (chunk: Buffer) => {
    stdout = appendTail(stdout, Buffer.from(chunk), maxOutputBytes);
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr = appendTail(stderr, Buffer.from(chunk), maxOutputBytes);
  });
  const exit = await new Promise<{ exitCode: number | null; error?: unknown }>(
    (resolve) => {
      let settled = false;
      let timer: NodeJS.Timeout | undefined;
      const finish = (value: { exitCode: number | null; error?: unknown }) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(value);
      };
      if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
        timer = setTimeout(() => {
          timedOut = true;
          killProcessGroup(child);
          finish({ exitCode: null });
        }, timeoutMs);
      }
      child.once("error", (error) => finish({ exitCode: null, error }));
      child.once("close", (code) => finish({ exitCode: code }));
    }
  );
  const durationMs = Date.now() - started;
  if (exit.error) {
    const detail = redactSecrets(
      exit.error instanceof Error ? exit.error.message : String(exit.error),
      environment
    );
    throw new CreatorBuildError(
      `The confined build step "${script}" could not start: ${detail}`,
      { commands: resultSoFar }
    );
  }
  return {
    script,
    argv: [...argv],
    exitCode: exit.exitCode,
    durationMs,
    stdoutTail: redactSecrets(stdout.toString("utf8"), environment),
    stderrTail: redactSecrets(stderr.toString("utf8"), environment),
    timedOut,
  };
}

/**
 * @description Runs declared install/build/typecheck/test steps in a confined package
 * @summary Applies total and per-step timeouts, bounded output tails, secret
 * redaction, and optional sandbox confinement; throws `CreatorBuildError` with
 * partial results on timeout or non-zero exit.
 * @param {string} buildDir Prepared package directory.
 * @param {CreatorConsoleSettings} settings Timeout, install, and output limits.
 * @param {NodeJS.ProcessEnv} environment Environment used for redaction.
 * @param {CreatorSandboxResolver} [sandbox] Optional command confinement resolver.
 * @return {Promise<CreatorBuildResult>} Step results and duration.
 * @throws {CreatorBuildError} When a required script is missing or a step fails/times out.
 * @function runCreatorBuild
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function runCreatorBuild(
  buildDir: string,
  settings: CreatorConsoleSettings,
  environment: NodeJS.ProcessEnv,
  sandbox?: CreatorSandboxResolver
): Promise<CreatorBuildResult> {
  const started = Date.now();
  const manifest = JSON.parse(
    await fs.readFile(join(buildDir, "package.json"), "utf8")
  ) as Record<string, any>;
  const declaredScripts = manifest?.scripts && typeof manifest.scripts === "object"
    ? manifest.scripts
    : {};
  const scripts = BUILD_SCRIPTS.filter(
    (name) => typeof declaredScripts[name] === "string" && declaredScripts[name].trim().length > 0
  );
  const isTypeScript =
    Boolean(
      manifest?.dependencies?.typescript ||
        manifest?.devDependencies?.typescript
    ) ||
    (await fs
      .stat(join(buildDir, "tsconfig.json"))
      .then((info) => info.isFile())
      .catch(() => false));
  if (isTypeScript && !scripts.includes("build") && !scripts.includes("typecheck")) {
    const result: CreatorBuildResult = {
      commands: [],
      note: "TypeScript package declares no build or typecheck script",
      durationMs: 0,
    };
    throw new CreatorBuildError(
      "A TypeScript package must declare a build or typecheck script",
      result
    );
  }
  const steps: Array<{ script: string; argv: string[]; network: "none" | "host" }> = [];
  if (settings.allowDependencyInstall) {
    steps.push({
      script: "install",
      argv: ["npm", "install", "--ignore-scripts", "--no-audit", "--no-fund"],
      network: "host",
    });
  }
  for (const script of scripts) {
    steps.push({ script, argv: ["npm", "run", script, "--silent"], network: "none" });
  }
  if (steps.length === 0) {
    return {
      commands: [],
      note: "No build, typecheck, or test scripts were declared; build stage skipped.",
      durationMs: Date.now() - started,
    };
  }
  const totalTimeoutMs = positive(
    settings.buildTimeoutMs,
    DEFAULT_TOTAL_TIMEOUT_MS
  );
  const stepTimeoutMs = positive(
    settings.buildStepTimeoutMs,
    DEFAULT_STEP_TIMEOUT_MS
  );
  const maxOutputBytes = positive(
    settings.buildMaxOutputBytes,
    DEFAULT_OUTPUT_BYTES
  );
  const deadline = started + totalTimeoutMs;
  const commands: CreatorBuildStepResult[] = [];
  for (const step of steps) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new CreatorBuildError(
        `The creator build exceeded the ${totalTimeoutMs}ms total timeout before step "${step.script}"`,
        {
          commands,
          durationMs: Date.now() - started,
        } satisfies CreatorBuildResult
      );
    }
    const stepResult = await runStep({
      buildDir,
      script: step.script,
      argv: step.argv,
      network: step.network,
      timeoutMs: Math.min(stepTimeoutMs, remaining),
      maxOutputBytes,
      environment,
      sandbox,
      resultSoFar: commands,
    });
    commands.push(stepResult);
    if (stepResult.timedOut || stepResult.exitCode !== 0) {
      const result: CreatorBuildResult = {
        commands: [...commands],
        durationMs: Date.now() - started,
      };
      throw new CreatorBuildError(
        `Creator build/test step "${step.script}" failed (exit ${
          stepResult.timedOut ? "timeout" : stepResult.exitCode
        })`,
        result
      );
    }
  }
  return {
    commands,
    durationMs: Date.now() - started,
  };
}

/**
 * @description Summarizes a creator build result for request metadata
 * @param {CreatorBuildResult | undefined} result Build result to summarize.
 * @return {Record<string, unknown>} Step, exit-code, and duration metadata.
 * @function buildMetadata
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function buildMetadata(
  result: CreatorBuildResult | undefined
): Record<string, unknown> {
  if (!result) return {};
  return {
    buildSteps: result.commands.map((command) => ({
      script: command.script,
      exitCode: command.exitCode,
      durationMs: command.durationMs,
      timedOut: command.timedOut,
    })),
    exitCodes: Object.fromEntries(
      result.commands.map((command) => [command.script, command.exitCode])
    ),
    durations: Object.fromEntries(
      result.commands.map((command) => [command.script, command.durationMs])
    ),
    ...(result.note ? { buildNote: result.note } : {}),
    ...(result.durationMs !== undefined
      ? { buildDurationMs: result.durationMs }
      : {}),
  };
}
