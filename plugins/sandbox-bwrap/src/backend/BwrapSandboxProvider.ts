import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type {
  SandboxBwrapBuildPolicy,
  SandboxBwrapConfinedArgv,
  SandboxBwrapPolicy,
  SandboxBwrapProviderContract,
} from "../shared/contracts";
import {
  BWRAP_BUILD_DEFAULT_RUNTIME_ROOTS,
  BWRAP_DENIAL_SIGNATURES,
  BWRAP_RUNNER_FAILURE_RULES,
  bwrapBuildProfileArgs,
  bwrapBuildRunnerArgv,
  bwrapProfileArgs,
  bwrapRunnerArgv,
  isConfinedBwrapMode,
} from "../shared/contracts";
import { resolveBwrapProgram } from "../shared/config";
import {
  SandboxBwrapInvalidPolicyError,
  SandboxBwrapInvalidRootError,
  SandboxBwrapUnavailableError,
} from "../shared/errors";

const log = Logging.for("HarnessSandboxBwrap");

/**
 * @description Probe invoked once to decide whether Bubblewrap is usable
 * @interface BwrapProbe
 * @category Plugins
 */
export interface BwrapProbe {
  (
    program: string,
    profileArgs: readonly string[],
    timeoutMs: number
  ): boolean;
}

/**
 * @description Configuration for {@link BwrapSandboxProvider}
 * @summary `platform` and `probe` are injectable so the fail-closed and
 * unavailable paths can be tested without a real Linux Bubblewrap install.
 * @interface BwrapSandboxProviderConfig
 * @category Plugins
 */
export interface BwrapSandboxProviderConfig {
  /**
   * Bubblewrap executable name or absolute path. Overrides
   * `SANDBOX_BWRAP__PROGRAM`; when neither is set, `bwrap` is used.
   */
  program?: string;
  /** Probe timeout in milliseconds. Defaults to 5000. */
  probeTimeoutMs?: number;
  /** Host platform override; defaults to `process.platform`. */
  platform?: NodeJS.Platform | string;
  /** Availability probe override; defaults to spawning Bubblewrap. */
  probe?: BwrapProbe;
}

function assertPositiveFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new SandboxBwrapInvalidPolicyError(
      `bwrap sandbox ${name} must be a positive finite number`
    );
  }
}

function assertArgv(argv: unknown): string[] {
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    !argv.every((item) => typeof item === "string")
  ) {
    throw new SandboxBwrapInvalidPolicyError(
      "bwrap sandbox confinement requires a non-empty argv array of strings"
    );
  }
  return [...(argv as string[])];
}

function canonicalPath(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
}

function assertAbsoluteRoot(path: unknown, subject: string): string {
  if (typeof path !== "string" || path.length === 0) {
    throw new SandboxBwrapInvalidRootError(String(path), "expected a non-empty absolute path", subject);
  }
  if (!isAbsolute(path) || path.includes("\0")) {
    throw new SandboxBwrapInvalidRootError(
      path,
      "expected an absolute execution-world path without NUL bytes",
      subject
    );
  }
  return path;
}

function canonicalWritableRoot(path: unknown): string {
  const absolute = assertAbsoluteRoot(path, "additional writable directory");
  let physical: string;
  let directory: boolean;
  try {
    physical = realpathSync.native(absolute);
    directory = statSync(physical).isDirectory();
  } catch (error: unknown) {
    throw new SandboxBwrapInvalidRootError(
      absolute,
      `cannot read the directory: ${String(error)}`
    );
  }
  if (!directory) {
    throw new SandboxBwrapInvalidRootError(
      absolute,
      "expected an existing directory"
    );
  }
  if (relative(absolute, physical) !== "") {
    throw new SandboxBwrapInvalidRootError(
      absolute,
      `use the physical directory path ${JSON.stringify(physical)}; symlinked grants are not supported`
    );
  }
  return physical;
}

function defaultProbe(
  program: string,
  profileArgs: readonly string[],
  timeoutMs: number
): boolean {
  const probe = spawnSync(program, [...profileArgs, "--", "true"], {
    timeout: timeoutMs,
    stdio: "ignore",
  });
  return probe.status === 0;
}

/**
 * @description Linux Bubblewrap runner provider for the harness sandbox seam
 * @summary Builds a read-only/workspace-write profile, returns the confined
 * argv and the denial/failure signatures the host uses to classify the exit.
 * It is fail-closed: on Linux with a missing or unusable Bubblewrap it throws
 * {@link SandboxBwrapUnavailableError} instead of running unconfined, and on a
 * non-Linux platform it reports the runner as unavailable rather than silently
 * widening access. `danger-full-access` is the only pass-through mode.
 * @class BwrapSandboxProvider
 * @implements SandboxBwrapProviderContract
 * @category Plugins
 * @example
 * ```typescript
 * const provider = new BwrapSandboxProvider();
 * const confined = await provider.confine(["ls", "-la"], {
 *   mode: "read-only",
 *   workspaceRoot: "/repo",
 * });
 * // confined.argv starts with ["bwrap", "--ro-bind", "/", "/", ...]
 * ```
 */
export class BwrapSandboxProvider implements SandboxBwrapProviderContract {
  private readonly program: string;
  private readonly probeTimeoutMs: number;
  private readonly platform: NodeJS.Platform | string;
  private readonly probe: BwrapProbe;
  private readonly availability = new Map<string, boolean>();

