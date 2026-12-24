import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request } from "./server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  gitCommand,
} from "./git-server-support";
import { afterAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-plugin-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-plugin-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-plugin-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function nonLoopbackIPv4(): string | undefined {
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return undefined;
}

function seedRepo(dir: string): void {
  mkdirSync(dir, { recursive: true });
  gitCommand(dir, "init", "-q", "-b", "main");
  gitCommand(dir, "config", "user.name", "Test User");
  gitCommand(dir, "config", "user.email", "test@example.com");
  writeFileSync(join(dir, "a.txt"), "a\n");
  gitCommand(dir, "add", ".");
  gitCommand(dir, "commit", "-q", "-m", "initial");
}

describe("harness server integration: git plugin surface", () => {
  test("C9 a non-loopback peer reads with the token and a missing token gets 401", async () => {
    const address = nonLoopbackIPv4();
    if (address === undefined) {
      throw new Error("no non-loopback IPv4 interface to test a remote peer");
    }
    const repo = join(rootDir, "remote-repo");
    seedRepo(repo);
    const booted = await bootGitServer("git-plugin-remote", { host: address });
    try {
      const baseUrl = `http://${address}:${new URL(booted.baseUrl).port}`;
      const workspaceId = await createWorkspace(baseUrl, repo, TOKEN);
      const url = `${baseUrl}/workspaces/${workspaceId}/git/status`;
      const withToken = await request<Record<string, any>>(url, {
        headers: bearer(TOKEN),
      });
      expect(withToken.status).toBe(200);
      expect(withToken.body.isRepo).toBe(true);
      const withoutToken = await request<Record<string, any>>(url);
      expect(withoutToken.status).toBe(401);
    } finally {
      await booted.server.close();
    }
  });

  test("the git routes answer 404 while the plugin is off", async () => {
    const repo = join(rootDir, "toggle-repo");
    seedRepo(repo);
    const booted = await bootGitServer("git-plugin-toggle");
    try {
      const workspaceId = await createWorkspace(booted.baseUrl, repo, TOKEN);
      const url = `${booted.baseUrl}/workspaces/${workspaceId}/git/status`;
      expect((await request(url, { headers: bearer(TOKEN) })).status).toBe(200);
      await booted.server.loader.disable("@decaf-ts/harness-git");
      expect((await request(url, { headers: bearer(TOKEN) })).status).toBe(404);
      await booted.server.loader.enable("@decaf-ts/harness-git");
      expect((await request(url, { headers: bearer(TOKEN) })).status).toBe(200);
    } finally {
      await booted.server.close();
    }
  });
});

afterAll(async () => {
  await removeDir(rootDir);
  await removeDir(harnessHome);
  delete process.env.HARNESS__AUTH__TOKEN;
  delete process.env.HARNESS__HOME;
  delete process.env.HARNESS__LLM__PROVIDER;
  delete process.env.HARNESS__GUARD;
  delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
});
