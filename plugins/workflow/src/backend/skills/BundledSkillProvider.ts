import { access, readFile, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import type {
  WorkflowSkillCandidate,
  WorkflowSkillContent,
  WorkflowSkillLayer,
  WorkflowSkillProvider,
} from "../../shared/contracts.js";
import { WorkflowError } from "../../shared/errors.js";

/**
 * @description Validation pattern for bundled skill names
 * @summary Kebab-case only, matching the harness skill registry contract.
 * @const BUNDLED_SKILL_NAME_PATTERN
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const BUNDLED_SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * @description Configuration for one bundled skill filesystem
 * @interface BundledSkillProviderConfig
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface BundledSkillProviderConfig {
  /** Provider name used for registration and duplicate detection. */
  name: string;
  /** Absolute directory holding the bundled skills. */
  root: string;
  /** Merge precedence; lower values win the catalog. */
  rank: number;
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
 * @description Read-only skill provider over one bundled filesystem
 * @summary Ships a directory of static `SKILL.md` files with the plugin and
 * contributes them to the harness skill catalog. Unlike the user-facing
 * filesystem provider this provider has no `save` and no watcher: bundled
 * content is immutable package data, and the authored tree is placed first by
 * rank so project-authored skills win ties.
 *
 * A skill is a directory containing `SKILL.md` or a top-level `*.md` file;
 * optional YAML frontmatter supplies `name` and `description`. Names that are
 * not kebab-case are skipped.
 * @class BundledSkillProvider
 * @implements WorkflowSkillProvider
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * const provider = new BundledSkillProvider({
 *   name: "workflow-authored",
 *   root: join(pluginDirectory, "skills", "authored"),
 *   rank: 150,
 * });
 * const skills = await provider.discover();
 * ```
 */
export class BundledSkillProvider implements WorkflowSkillProvider {
  /**
   * @description Provider name used for registration
   * @type {string}
   * @readonly
   */
  readonly name: string;
  /**
   * @description Layer served by the provider; bundled content is `custom`
   * @type {ReadonlyArray<WorkflowSkillLayer>}
   * @readonly
   */
  readonly layers: ReadonlyArray<WorkflowSkillLayer> = ["custom"];

  private readonly root: string;
  private readonly rank: number;

  /**
   * @description Create a bundled skill provider
   * @param {BundledSkillProviderConfig} config - provider name, root, and rank.
   * @category Plugins
   */
  constructor(config: BundledSkillProviderConfig) {
    if (!config.name) {
      throw new WorkflowError(
        "A bundled skill provider requires a name",
        "WorkflowSkillError"
      );
    }
    if (!config.root) {
      throw new WorkflowError(
        `Bundled skill provider "${config.name}" requires a root directory`,
        "WorkflowSkillError"
      );
    }
    this.name = config.name;
    this.root = config.root;
    this.rank = config.rank;
  }

  /**
   * @description Discover every bundled skill under the provider root
   * @summary Skill-directory entries and standalone markdown files are read;
   * unreadable entries are skipped individually. A missing root is a packaging
   * error and throws.
   * @return {Promise<Array<WorkflowSkillCandidate>>} the discovered candidates.
   * @throws {WorkflowError} when the bundled root is missing or cannot be read.
   * @category Plugins
   */
  async discover(): Promise<WorkflowSkillCandidate[]> {
    let entries;
    try {
      entries = await readdir(this.root, { withFileTypes: true });
    } catch (error: unknown) {
      throw new WorkflowError(
        `Bundled skill root "${this.root}" is not readable: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "WorkflowSkillError"
      );
    }
    const candidates: WorkflowSkillCandidate[] = [];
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
      if (!BUNDLED_SKILL_NAME_PATTERN.test(parsed.name)) continue;
      candidates.push({
        name: parsed.name,
        description: parsed.description,
        source: "custom",
        rank: this.rank,
        path,
      });
    }
    return candidates;
  }

  /**
   * @description Load one bundled skill by name
   * @param {string} name - the kebab-case skill name.
   * @return {Promise<WorkflowSkillContent | undefined>} the skill content, or undefined when no skill matches.
   * @category Plugins
   */
  async load(name: string): Promise<WorkflowSkillContent | undefined> {
    const candidates = await this.discover();
    const candidate = candidates.find((entry) => entry.name === name);
    if (!candidate?.path) return undefined;
    const raw = await readFile(candidate.path, "utf8");
    const fallbackName = basename(candidate.path) === "SKILL.md"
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
