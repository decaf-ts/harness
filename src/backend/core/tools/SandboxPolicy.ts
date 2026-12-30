import "reflect-metadata";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import { SessionLogService } from "../session/SessionLogService";
import { sessionEventTypes } from "../../../shared/session/models";
import { isPathInside } from "./FileSystemService";
import type { ToolPostExecutionContext } from "./pipeline";

/**
 * @description Logical sandbox mode shared by the harness policy and tools
 * @summary `read-only` and `workspace-write` must be OS-enforced by a runner;
 * `danger-full-access` is an explicit pass-through.
 * @typedef {string} SandboxMode
 * @category Tools
 */
export type SandboxMode =
  | "read-only"
  | "workspace-write"
  | "danger-full-access";

/**
 * @description Every logical sandbox mode, in escalating access order
 * @summary `read-only`, then `workspace-write`, then the explicit
 * `danger-full-access` pass-through.
 * @const SANDBOX_MODES
 * @category Tools
 */
export const SANDBOX_MODES: ReadonlyArray<SandboxMode> = [
  "read-only",
  "workspace-write",
  "danger-full-access",
];

/**
 * @description Session event type for one resolved per-tool-call sandbox policy
 * @summary Log-only and replayable; the payload is a
 * {@link SandboxPolicyRecord}.
 * @const SANDBOX_POLICY_EVENT_TYPE
 * @category Tools
 */
export const SANDBOX_POLICY_EVENT_TYPE = "sandbox/policy";

/**
 * @description Session event type for a session sandbox-mode switch
 * @summary The last event for a session is its active mode override.
 * @const SANDBOX_MODE_EVENT_TYPE
 * @category Tools
 */
export const SANDBOX_MODE_EVENT_TYPE = "sandbox/mode";

/**
 * @description Bundle-level sandbox policy configuration
 * @summary Defaults the mode, workspace root, and extra writable roots applied
 * by {@link SandboxPolicyService.configure}.
 * @interface SandboxPolicyConfig
 * @category Tools
 */
export interface SandboxPolicyConfig {
  defaultMode?: SandboxMode;
  workspaceRoot?: string;
  additionalWritableRoots?: ReadonlyArray<string>;
  /**
   * Directories no confined mode writes, even inside a writable root: the data
   * of the server. A writable root nested inside one stays writable, and so does
   * the folder of the session, `<workspace>/.harness/sessions/<id>`.
   */
  protectedRoots?: ReadonlyArray<string>;
  /**
   * The folder of the modes and the session log. Protected like
   * `protectedRoots`, holding no writable session folder, and the only one a CLI
   * with full access does not write either.
   */
  persistenceRoot?: string;
}

/**
 * @description Per-call sandbox hints supplied by a tool or the model
 * @summary Feeds {@link SandboxPolicyService.resolve}: explicit fields take
 * precedence over the session override and the configured defaults.
 * @interface SandboxModelContext
 * @category Tools
 */
export interface SandboxModelContext {
  sessionId?: string;
  workspaceRoot?: string;
  workingDirectory?: string;
  mode?: SandboxMode;
  additionalWritableRoots?: ReadonlyArray<string>;
  profile?: "standard" | "build";
  network?: "none" | "host";
}

/**
 * @description Resolved logical sandbox policy for one tool call
 * @summary Passed to the runner provider's `confine`; `workspaceRoot` is always
 * an absolute path.
 * @interface SandboxExecutionPolicy
 * @category Tools
 */
export interface SandboxExecutionPolicy {
  mode: SandboxMode;
  workspaceRoot: string;
  additionalWritableRoots?: ReadonlyArray<string>;
  /** See {@link SandboxPolicyConfig.protectedRoots}; holds the persistence root too. */
  protectedRoots?: ReadonlyArray<string>;
  /** See {@link SandboxPolicyConfig.persistenceRoot}. */
  persistenceRoot?: string;
  sessionId?: string;
  profile?: "standard" | "build";
  network?: "none" | "host";
}

/**
 * @description Session-log payload recording one resolved tool-call policy
 * @summary Extends {@link SandboxExecutionPolicy} with the session, call, tool,
 * and timestamp metadata used for replay.
 * @interface SandboxPolicyRecord
 * @category Tools
 */
export interface SandboxPolicyRecord extends SandboxExecutionPolicy {
  sessionId: string;
  callId?: string;
  toolName?: string;
  recordedAt: number;
}

/**
 * @description Structural mirror of one runner-failure rule
 * @summary A non-zero exit whose stderr matches a fatal signature (outside the
 * allowed exit codes and informational lines) means the sandbox wrapper failed
 * before the command ran.
 * @interface SandboxRunnerFailureRuleLike
 * @category Tools
 */
