/**
 * @module core/skills/SkillLibrary
 * @description The global skills folder behind Settings > Skills.
 * @summary Lists `~/.decaf-harness/skills`, imports skill folders from Claude
 * Code, Codex CLI and OpenCode (copy or link) and keeps the copies in step with
 * their sources. Source directories are only read; every write lands in the
 * global folder. Switching a skill off is a preference (`excludedSkills`), so
 * nothing here deletes a skill that was switched off.
 */
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { Logging } from "@decaf-ts/logging";
import { isPathInside } from "../tools/FileSystemService";
import { HarnessError } from "../../../shared/errors";
import { isSkillName } from "../../../shared/skills";
import type {
  SkillImportCandidate,
  SkillImportHarness,
  SkillImportMode,
  SkillImportResult,
  SkillImportScan,
  SkillImportSelection,
  SkillLibraryRow,
} from "../../../shared/skills";
import {
  SKILL_FILE_MAX_BYTES,
  defaultSkillRoots,
  parseFrontmatter,
  skillImportSources,
} from "./SkillFsProvider";

const log = Logging.for("HarnessSkillLibrary");

const SKILL_FILE = "SKILL.md";
const MAX_SCAN_DEPTH = 12;
const MARKER = "imported-from";

/** A library row before the preferences say whether it is switched on. */
export type SkillLibraryEntry = Omit<SkillLibraryRow, "enabled">;

/**
 * @description The global skills folder
 * @return {string} the first user skill root.
 * @function skillLibraryRoot
 */
export function skillLibraryRoot(): string {
  return defaultSkillRoots().user[0];
}

function kebabName(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "skill"
  );
}

async function readText(path: string): Promise<string | undefined> {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > SKILL_FILE_MAX_BYTES) return undefined;
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then(
    (info) => info.isDirectory(),
    () => false
  );
}

async function entriesOf(dir: string) {
  return readdir(dir, { withFileTypes: true }).catch(() => []);
}

/** Whether `path` resolves inside one of the real directories `bases`, not the folder itself. */
async function resolvesInside(
  path: string,
  bases: ReadonlyArray<string | undefined>
): Promise<boolean> {
  const real = await realpath(path).catch(() => undefined);
  return !!real && bases.some((base) => !!base && base !== real && isPathInside(base, real));
}

/** Real paths of the other agents' skill directories that exist. */
async function importRoots(): Promise<Array<string | undefined>> {
  return Promise.all(
    skillImportSources().map(({ dir }) => realpath(dir).catch(() => undefined))
  );
}

/**
 * A source may be read only when its folder, and its `SKILL.md` when it has one,
 * resolve inside the other agents' skill directories.
 */
async function isImportSource(path: string): Promise<boolean> {
  const roots = await importRoots();
  if (!(await resolvesInside(path, roots))) return false;
  const file = join(path, SKILL_FILE);
  const linked = await lstat(file).then(
    () => true,
    () => false
  );
  return !linked || (await resolvesInside(file, roots));
}

/**
 * @description List the skills of the global folder
 * @summary One row per skill folder or flat `.md` file, sorted by name. A link
 * whose target is gone stays listed with `source-missing`. A skill file that
 * resolves outside the folder and the other agents' skill directories is left
 * out, as the runtime leaves it out, so its content is never served.
 * @return {Promise<SkillLibraryEntry[]>} the rows.
 * @function listSkillLibrary
 */
