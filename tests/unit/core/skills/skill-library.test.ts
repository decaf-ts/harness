import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  consolidateSkillLibrary,
  importSkills,
  listSkillLibrary,
  refreshSkillLibrary,
  scanSkillImports,
  skillLibraryRoot,
} from "../../../../src/backend/core/skills/SkillLibrary";
import { SkillFsProvider, parseFrontmatter } from "../../../../src/backend/core/skills/SkillFsProvider";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const previousHome = process.env.HOME;
const previousHarnessHome = process.env.HARNESS__HOME;
let home = "";

function writeSkill(
  root: string,
  folder: string,
  frontmatter = `name: ${folder}\ndescription: Does ${folder}.`,
  body = "BODY"
): string {
  const directory = join(root, folder);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "SKILL.md"), `---\n${frontmatter}\n---\n\n${body}\n`);
  return directory;
}

const claude = () => join(home, ".claude", "skills");
const library = () => skillLibraryRoot();

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "harness-skill-library-"));
  process.env.HOME = home;
  // Each test keeps its own global folder, as the fixtures of the user home expect.
  process.env.HARNESS__HOME = join(home, ".decaf-harness");
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
  process.env.HOME = previousHome;
  if (previousHarnessHome === undefined) delete process.env.HARNESS__HOME;
  else process.env.HARNESS__HOME = previousHarnessHome;
});

