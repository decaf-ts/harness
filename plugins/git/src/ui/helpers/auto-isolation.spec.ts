import { fakeTransport } from "../testing/fake-transport";
import { autoIsolationProvider } from "./auto-isolation";

describe("autoIsolationProvider", () => {
  const setup = (autoIsolate = true, path: string | undefined = "/w") => {
    const transport = fakeTransport();
    transport.config.mockResolvedValue({ autoIsolate, autoBaseline: "current", worktreesHome: "/w/.trees", redactDiff: true });
    const createWorkspace = vi.fn(async () => "w2");
    return {
      transport,
      createWorkspace,
      provider: autoIsolationProvider({
        transport,
        workspacePath: () => path,
        createWorkspace,
        text: (key) => key,
        errorText: (error) => `refused: ${error.code}`,
      }),
    };
  };

  it("inspects whether the choice applies and its default from autoIsolate", async () => {
    expect(await setup(true).provider.inspect("w1")).toEqual({ available: true, defaultEnabled: true });
    expect(await setup(false).provider.inspect("w1")).toEqual({ available: true, defaultEnabled: false });

    const linked = setup();
    linked.transport.worktrees.mockResolvedValue({
      root: "/w",
      worktrees: [{ path: "/w", branch: "wt/a", head: "a", main: false, current: true, changes: 0 }],
    });
    expect(await linked.provider.inspect("w1")).toEqual({ available: false, defaultEnabled: false });

    const inside = setup(true, "/w/.trees/s-1");
    expect(await inside.provider.inspect("w1")).toEqual({ available: false, defaultEnabled: false });

    const missing = setup(true);
    const unknownPath = autoIsolationProvider({
      transport: missing.transport,
      workspacePath: () => undefined,
      createWorkspace: missing.createWorkspace,
    });
    expect(await unknownPath.inspect("w1")).toEqual({ available: false, defaultEnabled: false });
  });

  it("creates the worktree and answers the registered workspace", async () => {
    const { provider, transport } = setup();
    expect(await provider.isolate("w1")).toBe("w2");
    expect(transport.addWorktree).toHaveBeenCalledWith("w1", expect.stringMatching(/^s-/), undefined);
  });

  it("rejects with the reason when the worktree cannot be created or registered", async () => {
    const refused = setup();
    refused.transport.addWorktree.mockResolvedValueOnce({
      ok: false,
      error: { code: "base-ref-not-found", message: "missing base" },
    });
    await expect(refused.provider.isolate("w1")).rejects.toThrow("refused: base-ref-not-found");

    const { provider, transport, createWorkspace } = setup();
    createWorkspace.mockRejectedValueOnce(new Error("no workspace"));
    await expect(provider.isolate("w1")).rejects.toThrow("harness.git.selector.error.worktreeRegisterFailed");
    expect(transport.removeWorktree).toHaveBeenCalledWith("w1", expect.stringContaining("/w/.harness/worktrees/s-"), { acceptLosses: ["uncommitted-files"] });

    const unavailable = setup(true, "/w/.trees/s-1");
    await expect(unavailable.provider.isolate("w1")).rejects.toThrow("harness.git.selector.error.worktreeUnavailable");
    expect(unavailable.transport.addWorktree).not.toHaveBeenCalled();
  });
});
