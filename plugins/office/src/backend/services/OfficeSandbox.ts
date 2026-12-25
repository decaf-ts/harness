/**
 * @module harness-office/backend/services/OfficeSandbox
 * @summary Default sandboxed office engine runner.
 * @description Runs an external office engine (LibreOffice by default) in a
 * private scratch directory through the `@decaf-ts/integrations` managed
 * process seam, optionally confined by the integrations OS sandbox. Scratch
 * paths are containment-checked, output is byte-capped, and every failure is
 * mapped onto the office error hierarchy before it leaves the runner.
 *
 * The runner is intentionally pluggable: embedders and tests inject an
 * {@link OfficeSandboxRunner} with deterministic fixtures instead of requiring
 * a native office engine on the host.
 */
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type {
  OfficeSandboxInput,
  OfficeSandboxOutput,
  OfficeSandboxRunner,
} from "../../shared/contracts";
import {
  OfficeError,
  OfficeOutputTooLargeError,
  OfficeSandboxError,
  OfficeTimeoutError,
  OfficeCancelledError,
  asOfficeError,
} from "../../shared/errors";
import { DEFAULT_MAX_PROCESS_OUTPUT_BYTES } from "../../shared/defaults";

/**
 * @description Options for {@link ProcessOfficeSandboxRunner}.
 * @interface ProcessOfficeSandboxOptions
 */
export interface ProcessOfficeSandboxOptions {
  /** Office engine executable resolved on the sandbox PATH. */
  readonly executable: string;
  /** Base directory for per-call scratch directories; defaults to the OS temp dir. */
  readonly scratchDirectory?: string;
  /** Per-operation deadline in milliseconds. */
  readonly timeoutMs: number;
  /** Grace period between SIGTERM and SIGKILL. */
  readonly graceMs: number;
  /** Maximum complete output bytes read back from the engine. */
  readonly maxOutputBytes: number;
  /** Maximum engine stdout/stderr bytes retained. */
  readonly maxProcessOutputBytes?: number;
  /** Whether an OS sandbox runner must confine the engine process. */
  readonly requireConfinement?: boolean;
  /** Confined sandbox mode; defaults to `workspace-write`. */
  readonly sandboxMode?: "read-only" | "workspace-write";
  /** Extra environment variables for the engine process. */
  readonly env?: NodeJS.ProcessEnv;
}

interface EnginePlan {
  readonly argv: readonly string[];
  readonly outputDirectory: string;
  readonly kind: "file" | "images";
  readonly format?: string;
}

interface IntegrationsModule {
  ProcessManager: new () => {
    run: (spec: {
      argv: readonly string[];
      owner?: string;
      cwd?: string;
      env?: NodeJS.ProcessEnv;
      timeoutMs?: number;
      graceMs?: number;
      maxOutputBytes?: number;
      signal?: AbortSignal;
      stdin?: string | "ignore";
    }) => Promise<{ exitCode: number | null; signal: NodeJS.Signals | null; stderr: string }>;
    dispose: () => Promise<void>;
  };
  LocalSandboxProvider: new () => {
    confine: (
      argv: readonly string[],
      policy: { mode: string; workspaceRoot: string; additionalWritableRoots?: readonly string[] },
      signal?: AbortSignal
    ) => Promise<{ argv: string[]; enforcement: string; denialSignatures: readonly string[]; runnerFailureRules: readonly unknown[] }>;
  };
}

async function loadIntegrations(): Promise<IntegrationsModule> {
  try {
    return (await import("@decaf-ts/integrations")) as unknown as IntegrationsModule;
  } catch (error: unknown) {
    throw new OfficeSandboxError(
      asOfficeError(error, "the office sandbox process seam is unavailable", "unavailable").message,
      "unavailable"
    );
  }
}

function contained(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength < 24) return { width: 0, height: 0 };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return { width, height };
}

async function readBounded(
  path: string,
  maxBytes: number,
  signal?: AbortSignal
): Promise<Uint8Array> {
  signal?.throwIfAborted();
  const info = await fs.stat(path);
  if (!info.isFile()) {
    throw new OfficeError(`office engine output "${path}" is not a file`, "invalid-output");
  }
  if (info.size > maxBytes) {
    throw new OfficeOutputTooLargeError(
      `the office output is ${info.size} bytes, above the ${maxBytes}-byte limit`
    );
  }
  return new Uint8Array(await fs.readFile(path, { signal }));
}

