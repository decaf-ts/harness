import "reflect-metadata";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { HEADLESS_PROFILE, executeHeadless } from "../../../src/backend/cli";
import {
  BUILTIN_PROFILES,
  baseBundle,
  includesWebSurface,
  resolveProfile,
} from "../../../src/backend/plugins/builtin/profiles";
import { aiBundle } from "../../../src/backend/plugins/builtin/ai.bundle";
import { describe, it, expect, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

async function suppressStdout<T>(work: () => Promise<T>): Promise<T> {
  const originalOut = process.stdout.write;
  (process.stdout as any).write = (): boolean => true;
  try {
    return await work();
  } finally {
    (process.stdout as any).write = originalOut;
  }
}

function listeningServers(): net.Server[] {
  const handles: unknown[] = (process as any)._getActiveHandles?.() ?? [];
  return handles.filter(
    (handle): handle is net.Server =>
      handle instanceof net.Server && handle.listening
  );
}

describe("unit: headless one-shot profile", () => {
  it("registers a headless profile that mirrors base without the web surface", () => {
    expect(HEADLESS_PROFILE).toBe("headless");

    const profile = BUILTIN_PROFILES.headless;
    expect(profile).toBeDefined();
    expect(profile.name).toBe("headless");
    expect(profile.bundles).toEqual([
      baseBundle.name,
      aiBundle.name,
    ]);

    const resolved = resolveProfile("headless");
    expect(resolved.name).toBe("headless");
    expect(includesWebSurface(resolved)).toBe(false);

    // Adding headless must not change the server default: missing or stale
    // profile names still resolve to web.
    expect(resolveProfile()).toBe(BUILTIN_PROFILES.web);
    expect(resolveProfile("stale-profile").name).toBe("web");
  });

  void itReportsOnFailure(
    "runs one agent turn and exits without binding a TCP listener",
    async () => {
      const listen = vi.spyOn(net.Server.prototype, "listen");
      try {
        // No explicit profile: executeHeadless must default to `headless` and
        // still complete a full turn without opening a server or port.
        const outcome = await suppressStdout(() =>
          executeHeadless({
            prompt: "hello headless one shot",
            provider: "mock",
            model: "mock-model",
            persistence: "ram",
            alias: `harness-cli-headless-unit-${randomUUID()}`,
            json: true,
            stream: false,
          })
        );

        expect(outcome.text).toBe("Mock response: hello headless one shot");
        expect(outcome.finishReason).toBe("stop");
        expect(outcome.steps).toBeGreaterThanOrEqual(1);
        expect(outcome.events).toBeGreaterThan(0);
        expect(outcome.sessionId.length).toBeGreaterThan(0);
        expect(outcome.turnId.length).toBeGreaterThan(0);

        expect(listen).not.toHaveBeenCalled();
        expect(listeningServers()).toHaveLength(0);
      } finally {
        listen.mockRestore();
      }
    }
  );
});