  constructor(config: BwrapSandboxProviderConfig = {}) {
    this.program = resolveBwrapProgram(config.program);
    this.probeTimeoutMs = config.probeTimeoutMs ?? 5_000;
    assertPositiveFinite("probeTimeoutMs", this.probeTimeoutMs);
    this.platform = config.platform ?? process.platform;
    this.probe = config.probe ?? defaultProbe;
  }

  /**
   * @description Confine an argv under one resolved logical policy
   * @param {string[]} argv - the original command argv.
   * @param {SandboxBwrapPolicy} policy - the resolved logical policy.
   * @param {AbortSignal} [signal] - aborts before building the profile.
   * @return {Promise<SandboxBwrapConfinedArgv>} the Bubblewrap-wrapped argv and
   * classification signatures.
   * @throws {SandboxBwrapUnavailableError} when the platform is not Linux or
   * Bubblewrap is not usable (fail closed).
   * @throws {SandboxBwrapInvalidPolicyError} when the argv or mode is invalid.
   * @throws {SandboxBwrapInvalidRootError} when a writable root is invalid.
   * @method confine
   * @memberOf BwrapSandboxProvider
   */
  async confine(
    argv: readonly string[],
    policy: SandboxBwrapPolicy,
    signal?: AbortSignal
  ): Promise<SandboxBwrapConfinedArgv> {
    signal?.throwIfAborted();
    const resolvedArgv = assertArgv(argv);
    if (!policy || typeof policy !== "object") {
      throw new SandboxBwrapInvalidPolicyError(
        "bwrap sandbox confinement requires a resolved policy object"
      );
    }
    if (policy.mode === "danger-full-access") {
      return {
        argv: resolvedArgv,
        enforcement: "none",
        denialSignatures: [],
        runnerFailureRules: [],
      };
    }
    if (!isConfinedBwrapMode(policy.mode)) {
      throw new SandboxBwrapInvalidPolicyError(
        `bwrap sandbox does not support mode ${JSON.stringify(policy.mode)}`
      );
    }
    if (this.platform !== "linux") {
      throw new SandboxBwrapUnavailableError(
        `the bwrap runner is Linux-only; host platform is ${String(this.platform)}`
      );
    }
    const workspaceRoot = canonicalPath(
      assertAbsoluteRoot(policy.workspaceRoot, "workspace root")
    );
    const additionalWritableRoots =
      policy.mode === "workspace-write"
        ? (policy.additionalWritableRoots ?? []).map(canonicalWritableRoot)
        : undefined;
    const protectedRoots = (policy.protectedRoots ?? []).map((root) =>
      existsSync(root) ? canonicalPath(root) : root
    );
    const normalized: SandboxBwrapPolicy = {
      ...policy,
      ...(protectedRoots.length ? { protectedRoots } : {}),
      workspaceRoot,
      ...(additionalWritableRoots === undefined ||
      additionalWritableRoots.length === 0
        ? {}
        : { additionalWritableRoots }),
    };
    const buildProfile =
      normalized.profile === "build" ||
      (policy as SandboxBwrapBuildPolicy).minimalRoot === true;
    const profileArgs = buildProfile
      ? bwrapBuildProfileArgs(this.normalizeBuildPolicy(normalized))
      : bwrapProfileArgs({
          mode: "read-only",
          workspaceRoot: "/",
        });
    if (!this.isAvailable(profileArgs, buildProfile)) {
      throw new SandboxBwrapUnavailableError(
        buildProfile
          ? `the ${JSON.stringify(this.program)} executable could not create the confined build namespace on this Linux host`
          : `the ${JSON.stringify(this.program)} executable could not create a read-only namespace on this Linux host`
      );
    }
    return {
      argv: buildProfile
        ? [
            ...bwrapBuildRunnerArgv(
              this.normalizeBuildPolicy(normalized),
              this.program
            ),
            "--",
            ...resolvedArgv,
          ]
        : [...bwrapRunnerArgv(normalized, this.program), "--", ...resolvedArgv],
      enforcement: "full",
      denialSignatures: [...BWRAP_DENIAL_SIGNATURES],
      runnerFailureRules: [...BWRAP_RUNNER_FAILURE_RULES],
    };
  }

  private normalizeBuildPolicy(
    policy: SandboxBwrapPolicy
  ): SandboxBwrapBuildPolicy {
    const candidate = policy as SandboxBwrapBuildPolicy;
    const runtimeRoots = (
      candidate.runtimeRoots && candidate.runtimeRoots.length > 0
        ? candidate.runtimeRoots
        : BWRAP_BUILD_DEFAULT_RUNTIME_ROOTS
    ).filter((root) => existsSync(root));
    const network = candidate.network === "host" ? "host" : "none";
    return {
      ...candidate,
      profile: "build",
      minimalRoot: true,
      network,
      runtimeRoots,
    };
  }

  private isAvailable(profile: readonly string[], buildProfile: boolean): boolean {
    const key = JSON.stringify([buildProfile, profile]);
    const cached = this.availability.get(key);
    if (cached !== undefined) return cached;
    const available = (() => {
      try {
        return this.probe(this.program, profile, this.probeTimeoutMs);
      } catch (error: unknown) {
        log.debug("bwrap availability probe threw", {
          error: String(error),
        });
        return false;
      }
    })();
    this.availability.set(key, available);
    log.debug("bwrap availability probed", {
      program: this.program,
      buildProfile,
      available,
    });
    return available;
  }

  /**
   * @description Reset the cached availability probe
   * @summary Called when the owning plugin is disabled so a later re-enable
   * re-probes the host.
   * @method dispose
   * @memberOf BwrapSandboxProvider
   */
  dispose(): void {
    this.availability.clear();
  }
}

export default BwrapSandboxProvider;