export interface SandboxRunnerFailureRuleLike {
  allowedExitCodes?: ReadonlyArray<number>;
  fatalSignatures: ReadonlyArray<string>;
  /**
   * @description Signatures that only count as a runner failure when they are
   * the leading text of a stderr line. Used for wrapper diagnostics (for
   * example `bwrap: `) so a real command failure that merely mentions the
   * wrapper name is not masked as a runner failure.
   */
  leadingSignatures?: ReadonlyArray<string>;
  informationalLines?: ReadonlyArray<string>;
}

/**
 * @description OS enforcement reported by a sandbox runner
 * @summary `full` means the OS enforced the confined mode. `partial` is a
 * logical-only or best-effort layer. `none` is the `danger-full-access`
 * pass-through. A confined mode must only run with `full`.
 * @typedef {string} SandboxEnforcement
 * @category Tools
 */
export type SandboxEnforcement = "full" | "partial" | "none";

/**
 * @description Confined argv plus the signatures used to classify its exit
 * @summary Returned by a runner provider: the rewritten argv, the reported
 * enforcement level, and the denial/runner-failure signatures.
 * @interface SandboxConfinedArgvLike
 * @category Tools
 */
export interface SandboxConfinedArgvLike {
  argv: string[];
  enforcement: SandboxEnforcement;
  denialSignatures: ReadonlyArray<string>;
  runnerFailureRules: ReadonlyArray<SandboxRunnerFailureRuleLike>;
}

/**
 * @description Structural runner provider contract consumed by the core seam
 * @summary A plugin supplies this to {@link SandboxPolicyService.registerProvider};
 * `confine` rewrites argv for the confined mode and reports the enforcement it
 * can actually apply.
 * @interface SandboxProviderLike
 * @category Tools
 */
export interface SandboxProviderLike {
  confine(
    argv: ReadonlyArray<string>,
    policy: SandboxExecutionPolicy,
    signal?: AbortSignal
  ): Promise<SandboxConfinedArgvLike>;
  dispose?(): void;
}

/**
 * @description Lazy loader for a {@link SandboxProviderLike}
 * @summary Defers importing or constructing a runner until it is first needed.
 * @typedef {function(): Promise<SandboxProviderLike>} SandboxProviderLoader
 * @category Tools
 */
export type SandboxProviderLoader = () => Promise<SandboxProviderLike>;

/**
 * @description Options for a reversible OS sandbox runner registration
 * @summary Plugins register a runner through
 * {@link SandboxPolicyService.registerProvider}; the registration is a
 * reversible effect and disappears when the owning plugin is disabled.
 * @interface SandboxProviderRegistrationOptions
 * @category Tools
 */
export interface SandboxProviderRegistrationOptions {
  /**
   * @description Stable registration id; registering the same id again
   * replaces the previous registration.
   */
  id?: string;
  /**
   * @description Selection priority; higher wins, and ties keep the earliest
   * registration. The packaged fallback is used only when nothing is
   * registered.
   */
  priority?: number;
}

/**
 * @description Classification of one confined process exit
 * @summary Separates a sandbox denial (the OS refused the operation) from a
 * runner failure (the sandbox wrapper itself failed before running the
 * command). A runner failure must never be mistaken for a denial or for a
 * normal non-zero exit.
 * @interface SandboxRunVerdict
 * @category Tools
 */
export interface SandboxRunVerdict {
  denied: boolean;
  runnerFailure?: string;
}

/**
 * @description Logical-only sandbox provider
 * @summary Returned when no OS runner is registered (for example, the
 * `sandbox-bwrap` plugin is disabled). It preserves the pre-P2-5 behavior:
 * the tool-level logical policy still guards paths and argv, but no OS
 * enforcement is claimed. `enforcement` is reported as `partial` so a caller
 * can tell this apart from a real OS-confined run.
 * @const LOGICAL_ONLY_SANDBOX_PROVIDER
 * @category Tools
 */
export const LOGICAL_ONLY_SANDBOX_PROVIDER: SandboxProviderLike = {
  async confine(argv: ReadonlyArray<string>): Promise<SandboxConfinedArgvLike> {
    return {
      argv: [...argv],
      enforcement: "partial",
      denialSignatures: [],
      runnerFailureRules: [],
    };
  },
};

/**
 * @description Loader for the logical-only fallback provider
 * @summary An OS runner is an opt-in plugin capability. With no plugin
 * registered the policy stays logical instead of silently claiming OS
 * confinement.
 * @return {Promise<SandboxProviderLike>} the logical-only provider.
 * @function loadLogicalOnlySandboxProvider
 * @category Tools
 */
export async function loadLogicalOnlySandboxProvider(): Promise<SandboxProviderLike> {
  return LOGICAL_ONLY_SANDBOX_PROVIDER;
}

