import { fakeTransport } from "../testing/fake-transport";
import { autoIsolationProvider } from "./auto-isolation";

describe("autoIsolationProvider", () => {
  const setup = (autoIsolate = true, path: string | undefined = "/w") => {
    const transport = fakeTransport();
    transport.config.mockResolvedValue({ autoIsolate, autoBaseline: "current", worktreesHome: "/w/.trees", redactDiff: true, diffSideBySide: false, diffWrap: true, diffHideWhitespace: false, fileListOpen: false, fileListPosition: "left", fileTree: false });
    const createWorkspace = vi.fn(async () => "w2");
    const removeWorkspace = vi.fn(async () => undefined);
    return {
      transport,
      createWorkspace,
      removeWorkspace,
      provider: autoIsolationProvider({
        transport,
        workspacePath: () => path,
        createWorkspace,
        removeWorkspace,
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

  it("discards only the clean worktree it just created, with its workspace registration", async () => {
    const { provider, transport, removeWorkspace } = setup();
    expect(await provider.isolate("w1")).toBe("w2");
    await provider.discard("w2");
    expect(transport.removeWorktree).toHaveBeenCalledWith(
      "w1",
      expect.stringContaining("/w/.harness/worktrees/s-"),
      { deleteBranch: true }
    );
    expect(removeWorkspace).toHaveBeenCalledWith("w2");
    transport.removeWorktree.mockClear();
    removeWorkspace.mockClear();
    await provider.discard("w2");
    await provider.discard("w1");
    expect(transport.removeWorktree).not.toHaveBeenCalled();
    expect(removeWorkspace).not.toHaveBeenCalled();

    const dirty = setup();
    expect(await dirty.provider.isolate("w1")).toBe("w2");
    dirty.transport.removeWorktree.mockResolvedValueOnce({
      ok: false,
      error: { code: "worktree-dirty", message: "dirty" },
    });
    await dirty.provider.discard("w2");
    expect(dirty.removeWorkspace).not.toHaveBeenCalled();
  });
});
