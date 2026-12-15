import { open, readdir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import type { MemorySkillProviderContract } from "../../shared/contracts";

/**
 * @description Largest custom skill file read, in bytes
 * @const MEMORY_CUSTOM_SKILL_MAX_BYTES
 * @type {number}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_CUSTOM_SKILL_MAX_BYTES = 64 * 1024;

/**
 * @description Configuration for the read-only custom skill root provider
 * @interface MemoryCustomSkillRootProviderConfig
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryCustomSkillRootProviderConfig {
  /** Primary filesystem root scanned for skills. */
  root: string;
  /** Extra roots scanned in addition to {@link root}. */
  additionalRoots?: string[];
  /** Provider name; defaults to {@link MEMORY_CUSTOM_SKILL_PROVIDER_NAME}. */
  name?: string;
}

interface ParsedSkill {
  name: string;
  description: string;
  content: string;
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
}

function parseFrontmatter(raw: string): {
  data: Record<string, string>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---")) {
    return { data: {}, body: normalized };
  }
  const end = normalized.indexOf("\n---", 3);
  if (end < 0) return { data: {}, body: normalized };
  const header = normalized.slice(3, end).split("\n");
  const data: Record<string, string> = {};
  for (const line of header) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const value = line
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key) data[key] = value;
  }
  return { data, body: normalized.slice(end + 4).replace(/^\n+/, "") };
}

function firstParagraph(body: string): string {
  for (const line of body.split("\n")) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    return text.slice(0, 300);
  }
  return "";
}

function parseSkillFile(raw: string, fallbackName: string): ParsedSkill {
  const { data, body } = parseFrontmatter(raw);
  return {
    name: data.name || fallbackName,
    description: data.description || firstParagraph(body),
    content: body,
  };
}

async function safeRealpath(target: string): Promise<string | undefined> {
  try {
    return await realpath(target);
  } catch {
    return undefined;
  }
}

async function readSkillFile(
  path: string,
  maxBytes: number
): Promise<string | undefined> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return undefined;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes) return undefined;
    return await handle.readFile({ encoding: "utf8" });
  } catch {
    return undefined;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

/**
 * @description Default provider name for the custom skill root
 * @const MEMORY_CUSTOM_SKILL_PROVIDER_NAME
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_CUSTOM_SKILL_PROVIDER_NAME = "memory-custom-skills";

/**
 * @description Read-only skill provider backed by a filesystem root
 * @summary Exposes operator-supplied `SKILL.md` files as the `custom` skill
 * layer without ever writing to disk. Discovery treats each immediate
 * subdirectory (or bare `*.md` file) as one candidate, parses YAML-ish
 * frontmatter (`name`, `description`) and falls back to the directory/file name
 * and first body paragraph. Every candidate and load is resolved with
 * `realpath` and rejected unless it stays inside a resolved configured root, so
 * symlinks and `..` path escapes cannot read outside the root; duplicate real
 * paths are de-duplicated. Missing or unreadable roots are skipped silently.
 * @param {MemoryCustomSkillRootProviderConfig} config - roots and optional name.
 * @class MemoryCustomSkillRootProvider
 * @implements MemorySkillProviderContract
 * @example
 * ```typescript
 * const provider = new MemoryCustomSkillRootProvider({ root: "/opt/skills" });
 * const skills = await provider.discover();
 * const body = await provider.load(skills[0].name);
 * ```
 */
export class MemoryCustomSkillRootProvider implements MemorySkillProviderContract {
  readonly name: string;
  readonly description =
    "Provider exposing skills from configured read-only filesystem roots.";
  readonly layers: readonly string[] = ["custom"];

  constructor(private readonly config: MemoryCustomSkillRootProviderConfig) {
    this.name = config.name ?? MEMORY_CUSTOM_SKILL_PROVIDER_NAME;
  }

  /**
   * @description Enumerate the skills found under the configured roots
   * @summary Reads each resolved root, parses candidate `SKILL.md` / `*.md`
   * files, and returns one candidate per unique real path that stays inside a
   * root. Unreadable roots, unreadable files, and path-escaping symlinks are
   * skipped rather than failing discovery.
   * @returns {Promise<Object[]>} the discovered skill candidates.
   */
  async discover(): Promise<
    Array<{
      name: string;
      description: string;
      source: string;
      path?: string;
      rank?: number;
    }>
  > {
    const roots = await this.resolveRoots();
    const seen = new Set<string>();
    const seenNames = new Set<string>();
    const candidates: Array<{
      name: string;
      description: string;
      source: string;
      path?: string;
      rank?: number;
    }> = [];
    for (const root of roots) {
      let entries;
      try {
        entries = await readdir(root, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() && !entry.isFile()) continue;
        const candidate = entry.isDirectory()
          ? join(root, entry.name, "SKILL.md")
          : entry.name.endsWith(".md")
          ? join(root, entry.name)
          : undefined;
        if (!candidate) continue;
        const real = await safeRealpath(candidate);
        if (!real || !isInside(root, real) || seen.has(real)) continue;
        seen.add(real);
        const raw = await readSkillFile(real, MEMORY_CUSTOM_SKILL_MAX_BYTES);
        if (raw === undefined) continue;
        const fallbackName = entry.isDirectory()
          ? entry.name
          : basename(entry.name, ".md");
        const parsed = parseSkillFile(raw, fallbackName);
        if (seenNames.has(parsed.name)) continue;
        seenNames.add(parsed.name);
        candidates.push({
          name: parsed.name,
          description: parsed.description,
          source: "custom",
          path: real,
        });
      }
    }
    return candidates;
  }

  /**
   * @description Load one skill body by name
   * @summary Re-discovers, then re-resolves the candidate's real path and
   * re-checks containment against the configured roots before reading, so a
   * path that moves or escapes after discovery is not loaded.
   * @param {string} name - skill name to load.
   * @returns {Promise<Object | undefined>} the loaded skill, or `undefined` when no contained file matches.
   */
  async load(name: string): Promise<
    | {
        name: string;
        description: string;
        content: string;
        source: string;
        path?: string;
      }
    | undefined
  > {
    const candidate = (await this.discover()).find(
      (entry) => entry.name === name
    );
    if (!candidate?.path) return undefined;
    const real = await safeRealpath(candidate.path);
    if (!real) return undefined;
    const root = (await this.resolveRoots()).find((value) =>
      isInside(value, real)
    );
    if (!root) return undefined;
    const raw = await readSkillFile(real, MEMORY_CUSTOM_SKILL_MAX_BYTES);
    if (raw === undefined) return undefined;
    const parsed = parseSkillFile(raw, candidate.name);
    return {
      name: parsed.name,
      description: parsed.description,
      content: parsed.content,
      source: "custom",
      path: real,
    };
  }

  /**
   * @description Resolve configured roots to unique real paths
   * @summary Drops blank entries and roots that cannot be realpath'd, and
   * de-duplicates roots that resolve to the same directory.
   * @returns {Promise<string[]>} the resolved root paths.
   */
  private async resolveRoots(): Promise<string[]> {
    const configured = [this.config.root, ...(this.config.additionalRoots ?? [])]
      .filter((value) => typeof value === "string" && value.trim() !== "")
      .map((value) => value.trim());
    const roots: string[] = [];
    const seen = new Set<string>();
    for (const value of configured) {
      const real = await safeRealpath(value);
      if (!real || seen.has(real)) continue;
      seen.add(real);
      roots.push(real);
    }
    return roots;
  }
}
