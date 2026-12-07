import "reflect-metadata";
import { isAbsolute } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../errors";
import { SessionLogService } from "../session/SessionLogService";
import { sessionEventTypes } from "../session/models";
import type { ToolPostExecutionContext } from "./pipeline";

export type SandboxMode =
  | "read-only"
  | "workspace-write"
  | "danger-full-access";

export const SANDBOX_MODES: readonly SandboxMode[] = [
  "read-only",
  "workspace-write",
  "danger-full-access",
];

export const SANDBOX_POLICY_EVENT_TYPE = "sandbox/policy";
export const SANDBOX_MODE_EVENT_TYPE = "sandbox/mode";

export interface SandboxPolicyConfig {
  defaultMode?: SandboxMode;
  workspaceRoot?: string;
  additionalWritableRoots?: readonly string[];
}

export interface SandboxModelContext {
  sessionId?: string;
  workspaceRoot?: string;
  workingDirectory?: string;
  mode?: SandboxMode;
  additionalWritableRoots?: readonly string[];
}

export interface SandboxExecutionPolicy {
  mode: SandboxMode;
  workspaceRoot: string;
  additionalWritableRoots?: readonly string[];
  sessionId?: string;
}

export interface SandboxPolicyRecord extends SandboxExecutionPolicy {
  sessionId: string;
  callId?: string;
  toolName?: string;
  recordedAt: number;
}

export interface SandboxRunnerFailureRuleLike {
  allowedExitCodes?: readonly number[];
  fatalSignatures: readonly string[];
  informationalLines?: readonly string[];
}

export interface SandboxConfinedArgvLike {
  argv: string[];
  enforcement: "full" | "partial";
  denialSignatures: readonly string[];
  runnerFailureRules: readonly SandboxRunnerFailureRuleLike[];
}

export interface SandboxProviderLike {
  confine(
    argv: readonly string[],
    policy: SandboxExecutionPolicy,
    signal?: AbortSignal
  ): Promise<SandboxConfinedArgvLike>;
  dispose?(): void;
}

export type SandboxProviderLoader = () => Promise<SandboxProviderLike>;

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
    argv: readonly string[],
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

export function isSandboxMode(value: unknown): value is SandboxMode {
  return (
    typeof value === "string" &&
    (SANDBOX_MODES as readonly string[]).includes(value)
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
  roots: readonly string[] | undefined
): readonly string[] | undefined {
  if (roots === undefined || roots.length === 0) return undefined;
  const normalized: string[] = [];
  for (const root of roots) {
    normalized.push(
      assertNonEmptyPath(root, "additional writable directory")
    );
  }
  return Object.freeze([...new Set(normalized)]);
}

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
  private configured = false;

  constructor(providerLoader: SandboxProviderLoader = loadPackagedSandboxProvider) {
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
    this.config = {
      defaultMode: mode,
      workspaceRoot,
      additionalWritableRoots,
    };
    this.configured = true;
    log.info("Configured harness sandbox policy", {
      mode,
      workspaceRoot,
      additionalWritableRoots: additionalWritableRoots ?? [],
    });
  }

  settings(...args: MaybeContextualArg<any>): Readonly<SandboxPolicyConfig> {
    const { log } = this.logCtx(withHarnessContext(args), this.settings);
    log.debug("Reading harness sandbox policy settings");
    return { ...this.config };
  }

  getMode(sessionId: string | undefined): SandboxMode | undefined {
    if (sessionId === undefined) return undefined;
    return this.modeOverrides.get(sessionId);
  }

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

  clearMode(sessionId: string): SandboxMode | undefined {
    const previous = this.modeOverrides.get(sessionId);
    this.modeOverrides.delete(sessionId);
    return previous;
  }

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
    const policy: SandboxExecutionPolicy = {
      mode,
      workspaceRoot,
      ...(additionalWritableRoots === undefined
        ? {}
        : { additionalWritableRoots }),
      ...(request.sessionId === undefined
        ? {}
        : { sessionId: request.sessionId }),
    };
    log.debug("Resolved sandbox policy", {
      mode: policy.mode,
      workspaceRoot: policy.workspaceRoot,
      sessionId: policy.sessionId,
    });
    return policy;
  }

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

  createPolicyRecordingListener(): (
    payload: ToolPostExecutionContext
  ) => Promise<void> {
    return async (payload: ToolPostExecutionContext): Promise<void> => {
      if (!payload?.sessionId) return;
      try {
        const policy = this.resolve({ sessionId: payload.sessionId });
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

  setProviderLoader(loader: SandboxProviderLoader): void {
    this.providerLoader = loader;
    this.providerPromise = undefined;
  }

  private async provider(): Promise<SandboxProviderLike> {
    if (!this.providerPromise) {
      this.providerPromise = this.providerLoader();
    }
    return this.providerPromise;
  }

  async confine(
    argv: readonly string[],
    request: SandboxModelContext = {},
    options: SandboxConfineOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<SandboxConfinedArgvLike> {
    const policy = this.resolve(request, ...args);
    const provider = await this.provider();
    const confined = await provider.confine(argv, policy, options.signal);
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

  async dispose(): Promise<void> {
    const pending = this.providerPromise;
    this.providerPromise = undefined;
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
