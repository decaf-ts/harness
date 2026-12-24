import "reflect-metadata";
import { spawn, type SpawnOptions } from "node:child_process";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../../shared/errors";
import { sessionSecrets } from "../../interaction/SessionSecretService";
import { scrubStream } from "../../interaction/secretScrubber";

/** Status of a persistent PTY session. */
export type PtySessionStatusLike =
  | { kind: "running" }
  | {
      kind: "exited";
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    };

/** Owner-visible snapshot of one persistent PTY session. */
export interface PtySessionViewLike {
  sessionId: string;
  name?: string;
  type: string;
  pid?: number;
  status: PtySessionStatusLike;
  motd?: string;
}

/** One newest-relative scrollback page. */
export interface PtyReadViewLike {
  text: string;
  totalLines: number;
  lineBegin: number;
  lineEnd: number;
  truncated: boolean;
}

/** Rendered reconnect screen. */
export interface PtyScreenViewLike {
  lines: readonly string[];
  screen: string;
  totalLines: number;
  sequence: number;
  status: PtySessionStatusLike;
}

/** Spawn request accepted by a PTY runtime. */
export interface PtySpawnRequestLike {
  type?: string;
  name?: string;
  argv?: readonly string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  rows?: number;
  cols?: number;
  scrollbackLines?: number;
  scrollbackMaxBytes?: number;
  maxReadBytes?: number;
  pollIntervalMs?: number;
  idleSilenceMs?: number;
  timeoutMs?: number;
  graceMs?: number;
  signal?: AbortSignal;
}

/** Result of delivering a signal to a PTY foreground process group. */
export interface PtySignalViewLike {
  delivered: true;
  targetPgid?: number;
}

/**
 * Structural surface the harness needs from the packaged PTY registry.
 * Keeping it structural lets the harness consume a locally injected runtime in
 * tests without a hard dependency on the stale published integrations copy.
 */
export interface PtyRuntimeLike {
  spawn(
    owner: string,
    request: PtySpawnRequestLike
  ): Promise<PtySessionViewLike>;
  write(owner: string, id: string, text: string): Promise<void> | void;
  read(
    owner: string,
    id: string,
    request?: { offset?: number; count?: number; maxBytes?: number }
  ): PtyReadViewLike;
  screen(owner: string, id: string): PtyScreenViewLike;
  signal(
    owner: string,
    id: string,
    signal: string
  ): Promise<PtySignalViewLike> | PtySignalViewLike;
  kill(owner: string, id: string, reason?: string): Promise<boolean> | boolean;
  resize(owner: string, id: string, cols: number, rows: number): void;
  list(owner: string): PtySessionViewLike[];
  hasOwnerActivity?(owner: string): boolean;
  dispose?(): Promise<void>;
}

/** Factory shape exported by the packaged integrations module. */
export interface PtyModuleLike {
  PtySessionService: new (backend?: unknown) => PtyRuntimeLike;
  createShellPtyBackend?: PtyBackendFactory;
}

type PtyBackendFactory = (
  type?: string,
  spawnFn?: typeof spawn
) => { type: string; spawn(spec: { owner: string }): Promise<unknown> };

/** The packaged backend with the secrets of the owner hidden in the output of each program. */
function scrubbedBackend(factory: PtyBackendFactory): ReturnType<PtyBackendFactory> {
  return {
    type: factory().type,
    async spawn(spec) {
      const secrets = sessionSecrets();
      const stdout = await secrets.scrubber(spec.owner);
      const stderr = await secrets.scrubber(spec.owner);
      const start = (program: string, args: string[], options: SpawnOptions) => {
        const child = spawn(program, args, options);
        scrubStream(child.stdout, stdout);
        scrubStream(child.stderr, stderr);
        return child;
      };
      return factory(undefined, start as typeof spawn).spawn(spec);
    },
  };
}

export type PtyModuleLoader = () => Promise<PtyRuntimeLike>;

/**
 * Load the packaged PTY registry from `@decaf-ts/integrations`.
 *
 * The module is imported lazily through a variable specifier so the harness can
 * build and unit-test before the integrations release that exports `pty` is
 * installed; callers that inject a runtime bypass this path entirely.
 */
export async function loadPackagedPtyRuntime(): Promise<PtyRuntimeLike> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged PTY registry from ${specifier}: ${detail}`,
      "PtyRegistryUnavailableError",
      500
    );
  }
  const Constructor = module.PtySessionService;
  if (typeof Constructor !== "function") {
    throw new HarnessError(
      `${specifier} does not export the PTY registry (PtySessionService)`,
      "PtyRegistryUnavailableError",
      500
    );
  }
  const factory = module.createShellPtyBackend;
  const backend =
    typeof factory === "function"
      ? scrubbedBackend(factory as PtyBackendFactory)
      : undefined;
  return new (Constructor as PtyModuleLike["PtySessionService"])(backend);
}

/**
 * Harness-facing owner-scoped PTY service.
 *
 * A thin structural adapter over the packaged persistent PTY registry so tools
 * share exactly one session table per process. The runtime is loaded lazily on
 * first use and can be replaced by an injected loader in tests.
 */
@service("harness-pty")
export class HarnessPtyService extends Service {
  private loader: PtyModuleLoader;
  private runtimePromise: Promise<PtyRuntimeLike> | undefined;

  constructor(loader: PtyModuleLoader = loadPackagedPtyRuntime) {
    super();
    this.loader = loader;
  }

  private runtime(): Promise<PtyRuntimeLike> {
    if (!this.runtimePromise) {
      this.runtimePromise = this.loader();
    }
    return this.runtimePromise;
  }

  async spawn(
    owner: string,
    request: PtySpawnRequestLike = {}
  ): Promise<PtySessionViewLike> {
    return (await this.runtime()).spawn(owner, request);
  }

  async write(owner: string, id: string, text: string): Promise<void> {
    await (await this.runtime()).write(owner, id, text);
  }

  async read(
    owner: string,
    id: string,
    request: { offset?: number; count?: number; maxBytes?: number } = {}
  ): Promise<PtyReadViewLike> {
    return (await this.runtime()).read(owner, id, request);
  }

  async screen(owner: string, id: string): Promise<PtyScreenViewLike> {
    return (await this.runtime()).screen(owner, id);
  }

  async signal(
    owner: string,
    id: string,
    signal: string
  ): Promise<PtySignalViewLike> {
    return (await this.runtime()).signal(owner, id, signal);
  }

  async kill(
    owner: string,
    id: string,
    reason?: string
  ): Promise<boolean> {
    return (await this.runtime()).kill(owner, id, reason);
  }

  async resize(
    owner: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<void> {
    (await this.runtime()).resize(owner, id, cols, rows);
  }

  async list(owner: string): Promise<PtySessionViewLike[]> {
    return (await this.runtime()).list(owner);
  }

  async hasOwnerActivity(owner: string): Promise<boolean> {
    const runtime = await this.runtime();
    return runtime.hasOwnerActivity ? runtime.hasOwnerActivity(owner) : false;
  }

  async dispose(): Promise<void> {
    if (!this.runtimePromise) return;
    const runtime = await this.runtimePromise.catch(() => undefined);
    await runtime?.dispose?.();
    this.runtimePromise = undefined;
  }
}