export async function listSkillLibrary(): Promise<SkillLibraryEntry[]> {
  const root = skillLibraryRoot();
  const rows: SkillLibraryEntry[] = [];
  const trusted = [
    await realpath(root).catch(() => undefined),
    ...(await importRoots()),
  ];
  for (const entry of await entriesOf(root)) {
    if (entry.name.startsWith(".")) continue;
    const full = join(root, entry.name);
    const folder = await isDirectory(full);
    if (!folder && entry.isSymbolicLink()) {
      const missing = await stat(full).then(
        () => false,
        () => true
      );
      if (missing) {
        rows.push({
          name: entry.name,
          dir: entry.name,
          description: "",
          path: "",
          content: "",
          error: "source-missing",
          linked: true,
        });
        continue;
      }
    }
    if (!folder && !entry.name.endsWith(".md")) continue;
    const path = folder ? join(full, SKILL_FILE) : full;
    if (!(await resolvesInside(path, trusted))) continue;
    const content = await readText(path);
    if (content === undefined) continue;
    const { data } = parseFrontmatter(content);
    const name = data["name"] || (folder ? entry.name : basename(entry.name, ".md"));
    rows.push({
      name,
      dir: entry.name,
      description: data["description"] ?? "",
      path,
      content,
      ...(isSkillName(name) ? {} : { error: "invalid-name" as const }),
      ...(entry.isSymbolicLink() ? { linked: true } : {}),
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every folder under `dir` holding a `SKILL.md` with a name and a description. */
async function walk(
  dir: string,
  seen: Set<string>,
  found: Array<{ path: string; description: string }>,
  depth: number
): Promise<void> {
  const real = await realpath(dir).catch(() => undefined);
  if (real === undefined || seen.has(real)) return;
  seen.add(real);
  for (const entry of await entriesOf(dir)) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (!(await isDirectory(full))) continue;
    const raw = await readText(join(full, SKILL_FILE));
    const data = raw === undefined ? undefined : parseFrontmatter(raw).data;
    if (data?.["name"] && data["description"]) {
      found.push({ path: full, description: data["description"] });
    }
    if (depth < MAX_SCAN_DEPTH) await walk(full, seen, found, depth + 1);
  }
}

/** True for what an import created: a link, or a folder carrying the marker. */
async function isImported(path: string): Promise<boolean> {
  const info = await lstat(path).catch(() => undefined);
  if (info?.isSymbolicLink()) return true;
  const raw = await readText(join(path, SKILL_FILE));
  return raw !== undefined && !!parseFrontmatter(raw).data[MARKER];
}

/**
 * @description Find the skills of the other agents
 * @summary A name already seen in this scan, or held in the global folder by
 * something an import did not create, is not importable.
 * @return {Promise<SkillImportScan[]>} one group per agent.
 * @function scanSkillImports
 */
export async function scanSkillImports(): Promise<SkillImportScan[]> {
  const root = skillLibraryRoot();
  const taken = new Set<string>();
  for (const entry of await entriesOf(root)) {
    if (!(await isImported(join(root, entry.name)))) {
      taken.add(kebabName(entry.name));
    }
  }
  const seen = new Set<string>();
  const names = new Set<string>();
  const scans: SkillImportScan[] = [];
  for (const { id, dir } of skillImportSources()) {
    const found: Array<{ path: string; description: string }> = [];
    await walk(dir, seen, found, 0);
    const candidates = found.map(({ path, description }) => {
      const name = kebabName(basename(path));
      const skipReason: SkillImportCandidate["skipReason"] = names.has(name)
        ? "duplicateInBatch"
        : taken.has(name)
          ? "sameNameExists"
          : undefined;
      names.add(name);
      return {
        path,
        name,
        description,
        importable: !skipReason,
        ...(skipReason ? { skipReason } : {}),
      };
    });
    scans.push({ id, dir, installed: await isDirectory(dir), candidates });
  }
  return scans;
}

/**
 * Copy `source` over `target` through a temporary folder, stamping the marker.
 * A source that is a link is followed first: copying the link itself would make
 * the marker land in the original.
 */
async function copySkill(
  source: string,
  target: string,
  harness: SkillImportHarness
): Promise<void> {
  const temporary = join(
    dirname(target),
    `.${basename(target)}.${randomBytes(6).toString("hex")}.tmp`
  );
  try {
    await cp(await realpath(source), temporary, { recursive: true });
    const file = join(temporary, SKILL_FILE);
    const raw = await readText(file);
    if (raw !== undefined && !parseFrontmatter(raw).data[MARKER]) {
      // A linked SKILL.md becomes a file of its own: never write through it.
      await rm(file);
      await writeFile(
        file,
        raw.replace(/^---\r?\n/, (fence) => `${fence}${MARKER}: ${harness}\n`),
        "utf8"
      );
    }
    await rm(target, { recursive: true, force: true });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/**
 * @description Import skill folders into the global folder
 * @summary Only folders inside the other agents' skills directories are read; a
 * folder the user made by hand is never overwritten. One failure does not stop
 * the rest. Keeping the source of each copy is up to the caller.
 * @param {SkillImportMode} mode - copy the folder or link to it.
 * @param {SkillImportSelection[]} selections - source folders.
 * @return {Promise<SkillImportResult[]>} one result per selection.
 * @function importSkills
 */
export async function importSkills(
  mode: SkillImportMode,
  selections: readonly SkillImportSelection[]
): Promise<SkillImportResult[]> {
  const root = skillLibraryRoot();
  const results: SkillImportResult[] = [];
  for (const { path, harnessId } of selections) {
    const name = kebabName(basename(path));
    const result = (
      status: SkillImportResult["status"],
      reason?: SkillImportResult["reason"]
    ) => results.push({ path, name, status, ...(reason ? { reason } : {}) });
    if (!(await isImportSource(path))) {
      result("failed", "pathOutsideAllowed");
      continue;
    }
    const target = join(root, name);
    const exists = await lstat(target).then(
      () => true,
      () => false
    );
    if (exists && !(await isImported(target))) {
      result("skipped", "nameTaken");
      continue;
    }
    try {
      await mkdir(root, { recursive: true });
      if (mode === "symlink") {
        await rm(target, { recursive: true, force: true });
        await symlink(
          resolve(path),
          target,
          process.platform === "win32" ? "junction" : "dir"
        );
      } else {
        await copySkill(path, target, harnessId ?? "claude-code");
      }
      result("imported");
    } catch {
      result("failed", "operationFailed");
    }
  }
  return results;
}

/**
 * @description Copy every copied skill from its source again
 * @summary A missing source keeps the copy, and so does one failing copy, which
 * does not stop the others. A name is forgotten, and its folder left as it is,
 * when the folder is gone or was not created by an import; `.` and `..` are
 * never a folder of the library. Linked skills need nothing.
 * @param {Record<string, string>} copies - source folder per library folder.
 * @return {Promise<string[]>} the folder names to forget.
 * @function refreshSkillLibrary
 */
export async function refreshSkillLibrary(
  copies: Readonly<Record<string, string>>
): Promise<string[]> {
  const root = skillLibraryRoot();
  const forgotten: string[] = [];
  for (const [name, source] of Object.entries(copies)) {
    const target = join(root, name);
    const ours =
      name !== "." &&
      name !== ".." &&
      name === basename(name) &&
      (await lstat(target).catch(() => undefined))?.isDirectory() &&
      (await isImported(target));
    if (!ours) {
      forgotten.push(name);
      continue;
    }
    // A missing source, or one that now leads outside, keeps the copy.
    if (!(await isDirectory(source)) || !(await isImportSource(source))) continue;
    const marker = parseFrontmatter(
      (await readText(join(target, SKILL_FILE))) ?? ""
    ).data[MARKER];
    await copySkill(
      source,
      target,
      (marker as SkillImportHarness) || "claude-code"
    ).catch((error: unknown) =>
      log.warn(
        `Failed to copy skill "${name}" again: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    );
  }
  return forgotten;
}

/**
 * @description Remove the links whose target is gone
 * @return {Promise<void>} resolves when the broken links are removed.
 * @function consolidateSkillLibrary
 */
export async function consolidateSkillLibrary(): Promise<void> {
  const root = skillLibraryRoot();
  for (const row of await listSkillLibrary()) {
    if (row.error !== "source-missing") continue;
    const target = join(root, row.dir);
    if (await readlink(target).catch(() => undefined)) await rm(target);
  }
}

/**
 * @description Delete one skill of the global folder
 * @summary Only an entry that {@link listSkillLibrary} lists is removed, so a bundled, plugin or extra-root
 * skill is never reached, and neither is the folder itself. Of a link only the link is removed: its target and
 * the files of the target stay.
 * @param {string} dir - entry name inside the global folder.
 * @return {Promise<string>} the skill name of the removed entry.
 * @throws {HarnessError} `ValidationError` (400) on a path, `NotFoundError` (404) on anything the folder does
 * not list.
 * @function deleteSkill
 */
export async function deleteSkill(dir: string): Promise<string> {
  const refuse = (message: string) => new HarnessError(message, "ValidationError", 400);
  if (!dir || dir.startsWith(".") || /[/\\]/.test(dir) || dir !== basename(dir)) {
    throw refuse(`"${String(dir)}" is not a skill of the global folder`);
  }
  const row = (await listSkillLibrary()).find((entry) => entry.dir === dir);
  if (!row) {
    throw new HarnessError(`Unknown skill "${dir}" in the global folder`, "NotFoundError", 404);
  }
  // `dir` is one name, so the parent of the target is the global folder itself.
  const target = join(skillLibraryRoot(), dir);
  // `unlink` never follows a link: nothing behind it is touched.
  if ((await lstat(target)).isSymbolicLink()) await unlink(target);
  else await rm(target, { recursive: true });
  return row.name;
}
