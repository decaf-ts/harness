import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCommandFile } from "../../../../plugins/commands/src/backend/files";
import {
  importCommands,
  scanCommandImports,
} from "../../../../plugins/commands/src/backend/importer";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

let root: string;
const dirs = () => ({ globalDir: join(root, "home", "commands") });
const put = async (path: string, content: string) => {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "custom-commands-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("custom command bad files", () => {
  // a device has size 0 and passes any size check; a locked file must not break the rest
  it("skips a device link and an unreadable file in read, scan and import", async () => {
    const home = join(root, "user");
    const source = join(home, ".claude", "commands");
    const target = dirs().globalDir;
    await put(join(source, "ok.md"), "fine");
    await put(join(source, "locked.md"), "secret");
    await chmod(join(source, "locked.md"), 0);
    await symlink("/dev/zero", join(source, "zero.md"));
    await put(join(target, "locked.md"), "x");
    await chmod(join(target, "locked.md"), 0);
    await symlink("/dev/zero", join(target, "zero.md"));
    for (const name of ["locked", "zero"]) {
      await expect(
        readCommandFile(join(target, `${name}.md`))
      ).rejects.toMatchObject({ name: "commandFileUnreadable" });
    }
    const scan = await scanCommandImports({ home, targetDir: target, imported: new Set() });
    expect(scan[0].candidates.map((c) => c.name)).toEqual(["ok"]);
    const results = await importCommands({
      home,
      targetDir: target,
      imported: new Set(),
      paths: ["locked", "zero", "ok"].map((n) => join(source, `${n}.md`)),
    });
    // the target "locked.md" cannot be read, so it is not known to be ours
    expect(results.map((r) => r.status)).toEqual([
      "skipped",
      "failed",
      "imported",
    ]);
    expect((await readdir(target)).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
});

describe("custom command importer", () => {
  // an earlier import is ours to overwrite; a created or hand-made file is not
  it("re-imports over an earlier import and never over another file", async () => {
    const home = join(root, "user");
    const target = dirs().globalDir;
    const source = join(home, ".codex", "prompts", "two.md");
    await put(source, "codex two");
    const imported = new Set([join(target, "two.md")]);
    const request = { home, targetDir: target, imported, paths: [source] };
    await importCommands(request);
    await put(source, "codex two, newer");
    expect((await importCommands(request))[0].status).toBe("imported");
    expect(await readFile(join(target, "two.md"), "utf8")).toContain("newer");
    await put(join(target, "two.md"), "mine");
    const [again] = await importCommands(request);
    expect([again.status, again.reason?.code]).toEqual(["skipped", "nameTaken"]);
  });

  it("scans the harness folders and imports with the right origin", async () => {
    const home = join(root, "user");
    const target = dirs().globalDir;
    await put(join(home, ".claude", "commands", "one.md"), "claude one");
    await put(join(home, ".codex", "prompts", "two.md"), "codex two");
    await put(join(home, ".codex", "prompts", "one.md"), "codex one");
    await put(join(home, ".claude", "commands", "mine.md"), "claude mine");
    await put(join(target, "mine.md"), "hand made");
    const scan = await scanCommandImports({ home, targetDir: target, imported: new Set() });
    expect(scan.map((entry) => [entry.id, entry.installed])).toEqual([
      ["claude-code", true],
      ["codex", true],
      ["opencode", false],
    ]);
    const skipped = scan
      .flatMap((entry) => entry.candidates)
      .filter((item) => !item.importable)
      .map((item) => [item.name, item.skipReason])
      .sort();
    expect(skipped).toEqual([
      ["mine", "sameNameExists"],
      ["one", "duplicateInBatch"],
    ]);
    const results = await importCommands({
      home,
      targetDir: target,
      imported: new Set(),
      paths: [
        join(home, ".codex", "prompts", "two.md"),
        join(home, ".claude", "commands", "mine.md"),
        join(target, "mine.md"),
      ],
    });
    expect(results.map((entry) => entry.status)).toEqual([
      "imported",
      "skipped",
      "failed",
    ]);
    expect(await readFile(join(target, "two.md"), "utf8")).toContain(
      "imported-from: codex"
    );
    expect(await readFile(join(target, "mine.md"), "utf8")).toBe("hand made");
    const [linked] = await importCommands({
      home,
      targetDir: target,
      imported: new Set(),
      mode: "symlink",
      paths: [join(home, ".claude", "commands", "one.md")],
    });
    expect(linked.status).toBe("imported");
    expect((await lstat(join(target, "one.md"))).isSymbolicLink()).toBe(true);
  });
});
