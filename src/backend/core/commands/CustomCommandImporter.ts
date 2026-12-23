import { randomBytes } from "node:crypto";
import { lstat, mkdir, realpath, rename, symlink } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import {
  normalizeName,
  parseCommandFile,
  serializeCommandFile,
  validateName,
} from "../../../shared/commands/custom";
import type {
  CustomCommandHarness,
  CustomCommandHarnessScan,
  CustomCommandImportCandidate,
  CustomCommandImportMode,
  CustomCommandImportResult,
} from "../../../shared/commands/custom";
import {
  MAX_COMMAND_BYTES,
  readCommandFile,
  walkCommandDir,
  writeAtomic,
} from "./commandFiles";

/** Source folders of one harness. */
interface HarnessSpec {
  readonly id: CustomCommandHarness;
  readonly globalDirs: (home: string) => readonly string[];
}

const HARNESSES: readonly HarnessSpec[] = [
  {
    id: "claude-code",
    globalDirs: (home) => [join(home, ".claude", "commands")],
  },
  {
    id: "codex",
    globalDirs: (home) => [
      join(home, ".codex", "commands"),
      join(home, ".codex", "prompts"),
    ],
  },
  {
    id: "opencode",
    globalDirs: (home) => [join(home, ".config", "opencode", "commands")],
  },
];

/** Where an import reads from and writes to. */
export interface CommandImportRequest {
  /** The user's home folder. */
  readonly home: string;
  /** Global command folder, the only import target. */
  readonly targetDir: string;
  /** Target paths the records hold as imports: the only ones replaced. */
  readonly imported: ReadonlySet<string>;
}

/** What the importer reports about the files it leaves out. */
export interface CommandImportLog {
  warn(message: string): void;
}

/**
 * True when a target may be overwritten: an import of ours that is still a link
 * or still carries the import marker. A link made by hand is not one.
 */
async function isImportArtifact(
  path: string,
  imported: ReadonlySet<string>
): Promise<boolean> {
  if (!imported.has(path)) return false;
  const info = await lstat(path).catch(() => undefined);
  if (!info) return false;
  if (info.isSymbolicLink()) return true;
  // what cannot be read is not known to be ours, so it is never overwritten
  const content = await readCommandFile(path).catch(() => "");
  return parseCommandFile(content).frontmatter["imported-from"] !== undefined;
}

async function exists(path: string): Promise<boolean> {
  return Boolean(await lstat(path).catch(() => undefined));
}

/**
 * @description Scan the Claude Code, Codex and OpenCode command folders
 * @summary A file reached through two harness folders is listed once, under the
 * first. A name already held by a hand-made file of the target is not importable.
 * @param {CommandImportRequest} request - home and target folder.
 * @param {CommandImportLog} [log] - told about every unreadable source.
 * @return {Promise<CustomCommandHarnessScan[]>} one entry per harness.
 * @function scanCommandImports
 * @category Commands
 */
export async function scanCommandImports(
  request: CommandImportRequest,
  log?: CommandImportLog
): Promise<CustomCommandHarnessScan[]> {
  const taken = new Set<string>();
  for (const file of await walkCommandDir(request.targetDir)) {
    if (!(await isImportArtifact(file.path, request.imported))) {
      taken.add(normalizeName(basename(file.path, ".md")));
    }
  }
  const seen = new Set<string>();
  const names = new Set<string>();
  const scans: CustomCommandHarnessScan[] = [];
  for (const spec of HARNESSES) {
    let installed = false;
    for (const dir of spec.globalDirs(request.home)) {
      installed = installed || (await exists(dir));
    }
    const candidates: CustomCommandImportCandidate[] = [];
    for (const dir of spec.globalDirs(request.home)) {
      for (const file of await walkCommandDir(dir)) {
        const real = await realpath(file.path);
        if (seen.has(real)) continue;
        seen.add(real);
        const name = normalizeName(basename(file.path, ".md"));
        const tooLarge = file.size > MAX_COMMAND_BYTES;
        const content = tooLarge
          ? ""
          : await readCommandFile(file.path).catch(() => undefined);
        if (content === undefined) {
          log?.warn(`Skipped unreadable command source: ${file.path}`);
          continue;
        }
        const parsed = parseCommandFile(content);
        const skipReason = !validateName(name)
          ? "invalidName"
          : tooLarge
            ? "tooLarge"
            : names.has(name)
              ? "duplicateInBatch"
              : taken.has(name)
                ? "sameNameExists"
                : undefined;
        names.add(name);
        candidates.push({
          path: file.path,
          name,
          description: parsed.description,
          argumentHint: parsed.frontmatter["argument-hint"] ?? "",
          importable: !skipReason,
          ...(skipReason ? { skipReason } : {}),
        });
      }
    }
    scans.push({ id: spec.id, installed, candidates });
  }
  return scans;
}

/**
 * @description Copy or link the selected files into the target folder
 * @summary A selection must be a markdown file inside a harness folder; a
 * hand-made target is never overwritten; one failure does not stop the rest. A
 * copy records the harness it came from in `imported-from`.
 * @param {CommandImportRequest} request - folders, selected `paths` and `mode` (`copy` by default).
 * @param {CommandImportLog} [log] - told about every failed selection.
 * @return {Promise<CustomCommandImportResult[]>} one result per selection.
 * @function importCommands
 * @category Commands
 */
export async function importCommands(
  request: CommandImportRequest & {
    readonly paths: readonly string[];
    readonly mode?: CustomCommandImportMode;
  },
  log?: CommandImportLog
): Promise<CustomCommandImportResult[]> {
  const roots: Array<{ id: CustomCommandHarness; root: string }> = [];
  for (const spec of HARNESSES) {
    for (const dir of spec.globalDirs(request.home)) {
      const root = await realpath(dir).catch(() => undefined);
      if (root) roots.push({ id: spec.id, root });
    }
  }
  const results: CustomCommandImportResult[] = [];
  for (const path of request.paths) {
    const name = normalizeName(basename(path, ".md"));
    const done = (
      status: CustomCommandImportResult["status"],
      code?: string
    ): void => {
      results.push({
        path,
        name,
        status,
        ...(code ? { reason: { code, params: { name: `/${name}` } } } : {}),
      });
    };
    try {
      const real = await realpath(path);
      const source = roots.find((entry) => real.startsWith(entry.root + sep));
      if (!path.endsWith(".md") || !source) {
        done("failed", "pathOutsideAllowed");
        continue;
      }
      if (!validateName(name)) {
        done("skipped", "invalidName");
        continue;
      }
      const target = join(request.targetDir, `${name}.md`);
      const present = await exists(target);
      if (present && !(await isImportArtifact(target, request.imported))) {
        done("skipped", "nameTaken");
        continue;
      }
      // read first: a source that cannot be read is neither copied nor linked
      const content = await readCommandFile(path);
      // both ways replace the target by rename, never writing through a link
      if (request.mode === "symlink") {
        await mkdir(request.targetDir, { recursive: true });
        const temporary = `${target}.${randomBytes(6).toString("hex")}.tmp`;
        await symlink(path, temporary);
        await rename(temporary, target);
      } else {
        const parsed = parseCommandFile(content);
        await writeAtomic(
          target,
          serializeCommandFile({
            extra: { ...parsed.frontmatter, "imported-from": source.id },
            body: parsed.body,
          })
        );
      }
      done("imported");
    } catch (error: unknown) {
      log?.warn(`Command import failed for /${name}: ${String(error)}`);
      done("failed", "operationFailed");
    }
  }
  return results;
}
