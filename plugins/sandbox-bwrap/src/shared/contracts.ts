/**
 * @description Pure data contracts and Bubblewrap profile/classification helpers
 * for the `sandbox-bwrap` harness plugin
 * @summary This module is import-safe for both the backend provider and unit
 * tests; it never spawns a process and never touches the filesystem.
 * @category Plugins
 */

/**
 * @description Sandbox modes shared with the harness logical policy
 * @summary `danger-full-access` is passed through unchanged; the two confined
 * modes are expressed as Bubblewrap mounts.
 * @typedef {string} SandboxBwrapMode
 * @category Plugins
 */
export type SandboxBwrapMode =
  | "read-only"
  | "workspace-write"
  | "danger-full-access";

/**
 * @description Resolved logical sandbox policy handed to the runner
 * @summary Structural mirror of the harness `SandboxExecutionPolicy` so the
 * plugin does not import the harness runtime.
 * @interface SandboxBwrapPolicy
 * @category Plugins
 */
export interface SandboxBwrapPolicy {
  mode: SandboxBwrapMode;
  workspaceRoot: string;
  additionalWritableRoots?: ReadonlyArray<string>;
  /** Canonical directories kept read-only inside a writable root. */
  protectedRoots?: ReadonlyArray<string>;
  sessionId?: string;
  /** Hardened profile selector. `build` uses the minimal-root, network-off profile. */
  profile?: "standard" | "build";
  /** Build profile network policy. Defaults to `none` (network namespace unshared). */
  network?: "none" | "host";
}

/**
 * @description Build-stage Bubblewrap policy with a hardened minimal-root profile
 * @interface SandboxBwrapBuildPolicy
 * @category Plugins
 */
export interface SandboxBwrapBuildPolicy extends SandboxBwrapPolicy {
  network?: "none" | "host";
  minimalRoot?: boolean;
  env?: Readonly<Record<string, string>>;
  runtimeRoots?: ReadonlyArray<string>;
}

/**
 * @description One runner-failure rule
 * @summary A non-zero exit whose stderr matches a fatal signature (outside
 * the allowed exit codes and informational lines) means the Bubblewrap wrapper
 * failed before the command ran.
 * @interface SandboxBwrapRunnerFailureRule
 * @category Plugins
 */
export interface SandboxBwrapRunnerFailureRule {
  allowedExitCodes?: readonly number[];
  fatalSignatures: ReadonlyArray<string>;
  /**
   * @description Signatures that only match when they lead a stderr line.
   * Used for the `bwrap: ` wrapper diagnostic so a real command failure that
   * merely mentions the wrapper is not masked as a runner failure.
   */
  leadingSignatures?: ReadonlyArray<string>;
  informationalLines?: ReadonlyArray<string>;
}

/**
 * @description Confined argv plus the signatures used to classify its exit
 * @summary Mirrors the harness `SandboxConfinedArgvLike` contract.
 * @interface SandboxBwrapConfinedArgv
 * @category Plugins
 */
export interface SandboxBwrapConfinedArgv {
  argv: string[];
  /** `full` for confined modes; `none` for the `danger-full-access` pass-through. */
  enforcement: "full" | "partial" | "none";
  denialSignatures: ReadonlyArray<string>;
  runnerFailureRules: readonly SandboxBwrapRunnerFailureRule[];
}

/**
 * @description Structural runner provider contract consumed by the core seam
 * @summary Matches `SandboxProviderLike` in `harness/src/backend/core/tools/SandboxPolicy.ts`.
 * @interface SandboxBwrapProviderContract
 * @category Plugins
 */
export interface SandboxBwrapProviderContract {
  confine(
    argv: ReadonlyArray<string>,
    policy: SandboxBwrapPolicy,
    signal?: AbortSignal
  ): Promise<SandboxBwrapConfinedArgv>;
  dispose?(): void;
}

/**
 * @description Options for a reversible runner registration
 * @interface SandboxBwrapRegistrationOptions
 * @category Plugins
 */
export interface SandboxBwrapRegistrationOptions {
  id?: string;
  priority?: number;
}

/**
 * @description Structural view of the core sandbox policy service the plugin extends
 * @summary The plugin registers its provider through this seam; the core
 * service owns policy resolution and session recording.
 * @interface SandboxBwrapPolicyServiceContract
 * @category Plugins
 */