async function listImages(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".png"))
    .map((entry) => join(directory, entry.name))
    .sort((left, right) => left.localeCompare(right));
}

/**
 * @description Default process-backed sandbox runner.
 * @class ProcessOfficeSandboxRunner
 * @implements OfficeSandboxRunner
 */
export class ProcessOfficeSandboxRunner implements OfficeSandboxRunner {
  private readonly executable: string;
  private readonly baseDirectory: string;
  private readonly timeoutMs: number;
  private readonly graceMs: number;
  private readonly maxOutputBytes: number;
  private readonly maxProcessOutputBytes: number;
  private readonly requireConfinement: boolean;
  private readonly sandboxMode: "read-only" | "workspace-write";
  private readonly env?: NodeJS.ProcessEnv;

  constructor(options: ProcessOfficeSandboxOptions) {
    if (!options || typeof options.executable !== "string" || options.executable === "") {
      throw new OfficeSandboxError("the office engine executable is required", "unavailable");
    }
    this.executable = options.executable;
    this.baseDirectory = options.scratchDirectory
      ? resolve(options.scratchDirectory)
      : join(tmpdir(), "harness-office");
    this.timeoutMs = options.timeoutMs;
    this.graceMs = options.graceMs;
    this.maxOutputBytes = options.maxOutputBytes;
    this.maxProcessOutputBytes =
      options.maxProcessOutputBytes ?? DEFAULT_MAX_PROCESS_OUTPUT_BYTES;
    this.requireConfinement = options.requireConfinement !== false;
    this.sandboxMode = options.sandboxMode ?? "workspace-write";
    this.env = options.env;
  }