/**
 * @description Classify the result of a confined process run
 * @summary A non-zero exit is a runner failure when stderr matches a
 * runner-failure rule, otherwise a denial when stderr matches a denial
 * signature. A zero exit or a missing confinement result is never a denial.
 * @param {number | null} exitCode - the process exit code, or `null` when it
 * ended on a signal.
 * @param {string} stderr - the captured standard error.
 * @param {SandboxConfinedArgvLike} [confined] - the confinement result that
 * produced the argv, if any.
 * @return {SandboxRunVerdict} the denial/runner-failure verdict.
 * @function classifySandboxConfinedRun
 * @category Tools
 */
export function classifySandboxConfinedRun(
  exitCode: number | null,
  stderr: string,
  confined: SandboxConfinedArgvLike | undefined
): SandboxRunVerdict {
  if (!confined || exitCode === null || exitCode === 0) {
    return { denied: false };
  }
  const lines = stderr.split(/\r?\n/);
  for (const rule of confined.runnerFailureRules) {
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
        return { denied: false, runnerFailure: line };
      }
    }
  }
  const lowered = stderr.toLowerCase();
  const denied = confined.denialSignatures.some((signature) =>
    lowered.includes(signature.toLowerCase())
  );
  return { denied };
}

/**
 * @description Whether a sandbox mode requests OS confinement
 * @summary `read-only` and `workspace-write` must be OS-enforced;
 * `danger-full-access` is an explicit pass-through.
 * @param {SandboxMode} mode - the resolved mode.
 * @return {boolean} true for the confined modes.
 * @function isConfinedSandboxMode
 * @category Tools
 */
export function isConfinedSandboxMode(mode: SandboxMode): boolean {
  return mode === "read-only" || mode === "workspace-write";
}

/**
 * @description Fail closed when a confined mode is not OS-enforced
 * @summary A confined mode (`read-only`/`workspace-write`) may only run when
 * the selected provider reports `enforcement: "full"`. A logical-only or
 * best-effort provider (`enforcement: "partial"`) must never run the command
 * while the tool reports the mode as confined. `danger-full-access` is an
 * explicit pass-through and is always allowed.
 * @param {SandboxExecutionPolicy} policy - the resolved policy.
 * @param {SandboxConfinedArgvLike} confined - the provider result.
 * @throws {HarnessError} `SANDBOX_UNAVAILABLE` (503) when a confined mode is
 * not fully OS-enforced.
 * @function assertSandboxEnforced
 * @category Tools
 */
export function assertSandboxEnforced(
  policy: SandboxExecutionPolicy,
  confined: SandboxConfinedArgvLike
): void {
  if (!isConfinedSandboxMode(policy.mode)) return;
  if (confined.enforcement !== "full") {
    const failure = new HarnessError(
      `the sandbox runner reported "${confined.enforcement}" enforcement for the confined mode "${policy.mode}"; refusing to run the command unconfined`,
      "SANDBOX_UNAVAILABLE",
      503
    ) as HarnessError & { sandboxCode?: string };
    failure.sandboxCode = "SANDBOX_UNAVAILABLE";
    throw failure;
  }
}

/**
 * @description Describe the actual enforcement for model-facing output
 * @summary The content says what actually happened, never claiming OS
 * confinement that was not applied.
 * @param {SandboxMode} mode - the resolved mode.
 * @param {SandboxEnforcement} [enforcement] - the provider-reported level.
 * @return {string} `os-enforced`, `logical-only`, `passthrough`, or
 * `unverified`.
 * @function describeSandboxEnforcement
 * @category Tools
 */
export function describeSandboxEnforcement(
  mode: SandboxMode,
  enforcement?: SandboxEnforcement
): string {
  if (mode === "danger-full-access") return "passthrough";
  if (enforcement === "full") return "os-enforced";
  if (enforcement === "partial") return "logical-only";
  if (enforcement === "none") return "not-enforced";
  return "unverified";
}

/**
 * @description Options for one {@link SandboxPolicyService.confine} call
 * @summary Carries the per-call identifiers, abort signal, and whether the
 * resolved policy is appended to the session log.
 * @interface SandboxConfineOptions
 * @category Tools
 */
export interface SandboxConfineOptions {
  callId?: string;
  toolName?: string;
  signal?: AbortSignal;
  /**
   * @description Whether {@link SandboxPolicyService.confine} should append the
   * resolved policy to the session log. Defaults to `true`; tools set this to
   * `false` when the bundle's post-execute listener already records the call.
   */
  record?: boolean;
}

/**
 * @description Structural seam the filesystem and shell tools use to inspect
 * and apply the resolved sandbox policy
 * @summary Kept minimal so a tool can be unit-tested with a deterministic stub
 * and so the tool does not depend on the concrete service class.
 * @interface SandboxPolicyResolver
 * @category Tools
 */
