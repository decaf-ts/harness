import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService, Repository } from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { CustomCommandRecord } from "../../../../plugins/commands/src/backend/models/CustomCommandRecord";
import { CustomCommandService } from "../../../../plugins/commands/src/backend/custom.service";
import { commandHost } from "../../../../src/backend/server/services/commandSource";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

let store: string;
let adapter: HarnessFilesystemAdapter;
let root: string;
let sent: Array<[string, string]>;
let service: CustomCommandService;
const alias = `custom-commands-${randomUUID()}`;

beforeAll(async () => {
  store = await mkdtemp(join(tmpdir(), "custom-command-records-"));
  adapter = new HarnessFilesystemAdapter(
    { user: "harness", rootDir: store, watch: false },
    alias
  );
  await adapter.initialize();
  Adapter.setCurrent(alias);
  Repository.forModel(CustomCommandRecord, alias);
});
afterAll(async () => {
  await adapter.shutdown();
  Adapter.unregister(alias);
  await rm(store, { recursive: true, force: true });
});

const records = async (): Promise<CustomCommandRecord[]> =>
  (await ModelService.forModel<
    CustomCommandRecord,
    ModelService<CustomCommandRecord>
  >(CustomCommandRecord)
    .select()
    .execute()) as CustomCommandRecord[];

