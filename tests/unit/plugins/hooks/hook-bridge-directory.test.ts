import "reflect-metadata";
import { HookBridgeService } from "../../../../plugins/hooks/src/backend/services/HookBridgeService";
import {
  HarnessError,
  SessionNotFoundError,
} from "../../../../src/shared/errors";
import { describe, expect, it } from "vitest";

function bridgeWith(deps: Record<string, unknown>): HookBridgeService {
  const bridge = new HookBridgeService();
  (bridge as any).deps = deps;
  return bridge;
}

describe("HookBridgeService session directory", () => {
  it("propagates a session read failure instead of using the configured root", async () => {
    const failure = new HarnessError("storage busy", "StorageBusy", 503);
    const bridge = bridgeWith({
      sessions: {
        async history() {
          return [];
        },
        async getSession() {
          throw failure;
        },
      },
      workspaceRoot: () => "/fallback",
    });
    await expect(
      (bridge as any).resolveSessionDirectory("session-1")
    ).rejects.toBe(failure);
  });

  it("propagates a workspace lookup failure instead of using the configured root", async () => {
    const failure = new HarnessError("registry busy", "WorkspaceBusy", 503);
    const bridge = bridgeWith({
      sessions: {
        async history() {
          return [];
        },
        async getSession() {
          return { workspaceId: "workspace-1" };
        },
      },
      workspaceRegistry: () => ({
        async requireRoot() {
          throw failure;
        },
      }),
      workspaceRoot: () => "/fallback",
    });
    await expect(
      (bridge as any).resolveSessionDirectory("session-1")
    ).rejects.toBe(failure);
  });

  it("propagates a history read failure instead of using the configured root", async () => {
    const failure = new HarnessError("history busy", "HistoryBusy", 503);
    const bridge = bridgeWith({
      sessions: {
        async history() {
          throw failure;
        },
        async getSession() {
          return {};
        },
      },
      workspaceRoot: () => "/fallback",
    });
    await expect(
      (bridge as any).resolveSessionDirectory("session-1")
    ).rejects.toBe(failure);
  });

  it("uses the configured root only when the session is missing", async () => {
    const missing = new SessionNotFoundError("Session was not found");
    const bridge = bridgeWith({
      sessions: {
        async history() {
          throw missing;
        },
        async getSession() {
          throw missing;
        },
      },
      workspaceRoot: () => "/fallback",
    });
    await expect(
      (bridge as any).resolveSessionDirectory("session-1")
    ).resolves.toBe("/fallback");
  });
});
