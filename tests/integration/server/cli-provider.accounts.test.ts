import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { installFakeClaude, type FakeClaude } from "./fixtures/fake-claude";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

describe("a CLI among the accounts, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife | undefined;
  const config = process.env.CLAUDE_CONFIG_DIR;

  // The server must see no login of this computer, only the one of the fake.
  beforeAll(() => delete process.env.CLAUDE_CONFIG_DIR);
  afterAll(() => {
    if (config !== undefined) process.env.CLAUDE_CONFIG_DIR = config;
  });

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-"));
    mkdirSync(join(root, "home"));
    fake = installFakeClaude(join(root, "bin"));
    server = await startServer(root, { PATH: fake.searchPath, HOME: join(root, "home") });
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    await removeDir(root);
  });

  const accounts = async () =>
    (await request<{ accounts: Array<Record<string, unknown>> }>(`${server!.url}/usage/accounts`)).body.accounts;

  it("C59 lists the program with the accounts", async () => {
    // Off, it is in no list and has no account of its own.
    expect(await accounts()).toEqual([]);
    expect((await request(`${server!.url}/usage/accounts/claude-cli`)).status).toBe(404);

    await putJson(`${server!.url}/cli/claude`, { on: true });
    const [account, ...others] = await accounts();
    expect(others).toEqual([]);
    expect(account).toMatchObject({
      id: "claude-cli",
      label: "Claude Code",
      kind: "cli",
      status: "ok",
      plan: "max",
      stale: false,
      windows: [{ kind: "5h" }, { kind: "week" }, { kind: "week", model: "Large" }],
    });
    const one = await request(`${server!.url}/usage/accounts/claude-cli`);
    expect([one.status, one.body]).toEqual([200, account]);
    // The program was asked, and no message was sent to a model.
    expect(fake.received().map(({ type }) => type)).not.toContain("user");
  });
});
