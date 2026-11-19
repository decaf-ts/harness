import { access, readFile, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  SkillError,
  isSkillName,
  type SkillCandidate,
  type SkillContent,
  type SkillLayer,
  type SkillProvider,
} from "./SkillRegistryService.js";

/**
 * @description Configuration for a read-only bundled skill directory
 * @interface BundledSkillProviderConfig
 * @category Skills
 */
export interface BundledSkillProviderConfig {
  /** Unique provider name used for registration and duplicate detection. */
  name: string;
  /** Absolute directory holding the bundled skills. */
  root: string;
  /** Catalog precedence; lower values win. Defaults to the custom rank. */
  rank?: number;
  /** Layers this provider serves; defaults to `["custom"]`. */
  layers?: ReadonlyArray<SkillLayer>;
}

interface ParsedSkill {
  name: string;
  description: string;
  content: string;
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

/**
 * @description Read-only skill provider over one bundled directory
 * @summary Contributes static `SKILL.md` files shipped with the harness to the
 * skill catalog. It has no `save` and no watcher: bundled content is immutable
 * package data, and the provider is intended for first-party skills that teach
 * the model how to extend the harness. Names that are not kebab-case are
 * skipped.
 * @class BundledSkillProvider
 * @category Skills
 * @implements SkillProvider
 * @example
 * ```typescript
 * const provider = new BundledSkillProvider({
 *   name: "harness-bundled",
 *   root: join(process.cwd(), "src/plugins/builtin/skills"),
 * });
 * const skills = await provider.discover();
 * ```
 */
export class BundledSkillProvider implements SkillProvider {
  /**
   * @description Provider name used for registration
   * @type {string}
   */
  readonly name: string;

  /**
   * @description Layers served by the provider
   * @type {ReadonlyArray<SkillLayer>}
   */
  readonly layers: ReadonlyArray<SkillLayer>;

  private readonly root: string;
  private readonly rank: number;

  /**
   * @description Create a bundled skill provider
   * @param {BundledSkillProviderConfig} config - provider name, root, rank, and layers.
   * @category Skills
   */
  constructor(config: BundledSkillProviderConfig) {
    if (!config.name) {
      throw new SkillError("A bundled skill provider requires a name");
    }
    if (!config.root) {
      throw new SkillError(
        `Bundled skill provider "${config.name}" requires a root directory`
      );
    }
    this.name = config.name;
    this.root = config.root;
    this.rank = config.rank ?? 250;
    this.layers = config.layers ?? ["custom"];
  }

  /**
   * @description Discover every bundled skill under the provider root
   * @return {Promise<Array<SkillCandidate>>} the discovered candidates.
   * @throws {SkillError} when the bundled root is missing or cannot be read.
   * @category Skills
   */
  async discover(): Promise<SkillCandidate[]> {
    let entries;
    try {
      entries = await readdir(this.root, { withFileTypes: true });
    } catch (error: unknown) {
      throw new SkillError(
        `Bundled skill root "${this.root}" is not readable: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "SKILL_ROOT_ERROR"
      );
    }
    const candidates: SkillCandidate[] = [];
    for (const entry of entries) {
      const path = entry.isDirectory()
        ? join(this.root, entry.name, "SKILL.md")
        : entry.isFile() && entry.name.endsWith(".md")
        ? join(this.root, entry.name)
        : undefined;
      if (!path) continue;
      try {
        await access(path);
      } catch {
        continue;
      }
      const raw = await readFile(path, "utf8");
      const fallbackName = entry.isDirectory()
        ? entry.name
        : basename(entry.name, ".md");
      const parsed = parseSkillFile(raw, fallbackName);
      if (!isSkillName(parsed.name)) continue;
      candidates.push({
        name: parsed.name,
        description: parsed.description,
        source: this.layers[0] ?? "custom",
        path,
        rank: this.rank,
      });
    }
    return candidates;
  }

  /**
   * @description Load one bundled skill by name
   * @param {string} name - the kebab-case skill name.
   * @return {Promise<SkillContent | undefined>} the skill content, or undefined.
   * @category Skills
   */
  async load(name: string): Promise<SkillContent | undefined> {
    const candidates = await this.discover();
    const candidate = candidates.find((entry) => entry.name === name);
    if (!candidate?.path) return undefined;
    const raw = await readFile(candidate.path, "utf8");
    const fallbackName =
      basename(candidate.path) === "SKILL.md"
        ? basename(join(candidate.path, ".."))
        : basename(candidate.path, ".md");
    const parsed = parseSkillFile(raw, fallbackName);
    return {
      ...candidate,
      name,
      content: parsed.content,
    };
  }
}
