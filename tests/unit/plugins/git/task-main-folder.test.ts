import "reflect-metadata";
import { mkdir } from "node:fs/promises";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  git,
  initWorkspaces,
  resetService,
  seedRepo,
  type Workspaces,
} from "./git-support";
import "../../../../plugins/git/src/backend/services/GitTaskDeliveryService";
import { GitTaskDeliveryService } from "../../../../plugins/git/src/backend/services/GitTaskDeliveryService";
import { commandEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("GitTaskDeliveryService.mainFolder", () => {
  let workspaces: Workspaces;
  let delivery: GitTaskDeliveryService;

  beforeEach(async () => {
    resetService("harness-git-task-delivery");
    workspaces = await initWorkspaces();
    delivery = Service.get<GitTaskDeliveryService>("harness-git-task-delivery");
    delivery.configureEnvironment(commandEnvironment);
    delivery.renewRunner();
  });

  afterEach(async () => {
    delivery.dispose();
    resetService("harness-git-task-delivery");
    await workspaces.dispose();
  });

  it("the main copy of a linked one, and nothing for the main one, a folder inside it and no repository", async () => {
    const repo = await seedRepo(join(workspaces.root, "repo"));
    const linked = join(workspaces.root, "linked");
    git(repo, "worktree", "add", "-q", "-b", "wt/linked", linked);
    expect(await delivery.mainFolder(linked)).toBe(await realpath(repo));
    expect(await delivery.mainFolder(repo)).toBeUndefined();
    const inside = join(repo, "folder-inside");
    await mkdir(inside, { recursive: true });
    expect(await delivery.mainFolder(inside)).toBeUndefined();
    const outside = join(workspaces.root, "no-repo");
    await mkdir(outside, { recursive: true });
    expect(await delivery.mainFolder(outside)).toBeUndefined();
  });
});