export interface SandboxBwrapPolicyServiceContract {
  registerProvider(
    provider: SandboxBwrapProviderContract,
    options?: SandboxBwrapRegistrationOptions
  ): () => void;
}

/**
 * @description Bundle context slice the plugin consumes
 * @summary Only `effect` is required; the loader supplies the reversible
 * collector. `registerService` is optional and used to advertise the runner in
 * the plugin catalog when the host exposes it.
 * @interface SandboxBwrapBundleContext
 * @category Plugins
 */
export interface SandboxBwrapBundleContext {
  effect(disposer: () => void): void;
  registerService?(
    key: string,
    service: unknown,
    metadata?: { description?: string }
  ): () => void;
}

/**
 * @description Harness bundle manifest entry point
 * @interface SandboxBwrapHarnessBundle
 * @category Plugins
 */
export interface SandboxBwrapHarnessBundle {
  readonly name: string;
  register(ctx: SandboxBwrapBundleContext): void | Promise<void>;
}

/**
 * @description The Bubblewrap executable, resolved through `PATH`
 * @const BWRAP_PROGRAM
 * @category Plugins
 */
export const BWRAP_PROGRAM = "bwrap";

/**
 * @description Case-insensitive stderr substrings that mean an operation was denied
 * @summary Bubblewrap's read-only binds surface `EROFS` text; LSM/seccomp and
 * permission checks surface `EACCES`/`EPERM` as `permission denied` or
 * `operation not permitted`.
 * @const BWRAP_DENIAL_SIGNATURES
 * @category Plugins
 */
export const BWRAP_DENIAL_SIGNATURES: ReadonlyArray<string> = [
  "read-only file system",
  "permission denied",
  "operation not permitted",
];

/**
 * @description Runner-failure rules for Bubblewrap itself
 * @summary Bubblewrap does not reserve an exit status for its own failures, so
 * the rule matches the fatal `bwrap: ` diagnostic only when it leads a stderr
 * line. A real command failure that merely contains `bwrap: ` mid-line is not
 * masked as a runner failure.
 * @const BWRAP_RUNNER_FAILURE_RULES
 * @category Plugins
 */
export const BWRAP_RUNNER_FAILURE_RULES: readonly SandboxBwrapRunnerFailureRule[] =
  [{ fatalSignatures: [], leadingSignatures: ["bwrap: "] }];

/**
 * @description Whether a mode requests OS confinement
 * @param {SandboxBwrapMode} mode - the resolved mode.
 * @return {boolean} true for `read-only` and `workspace-write`.
 * @function isConfinedBwrapMode
 * @category Plugins
 */
export function isConfinedBwrapMode(
  mode: SandboxBwrapMode
): mode is Exclude<SandboxBwrapMode, "danger-full-access"> {
  return mode === "read-only" || mode === "workspace-write";
}

function writableRootsOf(policy: SandboxBwrapPolicy): string[] {
  if (policy.mode !== "workspace-write") return [];
  return [
    ...new Set(
      [policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])].filter(
        (root): root is string => typeof root === "string" && root.length > 0
      )
    ),
  ];
}

/**
 * @description Mounts that keep protected directories read-only
 * @summary For each protected directory inside a writable root: every directory
 * between the two is bound onto itself, which makes it a mount point that cannot
 * be renamed away, and the protected one is bound read-only. A writable root
 * nested inside a protected directory is bound writable again. Each path is bound
 * once and after every folder above it, because a bind covers the ones already
 * made below it. They go after the writable binds.
 * @param {SandboxBwrapPolicy} policy - the policy, with canonical paths.
 * @return {string[]} profile arguments.
 * @function protectedMounts
 * @category Plugins
 */
function protectedMounts(policy: SandboxBwrapPolicy): string[] {
  const roots = writableRootsOf(policy);
  const all = policy.protectedRoots ?? [];
  const inside = (parent: string, child: string): boolean =>
    child === parent || child.startsWith(`${parent.replace(/\/$/, "")}/`);
  const mounts = new Map<string, string>();
  const readOnly: string[] = [];
  for (const kept of all) {
    const root = roots
      .filter((entry) => inside(entry, kept))
      .sort((a, b) => b.length - a.length)[0];
    if (!root) continue;
    // Inside another protected one, with no writable root in between: already read-only.
    if (all.some((outer) => outer !== kept && inside(root, outer) && inside(outer, kept))) continue;
    readOnly.push(kept);
    let path = root.replace(/\/$/, "");
    for (const part of kept.slice(root.length).split("/").filter(Boolean).slice(0, -1)) {
      path = `${path}/${part}`;
      if (!mounts.has(path)) mounts.set(path, "--bind-try");
    }
    for (const nested of roots) {
      if (nested !== kept && inside(kept, nested)) mounts.set(nested, "--bind");
    }
  }
  // Last, so that a protected folder never keeps the writable bind of another one.
  for (const kept of readOnly) mounts.set(kept, "--ro-bind-try");
  // A folder is always shorter than what it holds.
  return [...mounts]
    .sort(([a], [b]) => a.length - b.length)
    .flatMap(([path, flag]) => [flag, path, path]);
}