export interface SandboxPolicyResolver {
  resolve(request?: SandboxModelContext, ...args: any[]): SandboxExecutionPolicy;
  confine?(
    argv: ReadonlyArray<string>,
    request?: SandboxModelContext,
    options?: SandboxConfineOptions,
    ...args: any[]
  ): Promise<SandboxConfinedArgvLike>;
}

/**
 * @description Marker appended to a tool result when the sandbox denied a write
 * @summary Mirrors the integrations sandbox marker so the model sees the same
 * signal whether a filesystem guard or an OS sandbox enforced the denial.
 * @param {SandboxMode} mode - the mode that denied the operation.
 * @return {string} the denial marker.
 * @function sandboxDenialMarker
 * @category Tools
 */
export function sandboxDenialMarker(mode: SandboxMode): string {
  return `[sandbox: file access denied under ${mode} mode]`;
}

/**
 * @description Resolve the sandbox resolver a tool should apply
 * @summary Uses the explicitly supplied resolver when present (deterministic
 * tests); otherwise looks up the bundled `harness-sandbox-policy` singleton and
 * returns it only when the bundle has configured it, so tools constructed
 * outside a booted bundle keep their pre-sandbox behavior.
 * @param {SandboxPolicyResolver} [explicit] - an explicitly configured resolver.
 * @return {SandboxPolicyResolver | undefined} the resolver, or `undefined`
 * when no configured sandbox is available.
 * @function resolveConfiguredSandbox
 * @category Tools
 */
export function resolveConfiguredSandbox(
  explicit?: SandboxPolicyResolver
): SandboxPolicyResolver | undefined {
  if (explicit) return explicit;
  try {
    const service = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    return service.isConfigured() ? service : undefined;
  } catch {
    return undefined;
  }
}

let eventTypesRegistered = false;

/**
 * @description Register the sandbox session event types
 * @summary Registers {@link SANDBOX_POLICY_EVENT_TYPE} and
 * {@link SANDBOX_MODE_EVENT_TYPE} on a session event-type registry, defaulting
 * to the shared `sessionEventTypes` singleton.
 * @param {object} [registry] - the registry to register on.
 * @return {function(): void} a disposer that removes both registrations.
 * @function registerSandboxPolicyEventType
 * @category Tools
 */
export function registerSandboxPolicyEventType(
  registry: typeof sessionEventTypes = sessionEventTypes
): () => void {
  eventTypesRegistered = true;
  const disposePolicy = registry.register({
    type: SANDBOX_POLICY_EVENT_TYPE,
    description:
      "The resolved sandbox policy recorded for one tool call; log-only and replayable",
  });
  const disposeMode = registry.register({
    type: SANDBOX_MODE_EVENT_TYPE,
    description:
      "The session sandbox mode was switched; the last event is the session override",
  });
  return () => {
    disposeMode();
    disposePolicy();
  };
}

/**
 * @description Narrow an unknown value to a {@link SandboxMode}
 * @summary Type guard over {@link SANDBOX_MODES}.
 * @param {unknown} value - the value to inspect.
 * @return {boolean} true when `value` is a known sandbox mode.
 * @function isSandboxMode
 * @category Tools
 */
export function isSandboxMode(value: unknown): value is SandboxMode {
  return (
    typeof value === "string" &&
    (SANDBOX_MODES as ReadonlyArray<string>).includes(value)
  );
}

function assertNonEmptyPath(path: unknown, subject: string): string {
  if (typeof path !== "string" || path.length === 0) {
    throw new HarnessError(
      `sandbox ${subject} must be a non-empty absolute path`,
      "SANDBOX_INVALID_ROOT",
      400
    );
  }
  if (!isAbsolute(path) || path.includes("\0")) {
    throw new HarnessError(
      `sandbox ${subject} must be an absolute execution-world path without NUL bytes`,
      "SANDBOX_INVALID_ROOT",
      400
    );
  }
  return path;
}

function normalizeAdditionalRoots(
  roots: ReadonlyArray<string> | undefined
): ReadonlyArray<string> | undefined {
  if (roots === undefined || roots.length === 0) return undefined;
  const normalized: string[] = [];
  for (const root of roots) {
    normalized.push(
      assertNonEmptyPath(root, "additional writable directory")
    );
  }
  return Object.freeze([...new Set(normalized)]);
}

/**
 * @description Load the packaged sandbox provider from `@decaf-ts/integrations`
 * @summary Retained for embedders and tests that explicitly want the packaged
 * `LocalSandboxProvider`; it is no longer the default. The service defaults to
 * {@link loadLogicalOnlySandboxProvider} so an unconfigured deployment never
 * claims OS confinement, and an OS runner is supplied only by a registered
 * plugin (for example `sandbox-bwrap`).
 * @return {Promise<SandboxProviderLike>} the packaged provider instance.
 * @throws {HarnessError} `SANDBOX_UNAVAILABLE` (503) when the module cannot be
 * imported or does not export `LocalSandboxProvider`.
 * @function loadPackagedSandboxProvider
 * @category Tools
 */
