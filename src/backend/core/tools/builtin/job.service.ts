import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../../shared/errors";
import { sessionSecrets } from "../../interaction/SessionSecretService";
import type { SecretScrubber } from "../../interaction/secretScrubber";
import { isolatedEnvironment, refreshCommandEnvironmentFilter } from "../childEnvironment";

export type JobStatusLike =
  | "running"
  | "stopping"
  | "completed"
  | "killed"
  | "failed";

export interface JobChunkLike {
  at: number;
  text: string;
  channel?: string;
  gapBefore?: true;
}

export interface JobOutputCoordinatesLike {
  total: number;
  earliest: number;
}

export interface JobViewLike {
  id: string;
  kind: string;
  label: string;
  owner?: string;
  outputLimitBytes?: number;
  status: JobStatusLike;
  progress?: string;
  detail?: string;
  exitCode?: number;
  startedAt: number;
  finishedAt?: number;
  output: JobOutputCoordinatesLike;
}

export interface JobReadLike {
  chunks: JobChunkLike[];
  lossy: boolean;
  result?: string;
  job: JobViewLike;
}

export interface JobOutputReadLike {
  chunks: JobChunkLike[];
  next: number;
  lossy: boolean;
}

export interface JobOutcomeLike {
  status: "completed" | "killed" | "failed";
  detail?: string;
  exitCode?: number;
  result?: string;
}

export interface JobHandleLike {
  readonly id: string;
  append(text: string, options?: { channel?: string; gapBefore?: true }): void;
  updateProgress(line: string): void;
}

export interface JobHooksLike {
  cancel(reason?: string): void;
  done: Promise<JobOutcomeLike>;
}

export interface JobSpecLike {
  kind: string;
  label: string;
  owner?: string;
  outputLimitBytes?: number;
  run(job: JobHandleLike): JobHooksLike;
}

export type JobEventLike =
  | {
      readonly type: "registered" | "progress" | "stopping" | "removed";
      readonly job: JobViewLike;
    }
  | {
      readonly type: "settled";
      readonly job: JobViewLike;
      readonly cause?: string;
      readonly awaited?: boolean;
    }
  | {
      readonly type: "output";
      readonly id: string;
      readonly owner?: string;
      readonly total: number;
      readonly chunk?: JobChunkLike;
    };

export type JobEventFilterLike =
  | { readonly owner: string }
  | { readonly owners: "all" };

export type JobEventListenerLike = (event: JobEventLike) => void;

export interface JobEventsLike {
  subscribe(
    filter: JobEventFilterLike,
    listener: JobEventListenerLike
  ): () => void;
}

export interface JobRegistryLike {
  create(spec: JobSpecLike): JobViewLike;
  list(caller?: string): JobViewLike[];
  get(id: string, caller?: string): JobViewLike;
  output(id: string, caller?: string): JobReadLike;
  readAt(id: string, from: number, caller?: string): JobOutputReadLike;
  kill(
    id: string,
    caller?: string,
    reason?: string
  ): "requested" | "already-finished";
  wait(
    id: string,
    timeoutMs: number,
    caller?: string,
    signal?: AbortSignal
  ): Promise<JobViewLike>;
  remove(id: string, caller?: string): void;
  events: JobEventsLike;
  dispose?(): Promise<void>;
}

export interface CommandJobInputLike {
  argv: readonly string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  label?: string;
  kind?: string;
  owner?: string;
  graceMs?: number;
}

export interface JobModuleLike {
  JobRegistry: new (options?: Record<string, unknown>) => JobRegistryLike;
  createCommandSpec(input: CommandJobInputLike): JobSpecLike;
}

export type JobModuleLoader = () => Promise<JobModuleLike>;

interface ResolvedJobModule {
  registry: JobRegistryLike;
  createCommandSpec: (input: CommandJobInputLike) => JobSpecLike;
}