/**
 * @description Build the Bubblewrap profile arguments for one policy
 * @summary A read-only host root, a fresh `/dev`, a private PID namespace with
 * `/proc`, and `--die-with-parent` form the base profile. `workspace-write`
 * adds an ephemeral `/tmp` and one writable bind per canonical workspace root.
 * Callers must pass canonical, existing root paths.
 * @param {SandboxBwrapPolicy} policy - the resolved logical policy.
 * @return {string[]} profile arguments before the trailing `--` and command argv.
 * @function bwrapProfileArgs
 * @category Plugins
 * @example
 * ```typescript
 * const args = bwrapProfileArgs({ mode: "read-only", workspaceRoot: "/repo" });
 * // ["--ro-bind", "/", "/", "--dev", "/dev", ...]
 * ```
 */
export function bwrapProfileArgs(policy: SandboxBwrapPolicy): string[] {
  const args = [
    "--ro-bind",
    "/",
    "/",
    "--dev",
    "/dev",
    "--unshare-pid",
    "--proc",
    "/proc",
    "--die-with-parent",
  ];
  if (policy.mode === "workspace-write") {
    args.push("--tmpfs", "/tmp");
    for (const root of writableRootsOf(policy)) {
      args.push("--bind", root, root);
    }
    args.push(...protectedMounts(policy));
  }
  return args;
}

/**
 * @description Build the full Bubblewrap runner invocation for one policy
 * @param {SandboxBwrapPolicy} policy - the resolved logical policy.
 * @param {string} [program=BWRAP_PROGRAM] - Bubblewrap executable to run first.
 * @return {string[]} the program and profile arguments, before the trailing
 * `--` separator and command argv.
 * @function bwrapRunnerArgv
 * @category Plugins
 */
export function bwrapRunnerArgv(
  policy: SandboxBwrapPolicy,
  program: string = BWRAP_PROGRAM
): string[] {
  return [program, ...bwrapProfileArgs(policy)];
}

/**
 * @description Default read-only runtime roots mounted by the build profile
 * @const BWRAP_BUILD_DEFAULT_RUNTIME_ROOTS
 * @category Plugins
 */
export const BWRAP_BUILD_DEFAULT_RUNTIME_ROOTS: ReadonlyArray<string> = [
  "/usr",
  "/lib",
  "/lib64",
  "/bin",
];

/**
 * @description Builds Bubblewrap arguments for the hardened build profile
 * @summary Mounts only the configured runtime roots read-only, unshares the
 * network unless `policy.network === "host"`, gives a private `/tmp` and `/proc`,
 * and binds writable roots only for `workspace-write` mode.
 * @param {SandboxBwrapBuildPolicy} policy - the build policy to translate.
 * @return {string[]} Bubblewrap profile arguments.
 * @function bwrapBuildProfileArgs
 * @category Plugins
 */
export function bwrapBuildProfileArgs(
  policy: SandboxBwrapBuildPolicy
): string[] {
  const runtimeRoots = [
    ...new Set(
      [
        ...(policy.runtimeRoots ?? BWRAP_BUILD_DEFAULT_RUNTIME_ROOTS),
      ].filter((root): root is string => typeof root === "string" && root.length > 0)
    ),
  ];
  const args: string[] = [];
  for (const root of runtimeRoots) {
    args.push("--ro-bind", root, root);
  }
  args.push(
    "--ro-bind-try",
    "/etc/ld.so.cache",
    "/etc/ld.so.cache",
    "--ro-bind-try",
    "/etc/alternatives",
    "/etc/alternatives",
    "--dev",
    "/dev",
    "--unshare-pid"
  );
  if ((policy.network ?? "none") !== "host") {
    args.push("--unshare-net");
  }
  args.push("--proc", "/proc", "--die-with-parent", "--tmpfs", "/tmp");
  if (policy.mode === "workspace-write") {
    for (const root of writableRootsOf(policy)) {
      args.push("--bind", root, root);
    }
    args.push(...protectedMounts(policy));
  }
  return args;
}

