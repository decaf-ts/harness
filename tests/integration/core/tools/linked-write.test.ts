import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import {
  lstat,
  mkdir,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { PermissionPresetService } from "../../../../src/backend/core/interaction/PermissionPresetService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ApprovalBrokerService } from "../../../../src/backend/core/tools/ApprovalBrokerService";
import { FileSystemService } from "../../../../src/backend/core/tools/FileSystemService";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  FsEditTool,
  FsWriteTool,
} from "../../../../src/backend/core/tools/builtin/fs.tool";
import { PatchTool } from "../../../../src/backend/core/tools/builtin/patch.tool";
import { StrReplaceTool } from "../../../../src/backend/core/tools/builtin/str-replace.tool";
import { TOOL_PRE_EXECUTE_EVENT } from "../../../../src/backend/core/tools/pipeline";
import { removeDir, tempDir } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Real tools, presets, broker and files: a write that a link takes out of the workspace. */
describe("integration: a write through a link that leaves the workspace", () => {
  let base: string;
  let workspace: string;
  let outside: string;
  let data: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let presets: PermissionPresetService;
  let broker: ApprovalBrokerService;
  let sandbox: SandboxPolicyService;
  let registry: ToolRegistry;
  let sessionId: string;
  let aliases: string[];
  let disposers: Array<() => void>;
  let calls = 0;

  beforeEach(async () => {
    base = await realpath(await tempDir("harness-linked-write-"));
    workspace = join(base, "workspace");
    outside = join(base, "outside");
    data = join(base, "data");
    for (const folder of [workspace, outside, data]) await mkdir(folder);
    bus = new EventBus();
    bus.clear();
    aliases = [`linked-sessions-${randomUUID()}`, `linked-presets-${randomUUID()}`];
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: aliases[0] });
    presets = new PermissionPresetService();
    await presets.initialize({ adapter: "ram", alias: aliases[1] });
    presets.humanWidening = true;
    sandbox = new SandboxPolicyService();
    sandbox.configure({
      defaultMode: "workspace-write",
      workspaceRoot: workspace,
      protectedRoots: [data],
    });
    broker = new ApprovalBrokerService();
    broker.clear();
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "ask",
      workspaceRoot: workspace,
      maxConcurrent: 1,
      approvalPolicy: (payload) => presets.authorize(payload),
      approvalHandler: (request) => broker.handle(request),
    });
    disposers = [
      new FsWriteTool({ workspaceRoot: workspace }),
      new FsEditTool({ workspaceRoot: workspace }),
      new StrReplaceTool({ workspaceRoot: workspace }),
      new PatchTool({ workspaceRoot: workspace }),
    ].map((tool) => registry.register(tool));
    sessionId = (await sessions.createSession({ title: "links" })).sessionId;
  });

  afterEach(async () => {
    for (const dispose of disposers) dispose();
    registry.configure({ approvalPolicy: undefined, approvalHandler: undefined });
    broker.clear();
    bus.clear();
    presets.humanWidening = false;
    await presets.dispose();
    await sandbox.dispose();
    for (const alias of aliases) {
      try {
        Adapter.unregister(alias);
      } catch {
        // The preset service already released its own.
      }
    }
    await removeDir(base);
  });

  const at = (...path: string[]) => join(workspace, ...path);
  const link = (to: string, name: string) => symlink(to, at(name));
  const run = (name: string, args: Record<string, unknown>, id = sessionId) =>
    registry
      .execute(id, [{ id: `call-${++calls}`, name, args }])
      .then((results) => results[0]);
  const write = (path: string, content = "new", id = sessionId) =>
    run("fs_write", { path, content }, id);
  async function asked() {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const [request] = broker.pending();
      if (request) return request;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("no approval was asked");
  }
  async function answer(approved: boolean, reason?: string) {
    const request = await asked();
    await broker.respond(request.id, {
      approved,
      actor: "person",
      ...(reason ? { reason } : {}),
    } as any);
    return request;
  }
  /** The call fails and nobody was asked. */
  async function refused(call: Promise<any>) {
    const before = broker.list().length;
    const result = await Promise.race([
      call,
      new Promise<undefined>((resolve) => setTimeout(resolve, 2000)),
    ]);
    expect(broker.list().length).toBe(before);
    expect(result?.isError).toBe(true);
    return result;
  }

  it("creates the file at the place that was shown, once, and asks again", async () => {
    await link(join(outside, "new"), "link");
    const first = write("link", "one");
    const request = await answer(true);
    expect(request.reason).toContain('"link"');
    expect(request.reason).toMatch(new RegExp(`^This would create the file "${join(outside, "new")}"`));
    const result = await first;
    expect(result.isError).toBe(false);
    expect(result.content).toContain(join(outside, "new"));
    expect(readFileSync(join(outside, "new"), "utf8")).toBe("one");
    expect((await lstat(at("link"))).isSymbolicLink()).toBe(true);
    expect(await readdir(outside)).toEqual(["new"]);

    const second = write("link", "two");
    expect((await answer(false)).reason).toContain("change the file");
    expect((await second).isError).toBe(true);
    expect(readFileSync(join(outside, "new"), "utf8")).toBe("one");
  });

  it("follows a link in a parent folder, a chain, and a `..` after a link", async () => {
    await mkdir(join(outside, "sub"));
    await link(join(outside, "missing"), "folder");
    await link(at("second"), "first");
    await link(join(outside, "chained"), "second");
    await link(join(outside, "sub"), "dir");
    await link("dir/../climbed", "climb");
    for (const [path, real] of [
      ["folder/deep/file", "missing/deep/file"],
      ["first", "chained"],
      ["climb", "climbed"],
    ]) {
      const call = write(path, path);
      expect((await answer(true)).reason).toContain(`"${join(outside, real)}"`);
      expect((await call).isError).toBe(false);
      expect(readFileSync(join(outside, real), "utf8")).toBe(path);
    }
    expect(existsSync(at("climbed"))).toBe(false);
  });

  it("asks the same way for a file that exists outside, in each tool of one file", async () => {
    await writeFile(join(outside, "file"), "a");
    await link(join(outside, "file"), "link");
    const edit = run("fs_edit", { path: "link", old_string: "a", new_string: "b" });
    expect((await answer(true)).reason).toContain("change the file");
    expect((await edit).isError).toBe(false);
    const replace = run("str_replace", { path: "link", old_str: "b", new_str: "c" });
    await answer(true);
    expect((await replace).isError).toBe(false);
    expect(readFileSync(join(outside, "file"), "utf8")).toBe("c");
  });

  it("asks nothing for a link that ends inside, and refuses a loop", async () => {
    await mkdir(at("real"));
    await link(at("real"), "inside");
    await link("real/later", "later");
    await link(at("b"), "a");
    await link(at("a"), "b");
    expect((await write("inside/file")).isError).toBe(false);
    expect((await write("later")).isError).toBe(false);
    expect(broker.list()).toHaveLength(0);
    expect(readFileSync(at("real/file"), "utf8")).toBe("new");
    // The link stays and the file it leads to is written, before and after it exists.
    expect((await write("later", "again")).isError).toBe(false);
    expect(readFileSync(at("real/later"), "utf8")).toBe("again");
    expect((await lstat(at("later"))).isSymbolicLink()).toBe(true);
    expect((await refused(write("a"))).content).toContain("too many links");
  });

  it("writes nothing on Deny and gives the model the note", async () => {
    await link(join(outside, "new"), "link");
    const call = write("link");
    await answer(false, "use notes/ instead");
    const result = await call;
    expect(result.isError).toBe(true);
    expect(result.content).toContain("did not allow");
    expect(result.content).toContain("use notes/ instead");
    expect(await readdir(outside)).toEqual([]);
    expect((await lstat(at("link"))).isSymbolicLink()).toBe(true);
  });

  it("writes nowhere when the link changed between the question and the write", async () => {
    await link(join(outside, "new"), "link");
    for (const other of [join(outside, "other"), at("inside")]) {
      const call = write("link");
      await asked();
      await rm(at("link"));
      await link(other, "link");
      await answer(true);
      const result = await call;
      expect(result.isError).toBe(true);
      expect(result.content).toContain("no longer leads");
      expect(await readdir(outside)).toEqual([]);
      expect(existsSync(at("inside"))).toBe(false);
      await rm(at("link"));
      await link(join(outside, "new"), "link");
    }
  });

  it("writes to the place that was shown also when the mode became full meanwhile", async () => {
    await link(join(outside, "new"), "link");
    const call = write("link");
    await asked();
    await presets.select(sessionId, "danger-full-access");
    await answer(true);
    expect((await call).isError).toBe(false);
    expect(readFileSync(join(outside, "new"), "utf8")).toBe("new");
    expect((await lstat(at("link"))).isSymbolicLink()).toBe(true);
  });

  it("refuses the data of the server behind a link, and a loop, without asking in any mode", async () => {
    await link(join(data, "new"), "dangling");
    await link(data, "folder");
    await link(at("loop"), "loop");
    for (const preset of ["ask", "workspace-write", "auto"]) {
      await presets.select(sessionId, preset);
      expect((await refused(write("dangling"))).isError).toBe(true);
      expect((await refused(write("folder/file"))).isError).toBe(true);
      expect((await refused(write("loop"))).content).toContain("too many links");
    }
    expect(await readdir(data)).toEqual([]);
  });

  it("refuses a folder of the server data whose name starts with two dots", async () => {
    await mkdir(join(data, "..d"));
    await link(join(data, "..d", "f"), "dots");
    await refused(write("dots"));
    expect(await readdir(join(data, "..d"))).toEqual([]);
    await mkdir(at("..own"));
    expect((await write("..own/file")).isError).toBe(false);
  });

  it("refuses a system or secret place behind a link without asking", async () => {
    const before = process.env.HOME;
    process.env.HOME = join(base, "home");
    try {
      // `.ssh` is itself a link, as with a folder of dotfiles.
      await mkdir(join(base, "home", ".aws"), { recursive: true });
      await mkdir(join(base, "dotfiles"));
      await symlink(join(base, "dotfiles"), join(base, "home", ".ssh"));
      for (const [name, target] of [
        ["keys", join(base, "home", ".ssh", "authorized_keys")],
        ["aws", join(base, "home", ".aws", "credentials")],
        ["harness", join(base, "home", ".decaf-harness", "harness.patch.json")],
        ["system", "/etc/harness-linked-write-test"],
      ]) {
        await link(target, name);
        await refused(write(name));
        expect(existsSync(target)).toBe(false);
      }
    } finally {
      if (before === undefined) delete process.env.HOME;
      else process.env.HOME = before;
    }
  });

  it("shows a name that tries to forge the question as plain text", async () => {
    const forged = "a\u202e\u009b\u2028\u200b\u{e0041}";
    await link(join(outside, forged), forged);
    const call = write(forged);
    const { reason } = await answer(false);
    const { content } = await call;
    for (const text of [reason!, content]) {
      expect(text).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
      expect(text).toContain("a\\u202e\\u009b\\u2028\\u200b\\udb40\\udc41");
    }
    expect(reason!.indexOf(outside)).toBeLessThan(reason!.indexOf("The path"));
  });

  it("asks nothing when the write cannot work: a folder, or no file to edit", async () => {
    await link(outside, "folder");
    await link(join(outside, "new"), "missing");
    await refused(write("folder"));
    await refused(run("fs_edit", { path: "missing", old_string: "a", new_string: "b" }));
  });

  it("refuses after Allow when the parent became narrower meanwhile", async () => {
    await link(join(outside, "new"), "link");
    for (const narrower of ["read-only", "ask"]) {
      await presets.select(sessionId, "danger-full-access");
      const child = await sessions.createSession({
        parentSessionId: sessionId,
        origin: "subagent",
      } as any);
      await presets.select(child.sessionId, "workspace-write");
      const call = write("link", "x", child.sessionId);
      await asked();
      await presets.select(sessionId, narrower);
      await answer(true);
      expect((await call).isError).toBe(true);
      expect(await readdir(outside)).toEqual([]);
    }
  });

  it("refuses read-only, a child of a confined parent and a path written outside", async () => {
    await link(join(outside, "new"), "link");
    const child = await sessions.createSession({
      parentSessionId: sessionId,
      origin: "subagent",
    } as any);
    expect((await refused(write("link", "x", child.sessionId))).content).toContain("parent");
    expect((await refused(write(join(outside, "straight")))).content).toContain("escapes");
    expect((await refused(write("../outside/straight"))).content).toContain("escapes");
    await presets.select(sessionId, "read-only");
    const readOnly = write("link");
    // The prompt of the read-only preset itself, which offers no place outside.
    expect((await answer(true)).reason ?? "").not.toContain(outside);
    expect((await readOnly).content).toContain("read-only mode");
    expect(await readdir(outside)).toEqual([]);
  });

  it("refuses when nobody can answer: no handler, guard never, no policy", async () => {
    await link(join(outside, "new"), "link");
    await presets.select(sessionId, "auto");
    for (const guardMode of ["auto", "ask"] as const) {
      registry.configure({ guardMode, approvalHandler: undefined });
      await refused(write("link"));
    }
    registry.configure({
      guardMode: "never",
      approvalHandler: (request) => broker.handle(request),
    });
    await refused(write("link"));
    registry.configure({ guardMode: "auto", approvalPolicy: undefined });
    await refused(write("link"));
    broker.configure({ timeoutMs: 50 });
    try {
      registry.configure({
        guardMode: "ask",
        approvalPolicy: (payload) => presets.authorize(payload),
      });
      expect((await write("link")).isError).toBe(true);
    } finally {
      broker.configure({ timeoutMs: 300_000 });
    }
    expect(await readdir(outside)).toEqual([]);
  });

  it("asks in every confined mode, also under guard auto and when a hook asks too", async () => {
    await link(join(outside, "new"), "link");
    for (const preset of ["ask", "workspace-write", "auto"]) {
      await presets.select(sessionId, preset);
      for (const guardMode of ["auto", "ask"] as const) {
        registry.configure({ guardMode });
        // After the guard, which `configure` registers again.
        const dispose = bus.register(TOOL_PRE_EXECUTE_EVENT, "bail", (payload: any) => {
          payload.ask = { reason: "a hook asks" };
          return undefined;
        });
        const call = write("link");
        const { reason } = await answer(false);
        expect(reason).toContain(join(outside, "new"));
        expect(reason).toContain("a hook asks");
        expect((await call).isError).toBe(true);
        dispose();
      }
    }
    expect(await readdir(outside)).toEqual([]);
  });

  it("keeps full access as it was: no question, and the link is replaced", async () => {
    await link(join(outside, "new"), "link");
    await presets.select(sessionId, "danger-full-access");
    expect((await write("link")).isError).toBe(false);
    expect(broker.list()).toHaveLength(0);
    expect(await readdir(outside)).toEqual([]);
    expect((await lstat(at("link"))).isFile()).toBe(true);
  });

  it("replaces a loop of links in full access, as before", async () => {
    await link(at("loop"), "loop");
    await presets.select(sessionId, "danger-full-access");
    expect((await write("loop")).isError).toBe(false);
    expect((await lstat(at("loop"))).isFile()).toBe(true);
  });

  it("writes the path that was checked when a link or a folder changes before the write", async () => {
    await mkdir(at("real"));
    await mkdir(at("kept"));
    await link("real/file", "link");
    const original = FileSystemService.prototype.write;
    const swapBefore = (swap: () => Promise<void>) =>
      vi
        .spyOn(FileSystemService.prototype, "write")
        .mockImplementationOnce(async function (this: FileSystemService, ...args) {
          await swap();
          return original.apply(this, args);
        });
    try {
      swapBefore(async () => {
        await rm(at("link"));
        await link("kept/file", "link");
      });
      expect((await write("link")).isError).toBe(false);
      expect(readFileSync(at("real/file"), "utf8")).toBe("new");
      swapBefore(async () => {
        await rm(at("real"), { recursive: true });
        await link(at("kept"), "real");
      });
      expect((await write("real/file")).isError).toBe(true);
      expect(await readdir(at("kept"))).toEqual([]);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("keeps only the folder of the session writable when the home is inside the workspace", async () => {
    const home = at(".harness");
    const own = `.harness/sessions/${sessionId}`;
    sandbox.configure({
      protectedRoots: [home],
      persistenceRoot: join(home, "data"),
    });
    expect((await write(`${own}/note`)).isError).toBe(false);
    for (const path of ["harness.patch.json", "plugins/x", "made-later/x", "data/x", "sessions/other/x"]) {
      await refused(write(`.harness/${path}`));
    }
    // A link in place of the folder opens nothing.
    await rm(at(own), { recursive: true });
    await mkdir(join(home, "plugins"));
    await link(join(home, "plugins"), own);
    await refused(write(`${own}/x`));
    await rm(at(own));
    // The home may be the persistence root itself.
    sandbox.configure({ persistenceRoot: home });
    await refused(write(`${own}/note`));
    expect(await readdir(join(home, "plugins"))).toEqual([]);
  });

  it("refuses a patch of several files through such a link", async () => {
    await link(join(outside, "new"), "link");
    await presets.select(sessionId, "auto");
    const input = "*** Begin Patch\n*** Add File: link\n+x\n*** End Patch";
    expect((await refused(run("apply_patch", { input }))).content).toContain("outside");
    expect(await readdir(outside)).toEqual([]);
  });

  it("asks for a linked write in a conversation created after the mode was chosen", async () => {
    const unsaved = "session-not-saved-yet";
    await presets.select(unsaved, "ask");
    await sessions.createSession({
      sessionId: unsaved,
      title: "Mode chosen first",
    });
    await link(join(outside, "new"), "link");
    const call = write("link", "new", unsaved);
    const request = await answer(true);
    expect(request.reason).toContain('"link"');
    expect(request.reason).toContain(join(outside, "new"));
    const result = await call;
    expect(result.isError).toBe(false);
    expect(readFileSync(join(outside, "new"), "utf8")).toBe("new");
  });
});
