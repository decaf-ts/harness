import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "@decaf-ts/harness/shared";
import { createSnapshotStore } from "../store";
import type { SnapshotStore, ObservableSnapshot } from "../store";
import type {
  ResourceOpenContext,
  ResourceProvider,
  ResourceProtocol,
  ResourceResult,
  ResourceSnapshot,
  Resources,
} from "./contract";

const log = Logging.for("HarnessResourceRegistry");

interface RuntimeProvider {
  readonly protocol: string;
  open(
    address: string,
    ctx: ResourceOpenContext,
  ): AsyncIterable<ResourceResult<unknown>>;
}

interface ResourceRecord {
  readonly address: string;
  readonly protocol: string | undefined;
  readonly store: SnapshotStore<ResourceSnapshot<unknown>>;
  readonly source: ObservableSnapshot<ResourceSnapshot<unknown>>;
  holders: number;
  controller: AbortController | undefined;
}

export const RESOURCE_SCHEME = "dsh-resource";

export function protocolOf(address: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== `${RESOURCE_SCHEME}:`) return undefined;
  return parsed.hostname === "" ? undefined : parsed.hostname.toLowerCase();
}

function idle(status: "none" | "loading"): ResourceSnapshot<unknown> {
  return { status, value: undefined, failure: undefined };
}

export class ResourceRegistry implements Resources {
  private readonly providers = new Map<string, RuntimeProvider>();
  private readonly records = new Map<string, ResourceRecord>();

  register<P extends ResourceProtocol>(provider: ResourceProvider<P>): () => void {
    const runtime: RuntimeProvider = provider;
    const { protocol } = runtime;
    if (this.providers.has(protocol)) {
      throw new HarnessError(
        `resources: protocol "${protocol}" already has a provider`,
        "ResourceProviderConflictError",
        409,
      );
    }
    this.providers.set(protocol, runtime);
    for (const record of this.recordsOf(protocol)) this.attach(record);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.providers.get(protocol) !== runtime) return;
      this.providers.delete(protocol);
      for (const record of this.recordsOf(protocol)) this.detach(record);
    };
  }

  pin(address: string, signal: AbortSignal): void {
    if (signal.aborted) return;
    const record = this.record(address);
    this.hold(record);
    signal.addEventListener("abort", () => this.release(record), { once: true });
  }

  source(address: string): ObservableSnapshot<ResourceSnapshot<unknown>> {
    return this.record(address).source;
  }

  private record(address: string): ResourceRecord {
    let record = this.records.get(address);
    if (record === undefined) {
      record = this.create(address);
      this.records.set(address, record);
    }
    return record;
  }

  private create(address: string): ResourceRecord {
    const protocol = protocolOf(address);
    const store = createSnapshotStore<ResourceSnapshot<unknown>>(
      idle(this.providerOf(protocol) === undefined ? "none" : "loading"),
    );
    const record: ResourceRecord = {
      address,
      protocol,
      store,
      holders: 0,
      controller: undefined,
      source: {
        getSnapshot: () => store.getSnapshot(),
        subscribe: (listener) => {
          const unsubscribe = store.subscribe(listener);
          this.hold(record);
          let active = true;
          return () => {
            if (!active) return;
            active = false;
            unsubscribe();
            this.release(record);
          };
        },
      },
    };
    return record;
  }

  private providerOf(protocol: string | undefined): RuntimeProvider | undefined {
    return protocol === undefined ? undefined : this.providers.get(protocol);
  }

  private *recordsOf(protocol: string): Iterable<ResourceRecord> {
    for (const record of this.records.values()) {
      if (record.protocol === protocol) yield record;
    }
  }

  private hold(record: ResourceRecord): void {
    record.holders += 1;
    if (record.holders === 1) this.start(record);
  }

  private release(record: ResourceRecord): void {
    record.holders -= 1;
    if (record.holders > 0) return;
    this.stop(record);
    record.store.set(
      idle(this.providerOf(record.protocol) === undefined ? "none" : "loading"),
    );
  }

  private attach(record: ResourceRecord): void {
    if (record.holders > 0) {
      this.start(record);
      return;
    }
    record.store.set(idle("loading"));
  }

  private detach(record: ResourceRecord): void {
    this.stop(record);
    record.store.set(idle("none"));
  }

  private start(record: ResourceRecord): void {
    const provider = this.providerOf(record.protocol);
    if (provider === undefined) return;
    const controller = new AbortController();
    record.controller = controller;
    if (record.store.getSnapshot().status !== "loading") {
      record.store.set(idle("loading"));
    }
    void this.consume(record, provider, controller.signal);
  }

  private stop(record: ResourceRecord): void {
    record.controller?.abort();
    record.controller = undefined;
  }

  private async consume(
    record: ResourceRecord,
    provider: RuntimeProvider,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      const stream = provider.open(record.address, { signal });
      for await (const frame of stream) {
        if (signal.aborted) break;
        record.store.set(
          frame.ok
            ? { status: "live", value: frame.value, failure: undefined }
            : {
                status: "failed",
                value: record.store.getSnapshot().value,
                failure: frame.error,
              },
        );
      }
    } catch (error) {
      if (signal.aborted) return;
      log.error(`resource "${record.address}" stream failed`, error as Error);
      record.store.set({
        status: "failed",
        value: record.store.getSnapshot().value,
        failure: {
          message: error instanceof Error ? error.message : String(error),
          code: "RESOURCE_STREAM_ERROR",
        },
      });
    }
  }
}
