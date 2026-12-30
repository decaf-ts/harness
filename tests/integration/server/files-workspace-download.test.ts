import "reflect-metadata";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { FILES_PLUGIN } from "./files-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-download-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-download-"));
const outsideRoot = mkdtempSync(join(tmpdir(), "harness-ws-download-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-download-home-"));
const textContent = "hello world";

mkdirSync(join(workspaceRoot, "sub"), { recursive: true });
writeFileSync(join(workspaceRoot, "text.txt"), textContent, "utf8");
writeFileSync(join(workspaceRoot, "large.bin"), Buffer.alloc(17, 0x42));
writeFileSync(join(outsideRoot, "secret.txt"), "outside-secret", "utf8");
symlinkSync(join(outsideRoot, "secret.txt"), join(workspaceRoot, "escape-link.txt"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.FILES__DOWNLOAD__MAX_BYTES = "16";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: workspace files download route", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  let filesOpen: any;
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };

  function downloadUrl(id: string, path: string): string {
    return `${baseUrl}/workspaces/${encodeURIComponent(id)}/files/download?path=${encodeURIComponent(path)}`;
  }

  async function download(
    path: string,
    headers: Record<string, string> = bearer
  ): Promise<{ status: number; headers: Headers; text: string }> {
    const response = await fetch(downloadUrl(workspaceId, path), { headers });
    return {
      status: response.status,
      headers: response.headers,
      text: await response.text(),
    };
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-download" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
    filesOpen = await libService<any>("harness-files-open");
    const created = await request<Record<string, any>>(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: jsonBearer,
      body: JSON.stringify({ path: workspaceRoot, title: "Download workspace" }),
    });
    expect(created.status).toBe(201);
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
    expect(typeof workspaceId).toBe("string");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(outsideRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.FILES__DOWNLOAD__MAX_BYTES;
  });

  test("C25 download serves attachments with safe headers and refuses bad paths", async () => {
    const served = await download("text.txt");
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("application/octet-stream");
    expect(served.headers.get("content-disposition")).toBe(
      'attachment; filename="text.txt"; filename*=UTF-8\'\'text.txt'
    );
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("content-security-policy")).toBe(
      "default-src 'none'; sandbox"
    );
    expect(served.headers.get("cache-control")).toBe("no-store");
    expect(served.text).toBe(textContent);

    const lexicalEscape = await download("../outside.txt");
    expect(lexicalEscape.status).toBe(403);
    expect(lexicalEscape.text).not.toContain("outside-secret");

    const symlinkEscape = await download("escape-link.txt");
    expect(symlinkEscape.status).toBe(403);
    expect(symlinkEscape.text).not.toContain("outside-secret");

    symlinkSync(join(workspaceRoot, "text.txt"), join(workspaceRoot, "inside-link.txt"));
    const inside = await download("inside-link.txt");
    expect(inside.status).toBe(200);
    expect(inside.headers.get("content-disposition")).toContain('filename="inside-link.txt"');
    expect(inside.text).toBe(textContent);

    const missing = await download("missing.txt");
    expect(missing.status).toBe(404);

    const directory = await download("sub");
    expect(directory.status).toBe(400);

    const tooLarge = await download("large.bin");
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.text).not.toContain("BBBB");

    const unauthorized = await download("text.txt", {});
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.text).not.toContain(textContent);
  });

  test("C25 download refuses a symlink swapped between the check and the open with no bytes", async () => {
    const racePath = join(workspaceRoot, "race.txt");
    const secretPath = join(outsideRoot, "secret.txt");
    writeFileSync(racePath, "safe-content", "utf8");
    const togglerCode = `
      const fs = require("node:fs");
      const path = process.env.RACE_PATH;
      const secret = process.env.RACE_SECRET;
      for (;;) {
        try { fs.unlinkSync(path); } catch {}
        try { fs.symlinkSync(secret, path); } catch {}
        try { fs.unlinkSync(path); } catch {}
        try { fs.writeFileSync(path, "safe-content"); } catch {}
      }
    `;
    const toggler = spawn(process.execPath, ["-e", togglerCode], {
      env: { ...process.env, RACE_PATH: racePath, RACE_SECRET: secretPath },
      stdio: "ignore",
    });
    let escaped = 0;
    let leakedOnError = 0;
    let attempts = 0;
    try {
      const deadline = Date.now() + 1800;
      await Promise.all(
        Array.from({ length: 12 }, async () => {
          while (Date.now() < deadline) {
            attempts += 1;
            try {
              const response = await fetch(downloadUrl(workspaceId, "race.txt"), {
                headers: bearer,
              });
              const text = await response.text();
              if (text.includes("outside-secret")) {
                if (response.status === 200) escaped += 1;
                else leakedOnError += 1;
              }
            } catch {
              // Connection resets during the swap are fine.
            }
          }
        })
      );
    } finally {
      toggler.kill("SIGKILL");
      await once(toggler, "exit").catch(() => undefined);
      try {
        unlinkSync(racePath);
      } catch {
        // already gone
      }
      writeFileSync(racePath, "safe-content", "utf8");
    }
    expect(attempts).toBeGreaterThan(0);
    expect({ escaped, leakedOnError }).toEqual({ escaped: 0, leakedOnError: 0 });
  });

  function parentSwapFixture(name: string): {
    parent: string;
    parentReal: string;
    outsideParent: string;
    afterOpen: () => void;
    afterResolution: () => void;
    cleanup: () => void;
  } {
    const parent = join(workspaceRoot, name);
    const parentReal = join(workspaceRoot, `${name}-real`);
    const outsideParent = join(outsideRoot, `${name}-outside`);
    mkdirSync(parentReal, { recursive: true });
    mkdirSync(outsideParent, { recursive: true });
    writeFileSync(join(parentReal, "target.txt"), "IN-PARENT\n", "utf8");
    writeFileSync(
      join(outsideParent, "target.txt"),
      "OUT-PARENT\n",
      "utf8"
    );
    symlinkSync(outsideParent, parent);
    const cleanup = (): void => {
      try {
        unlinkSync(parent);
      } catch {
        // already gone
      }
      try {
        renameSync(parentReal, parent);
      } catch {
        // already swapped back
      }
    };
    return {
      parent,
      parentReal,
      outsideParent,
      afterOpen: () => {
        unlinkSync(parent);
        renameSync(parentReal, parent);
      },
      afterResolution: () => {
        renameSync(parent, parentReal);
        symlinkSync(outsideParent, parent);
      },
      cleanup,
    };
  }

  test("C25 download proof refuses a parent swapped around the handle proof", async () => {
    const fixture = parentSwapFixture("swap-proof");
    try {
      filesOpen.configure({
        downloadSeams: {
          afterOpen: () => fixture.afterOpen(),
          afterResolution: () => fixture.afterResolution(),
        },
      });
      const response = await download("swap-proof/target.txt");
      expect(response.status).toBe(403);
      expect(response.text).not.toContain("OUT-PARENT");
      expect(response.text).not.toContain("IN-PARENT");
    } finally {
      filesOpen.reset();
      fixture.cleanup();
    }
  });

  test("C25 download fallback without /proc refuses a parent swapped between resolutions", async () => {
    const fixture = parentSwapFixture("swap-fallback");
    try {
      filesOpen.configure({
        downloadSeams: {
          openedPath: async () => null,
          afterOpen: () => fixture.afterOpen(),
          afterResolution: () => fixture.afterResolution(),
        },
      });
      const response = await download("swap-fallback/target.txt");
      expect(response.status).toBe(403);
      expect(response.text).not.toContain("OUT-PARENT");
      expect(response.text).not.toContain("IN-PARENT");
    } finally {
      filesOpen.reset();
      fixture.cleanup();
    }
  });

  test("C25 download proof refuses a file deleted after the open", async () => {
    const deletedPath = join(workspaceRoot, "deleted-proof.txt");
    writeFileSync(deletedPath, "LIVE-BYTES\n", "utf8");
    try {
      filesOpen.configure({
        downloadSeams: {
          afterOpen: () => {
            unlinkSync(deletedPath);
          },
        },
      });
      const response = await download("deleted-proof.txt");
      expect(response.status).toBe(403);
      expect(response.text).not.toContain("LIVE-BYTES");
    } finally {
      filesOpen.reset();
      try {
        unlinkSync(deletedPath);
      } catch {
        // already gone
      }
    }
  });
});
