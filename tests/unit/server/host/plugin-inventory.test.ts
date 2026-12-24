import "reflect-metadata";
import {
  toHostPluginInventory,
  type HostPluginInventorySnapshot,
} from "../../../../src/backend/server/host/PluginInventoryService";
import type { PluginStatus } from "../../../../src/backend/plugins/types";
import { describe, it, expect } from "vitest";

const STATUSES: readonly PluginStatus[] = [
  {
    name: "alpha",
    version: "1.2.3",
    directory: "/plugins/alpha",
    bundles: ["alpha", "alpha-extra"],
    enabled: true,
    trustModel: "process",
  },
  {
    name: "beta",
    version: "0.0.1",
    directory: "/plugins/beta",
    bundles: ["beta"],
    enabled: false,
    trustModel: "process",
  },
  {
    name: "gamma",
    version: "2.0.0",
    directory: "/plugins/gamma",
    bundles: [],
    enabled: true,
    trustModel: "process",
    error: "bundle registration failed",
  },
];

describe("host plugin inventory projection", () => {
  it("maps loader statuses, counts and errors into a host snapshot", () => {
    const snapshot = toHostPluginInventory(STATUSES);

    expect(snapshot.trustModel).toBe("process");
    expect(snapshot.total).toBe(3);
    expect(snapshot.enabled).toBe(2);
    expect(snapshot.disabled).toBe(1);
    expect(snapshot.errored).toBe(1);
    expect(snapshot.plugins).toEqual([
      {
        name: "alpha",
        version: "1.2.3",
        directory: "/plugins/alpha",
        bundles: ["alpha", "alpha-extra"],
        enabled: true,
        trustModel: "process",
      },
      {
        name: "beta",
        version: "0.0.1",
        directory: "/plugins/beta",
        bundles: ["beta"],
        enabled: false,
        trustModel: "process",
      },
      {
        name: "gamma",
        version: "2.0.0",
        directory: "/plugins/gamma",
        bundles: [],
        enabled: true,
        trustModel: "process",
        error: "bundle registration failed",
      },
    ]);
  });

  it("copies bundled names instead of aliasing the loader array", () => {
    const source = [
      {
        name: "alpha",
        version: "1.0.0",
        directory: "/plugins/alpha",
        bundles: ["alpha"],
        enabled: true,
        trustModel: "process" as const,
      },
    ];
    const snapshot: HostPluginInventorySnapshot = toHostPluginInventory(source);
    expect(snapshot.plugins[0].bundles).not.toBe(source[0].bundles);
    expect(snapshot.plugins[0].bundles).toEqual(["alpha"]);
  });

  it("reports an empty inventory cleanly", () => {
    expect(toHostPluginInventory([])).toEqual({
      plugins: [],
      total: 0,
      enabled: 0,
      disabled: 0,
      errored: 0,
      trustModel: "process",
    });
  });
});
