import "reflect-metadata";
import {
  closeSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import * as http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request } from "./server-support";
import {
  bearer,
  bootGitServer,
  createWorkspace,
  GIT_PLUGIN,
} from "./git-server-support";
import { GIT_PREVIEW_CSP } from "../../../plugins/git/src/backend/http/git-preview.route";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-preview-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-preview-"));
const outsideDir = mkdtempSync(join(tmpdir(), "harness-git-preview-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-preview-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function rawGet(
  baseUrl: string,
  rawPath: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const url = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: url.hostname,
        port: Number(url.port),
        path: rawPath,
        method: "GET",
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on("error", reject);
    req.end();
  });
}

describe("harness server integration: git preview address", () => {
  let baseUrl = "";
  let server: Awaited<ReturnType<typeof bootGitServer>["server"]>;
  let workspaceId = "";
  let url = (_suffix: string) => "";

  beforeAll(async () => {
    const site = join(rootDir, "site");
    const shared = join(rootDir, "shared");
    mkdirSync(join(site, "img"), { recursive: true });
    mkdirSync(shared, { recursive: true });
    writeFileSync(
      join(site, "index.html"),
      '<!doctype html><link rel="stylesheet" href="./style.css"><img src="img/x.png"><script src="../shared/a.js"></script>'
    );
    writeFileSync(join(site, "style.css"), "body { color: red; }\n");
    writeFileSync(join(site, "img", "x.png"), Buffer.from([137, 80, 78, 71]));
    writeFileSync(join(shared, "a.js"), "window.loaded = true;\n");
    writeFileSync(join(outsideDir, "secret.txt"), "outside secret\n");
    symlinkSync(join(outsideDir, "secret.txt"), join(site, "link.txt"));
    const bigFd = openSync(join(rootDir, "big.bin"), "w");
    ftruncateSync(bigFd, 20971521);
    closeSync(bigFd);

    const booted = await bootGitServer("git-preview");
    server = booted.server;
    baseUrl = booted.baseUrl;
    workspaceId = await createWorkspace(baseUrl, rootDir, TOKEN);
    url = (suffix: string) =>
      `${baseUrl}/workspaces/${workspaceId}/git/${suffix}`;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(rootDir);
    await removeDir(outsideDir);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  test("C38 the preview address serves a page with its folder and nothing else", async () => {
    const headers = bearer(TOKEN);
    const preview = (path: string, auth: Record<string, string> = headers) =>
      request<Record<string, any>>(
        `${url(`preview?path=${encodeURIComponent(path)}`)}`,
        { headers: auth }
      );

    expect((await preview("site/index.html", {})).status).toBe(401);
    const issued = await preview("site/index.html");
    expect(issued.status).toBe(200);
    expect(issued.body.url).toMatch(/^\/git-preview\/[A-Za-z0-9_-]{43}\//);
    const address = issued.body.url as string;
    const ticket = address.split("/")[2];

    const page = await rawGet(baseUrl, address);
    expect(page.status).toBe(200);
    expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(page.headers["x-content-type-options"]).toBe("nosniff");
    expect(page.headers["referrer-policy"]).toBe("no-referrer");
    expect(page.headers["cache-control"]).toBe("no-cache");
    expect(page.headers["content-security-policy"]).toBe(GIT_PREVIEW_CSP);
    expect(page.body.toString("utf8")).toContain("style.css");

    const style = await rawGet(baseUrl, `/git-preview/${ticket}/site/style.css`);
    expect(style.status).toBe(200);
    expect(style.headers["content-type"]).toBe("text/css; charset=utf-8");
    expect(style.body.toString("utf8")).toContain("color: red");

    const image = await rawGet(baseUrl, `/git-preview/${ticket}/site/img/x.png`);
    expect(image.status).toBe(200);
    expect(image.headers["content-type"]).toBe("image/png");

    const script = await rawGet(baseUrl, `/git-preview/${ticket}/shared/a.js`);
    expect(script.status).toBe(200);
    expect(script.headers["content-type"]).toBe("text/javascript; charset=utf-8");

    const encodedEscape = await rawGet(
      baseUrl,
      `/git-preview/${ticket}/site/%2e%2e/shared/a.js`,
      headers
    );
    expect(encodedEscape.status).toBe(400);
    const plainEscape = await rawGet(
      baseUrl,
      `/git-preview/${ticket}/site/../shared/a.js`,
      headers
    );
    expect(plainEscape.status).toBe(400);

    const linkPreview = await preview("site/link.txt");
    expect(linkPreview.status).toBe(403);
    const linkAsset = await rawGet(
      baseUrl,
      `/git-preview/${ticket}/site/link.txt`,
      headers
    );
    expect(linkAsset.status).toBe(403);

    const wrongTicket = await rawGet(
      baseUrl,
      `/git-preview/${"A".repeat(43)}/site/index.html`
    );
    expect(wrongTicket.status).toBe(404);

    const big = await preview("big.bin");
    expect(big.status).toBe(200);
    const tooLarge = await rawGet(baseUrl, big.body.url as string);
    expect(tooLarge.status).toBe(413);

    const issuedUrls: string[] = [];
    for (let index = 0; index < 65; index += 1) {
      const next = await preview("site/index.html");
      expect(next.status).toBe(200);
      issuedUrls.push(next.body.url as string);
    }
    expect((await rawGet(baseUrl, issuedUrls[0]!)).status).toBe(404);
    expect((await rawGet(baseUrl, issuedUrls[64]!)).status).toBe(200);

    for (const spelling of [
      "/git-preview/../sessions",
      "/git-preview/%2e%2e/sessions",
      "/git-preview/%2E%2E/sessions",
      "/git-preview/..%2fsessions",
      "/GIT-PREVIEW/../sessions",
    ]) {
      const answer = await rawGet(baseUrl, spelling);
      expect({ spelling, status: answer.status }).toEqual({
        spelling,
        status: 401,
      });
    }

    await server.loader.disable(GIT_PLUGIN);
    expect((await rawGet(baseUrl, address)).status).toBe(404);
  });
});
