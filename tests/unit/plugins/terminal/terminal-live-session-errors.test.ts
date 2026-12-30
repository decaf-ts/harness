import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import {
  HarnessError,
  SessionNotFoundError,
} from "../../../../src/shared/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("TerminalLiveService session folder resolution", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function stubServices(values: Record<string, unknown>): void {
    const original = Service.get.bind(Service);
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key in values) return values[key];
      return original(key as never);
    }) as typeof Service.get);
  }

  it("falls back to the configured root only when the session is missing", async () => {
    stubServices({
      "harness-sessions": {
        async getSession() {
          throw new SessionNotFoundError("Session was not found");
        },
      },
    });
    const service = new TerminalLiveService();
    await expect(
      (service as any).resolveFolder(undefined, "session-1", "/fallback")
    ).resolves.toEqual({ root: "/fallback", workspaceId: null });
  });

  it("propagates a session read failure instead of falling back", async () => {
    const failure = new HarnessError("storage busy", "StorageBusy", 503);
    stubServices({
      "harness-sessions": {
        async getSession() {
          throw failure;
        },
      },
    });
    const service = new TerminalLiveService();
    await expect(
      (service as any).resolveFolder(undefined, "session-1", "/fallback")
    ).rejects.toBe(failure);
  });

  it("propagates a workspace lookup failure instead of falling back", async () => {
    const failure = new HarnessError("registry busy", "WorkspaceBusy", 503);
    stubServices({
      "harness-sessions": {
        async getSession() {
          return { sessionId: "session-1", workspaceId: "workspace-1" };
        },
      },
      "harness-workspace-registry": {
        async requireRoot() {
          throw failure;
        },
      },
    });
    const service = new TerminalLiveService();
    await expect(
      (service as any).resolveFolder(undefined, "session-1", "/fallback")
    ).rejects.toBe(failure);
  });
});
