import "reflect-metadata";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-content-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-content-"));
const outside = mkdtempSync(join(tmpdir(), "harness-ws-content-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-content-home-"));
const at = (name: string) => join(workspaceRoot, name);
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** 5000000 bytes of GBK, 7500000 of UTF-8. */
const chinese = `${"中".repeat(49)}\n`;
const gbkLine = Buffer.concat([Buffer.from("d6d0".repeat(49), "hex"), Buffer.from("\n")]);
const gbk = Buffer.concat(Array(50000).fill(gbkLine)).subarray(0, 4950000);
const bigLines = Array.from({ length: 70000 }, (_, i) => `${i} ${"x".repeat(85)}`).join("\n");

writeFileSync(at("a.txt"), "one\n");
writeFileSync(at("gbk.txt"), gbk);
writeFileSync(at("bin"), Buffer.from([1, 0, 2, 3, 0, 0, 0, 5]));
writeFileSync(at("big.log"), bigLines);
writeFileSync(at("wide.log"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(bigLines, "utf16le")]));
writeFileSync(join(outside, "secret"), "secret");
symlinkSync(join(outside, "secret"), at("out"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

describe("harness server integration: workspace files content routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-content" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-files"],
    });
    baseUrl = serverUrl(server);
    const created = await request<Record<string, any>>(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: { "content-type": "application/json", ...bearer },
      body: JSON.stringify({ path: workspaceRoot, title: "Content workspace" }),
    });
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(outside);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  const url = (query: string, id = workspaceId, route = "content") =>
    `${baseUrl}/workspaces/${id}/files/${route}?${query}`;
  const get = (query: string, headers: Record<string, string> = bearer, id = workspaceId, route = "content") =>
    request<Record<string, any>>(url(query, id, route), { headers });
  const put = (
    path: string,
    version: string,
    body: string | Buffer,
    headers: Record<string, string> = {},
    id = workspaceId
  ) =>
    request<Record<string, any>>(url(`path=${path}&version=${version}`, id), {
      method: "PUT",
      headers: { "content-type": "application/octet-stream", ...bearer, ...headers },
      body: body as any,
    });

  test("C52 content routes answer their statuses and the host guard stays", async () => {
    const read = await get("path=a.txt");
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ kind: "text", content: "one\n", eol: "lf", writable: true });
    expect((await get("path=..%2Fx")).status).toBe(400);
    expect((await get("path=a.txt", {})).status).toBe(401);
    expect((await get("path=out")).status).toBe(403);
    expect((await get("path=missing")).status).toBe(404);
    expect((await get("path=a.txt", bearer, "missing-workspace")).status).toBe(404);

    const version = read.body.version;
    const saved = await put("a.txt", version, "two\n");
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({
      path: "a.txt",
      version: sha(Buffer.from("two\n")),
      size: 4,
      encoding: "utf8",
      eol: "lf",
    });
    expect((await put("a.txt", version, "three\n")).status).toBe(409);
    expect((await put("a.txt", "", "three\n")).status).toBe(400);
    expect((await put("a.txt", saved.body.version, "x", { authorization: "Bearer no" })).status).toBe(401);
    expect((await put("out", sha(Buffer.from("secret")), "x")).status).toBe(403);
    expect((await put("a.txt", saved.body.version, "x", { origin: "http://evil.example" })).status).toBe(403);
    expect((await put("missing", saved.body.version, "x")).status).toBe(404);
    expect((await put("a.txt", saved.body.version, "x", {}, "missing-workspace")).status).toBe(404);
    expect((await put("a.txt", saved.body.version, Buffer.alloc(8388609, "a"))).status).toBe(413);
    expect((await put("bin", sha(readFileSync(at("bin"))), "x")).status).toBe(415);
    expect((await put("a.txt", saved.body.version, "x", { "content-type": "application/json" })).status).toBe(400);
    expect(readFileSync(at("a.txt"), "utf8")).toBe("two\n");

    const text = (await get("path=gbk.txt")).body;
    expect(text.encoding).toBe("gbk");
    expect(Buffer.byteLength(text.content, "utf8")).toBeGreaterThan(5242880);
    expect(text.content.startsWith(chinese)).toBe(true);
    const big = await put("gbk.txt", text.version, text.content);
    expect(big.status).toBe(200);
    expect(readFileSync(at("gbk.txt")).equals(gbk)).toBe(true);
    expect((await put("gbk.txt", big.body.version, "😀")).status).toBe(422);

    // Raw bytes stay refused everywhere else.
    for (const [method, path] of [
      ["POST", `/workspaces/${workspaceId}/files/create`],
      ["POST", `/workspaces/${workspaceId}/files/content`],
      ["PUT", `/workspaces/${workspaceId}/files/upload`],
      ["PUT", "/files/settings"],
      ["POST", `/workspaces/${workspaceId}/files/x/../content`],
    ]) {
      const refused = await request(`${baseUrl}${path}`, {
        method,
        headers: { "content-type": "application/octet-stream", ...bearer },
        body: "x",
      });
      expect([path, refused.status]).toEqual([path, 415]);
    }
  });

  test("C53 content pages join into the file", async () => {
    for (const [name, encoding] of [["big.log", "utf8"], ["wide.log", "utf16le-bom"]]) {
      expect((await get(`path=${name}`)).body.kind).toBe("too-large");
      let offset = 0;
      let text = "";
      for (;;) {
        const page = await get(`path=${name}&offset=${offset}`, bearer, workspaceId, "content/page");
        expect(page.status).toBe(200);
        expect(page.body.encoding.startsWith(encoding.slice(0, 5))).toBe(true);
        text += page.body.text;
        if (page.body.eof) break;
        expect(page.body.text.endsWith("\n")).toBe(true);
        offset = page.body.nextOffset;
      }
      expect(text).toBe(bigLines);
    }
    const page = (query: string, headers = bearer) =>
      get(query, headers, workspaceId, "content/page");
    expect((await page("path=big.log&offset=-1")).status).toBe(400);
    expect((await page("path=bin")).status).toBe(400);
    expect((await page("path=big.log", {} as any)).status).toBe(401);
    expect((await page("path=out")).status).toBe(403);
    expect((await page("path=missing")).status).toBe(404);
  });
});
