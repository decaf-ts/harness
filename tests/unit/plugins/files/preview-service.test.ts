import "reflect-metadata";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FilePreviewService } from "../../../../plugins/files/src/backend/services/FilePreviewService";
import "../../../../plugins/files/src/backend/services/FileOpenService";
import { isFilesPreviewRequest } from "../../../../src/backend/plugins/PluginHttpRegistry";
import { testWorkspace, type TestWorkspace } from "./content-support";
import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";

describe("HTML preview tickets", () => {
  let ws: TestWorkspace;
  const service = new FilePreviewService();
  const segments = (url: string): string[] => url.split("/").slice(2);
  const read = async (ticket: string, rest: string): Promise<string> => {
    const file = await service.open(ticket, rest);
    const chunks: Buffer[] = [];
    for await (const chunk of file.stream) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString();
  };

  beforeAll(async () => {
    ws = await testWorkspace();
    await mkdir(join(ws.root, "site", "css"), { recursive: true });
    await writeFile(join(ws.root, "site", "my page.html"), "<p>hi</p>");
    await writeFile(join(ws.root, "site", "css", "a.css"), "p{}");
    await writeFile(join(ws.root, "shared.css"), "a{}");
    await writeFile(join(ws.outside, "out.txt"), "no");
    await symlink(join(ws.outside, "out.txt"), join(ws.root, "site", "leak.txt"));
  });
  afterAll(() => ws.dispose());
  afterEach(() => vi.restoreAllMocks());

  it("serves the file and its assets, above its folder too, under an unguessable ticket", async () => {
    const { url } = await service.issue(ws.id, { path: "site/my page.html" });
    const [ticket, ...rest] = segments(url);
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rest).toEqual(["site", "my%20page.html"]);
    expect(await read(ticket, rest.join("/"))).toBe("<p>hi</p>");
    expect(await read(ticket, "site/css/a.css")).toBe("p{}");
    // What a browser resolves `../shared.css` of the page to.
    expect(await read(ticket, "shared.css")).toBe("a{}");
    expect(isFilesPreviewRequest("GET", `${url}?v=2`)).toBe(true);
  });

  it("refuses a missing, wrong or expired ticket", async () => {
    const [ticket] = segments((await service.issue(ws.id, { path: "site/my page.html" })).url);
    await expect(service.open("", "site/css/a.css")).rejects.toMatchObject({ code: 404 });
    await expect(service.open("x".repeat(43), "site/css/a.css")).rejects.toMatchObject({ code: 404 });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 16 * 60_000);
    await expect(service.open(ticket, "site/css/a.css")).rejects.toMatchObject({ code: 404 });
  });

  it("refuses a path outside the workspace and a link that leaves it", async () => {
    const [ticket] = segments((await service.issue(ws.id, { path: "site/my page.html" })).url);
    for (const rest of ["../out.txt", "%2e%2e/out.txt", "site%2F..%2F..%2Fout.txt", ""]) {
      await expect(service.open(ticket, rest)).rejects.toMatchObject({ code: expect.any(Number) });
    }
    await expect(service.open(ticket, "site/leak.txt")).rejects.toMatchObject({ code: 403 });
  });

  it("exempts only a read of the ticket route from the token", () => {
    const url = `/files-preview/${"a".repeat(43)}/x.css`;
    expect(isFilesPreviewRequest("HEAD", url)).toBe(true);
    for (const [method, path] of [
      ["POST", url],
      ["GET", "/files-preview/short/x.css"],
      ["GET", `/files-preview/${"a".repeat(43)}`],
      ["GET", `/files-preview/${"a".repeat(43)}/../workspaces`],
      ["GET", `/files-preview/${"a".repeat(43)}/%2e%2e/x`],
      ["GET", `/workspaces/w1/files/content?path=a`],
    ]) {
      expect(isFilesPreviewRequest(method, path)).toBe(false);
    }
  });
});
