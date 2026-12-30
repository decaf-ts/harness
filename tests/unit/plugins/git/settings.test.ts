import "reflect-metadata";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import "../../../../plugins/git/src/backend";
import { gitBundle } from "../../../../plugins/git/src/backend/bundle";
import { GitSettingsController } from "../../../../plugins/git/src/backend/http/GitSettingsController";
import { GitSettingsService } from "../../../../plugins/git/src/backend/services/GitSettingsService";
import { GitSettings } from "../../../../plugins/git/src/shared/models/GitSettings";
import { resetService } from "./git-support";
import { describe, test, expect, afterEach, beforeAll } from "vitest";

describe("git settings routes and bundle", () => {
  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "git-settings");
    Adapter.setCurrent("git-settings");
  });
  afterEach(async () => {
    await ModelService.forModel(GitSettings).delete("git");
    resetService("harness-git-settings");
  });

  test("what is saved is read back, and a refused value changes nothing", async () => {
    const controller = new GitSettingsController({} as never);
    await controller.updateSettings({ worktreesPath: "trees", commitModel: "p/m" });
    const saved = { id: "git", worktreesPath: "trees", commitModel: "p/m", autoIsolate: false };
    expect(await controller.getSettings()).toMatchObject(saved);
    for (const body of [
      { worktreesPath: "../x" },
      { worktreesPath: "" },
      { autoBaseline: "other" },
      { agentTool: "true" },
      { commitModel: "" },
      { redactDiff: false },
      { toString: 1 },
      [],
    ]) {
      await expect(controller.updateSettings(body)).rejects.toMatchObject({ code: 400 });
    }
    expect(await controller.getSettings()).toMatchObject(saved);
  });

  test("the tool follows the stored row, and a configuration change writes only what changed", async () => {
    // A row saved through the routes before the server started, with a configuration that says otherwise.
    await new GitSettingsService().save({ agentTool: true, worktreesPath: "kept" });
    resetService("harness-git-settings");
    let tools = 0;
    let change!: (config: Record<string, unknown>, keys: string[]) => Promise<void>;
    const disposers: (() => unknown)[] = [];
    await gitBundle.register({
      config: { agentTool: false },
      registerModel: () => () => undefined,
      onConfigChange: (handler: typeof change) => {
        change = handler;
        return () => undefined;
      },
      tools: { register: () => (tools++, () => tools--) },
      effect: (disposer: () => unknown) => disposers.push(disposer),
    } as never);
    expect(tools).toBe(1);

    const controller = new GitSettingsController({} as never);
    await controller.updateSettings({ agentTool: false });
    expect(tools).toBe(0);

    await change({ agentTool: true, worktreesPath: ".harness/worktrees" }, ["agentTool"]);
    expect(tools).toBe(1);
    expect(await controller.getSettings()).toMatchObject({ agentTool: true, worktreesPath: "kept" });

    for (const dispose of disposers) await dispose();
    expect(tools).toBe(0);
  });
});
