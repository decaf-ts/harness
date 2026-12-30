/**
 * @module harness-workspaces/ui/helpers/settings-section.spec
 * @description The Workspace settings group starts its independent reads together and keeps each fallback.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKSPACE_SECTION } from "./settings-section";
import type { WorkspaceSettingsApi } from "./settings-section";

/** Promise with an external resolver. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe("workspace section", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts its four reads together", async () => {
    const values = deferred<Record<string, unknown>>();
    const providers = deferred<readonly { id: string; label?: string; models?: readonly string[] }[]>();
    const selected = deferred<{ provider: string; model: string } | null>();
    const apps = deferred<Response>();
    const started: string[] = [];
    const api: WorkspaceSettingsApi = {
      baseUrl: "http://harness.test",
      workspaceSettings: vi.fn(() => {
        started.push("workspaceSettings");
        return values.promise as never;
      }),
      aiProviders: vi.fn(() => {
        started.push("aiProviders");
        return providers.promise as never;
      }),
      providerDefault: vi.fn(() => {
        started.push("providerDefault");
        return selected.promise as never;
      }),
    };
    vi.stubGlobal("fetch", (url: string) => {
      started.push("apps");
      expect(url).toBe("http://harness.test/open-in-app/apps");
      return apps.promise;
    });
    const loading = WORKSPACE_SECTION.load(api);
    await Promise.resolve();
    expect([...started].sort()).toEqual(["aiProviders", "apps", "providerDefault", "workspaceSettings"]);
    expect(api.workspaceSettings).toHaveBeenCalledTimes(1);
    expect(api.aiProviders).toHaveBeenCalledTimes(1);
    expect(api.providerDefault).toHaveBeenCalledTimes(1);
    values.resolve({ defaultEditor: "code", workFolder: "workdocs/ai" });
    providers.resolve([{ id: "local", label: "Local", models: ["m1"] }]);
    selected.resolve({ provider: "local", model: "m1" });
    apps.resolve(new Response(JSON.stringify({ apps: [] }), { status: 200, headers: { "content-type": "application/json" } }));
    await expect(loading).resolves.toMatchObject({
      workFolder: "workdocs/ai",
      defaultEditor: "code",
      defaultModel: JSON.stringify(["local", "m1"]),
    });
  });

  it("keeps the fallback of each read", async () => {
    const api: WorkspaceSettingsApi = {
      baseUrl: "http://harness.test",
      workspaceSettings: vi.fn(async () => ({ workFolder: "docs", defaultEditor: null }) as never),
      aiProviders: vi.fn(async () => {
        throw new Error("providers down");
      }),
      providerDefault: vi.fn(async () => {
        throw new Error("default down");
      }),
    };
    vi.stubGlobal("fetch", async () => {
      throw new Error("apps down");
    });
    await expect(WORKSPACE_SECTION.load(api)).resolves.toEqual({
      workFolder: "docs",
      defaultEditor: "",
      defaultModel: "",
    });
    const failing = {
      ...api,
      workspaceSettings: vi.fn(async () => {
        throw new Error("settings down");
      }),
    };
    await expect(WORKSPACE_SECTION.load(failing)).rejects.toThrow("settings down");
  });
});