export async function loadPackagedJobModule(): Promise<JobModuleLike> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged job registry from ${specifier}: ${detail}`,
      "JobRegistryUnavailableError",
      500
    );
  }
  const Registry = module.JobRegistry;
  const factory = module.createCommandSpec;
  if (typeof Registry !== "function" || typeof factory !== "function") {
    throw new HarnessError(
      `${specifier} does not export the job registry (JobRegistry, createCommandSpec)`,
      "JobRegistryUnavailableError",
      500
    );
  }
  return {
    JobRegistry: Registry as JobModuleLike["JobRegistry"],
    createCommandSpec: factory as JobModuleLike["createCommandSpec"],
  };
}

/**
 * The same job with the secrets of its owner hidden in its output, before the registry keeps it or
 * publishes it.
 */
function scrubbedSpec(
  spec: JobSpecLike,
  stdout: SecretScrubber,
  stderr: SecretScrubber
): JobSpecLike {
  return {
    ...spec,
    run(job) {
      const append = (text: string, options?: { channel?: string; gapBefore?: true }): void => {
        if (text.length > 0) job.append(text, options);
      };
      const hooks = spec.run({
        id: job.id,
        append: (text, options) =>
          append((options?.channel === "stderr" ? stderr : stdout).push(text), options),
        updateProgress: (line) => job.updateProgress(line),
      });
      return {
        cancel: (reason) => hooks.cancel(reason),
        done: hooks.done.then((outcome) => {
          append(stdout.flush(), { channel: "stdout" });
          append(stderr.flush(), { channel: "stderr" });
          return outcome;
        }),
      };
    },
  };
}

@service("harness-jobs")
export class HarnessJobService extends Service {
  private readonly loader: JobModuleLoader;
  private modulePromise: Promise<ResolvedJobModule> | undefined;

  constructor(loader: JobModuleLoader = loadPackagedJobModule) {
    super();
    this.loader = loader;
  }

  private async assertDeviceMayWrite(owner?: string): Promise<void> {
    if (!owner) return;
    let sessions: any;
    try {
      sessions = Service.get("harness-sessions");
    } catch {
      return;
    }
    if (typeof sessions?.assertDeviceMayWrite === "function") {
      await sessions.assertDeviceMayWrite(owner);
    }
  }

  private async resolved(): Promise<ResolvedJobModule> {
    if (!this.modulePromise) {
      this.modulePromise = (async () => {
        const module = await this.loader();
        return {
          registry: new module.JobRegistry(),
          createCommandSpec: (input) => module.createCommandSpec(input),
        };
      })();
    }
    return this.modulePromise;
  }

  /**
   * @description Start one background command job with an isolated environment
   * @summary The packaged runner spreads what it receives over `process.env`,
   * so the environment is built by {@link isolatedEnvironment}: every server
   * name the caller did not give is set to `undefined`, and a caller that
   * gives no environment gets the filtered server environment instead of the
   * whole server environment. The map is built after every `await` of this
   * method, right before the start, so a server variable set meanwhile is still
   * withheld.
   * @param {CommandJobInputLike} input - argv, cwd, label and optional environment.
   * @param {string} [caller] - owner session id when the input names none.
   * @returns {Promise<JobViewLike>} the registered job.
   */
  async createCommandJob(
    input: CommandJobInputLike,
    caller?: string
  ): Promise<JobViewLike> {
    const owner = input.owner ?? caller;
    await this.assertDeviceMayWrite(owner);
    const { registry, createCommandSpec } = await this.resolved();
    if (owner === undefined) {
      await refreshCommandEnvironmentFilter();
      const spec = createCommandSpec({
        ...input,
        owner,
        env: isolatedEnvironment(input.env),
      });
      return registry.create(spec);
    }
    const secrets = sessionSecrets();
    const stdout = await secrets.scrubber(owner);
    const stderr = await secrets.scrubber(owner);
    await refreshCommandEnvironmentFilter();
    const spec = createCommandSpec({
      ...input,
      owner,
      env: isolatedEnvironment(input.env),
    });
    return registry.create(scrubbedSpec(spec, stdout, stderr));
  }

  async list(caller?: string): Promise<JobViewLike[]> {
    return (await this.resolved()).registry.list(caller);
  }

  async get(id: string, caller?: string): Promise<JobViewLike> {
    return (await this.resolved()).registry.get(id, caller);
  }

  async output(id: string, caller?: string): Promise<JobReadLike> {
    return (await this.resolved()).registry.output(id, caller);
  }

  async readAt(
    id: string,
    from: number,
    caller?: string
  ): Promise<JobOutputReadLike> {
    return (await this.resolved()).registry.readAt(id, from, caller);
  }

  async kill(
    id: string,
    caller?: string,
    reason?: string
  ): Promise<"requested" | "already-finished"> {
    await this.assertDeviceMayWrite(caller);
    return (await this.resolved()).registry.kill(id, caller, reason);
  }

  async wait(
    id: string,
    timeoutMs: number,
    caller?: string,
    signal?: AbortSignal
  ): Promise<JobViewLike> {
    return (await this.resolved()).registry.wait(
      id,
      timeoutMs,
      caller,
      signal
    );
  }

  async remove(id: string, caller?: string): Promise<void> {
    await this.assertDeviceMayWrite(caller);
    return (await this.resolved()).registry.remove(id, caller);
  }

  async subscribe(
    filter: JobEventFilterLike,
    listener: JobEventListenerLike
  ): Promise<() => void> {
    return (await this.resolved()).registry.events.subscribe(filter, listener);
  }

  async dispose(): Promise<void> {
    if (!this.modulePromise) return;
    const pending = this.modulePromise;
    // A later boot in the same process gets a fresh registry.
    this.modulePromise = undefined;
    const { registry } = await pending;
    await registry.dispose?.();
  }
}
