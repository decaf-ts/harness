import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { PluginStatus, PluginTrustModel } from "../../plugins/types";
import { PluginLoaderService } from "../../plugins/PluginLoaderService";
import { asHarnessError } from "../../../shared/errors";

export interface HostPluginInventoryEntry {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
  readonly bundles: readonly string[];
  readonly enabled: boolean;
  readonly trustModel: PluginTrustModel;
  readonly error?: string;
}

export interface HostPluginInventorySnapshot {
  readonly plugins: readonly HostPluginInventoryEntry[];
  readonly total: number;
  readonly enabled: number;
  readonly disabled: number;
  readonly errored: number;
  readonly trustModel: "process";
}

export function toHostPluginInventory(
  statuses: readonly PluginStatus[]
): HostPluginInventorySnapshot {
  const plugins = statuses.map((status) => ({
    name: status.name,
    version: status.version,
    directory: status.directory,
    bundles: [...status.bundles],
    enabled: status.enabled,
    trustModel: status.trustModel,
    ...(status.error === undefined ? {} : { error: status.error }),
  }));
  return {
    plugins,
    total: plugins.length,
    enabled: plugins.filter((plugin) => plugin.enabled).length,
    disabled: plugins.filter((plugin) => !plugin.enabled).length,
    errored: plugins.filter((plugin) => plugin.error !== undefined).length,
    trustModel: "process",
  };
}

@service("harness-host-plugin-inventory")
export class HostPluginInventoryService extends Service {
  constructor() {
    super();
  }

  async snapshot(
    ...args: MaybeContextualArg<any>
  ): Promise<HostPluginInventorySnapshot> {
    const { log } = this.logCtx(args, this.snapshot);
    let loader: PluginLoaderService;
    try {
      loader = Service.get<PluginLoaderService>("harness-plugins");
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        "The harness plugin loader is not available",
        "HostError"
      );
    }
    const statuses = await loader.status(...args);
    const snapshot = toHostPluginInventory(statuses);
    log.debug("Read host plugin inventory", {
      total: snapshot.total,
      enabled: snapshot.enabled,
    });
    return snapshot;
  }
}
