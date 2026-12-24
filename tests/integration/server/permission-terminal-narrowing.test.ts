import "reflect-metadata";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-narrow-ws-"));
// Outside the workspace and outside /tmp, which the sandbox replaces.
const outside = mkdtempSync("/var/tmp/harness-narrow-out-");
const TOKEN = "narrowing-human-token";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__APPROVAL__TOKEN = TOKEN;
delete process.env.HARNESS__SANDBOX__MODE;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: a terminal does not keep a wider mode", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";
  let registry: LibToolRegistry;
  let calls = 0;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "permission-terminal-narrowing" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [
        "@decaf-ts/harness-terminal",
        "@decaf-ts/harness-sandbox-bwrap",
      ],
    });
    base = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    const settings = await libService<any>("harness-terminal-settings");
    await settings.update({ agentTools: true });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    rmSync(outside, { recursive: true, force: true });
    delete process.env.HARNESS__APPROVAL__TOKEN;
  });

  const run = async (id: string, name: string, args: Record<string, unknown>) =>
    (await registry.execute(id, [{ id: `call-${++calls}`, name, args }]))[0];

  it("refuses to type into a terminal opened before the mode narrowed", async () => {
    const id = String(
      (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId
    );
    const select = (mode: string) =>
      postJson(
        `${base}/sessions/${id}/permission`,
        { mode },
        { "x-harness-approval-token": TOKEN }
      );
    await select("full");
    const open = async () =>
      (await run(id, "terminal_create", { title: "t", command: "" })).meta.uuid;
    const send = (uuid: string, file: string) =>
      run(id, "terminal_send", {
        uuid,
        text: `echo x > ${join(outside, file)}`,
        submit: true,
      });
    const unconfined = await open();
    await select("auto");
    const refused = await send(unconfined, "escaped");
    expect(refused.content).toContain("sandbox mode changed");
    expect(refused.isError).toBe(true);
    const confined = await send(await open(), "confined");
    expect(confined.error).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(existsSync(join(outside, "escaped"))).toBe(false);
    expect(existsSync(join(outside, "confined"))).toBe(false);
  });
});