describe("skill library", () => {
  it("lists the global folder with name, description and raw source", async () => {
    writeSkill(library(), "beta");
    writeSkill(library(), "alpha");
    mkdirSync(join(library(), "not-a-skill"), { recursive: true });

    const rows = await listSkillLibrary();

    expect(rows.map((row) => [row.name, row.dir, row.description])).toEqual([
      ["alpha", "alpha", "Does alpha."],
      ["beta", "beta", "Does beta."],
    ]);
    expect(rows[0].content).toContain("BODY");
    expect(rows[0].path).toBe(join(library(), "alpha", "SKILL.md"));
  });

  it("reads block-scalar descriptions", async () => {
    writeSkill(library(), "folded", "name: folded\ndescription: >-\n  first line\n  second line");

    expect((await listSkillLibrary())[0].description).toBe("first line second line");
  });

  it("scans the external harness folders with their skip reasons", async () => {
    writeSkill(claude(), "My Skill");
    writeSkill(join(claude(), "group"), "nested");
    writeSkill(claude(), "incomplete", "name: incomplete");
    writeSkill(claude(), "taken");
    writeSkill(join(home, ".codex", "skills"), "my-skill");
    writeSkill(library(), "taken");

    const scan = await scanSkillImports();

    expect(scan.map((group) => [group.id, group.installed])).toEqual([
      ["claude-code", true],
      ["codex", true],
      ["opencode", false],
    ]);
    const byName = scan[0].candidates.map((c) => [c.name, c.importable, c.skipReason]);
    expect(byName).toEqual(
      expect.arrayContaining([
        ["my-skill", true, undefined],
        ["nested", true, undefined],
        ["taken", false, "sameNameExists"],
      ])
    );
    expect(byName).toHaveLength(3);
    expect(scan[1].candidates[0].skipReason).toBe("duplicateInBatch");
  });

  it("imports by copy and by symlink, and never overwrites a hand-made folder", async () => {
    const copied = writeSkill(claude(), "copied");
    const linked = writeSkill(claude(), "linked");
    const taken = writeSkill(claude(), "taken");
    writeSkill(library(), "taken", undefined, "MINE");

    const first = await importSkills("copy", [
      { path: copied, harnessId: "claude-code" },
      { path: taken, harnessId: "claude-code" },
    ]);
    const second = await importSkills("symlink", [{ path: linked }]);

    expect(first.map((r) => [r.name, r.status, r.reason])).toEqual([
      ["copied", "imported", undefined],
      ["taken", "skipped", "nameTaken"],
    ]);
    expect(second[0].status).toBe("imported");
    expect(readFileSync(join(library(), "copied", "SKILL.md"), "utf8")).toContain(
      "imported-from: claude-code"
    );
    expect(readlinkSync(join(library(), "linked"))).toBe(linked);
    expect(readFileSync(join(library(), "taken", "SKILL.md"), "utf8")).toContain("MINE");
  });

  it("refuses a source outside the harness skill folders", async () => {
    mkdirSync(claude(), { recursive: true });
    const outside = writeSkill(join(home, "elsewhere"), "secret");
    symlinkSync(outside, join(claude(), "secret"));

    const results = await importSkills("copy", [
      { path: outside },
      { path: join(claude(), "secret") },
    ]);

    expect(results.map((r) => r.reason)).toEqual(["pathOutsideAllowed", "pathOutsideAllowed"]);
    expect(existsSync(join(library(), "secret"))).toBe(false);
  });

  it("refuses the import folder itself as a skill source", async () => {
    writeSkill(claude(), "inside");
    const results = await importSkills("copy", [{ path: claude(), harnessId: "claude-code" }]);

    expect(results.map((r) => [r.name, r.status, r.reason])).toEqual([
      ["skills", "failed", "pathOutsideAllowed"],
    ]);
    expect(existsSync(join(library(), "skills"))).toBe(false);
  });

  it("re-copies from the source on refresh and keeps the copy when the source is gone", async () => {
    const source = writeSkill(claude(), "copied");
    await importSkills("copy", [{ path: source }]);
    writeSkill(claude(), "copied", undefined, "CHANGED");

    await refreshSkillLibrary({ copied: source });
    expect(readFileSync(join(library(), "copied", "SKILL.md"), "utf8")).toContain("CHANGED");

    rmSync(source, { recursive: true });
    expect(await refreshSkillLibrary({ copied: source })).toEqual([]);
    expect((await listSkillLibrary())[0].content).toContain("CHANGED");
  });

  it("marks a broken link and removes it on consolidate", async () => {
    const source = writeSkill(claude(), "linked");
    await importSkills("symlink", [{ path: source }]);
    rmSync(source, { recursive: true });

    expect((await listSkillLibrary())[0]).toMatchObject({
      dir: "linked",
      error: "source-missing",
    });

    await consolidateSkillLibrary();
    expect(() => lstatSync(join(library(), "linked"))).toThrow();
  });

  it("offers a linked import to the runtime, but no other link leaving the root", async () => {
    const source = writeSkill(claude(), "linked");
    await importSkills("symlink", [{ path: source }]);
    symlinkSync(writeSkill(join(home, "elsewhere"), "foreign"), join(library(), "foreign"));

    const provider = new SkillFsProvider({ workspaceRoot: home, projectRoots: [], watch: false, userRoots: [library()] });
    const { skills } = await provider.discover();

    expect(skills.map((skill) => skill.name)).toEqual(["linked"]);
    expect((await provider.load("linked"))?.content).toContain("BODY");
  });

  it("reports an import that cannot be written as operationFailed and goes on", async () => {
    const source = writeSkill(claude(), "copied");
    const other = writeSkill(claude(), "other");
    mkdirSync(library(), { recursive: true });
    chmodSync(library(), 0o500);
    try {
      const results = await importSkills("copy", [{ path: source }, { path: other }]);
      expect(results.map((r) => [r.status, r.reason])).toEqual([
        ["failed", "operationFailed"],
        ["failed", "operationFailed"],
      ]);
    } finally {
      chmodSync(library(), 0o700);
    }
  });

  it("does not list what a link in the folder reaches outside it and the import folders", async () => {
    writeSkill(join(home, "elsewhere"), "foreign", undefined, "SECRET");
    mkdirSync(library(), { recursive: true });
    symlinkSync(join(home, "elsewhere", "foreign"), join(library(), "foreign"));
    symlinkSync(join(home, "elsewhere", "foreign", "SKILL.md"), join(library(), "flat.md"));

    expect(await listSkillLibrary()).toEqual([]);
  });

  it("refuses a skill whose SKILL.md leads outside the import folders", async () => {
    const outside = join(writeSkill(join(home, "elsewhere"), "foreign"), "SKILL.md");
    const source = join(claude(), "sneaky");
    mkdirSync(source, { recursive: true });
    symlinkSync(outside, join(source, "SKILL.md"));
    const before = readFileSync(outside, "utf8");

    const results = await importSkills("copy", [{ path: source }]);

    expect(results[0].reason).toBe("pathOutsideAllowed");
    expect(readFileSync(outside, "utf8")).toBe(before);
    expect(existsSync(join(library(), "sneaky"))).toBe(false);
  });

  it("never writes the import marker through a linked SKILL.md", async () => {
    const shared = join(writeSkill(claude(), "shared"), "SKILL.md");
    const source = join(claude(), "alias");
    mkdirSync(source, { recursive: true });
    symlinkSync(shared, join(source, "SKILL.md"));
    const before = readFileSync(shared, "utf8");

    await importSkills("copy", [{ path: source }]);

    expect(readFileSync(shared, "utf8")).toBe(before);
    expect(lstatSync(join(library(), "alias", "SKILL.md")).isFile()).toBe(true);
  });

  it("does not re-copy from a source that now leads outside", async () => {
    const source = writeSkill(claude(), "copied");
    await importSkills("copy", [{ path: source }]);
    const outside = join(writeSkill(join(home, "elsewhere"), "foreign", undefined, "SECRET"), "SKILL.md");
    rmSync(join(source, "SKILL.md"));
    symlinkSync(outside, join(source, "SKILL.md"));

    await refreshSkillLibrary({ copied: source });

    expect((await listSkillLibrary())[0].content).toContain("BODY");
    expect((await listSkillLibrary())[0].content).not.toContain("SECRET");
  });

  it("never rescans over a folder that is not our import, nor through `.` or `..`", async () => {
    const source = writeSkill(claude(), "mine");
    writeSkill(library(), "mine", undefined, "HAND MADE");

    const forgotten = await refreshSkillLibrary({ mine: source, ".": source, "..": source });

    expect(forgotten.sort()).toEqual([".", "..", "mine"]);
    expect(readFileSync(join(library(), "mine", "SKILL.md"), "utf8")).toContain("HAND MADE");
  });

  it("reads plain values over several lines, matched quotes, and ignores nested keys", () => {
    const { data } = parseFrontmatter(
      [
        "---",
        "name: outer",
        "description:",
        "  starts below",
        "  and goes on: with a colon",
        'when: say "go"',
        "quoted: 'both ends'",
        "metadata:",
        "  name: inner",
        "---",
        "BODY",
      ].join("\n")
    );

    expect(data["name"]).toBe("outer");
    expect(data["description"]).toBe("starts below and goes on: with a colon");
    expect(data["when"]).toBe('say "go"');
    expect(data["quoted"]).toBe("both ends");
  });

  it("never saves a skill through a linked entry, in any writable layer", async () => {
    const folder = writeSkill(claude(), "linked");
    await importSkills("symlink", [{ path: folder }]);
    const file = writeSkill(claude(), "file-linked");
    mkdirSync(join(library(), "file-linked"), { recursive: true });
    symlinkSync(join(file, "SKILL.md"), join(library(), "file-linked", "SKILL.md"));
    const provider = new SkillFsProvider({
      workspaceRoot: home,
      projectRoots: [library()],
      customRoots: [library()],
      userRoots: [library()],
      watch: false,
    });

    for (const layer of ["user", "project", "custom"] as const) {
      for (const [name, original] of [["linked", folder], ["file-linked", file]]) {
        await expect(provider.save(name, "OVERWRITTEN", layer)).rejects.toThrow("is a link");
        expect(readFileSync(join(original, "SKILL.md"), "utf8")).toContain("BODY");
      }
    }
  });

  it("copies the folder behind a linked source, at import and on rescan, never writing the original", async () => {
    const real = writeSkill(join(home, ".codex", "skills"), "shared");
    const alias = join(claude(), "alias");
    mkdirSync(claude(), { recursive: true });
    symlinkSync(real, alias);
    const before = readFileSync(join(real, "SKILL.md"), "utf8");
    const target = join(library(), "alias");
    const expectCopy = () => {
      expect(readFileSync(join(real, "SKILL.md"), "utf8")).toBe(before);
      expect(lstatSync(target).isDirectory()).toBe(true);
      expect(readFileSync(join(target, "SKILL.md"), "utf8")).toContain("imported-from");
    };

    expect((await importSkills("copy", [{ path: alias }]))[0].status).toBe("imported");
    expectCopy();

    expect(await refreshSkillLibrary({ alias })).toEqual([]);
    expectCopy();
  });

});
