import { fakeTransport } from "../testing/fake-transport";
import { autoIsolationTarget } from "./auto-isolation";

describe("autoIsolationTarget", () => {
  const setup = (autoIsolate = true) => {
    const transport = fakeTransport();
    transport.config.mockResolvedValue({ autoIsolate, autoBaseline: "current", worktreesHome: "/w/.trees", redactDiff: true });
    const createWorkspace = vi.fn(async () => "w2");
    return {
      transport,
      createWorkspace,
      target: autoIsolationTarget({ transport, workspacePath: () => "/w", createWorkspace }),
    };
  };

  it("C35 isolates only while the setting is on and the checkout is not one already", async () => {
    expect(await setup().target("w1")).toBe("w2");

    const off = setup(false);
    expect(await off.target("w1")).toBeNull();
    expect(off.transport.addWorktree).not.toHaveBeenCalled();

    const linked = setup();
    linked.transport.worktrees.mockResolvedValue({
      root: "/w",
      worktrees: [{ path: "/w", branch: "wt/a", head: "a", main: false, current: true, changes: 0 }],
    });
    expect(await linked.target("w1")).toBeNull();
    expect(linked.transport.addWorktree).not.toHaveBeenCalled();
  });

  it("C35 removes the worktree when its workspace cannot be registered", async () => {
    const { target, transport, createWorkspace } = setup();
    createWorkspace.mockRejectedValue(new Error("refused"));
    expect(await target("w1")).toBeNull();
    expect(transport.removeWorktree).toHaveBeenCalledWith("w1", expect.stringContaining("/w/.harness/worktrees/s-"), { acceptLosses: ["uncommitted-files"] });
  });
});
