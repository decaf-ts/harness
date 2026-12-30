import "reflect-metadata";
import { readdirSync, readFileSync } from "node:fs";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { GitPreviewService } from "../../../../plugins/git/src/backend/http/git-preview.route";
import "../../../../plugins/git/src/backend/http/git-preview.route";
import {
  initWorkspaces,
  resetService,
  seedRepo,
  type Workspaces,
} from "./git-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("git plugin refusals", () => {
  it("throws no raw Error in the backend", () => {
    const root = join(process.cwd(), "plugins/git/src/backend");
    const offenders = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".ts"))
      .filter((file) =>
        /throw new Error\b/.test(readFileSync(join(root, file), "utf8"))
      );
    expect(offenders).toEqual([]);
  });

  describe("the preview address", () => {
    let workspaces: Workspaces;
    let preview: GitPreviewService;
    let workspaceId: string;

    beforeEach(async () => {
      workspaces = await initWorkspaces();
      resetService("harness-git-preview");
      preview = Service.get<GitPreviewService>("harness-git-preview");
      const repo = await seedRepo(join(workspaces.root, "repo"));
      await mkdir(join(repo, "sub", ".GIT"), { recursive: true });
      await writeFile(join(repo, "sub", ".GIT", "config"), "secret\n");
      await symlink(join(repo, ".git"), join(repo, "inside"));
      workspaceId = await workspaces.create(repo);
    });

    afterEach(async () => {
      await workspaces.dispose();
    });

    it.each([".git/config", "sub/.GIT/config", "inside/config"])(
      "refuses %s",
      async (path) => {
        await expect(preview.issue(workspaceId, path)).rejects.toMatchObject({
          code: 403,
        });
        const { url } = await preview.issue(workspaceId, "README.md");
        await expect(
          preview.open(url.split("/")[2]!, path)
        ).rejects.toMatchObject({ code: 403 });
      }
    );
  });
});
