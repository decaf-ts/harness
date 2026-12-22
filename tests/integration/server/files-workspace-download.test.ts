import "reflect-metadata";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { FILES_PLUGIN } from "./files-server-support";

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

jest.setTimeout(90000);

describe("harness server integration: workspace files download route", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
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
});
