import "reflect-metadata";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RamAdapter } from "@decaf-ts/core/ram";
import { HookStore } from "../../../../plugins/hooks/src/backend/services/HookStore";
import { HookTrustStore } from "../../../../plugins/hooks/src/backend/services/HookTrustStore";
import { loadHookSources } from "../../../../plugins/hooks/src/backend/sources/load-sources";
import { scanLegacyHooks } from "../../../../plugins/hooks/src/backend/sources/legacy-hooks";
import { validateHookInput } from "../../../../plugins/hooks/src/shared/store";
import { DEFAULT_HOOKS_SETTINGS } from "../../../../plugins/hooks/src/shared/settings";
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from "vitest";

// The models only use `expose`, and the real package needs Nest's ESM build.
vi.mock("@decaf-ts/for-nest", () => ({ expose: () => () => undefined }));

const claude = (command: string, extra: Record<string, unknown> = {}) => ({
  hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command, ...extra }] }] },
});

describe("managed hooks", () => {
  const adapter = new RamAdapter({ user: "harness" }, "ram");
  let dir: string;
  let home: string;
  let workspace: string;
  let store: HookStore;
  let trust: HookTrustStore;
  const write = (path: string, value: unknown) => {
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
  };
  const load = (settings = DEFAULT_HOOKS_SETTINGS) =>
    loadHookSources({ settings, workspace, home, trustStore: trust });
  const commandsThatRun = async () =>
    (await load()).loaded.flatMap((source) => source.view.commands ?? []);

  beforeAll(async () => {
    await adapter.initialize();
  });

  beforeEach(async () => {
    store = new HookStore();
    trust = new HookTrustStore();
    for (const row of await store.list({})) await store.remove({}, row.id, trust);
    for (const row of await trust.list()) await trust.untrust(row.workspace, row.sourceId);
    dir = mkdtempSync(join(tmpdir(), "hook-store-"));
    home = join(dir, "home");
    workspace = join(dir, "ws");
    mkdirSync(home);
    mkdirSync(workspace);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const create = (command: string, enabled: boolean, root?: string) =>
    store.create(root ? { root } : {}, { event: "PreToolUse", matcher: "Bash", command }, { enabled, origin: "created", trust });

  it.each([
    [{ event: "Nope", command: "x" }, "invalidEvent"],
    [{ event: "Stop", command: "  " }, "badRequest"],
    [{ event: "Stop", command: "x".repeat(4097) }, "badRequest"],
    [{ event: "Stop", command: "x", timeoutSec: 0 }, "badRequest"],
    [{ event: "Stop", command: "x", timeoutSec: 601 }, "badRequest"],
    [{ event: "Stop", command: "x", timeoutSec: 1.5 }, "badRequest"],
    [{ event: "Stop", command: "x", matcher: "(" }, "invalidMatcher"],
    [{ event: "Stop", command: "x", dialect: "zsh" }, "badRequest"],
  ])("rejects %j", (input, code) => {
    expect(validateHookInput(input)).toMatchObject({ ok: false, code });
  });

  it("creates, switches, edits and deletes user hooks in the persistence", async () => {
    const made = await create("echo a", false);
    expect(made).toMatchObject({ ok: true });
    expect(await create("echo a", true)).toEqual({ ok: false, code: "duplicate" });
    expect(await store.userSources()).toEqual([]);

    const id = (made as any).value.id;
    expect(await store.update({}, id, { enabled: true }, trust)).toMatchObject({ ok: true });
    const [source] = await store.userSources();
    expect(source.parsed.events["PreToolUse"][0].hooks[0].command).toBe("echo a");

    const edited = await store.update({}, id, { command: "echo b", matcher: null, timeoutSec: 5 }, trust);
    expect(edited).toMatchObject({ ok: true, value: { command: "echo b", timeoutSec: 5, enabled: true } });
    expect(await store.update({}, id, { enabled: false }, trust)).toEqual({ ok: false, code: "notFound" });
    expect(await store.remove({}, (edited as any).value.id, trust)).toMatchObject({ ok: true });
    expect(await store.list({})).toEqual([]);
  });

  it("keeps concurrent writes", async () => {
    await Promise.all(["a", "b", "c"].map((command) => create(command, false)));
    expect(await store.list({})).toHaveLength(3);
  });

  it("keeps the run order of user hooks across a switch and an edit", async () => {
    for (const command of ["a", "b", "c"]) await create(command, true);
    const [first] = await store.list({});
    await store.update({}, first.id, { enabled: false }, trust);
    const [, second] = await store.list({});
    await store.update({}, second.id, { command: "b2" }, trust);
    expect((await store.list({})).map((row) => row.command)).toEqual(["a", "b2", "c"]);
  });

  it("switches a hand-written project hook where it is, keeping what it does not know", async () => {
    const file = join(workspace, ".harness", "settings.json");
    const document = {
      hooks: {
        PreToolUse: [
          { matcher: "Bash", hooks: [{ command: "one", timeout: 900 }, { command: "two" }] },
          { matcher: "Read", note: "no hooks list" },
        ],
        Later: "not a list",
      },
    };
    write(file, document);
    const [one] = await store.list({ root: workspace });
    expect(await store.update({ root: workspace }, one.id, { enabled: false }, trust)).toMatchObject({ ok: true });
    const expected = structuredClone(document) as any;
    expected.hooks.PreToolUse[0].hooks[0].enabled = false;
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(expected);
    // The edit dialog sends every field: with the same identity the row stays first.
    const full = { event: "PreToolUse", matcher: "Bash", command: "one", timeoutSec: 30, enabled: true };
    await store.update({ root: workspace }, one.id, full, trust);
    expect((await store.list({ root: workspace })).map((row) => row.command)).toEqual(["one", "two"]);
  });

  it.each([
    ["a handler whose type is not a text", { hooks: { PreToolUse: [{ hooks: [{ type: 5, command: "hidden" }] }] } }],
    ["a bare event map", { PreToolUse: [{ hooks: [{ command: "hidden" }] }] }],
  ])("lists on the trust card %s, as the runner reads it", async (_name, document) => {
    write(join(workspace, ".harness", "settings.json"), document);
    const state = await store.projectState(workspace, "settings.json", trust);
    expect(state!.commands).toEqual(["hidden"]);
    await trust.trust(workspace, "harness-project", state!.sha256);
    expect(await commandsThatRun()).toEqual(state!.commands);
    // A change through the screen keeps the bare hooks running and trusted.
    await create("added", true, workspace);
    expect(await commandsThatRun()).toEqual(["hidden", "added"]);
  });

  it("saves project hooks next to unrelated keys and never runs a switched-off one", async () => {
    const file = join(workspace, ".harness", "settings.json");
    write(file, { model: "x" });
    await trust.trust(workspace, "harness-project", "stale");
    await create("echo off", false, workspace);
    await create("echo on", true, workspace);
    expect(JSON.parse(readFileSync(file, "utf8")).model).toBe("x");
    // The file existed untrusted: an edit must not approve it.
    expect(await commandsThatRun()).toEqual([]);
    expect((await load()).sources).toContainEqual(expect.objectContaining({ id: "harness-project", status: "untrusted" }));
    const state = await store.projectState(workspace, "settings.json", trust);
    expect(state).toMatchObject({ trusted: false, commands: ["echo on"] });
    await trust.trust(workspace, "harness-project", state!.sha256);
    expect(await commandsThatRun()).toEqual(["echo on"]);
  });

  it("stays trusted across edits of a file that was absent or trusted", async () => {
    await create("echo one", true, workspace);
    await create("echo two", true, workspace);
    expect(await commandsThatRun()).toEqual(["echo one", "echo two"]);
  });

  it("never rewrites an unparseable file, nor writes outside the workspace", async () => {
    const file = join(workspace, ".harness", "settings.json");
    write(file, "{ nope");
    expect(await create("echo a", true, workspace)).toEqual({ ok: false, code: "operationFailed" });
    expect(readFileSync(file, "utf8")).toBe("{ nope");
    rmSync(join(workspace, ".harness"), { recursive: true });
    mkdirSync(join(dir, "outside"));
    symlinkSync(join(dir, "outside"), join(workspace, ".harness"));
    expect(await create("echo a", true, workspace)).toEqual({ ok: false, code: "operationFailed" });
  });

  it("never runs the user files of other tools, even from a saved configuration", async () => {
    write(join(home, ".claude", "settings.json"), claude("echo claude"));
    write(join(home, ".codex", "hooks.json"), claude("echo codex"));
    const settings = {
      ...DEFAULT_HOOKS_SETTINGS,
      sources: [
        { id: "user-claude-code", scope: "user" as const, dialect: "claude-code" as const, path: "~/.claude/settings.json" },
        { id: "mine", scope: "user" as const, dialect: "codex" as const, path: join(home, ".codex", "hooks.json") },
      ],
    };
    expect((await load(settings)).loaded).toEqual([]);
    expect(DEFAULT_HOOKS_SETTINGS.sources.map((source) => source.scope)).toEqual(["project"]);
  });

  it("lists candidates from both tools without running anything, skipping excluded files", async () => {
    write(join(home, ".claude", "settings.json"), claude("echo user", { timeout: 9 }));
    write(join(workspace, ".claude", "settings.json"), claude("echo running"));
    write(join(workspace, ".claude", "settings.local.json"), claude("echo local"));
    write(join(workspace, ".codex", "hooks.json"), claude("echo codex").hooks);
    const found = await scanLegacyHooks({
      home,
      projectRoot: workspace,
      exclude: new Set([join(workspace, ".claude", "settings.json")]),
    });
    expect(found.map((item) => [item.harness, item.command, item.timeoutSec])).toEqual([
      ["claude-code", "echo user", 9],
      ["claude-code", "echo local", undefined],
      ["codex", "echo codex", undefined],
    ]);
  });
});