  /**
   * @description Run one operation in a private scratch directory.
   * @param {OfficeSandboxInput} request - bounded input and operation options.
   * @returns {Promise<OfficeSandboxOutput>} the engine result.
   * @throws {OfficeError} classified engine, timeout, cancellation or sandbox failure.
   */
  async run(request: OfficeSandboxInput): Promise<OfficeSandboxOutput> {
    request.signal?.throwIfAborted();
    if (!this.env) {
      throw new OfficeSandboxError(
        "the office sandbox environment builder is not configured",
        "unavailable"
      );
    }
    await fs.mkdir(this.baseDirectory, { recursive: true, mode: 0o700 });
    const scratch = await fs.mkdtemp(join(this.baseDirectory, `run-${randomUUID()}-`));
    try {
      const inputPath = join(scratch, `source.${request.extension}`);
      const outputDirectory = join(scratch, "out");
      await fs.mkdir(outputDirectory, { recursive: true, mode: 0o700 });
      await fs.writeFile(inputPath, request.bytes, { mode: 0o600, flag: "wx", signal: request.signal });
      const plan = this.plan(request, inputPath, outputDirectory, scratch);
      const integrations = await loadIntegrations();
      const manager = new integrations.ProcessManager();
      try {
        const argv = await this.confine(plan.argv, scratch, request.signal, integrations);
        const result = await manager.run({
          argv,
          owner: "harness-office",
          cwd: scratch,
          env: this.env,
          timeoutMs: this.timeoutMs,
          graceMs: this.graceMs,
          maxOutputBytes: this.maxProcessOutputBytes,
          signal: request.signal,
          stdin: "ignore",
        });
        if (result.exitCode !== 0) {
          throw new OfficeError(
            `the office engine exited with ${String(result.exitCode)}${
              result.stderr ? `: ${result.stderr.slice(0, 500)}` : ""
            }`,
            "failed"
          );
        }
        return await this.readResult(request, plan, request.signal);
      } catch (error: unknown) {
        throw this.classify(error, request.signal);
      } finally {
        await manager.dispose();
      }
    } finally {
      await fs.rm(scratch, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private plan(
    request: OfficeSandboxInput,
    inputPath: string,
    outputDirectory: string,
    scratch: string
  ): EnginePlan {
    if (!contained(scratch, inputPath) || !contained(scratch, outputDirectory)) {
      throw new OfficeSandboxError("office scratch path escaped its sandbox", "sandbox-denied");
    }
    switch (request.operation) {
      case "convert":
      case "recalculate": {
        const format = request.format;
        if (typeof format !== "string" || format.trim() === "") {
          throw new OfficeError("an output format is required", "invalid-request");
        }
        return {
          kind: "file",
          format,
          outputDirectory,
          argv: [
            this.executable,
            "--headless",
            "--nologo",
            "--nofirststartwizard",
            "--convert-to",
            format,
            "--outdir",
            outputDirectory,
            inputPath,
          ],
        };
      }
      case "render": {
        if (request.renderer === "poppler") {
          throw new OfficeError(
            "the built-in office runner does not provide the poppler backend; inject a runner that does",
            "unsupported-format"
          );
        }
        return {
          kind: "images",
          outputDirectory,
          argv: [
            this.executable,
            "--headless",
            "--nologo",
            "--nofirststartwizard",
            "--convert-to",
            "png",
            "--outdir",
            outputDirectory,
            inputPath,
          ],
        };
      }
      default:
        throw new OfficeError(
          `unsupported office operation: ${String(request.operation)}`,
          "invalid-request"
        );
    }
  }

  private async confine(
    argv: readonly string[],
    scratch: string,
    signal: AbortSignal | undefined,
    integrations: IntegrationsModule
  ): Promise<readonly string[]> {
    if (!this.requireConfinement) return argv;
    try {
      const provider = new integrations.LocalSandboxProvider();
      const confined = await provider.confine(
        argv,
        {
          mode: this.sandboxMode,
          workspaceRoot: scratch,
          additionalWritableRoots: [scratch],
        },
        signal
      );
      return confined.argv;
    } catch (error: unknown) {
      throw new OfficeSandboxError(
        asOfficeError(error, "the OS sandbox could not confine the office engine", "unavailable").message,
        "unavailable"
      );
    }
  }

  private async readResult(
    request: OfficeSandboxInput,
    plan: EnginePlan,
    signal?: AbortSignal
  ): Promise<OfficeSandboxOutput> {
    if (plan.kind === "file") {
      const expected = join(plan.outputDirectory, `source.${plan.format}`);
      const data = await readBounded(expected, this.maxOutputBytes, signal);
      return {
        kind: "file",
        data,
        format: String(plan.format),
        missingFonts: [],
      };
    }
    const dpi = request.dpi ?? 144;
    const files = await listImages(plan.outputDirectory);
    if (files.length === 0) {
      throw new OfficeError("the office engine produced no images", "invalid-output");
    }
    const images = [];
    for (const [index, file] of files.entries()) {
      const png = await readBounded(file, this.maxOutputBytes, signal);
      const { width, height } = pngDimensions(png);
      images.push({
        png,
        width,
        height,
        page: index + 1,
      });
    }
    return {
      kind: "images",
      images,
      pageCount: images.length,
      dpi,
      missingFonts: [],
      renderer: request.renderer ?? "libreoffice",
    };
  }

  private classify(error: unknown, signal?: AbortSignal): unknown {
    if (error instanceof OfficeError) return error;
    if (signal?.aborted) return new OfficeCancelledError();
    const name =
      typeof error === "object" && error !== null && "name" in error
        ? String((error as { name?: unknown }).name)
        : "";
    if (name === "ProcessTimeoutError") {
      return new OfficeTimeoutError("the office operation exceeded its deadline");
    }
    if (name === "ProcessCancelledError") {
      return new OfficeCancelledError();
    }
    return asOfficeError(error, "the office engine failed", "failed");
  }

  /**
   * @description No persistent resources are held between calls.
   * @returns {void}
   */
  dispose(): void {
    return undefined;
  }
}

/**
 * @description Build the default process-backed sandbox runner.
 * @param {ProcessOfficeSandboxOptions} options - engine and limit configuration.
 * @returns {OfficeSandboxRunner} the runner.
 * @function createOfficeSandboxRunner
 */
export function createOfficeSandboxRunner(
  options: ProcessOfficeSandboxOptions
): OfficeSandboxRunner {
  return new ProcessOfficeSandboxRunner(options);
}