/**
 * @description Alias of {@link bwrapBuildProfileArgs} for build profile arguments
 * @const bwrapBuildArgs
 * @category Plugins
 */
export const bwrapBuildArgs = bwrapBuildProfileArgs;

/**
 * @description Builds the full Bubblewrap runner argv for the build profile
 * @param {SandboxBwrapBuildPolicy} policy - the build policy to confine.
 * @param {string} [program=BWRAP_PROGRAM] - Bubblewrap executable to run first.
 * @return {string[]} the program plus build profile arguments.
 * @function bwrapBuildRunnerArgv
 * @category Plugins
 */
export function bwrapBuildRunnerArgv(
  policy: SandboxBwrapBuildPolicy,
  program: string = BWRAP_PROGRAM
): string[] {
  return [program, ...bwrapBuildProfileArgs(policy)];
}

/**
 * @description Lists the sorted environment keys bundled into a build profile
 * @param {SandboxBwrapBuildPolicy} policy - policy carrying the bundled environment.
 * @return {string[]} sorted environment variable names.
 * @function bundledEnvKeys
 * @category Plugins
 */
export function bundledEnvKeys(policy: SandboxBwrapBuildPolicy): string[] {
  return Object.keys(policy.env ?? {}).sort();
}

/**
 * @description Classify a Bubblewrap stderr as a runner failure
 * @summary Returns the matching fatal line when the wrapper failed before the
 * command ran; otherwise `undefined`.
 * @param {number | null} exitCode - the process exit code.
 * @param {string} stderr - captured standard error.
 * @param {SandboxBwrapRunnerFailureRule[]} rules - failure rules.
 * @return {string | undefined} the fatal stderr line, when matched.
 * @function classifyBwrapRunnerFailure
 * @category Plugins
 */
export function classifyBwrapRunnerFailure(
  exitCode: number | null,
  stderr: string,
  rules: readonly SandboxBwrapRunnerFailureRule[] = BWRAP_RUNNER_FAILURE_RULES
): string | undefined {
  if (exitCode === null || exitCode === 0) return undefined;
  const lines = stderr.split(/\r?\n/);
  for (const rule of rules) {
    if (
      rule.allowedExitCodes !== undefined &&
      !rule.allowedExitCodes.includes(exitCode)
    ) {
      continue;
    }
    const informational = new Set(
      (rule.informationalLines ?? []).map((line) => line.toLowerCase())
    );
    const fatal = rule.fatalSignatures
      .map((signature) => signature.trim().toLowerCase())
      .filter((signature) => signature.length > 0);
    const leading = (rule.leadingSignatures ?? [])
      .map((signature) => signature.trim().toLowerCase())
      .filter((signature) => signature.length > 0);
    for (const line of lines) {
      const lowered = line.toLowerCase();
      if (informational.has(lowered)) continue;
      if (
        fatal.some((signature) => lowered.includes(signature)) ||
        leading.some((signature) => lowered.trimStart().startsWith(signature))
      ) {
        return line;
      }
    }
  }
  return undefined;
}

/**
 * @description Classify a Bubblewrap stderr as an OS denial
 * @summary Returns true when a non-zero exit's stderr matches a denial
 * signature and does not first match a runner-failure rule.
 * @param {number | null} exitCode - the process exit code.
 * @param {string} stderr - captured standard error.
 * @param {SandboxBwrapRunnerFailureRule[]} [rules] - failure rules.
 * @return {boolean} true when the operation was denied by the sandbox.
 * @function classifyBwrapDenial
 * @category Plugins
 */
export function classifyBwrapDenial(
  exitCode: number | null,
  stderr: string,
  rules: readonly SandboxBwrapRunnerFailureRule[] = BWRAP_RUNNER_FAILURE_RULES
): boolean {
  if (exitCode === null || exitCode === 0) return false;
  if (classifyBwrapRunnerFailure(exitCode, stderr, rules) !== undefined) {
    return false;
  }
  const lowered = stderr.toLowerCase();
  return BWRAP_DENIAL_SIGNATURES.some((signature) =>
    lowered.includes(signature.toLowerCase())
  );
}
