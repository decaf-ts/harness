import "reflect-metadata";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mainCheckoutOf } from "../../../../src/backend/core/project/mainCheckout";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("mainCheckoutOf", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-main-checkout-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("finds the main checkout of a linked worktree", async () => {
    const main = join(root, "main");
    await mkdir(join(main, ".git", "worktrees", "wt1"), { recursive: true });
    const wt = join(root, "wt1");
    await mkdir(wt, { recursive: true });
    await writeFile(
      join(wt, ".git"),
      `gitdir: ${join(main, ".git", "worktrees", "wt1")}\n`,
      "utf8"
    );
    await expect(mainCheckoutOf(wt)).resolves.toBe(main);

    const wt2 = join(root, "wt2");
    await mkdir(wt2, { recursive: true });
    await writeFile(
      join(wt2, ".git"),
      "gitdir: ../main/.git/worktrees/wt2\n",
      "utf8"
    );
    await expect(mainCheckoutOf(wt2)).resolves.toBe(main);
  });

  it("a repository, a folder with no repository and a broken file give nothing", async () => {
    const repository = join(root, "repository");
    await mkdir(join(repository, ".git"), { recursive: true });
    await expect(mainCheckoutOf(repository)).resolves.toBeUndefined();

    const empty = join(root, "empty");
    await mkdir(empty, { recursive: true });
    await expect(mainCheckoutOf(empty)).resolves.toBeUndefined();

    const broken = join(root, "broken");
    await mkdir(broken, { recursive: true });
    await writeFile(join(broken, ".git"), "not a gitdir line\n", "utf8");
    await expect(mainCheckoutOf(broken)).resolves.toBeUndefined();

    const elsewhere = join(root, "elsewhere");
    await mkdir(elsewhere, { recursive: true });
    await writeFile(
      join(elsewhere, ".git"),
      `gitdir: ${join(root, "plain", ".git")}\n`,
      "utf8"
    );
    await expect(mainCheckoutOf(elsewhere)).resolves.toBeUndefined();
  });
});