beforeEach(async () => {
  for (const row of await records()) {
    await ModelService.forModel<
      CustomCommandRecord,
      ModelService<CustomCommandRecord>
    >(CustomCommandRecord).delete(row.id);
  }
  root = await mkdtemp(join(tmpdir(), "custom-command-service-"));
  for (const id of ["a", "b"]) await mkdir(join(root, id));
  sent = [];
  service = new CustomCommandService().configure({
    host: {
      ...commandHost(new ContributionRegistry()),
      folder: join(root, "home", "commands"),
    },
    home: join(root, "user"),
    workspaces: {
      list: async () =>
        ["a", "b"].map((id) => ({
          workspaceId: id,
          title: id.toUpperCase(),
          path: join(root, id),
          sessionIds: [`session-${id}`],
        })),
    },
    sessions: {
      sendMessage: async (sessionId: string, content: string) => {
        sent.push([sessionId, content]);
      },
    },
  });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const global = (name: string, prompt: string) =>
  service.create({ scope: "global", name, prompt });
const inA = (name: string, prompt: string) =>
  service.create({ scope: "project", project: "a", name, prompt });
const put = async (path: string, content: string) => {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
};

describe("CustomCommandService", () => {
  it("keeps both commands of a name, and runs the chosen one in its workspace only", async () => {
    await global("hello", "global $1");
    await inA("hello", "project $1");
    await inA("only-a", "x");
    expect((await service.available("session-a")).map((row) => row.id)).toEqual([
      "project:a:hello",
      "project:a:only-a",
      "global:hello",
    ]);
    expect((await service.available("session-b")).map((row) => row.id)).toEqual([
      "global:hello",
    ]);
    // a conversation without a session takes the workspace given
    expect(await service.available(undefined, "a")).toHaveLength(3);
    const run = async (session: string, id?: string) =>
      (await service.expand(session, "/hello you", id)).prompt;
    expect(await run("session-a")).toContain("project you");
    expect(await run("session-a", "global:hello")).toContain("global you");
    expect(await run("session-b")).toContain("global you");
    await expect(run("session-b", "project:a:hello")).rejects.toMatchObject({
      name: "projectScopeMismatch",
    });
    await expect(service.expand("session-b", "/only-a")).rejects.toMatchObject({
      name: "projectScopeMismatch",
    });
    await service.send("session-a", "/hello you", "global:hello");
    expect(sent).toEqual([
      [
        "session-a",
        "Run custom command /hello.\nCommand source: global/created.\nglobal you",
      ],
    ]);
  });

  it("edits only what it created, and switches any command", async () => {
    const hand = join(root, "a", ".harness", "commands", "hand.md");
    await put(hand, "by hand");
    await expect(service.get("project:a:hand")).rejects.toMatchObject({
      name: "readOnly",
    });
    await expect(
      service.update({ id: "project:a:hand", prompt: "y" })
    ).rejects.toMatchObject({ name: "readOnly" });
    // listing keeps nothing; the switch writes a record and not the file
    expect(await records()).toEqual([]);
    await service.toggle({ id: "project:a:hand", enabled: false });
    expect((await service.list("project", "a")).commands[0]).toMatchObject({
      enabled: false,
      origin: "file",
    });
    expect(await service.available("session-a")).toEqual([]);
    expect(await readFile(hand, "utf8")).toBe("by hand");
    // the preview reads any listed row, by id only
    expect(await service.source("project:a:hand")).toEqual({
      id: "project:a:hand",
      path: hand,
      content: "by hand",
    });
    await expect(service.source("project:a:../secret")).rejects.toMatchObject({ name: "notFound" });

    const { id } = await inA("mine", "one");
    await service.update({ id, description: "d", prompt: "two" });
    expect(await service.get(id)).toMatchObject({
      description: "d",
      prompt: "two",
    });
    await service.delete(id);
    await expect(service.get(id)).rejects.toMatchObject({ name: "notFound" });
    expect((await records()).map((row) => row.id)).toEqual(["project:a:hand"]);
  });

  it("prefers the created file of a name and reports the other", async () => {
    const dir = join(root, "home", "commands");
    await put(join(dir, "a", "twice.md"), "first");
    await put(join(dir, "b", "twice.md"), "second");
    await global("go", "created");
    await put(join(dir, "0", "go.md"), "nested");
    const { commands, diagnostics } = await service.list("global");
    expect(commands.map((row) => [row.name, row.origin])).toEqual([
      ["go", "created"],
      ["twice", "file"],
    ]);
    expect(diagnostics.map((entry) => entry.code)).toEqual([
      "duplicate",
      "duplicate",
    ]);
  });

  it("never overwrites a file, never writes outside the workspace, leaves nothing behind", async () => {
    const taken = join(root, "home", "commands", "kept.md");
    await put(taken, "");
    await expect(global("kept", "x")).rejects.toMatchObject({
      name: "nameTaken",
    });
    expect(await readFile(taken, "utf8")).toBe("");
    await expect(global("big", "a".repeat(100_001))).rejects.toMatchObject({
      name: "tooLarge",
    });
    await mkdir(join(root, "elsewhere"));
    await symlink(join(root, "elsewhere"), join(root, "a", ".harness"));
    await expect(inA("out", "x")).rejects.toMatchObject({
      name: "pathOutsideAllowed",
    });
    await expect(
      lstat(join(root, "elsewhere", "commands"))
    ).rejects.toMatchObject({ code: "ENOENT" });
    expect(await records()).toEqual([]);
  });

  it("forgets a file removed outside the app and refuses one changed since listed", async () => {
    const { id } = await global("mine", "ours");
    const path = join(root, "home", "commands", "mine.md");
    await writeFile(path, "edited by hand");
    await expect(
      service.update({ id, prompt: "x" })
    ).rejects.toMatchObject({ name: "changedOnDisk" });
    await expect(service.delete(id)).rejects.toMatchObject({
      name: "changedOnDisk",
    });
    // listing sees the edit: still ours
    expect((await service.list("global")).commands[0].origin).toBe("created");
    await service.update({ id, prompt: "x" });

    await rm(path);
    await service.list("global");
    expect(await records()).toEqual([]);
    await writeFile(path, "the user's own");
    // not ours: no edit
    await expect(service.update({ id, prompt: "x" })).rejects.toMatchObject({
      name: "readOnly",
    });
    expect(await readFile(path, "utf8")).toBe("the user's own");
  });

  it("deletes a file of any origin of its folders, and of a link only the link", async () => {
    const dir = join(root, "home", "commands");
    const source = join(root, "user", ".claude", "commands", "linked.md");
    await put(source, "---\ndescription: l\n---\nbody");
    await put(join(dir, "hand.md"), "by hand");
    await put(join(dir, "copy.md"), "---\nimported-from: claude-code\n---\ncopied");
    await symlink(source, join(dir, "linked.md"));
    const rows = (await service.list("global")).commands;
    expect(rows.map((row) => [row.name, row.origin])).toEqual([
      ["copy", "copy"],
      ["hand", "file"],
      ["linked", "symlink"],
    ]);
    // a switched one has a record, which goes with it
    await service.toggle({ id: "global:hand", enabled: false });

    for (const row of rows) await service.delete(row.id);
    expect((await service.list("global")).commands).toEqual([]);
    expect(await records()).toEqual([]);
    await expect(lstat(join(dir, "linked.md"))).rejects.toThrow();
    expect(await readFile(source, "utf8")).toContain("body");
    await expect(service.delete("global:../linked")).rejects.toMatchObject({ name: "notFound" });
  });

  it("skips a project file that leads outside its workspace", async () => {
    await put(join(root, "secret"), "TOKEN=1");
    const dir = join(root, "a", ".harness", "commands");
    await mkdir(dir, { recursive: true });
    await symlink(join(root, "secret"), join(dir, "env.md"));
    const { commands, diagnostics } = await service.list("project", "a");
    expect(commands).toEqual([]);
    expect(diagnostics.map((entry) => entry.code)).toEqual(["outsideWorkspace"]);
    await expect(service.source("project:a:env")).rejects.toMatchObject({ name: "notFound" });
    expect(await service.available("session-a")).toEqual([]);
    await expect(service.expand("session-a", "/env")).rejects.toMatchObject({
      name: "notFound",
    });
  });

  it("answers a refused command as an error result", async () => {
    await inA("only-a", "x");
    expect(await service.send("session-b", "/only-a", "project:a:only-a")).toEqual({
      kind: "error",
      text: expect.stringContaining("belongs to another project"),
    });
    expect(sent).toEqual([]);
  });

  it("marks a built-in name and one another plugin declared", async () => {
    const contributions = new ContributionRegistry();
    contributions.register({ kind: "command", id: "x.taken", data: { name: "taken" } } as never);
    service.configure({
      ...service["deps"],
      host: { ...commandHost(contributions), folder: join(root, "home", "commands") },
    });
    await global("goal", "x");
    await global("taken", "x");
    const { commands } = await service.list("global");
    expect(commands.map((row) => [row.name, row.reserved, row.registrationError?.code])).toEqual([
      ["goal", true, undefined],
      ["taken", undefined, "registrationFailed"],
    ]);
  });
});