export async function loadPackagedSandboxProvider(): Promise<SandboxProviderLike> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the sandbox provider from ${specifier}: ${detail}`,
      "SANDBOX_UNAVAILABLE",
      503
    );
  }
  const Constructor = module.LocalSandboxProvider;
  if (typeof Constructor !== "function") {
    throw new HarnessError(
      `${specifier} does not export the sandbox provider (LocalSandboxProvider)`,
      "SANDBOX_UNAVAILABLE",
      503
    );
  }
  return new (Constructor as new () => SandboxProviderLike)();
}

/**
 * @description One reversible OS sandbox runner registration
 * @interface RegisteredSandboxProvider
 * @category Tools
 */
interface RegisteredSandboxProvider {
  id: string;
  priority: number;
  sequence: number;
  loader: SandboxProviderLoader;
  promise?: Promise<SandboxProviderLike>;
}

/**
 * @description Resolve the effective sandbox policy and confine tool calls
 * @summary Owns the configured defaults and per-session mode overrides, records
 * each resolved policy to the session log, and selects the active OS runner
 * from plugin registrations. With no runner registered it falls back to
 * {@link LOGICAL_ONLY_SANDBOX_PROVIDER}, so an unconfigured deployment never
 * claims OS confinement.
 * @class SandboxPolicyService
 * @category Tools
 */
@service("harness-sandbox-policy")
export class SandboxPolicyService extends Service {
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  private config: SandboxPolicyConfig = {
    defaultMode: "read-only",
    workspaceRoot: process.cwd(),
    additionalWritableRoots: undefined,
  };

  private readonly modeOverrides = new Map<string, SandboxMode>();
  private providerLoader: SandboxProviderLoader;
  private providerPromise: Promise<SandboxProviderLike> | undefined;
  private readonly registeredProviders = new Map<
    string,
    RegisteredSandboxProvider
  >();
  private providerSequence = 0;
  private configured = false;

  constructor(
    providerLoader: SandboxProviderLoader = loadLogicalOnlySandboxProvider
  ) {
    super();
    this.providerLoader = providerLoader;
    if (!eventTypesRegistered) registerSandboxPolicyEventType();
  }

  /**
   * @description Whether the hosting bundle has configured this policy
   * @summary Tools use this to distinguish a real deployment (where the base
   * bundle configured the singleton) from a tool constructed in isolation
   * (unit tests), where the fail-safe defaults must not silently deny writes.
   * @return {boolean} `true` after {@link configure} has run.
   * @method isConfigured
   * @memberOf SandboxPolicyService
   */
  isConfigured(): boolean {
    return this.configured;
  }

  /**
   * @description Configures the singleton sandbox policy defaults
   * @summary Validates and stores the default mode, workspace root, and
   * additional writable roots; marks the policy as configured so tools know a
   * real deployment initialized it.
   * @param {SandboxPolicyConfig} [config] - policy configuration to merge.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {void}
   * @throws {HarnessError} with `ConfigurationError` (400) for an unknown mode.
   * @method configure
   * @memberOf SandboxPolicyService
   */
  configure(
    config: SandboxPolicyConfig = {},
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.configure);
    const mode = config.defaultMode ?? this.config.defaultMode ?? "read-only";
    if (!isSandboxMode(mode)) {
      throw new HarnessError(
        `Unknown sandbox mode "${String(mode)}"; expected read-only, workspace-write or danger-full-access`,
        "ConfigurationError",
        400
      );
    }
    const workspaceRoot =
      config.workspaceRoot !== undefined
        ? assertNonEmptyPath(config.workspaceRoot, "workspace root")
        : this.config.workspaceRoot ?? process.cwd();
    const additionalWritableRoots =
      config.additionalWritableRoots !== undefined
        ? normalizeAdditionalRoots(config.additionalWritableRoots)
        : this.config.additionalWritableRoots;
    const protectedRoots =
      config.protectedRoots !== undefined
        ? normalizeAdditionalRoots(config.protectedRoots)
        : this.config.protectedRoots;
    const persistenceRoot =
      config.persistenceRoot !== undefined
        ? assertNonEmptyPath(config.persistenceRoot, "persistence root")
        : this.config.persistenceRoot;
    this.config = {
      defaultMode: mode,
      workspaceRoot,
      additionalWritableRoots,
      protectedRoots,
      persistenceRoot,
    };
    this.configured = true;
    log.info("Configured harness sandbox policy", {
      mode,
      workspaceRoot,
      additionalWritableRoots: additionalWritableRoots ?? [],
    });
  }

  /**
   * @description Whether a registered runner confines commands at OS level
   * @return {boolean} `false` while only the logical policy applies.
   * @method isEnforced
   * @memberOf SandboxPolicyService
   */
  isEnforced(): boolean {
    return this.registeredProviders.size > 0;
  }

  /**
   * @description Returns a copy of the configured sandbox policy defaults
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Readonly<SandboxPolicyConfig>} current default policy settings.
   * @method settings
   * @memberOf SandboxPolicyService
   */
  settings(...args: MaybeContextualArg<any>): Readonly<SandboxPolicyConfig> {
    const { log } = this.logCtx(withHarnessContext(args), this.settings);
    log.debug("Reading harness sandbox policy settings");
    return { ...this.config };
  }

  /**
   * @description Returns the session-specific sandbox mode override, if any
   * @param {string | undefined} sessionId - session id to inspect.
   * @return {SandboxMode | undefined} the override mode, when set.
   * @method getMode
   * @memberOf SandboxPolicyService
   */
  getMode(sessionId: string | undefined): SandboxMode | undefined {
    if (sessionId === undefined) return undefined;
    return this.modeOverrides.get(sessionId);
  }

  /**
   * @description Sets a per-session sandbox mode override
   * @param {string} sessionId - session id receiving the override.
   * @param {SandboxMode} mode - sandbox mode to apply for the session.
   * @return {SandboxMode | undefined} the previous override, if any.
   * @throws {HarnessError} with `SANDBOX_INVALID` (400) for invalid input.
   * @method setMode
   * @memberOf SandboxPolicyService
   */
  setMode(sessionId: string, mode: SandboxMode): SandboxMode | undefined {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError(
        "sandbox mode override requires a session id",
        "SANDBOX_INVALID",
        400
      );
    }
    if (!isSandboxMode(mode)) {
      throw new HarnessError(
        `Unknown sandbox mode "${String(mode)}"`,
        "SANDBOX_INVALID",
        400
      );
    }
    const previous = this.modeOverrides.get(sessionId);
    this.modeOverrides.set(sessionId, mode);
    return previous;
  }

  /**
   * @description Clears a per-session sandbox mode override
   * @param {string} sessionId - session id whose override is removed.
   * @return {SandboxMode | undefined} the removed override, if any.
   * @method clearMode
   * @memberOf SandboxPolicyService
   */
  clearMode(sessionId: string): SandboxMode | undefined {
    const previous = this.modeOverrides.get(sessionId);
    this.modeOverrides.delete(sessionId);
    return previous;
  }

  /**
   * @description Resolves the effective sandbox execution policy for a request
   * @summary Applies explicit request fields first, then per-session override,
   * then configured defaults, validating the resulting mode and roots.
   * @param {SandboxModelContext} [request] - tool/session request context.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {SandboxExecutionPolicy} the resolved enforcement policy.
   * @throws {HarnessError} with `SANDBOX_INVALID` (400) for invalid mode or roots.
   * @method resolve
   * @memberOf SandboxPolicyService
   */
  resolve(
    request: SandboxModelContext = {},
    ...args: MaybeContextualArg<any>
  ): SandboxExecutionPolicy {
    const { log } = this.logCtx(withHarnessContext(args), this.resolve);
    const override =
      request.sessionId !== undefined
        ? this.modeOverrides.get(request.sessionId)
        : undefined;
    const mode =
      request.mode ?? override ?? this.config.defaultMode ?? "read-only";
    if (!isSandboxMode(mode)) {
      throw new HarnessError(
        `Unknown sandbox mode "${String(mode)}"`,
        "SANDBOX_INVALID",
        400
      );
    }
    const workspaceRoot = assertNonEmptyPath(
      request.workingDirectory ??
        request.workspaceRoot ??
        this.config.workspaceRoot ??
        process.cwd(),
      "workspace root"
    );
    const additionalWritableRoots =
      request.additionalWritableRoots !== undefined
        ? normalizeAdditionalRoots(request.additionalWritableRoots)
        : this.config.additionalWritableRoots;
    const { persistenceRoot } = this.config;
    const protectedRoots = [
      ...(persistenceRoot === undefined ? [] : [persistenceRoot]),
      ...(this.config.protectedRoots ?? []),
    ];
    const sessionFolder = this.sessionFolder(request);
    const writableRoots =
      sessionFolder === undefined
        ? additionalWritableRoots
        : [...(additionalWritableRoots ?? []), sessionFolder];
    const policy: SandboxExecutionPolicy = {
      mode,
      workspaceRoot,
      ...(writableRoots === undefined
        ? {}
        : { additionalWritableRoots: writableRoots }),
      ...(protectedRoots.length ? { protectedRoots } : {}),
      ...(persistenceRoot === undefined ? {} : { persistenceRoot }),
      ...(request.sessionId === undefined
        ? {}
        : { sessionId: request.sessionId }),
      ...(request.profile === undefined ? {} : { profile: request.profile }),
      ...(request.network === undefined ? {} : { network: request.network }),
    };
    log.debug("Resolved sandbox policy", {
      mode: policy.mode,
      workspaceRoot: policy.workspaceRoot,
      sessionId: policy.sessionId,
    });
    return policy;
  }

  /**
   * The folder of the session of a request, when a protected folder other than the
   * persistence root holds it: `<workspace>/.harness` may be the harness home. A
   * link on the way gives nothing, so it cannot open another protected folder.
   */
  private sessionFolder(request: SandboxModelContext): string | undefined {
    const { persistenceRoot, protectedRoots } = this.config;
    // The name `ToolRegistry` gives the folder.
    const name = request.sessionId?.replace(/[^a-zA-Z0-9._-]/g, "_");
    if (!protectedRoots?.length || !name || /^\.+$/.test(name)) return undefined;
    const real = (path: string): string => {
      try {
        return realpathSync(path);
      } catch {
        return path;
      }
    };
    let folder = real(
      request.workspaceRoot ?? this.config.workspaceRoot ?? process.cwd()
    );
    for (const part of [".harness", "sessions", name]) {
      folder = join(folder, part);
      if (lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) {
        return undefined;
      }
    }
    const held = protectedRoots.some((root) => isPathInside(real(root), folder));
    const data =
      persistenceRoot !== undefined && isPathInside(real(persistenceRoot), folder);
    return held && !data ? folder : undefined;
  }

  /**
   * @description Appends a sandbox policy record to the session log
   * @param {string} sessionId - session id owning the record.
   * @param {SandboxExecutionPolicy} policy - policy actually enforced.
   * @param {Object} [meta] - optional call metadata (`{ callId, toolName }`).
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<SandboxPolicyRecord>} the persisted record.
   * @throws {HarnessError} with `SANDBOX_INVALID` (400) without a session id.
   * @method record
   * @memberOf SandboxPolicyService
   */
  async record(
    sessionId: string,
    policy: SandboxExecutionPolicy,
    meta: { callId?: string; toolName?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SandboxPolicyRecord> {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError(
        "sandbox policy recording requires a session id",
        "SANDBOX_INVALID",
        400
      );
    }
    const record: SandboxPolicyRecord = {
      ...policy,
      sessionId,
      ...(meta.callId === undefined ? {} : { callId: meta.callId }),
      ...(meta.toolName === undefined ? {} : { toolName: meta.toolName }),
      recordedAt: Date.now(),
    };
    await this.sessions.append(
      sessionId,
      SANDBOX_POLICY_EVENT_TYPE,
      record,
      ...args
    );
    return record;
  }

  /**
   * @description Resolves the policy and records it when the request names a session
   * @param {SandboxModelContext} [request] - tool/session request context.
   * @param {Object} [meta] - optional call metadata (`{ callId, toolName }`).
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<SandboxExecutionPolicy>} the resolved policy.
   * @method resolveAndRecord
   * @memberOf SandboxPolicyService
   */
  async resolveAndRecord(
    request: SandboxModelContext = {},
    meta: { callId?: string; toolName?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SandboxExecutionPolicy> {
    const policy = this.resolve(request, ...args);
    if (request.sessionId !== undefined) {
      await this.record(request.sessionId, policy, meta, ...args);
    }
    return policy;
  }

  /**
   * @description Builds a `tools/post-execute` listener that records the policy
   * used for each completed tool call
   * @return {function(object): Promise<void>} post-execute listener.
   * @method createPolicyRecordingListener
   * @memberOf SandboxPolicyService
   */
  createPolicyRecordingListener(): (
    payload: ToolPostExecutionContext
  ) => Promise<void> {
    return async (payload: ToolPostExecutionContext): Promise<void> => {
      if (!payload?.sessionId) return;
      try {
        const policy = this.resolve({
          sessionId: payload.sessionId,
          // What ran, not what the session asks for.
          ...(payload.sandboxGrant ? { mode: payload.sandboxGrant } : {}),
        });
        await this.record(payload.sessionId, policy, {
          callId: payload.call?.id,
          toolName: payload.tool?.name,
        });
      } catch (error: unknown) {
        const { log } = this.logCtx(withHarnessContext([]), this.record);
        log.warn("Failed to record the per-call sandbox policy", error);
      }
    };
  }

  /**
   * @description Replaces the fallback OS sandbox provider loader
   * @param {SandboxProviderLoader} loader - loader used when no plugin provider is registered.
   * @return {void}
   * @method setProviderLoader
   * @memberOf SandboxPolicyService
   */
  setProviderLoader(loader: SandboxProviderLoader): void {
    this.providerLoader = loader;
    this.providerPromise = undefined;
  }

  /**
   * @description Register an OS sandbox runner provider reversibly
   * @summary This is the plugin seam: a runner plugin (for example
   * `sandbox-bwrap`) registers its provider here from inside `ctx.effect`, so
   * disabling the plugin removes the runner and the policy falls back to
   * logical-only. The highest-priority registration wins; registering the
   * same id again replaces the previous registration. The returned disposer is
   * idempotent and removes only its own registration.
   * @param {SandboxProviderLike | SandboxProviderLoader} provider - a provider
   * instance or a lazily-invoked loader.
   * @param {SandboxProviderRegistrationOptions} [options] - stable id and
   * priority.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {function(): void} a disposer that unregisters the provider.
   * @method registerProvider
   * @memberOf SandboxPolicyService
   */
  registerProvider(
    provider: SandboxProviderLike | SandboxProviderLoader,
    options: SandboxProviderRegistrationOptions = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(
      withHarnessContext(args),
      this.registerProvider
    );
    const loader: SandboxProviderLoader =
      typeof provider === "function"
        ? (provider as SandboxProviderLoader)
        : async () => provider;
    const id = options.id ?? `sandbox-provider-${++this.providerSequence}`;
    const existing = this.registeredProviders.get(id);
    if (existing) {
      this.registeredProviders.delete(id);
      void this.disposeRegistration(existing);
    }
    const registration: RegisteredSandboxProvider = {
      id,
      priority: options.priority ?? 0,
      sequence: ++this.providerSequence,
      loader,
    };
    this.registeredProviders.set(id, registration);
    log.info("Registered sandbox runner provider", {
      id,
      priority: registration.priority,
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.registeredProviders.get(id) === registration) {
        this.registeredProviders.delete(id);
      }
      void this.disposeRegistration(registration);
    };
  }

  private async disposeRegistration(
    registration: RegisteredSandboxProvider
  ): Promise<void> {
    const pending = registration.promise;
    registration.promise = undefined;
    if (!pending) return;
    try {
      const provider = await pending;
      provider.dispose?.();
    } catch {
      // A provider that never loaded has nothing to dispose.
    }
  }

  private async provider(): Promise<SandboxProviderLike> {
    if (this.registeredProviders.size > 0) {
      const [selected] = [...this.registeredProviders.values()].sort(
        (left, right) =>
          right.priority - left.priority || left.sequence - right.sequence
      );
      if (!selected.promise) {
        selected.promise = selected.loader();
      }
      return selected.promise;
    }
    if (!this.providerPromise) {
      this.providerPromise = this.providerLoader();
    }
    return this.providerPromise;
  }

  /**
   * @description Confines a command-line invocation under the resolved policy
   * @summary Resolves the policy, delegates confinement to the active sandbox
   * provider, asserts the policy was enforced, and records the policy when a
   * session id is present unless `options.record` is false.
   * @param {ReadonlyArray<string>} argv - argv to confine.
   * @param {SandboxModelContext} [request] - tool/session request context.
   * @param {SandboxConfineOptions} [options] - confinement callback/signal options.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<SandboxConfinedArgvLike>} the confined argv and metadata.
   * @method confine
   * @memberOf SandboxPolicyService
   */
  async confine(
    argv: ReadonlyArray<string>,
    request: SandboxModelContext = {},
    options: SandboxConfineOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SandboxConfinedArgvLike> {
    const policy = this.resolve(request, ...args);
    const provider = await this.provider();
    // A runner mounts what exists; the folder of a session is made on first use.
    const sessionFolder = this.sessionFolder(request);
    const confined = await provider.confine(
      argv,
      sessionFolder === undefined || existsSync(sessionFolder)
        ? policy
        : {
            ...policy,
            additionalWritableRoots: policy.additionalWritableRoots?.filter(
              (root) => root !== sessionFolder
            ),
          },
      options.signal
    );
    assertSandboxEnforced(policy, confined);
    if (policy.sessionId !== undefined && options.record !== false) {
      await this.record(
        policy.sessionId,
        policy,
        { callId: options.callId, toolName: options.toolName },
        ...args
      );
    }
    return confined;
  }

  /**
   * @description Disposes the fallback provider and all registered provider instances
   * @return {Promise<void>} resolves after every provider has been disposed.
   * @method dispose
   * @memberOf SandboxPolicyService
   */
  async dispose(): Promise<void> {
    const pending = this.providerPromise;
    this.providerPromise = undefined;
    const registrations = [...this.registeredProviders.values()];
    this.registeredProviders.clear();
    await Promise.all(
      registrations.map((registration) =>
        this.disposeRegistration(registration)
      )
    );
    if (!pending) return;
    try {
      const provider = await pending;
      provider.dispose?.();
    } catch {
      // A provider that never loaded has nothing to dispose.
    }
  }
}

export default SandboxPolicyService;
