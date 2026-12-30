import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { request } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const USAGE_PLUGIN = "@decaf-ts/harness-usage";
// A configuration written before the rename names this package. The check C33
// excludes this file from its search exactly because the old name lives here.
const OLD_PACKAGE = "@decaf-ts/harness-cost";

describe("the usage plugin answers by its own name", () => {
  let root: string;
  let server: ServerLife;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-usage-plugin-"));
    server = await startServer(root, { PLUGINS__ENABLED__0: OLD_PACKAGE });
  });

  afterAll(async () => {
    await server.close();
    await removeDir(root);
  });

  it("C37 starts with the old name in the configuration", async () => {
    const { status, body } = await request<any[]>(`${server.url}/plugins`);
    expect(status).toBe(200);
    const usage = body.find((plugin) => plugin.name === USAGE_PLUGIN);
    expect(usage).toMatchObject({ id: "usage", enabled: true });
    expect(body.some((plugin) => plugin.name === OLD_PACKAGE)).toBe(false);
  });

  it("C38 keeps the ids of its contributions", async () => {
    const { status, body } = await request<any>(
      `${server.url}/plugins/ui-contributions`
    );
    expect(status).toBe(200);
    expect(body.pages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "usage", path: "/usage" }),
      ])
    );
    expect(body.byKind.usageWidget).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "usage.by-model" }),
        expect.objectContaining({ id: "usage.by-agent" }),
      ])
    );
  });
});
