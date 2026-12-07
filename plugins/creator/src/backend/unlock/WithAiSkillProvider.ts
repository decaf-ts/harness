import {
  BUNDLED_SKILL_NAME_PATTERN,
  type BundledSkillCandidate,
  type BundledSkillContent,
  type BundledSkillLayer,
  type BundledSkillProviderContract,
} from "@decaf-ts/harness-plugin-sdk";

/**
 * @description Markdown file that identifies a skill directory.
 * @type {string}
 * @const WITH_AI_SKILL_FILE
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const WITH_AI_SKILL_FILE = "SKILL.md";

/**
 * @description Virtual source prefix recorded on in-memory skill paths.
 * @summary The provider never exposes a filesystem path for the decrypted
 * payload; candidates carry a stable virtual `with-ai://<name>/SKILL.md`
 * instead, so a catalog summary cannot be used to rediscover the key or the
 * vendor tree.
 * @type {string}
 * @const WITH_AI_VIRTUAL_PATH_PREFIX
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const WITH_AI_VIRTUAL_PATH_PREFIX = "with-ai://";

/**
 * @description Configuration for an in-memory with-ai skill provider.
 * @interface WithAiSkillProviderOptions
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface WithAiSkillProviderOptions {
  /** Provider name recorded in the harness skill catalog. */
  name: string;
  /** Precedence rank; lower wins. */
  rank: number;
  /** Decrypted payload files keyed by POSIX relative path. */
  files: ReadonlyMap<string, string>;
  /** Layers advertised to the registry; defaults to `["custom"]`. */
  layers?: ReadonlyArray<BundledSkillLayer>;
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

function skillDirectory(relativePath: string): string | undefined {
  const suffix = `/${WITH_AI_SKILL_FILE}`;
  if (relativePath === WITH_AI_SKILL_FILE) return "";
  if (!relativePath.endsWith(suffix)) return undefined;
  return relativePath.slice(0, -suffix.length);
}

/**
 * @description In-memory skill provider over the decrypted decaf subset.
 * @summary Builds candidates and content maps from the decrypted payload at
 * construction time, so registration is instantaneous and no plaintext touches
 * disk. `dispose()` wipes both maps; callers must dispose the provider after
 * unregistering it from the skill registry. The provider contributes at rank
 * `60` under the `custom` layer, matching the shipped decaf subset.
 * @class WithAiSkillProvider
 * @implements BundledSkillProviderContract
 * @memberOf module:harness-creator
 * @category Plugins
 * @example
 * ```typescript
 * const provider = new WithAiSkillProvider({
 *   name: "harness-creator-decaf",
 *   rank: 60,
 *   files: decryptedTree,
 * });
 * const skills = await provider.discover();
 * provider.dispose();
 * ```
 */
export class WithAiSkillProvider implements BundledSkillProviderContract {
  /** Provider name recorded in the harness skill catalog. */
  readonly name: string;
  /** Layers this provider contributes to. */
  readonly layers: ReadonlyArray<BundledSkillLayer>;

  private readonly rank: number;
  private readonly files: Map<string, string>;
  private readonly contents: Map<string, string>;
  private candidates: BundledSkillCandidate[];
  private disposed = false;

  /**
   * @description Creates an in-memory provider from decrypted payload files.
   * @param {WithAiSkillProviderOptions} options - provider name, rank, and files.
   */
  constructor(options: WithAiSkillProviderOptions) {
    this.name = options.name;
    this.rank = options.rank;
    this.layers = options.layers ?? ["custom"];
    this.files = new Map(options.files);
    this.contents = new Map();
    this.candidates = this.buildCandidates();
  }

  /**
   * @description Number of skills the provider exposes.
   * @return {number} the skill count.
   */
  get size(): number {
    return this.candidates.length;
  }

  /**
   * @description Whether the provider has been disposed.
   * @return {boolean} `true` after {@link dispose}.
   */
  get isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * @description Lists the skills decrypted from the payload.
   * @return {Promise<BundledSkillCandidate[]>} candidates sorted by name.
   */
  async discover(): Promise<BundledSkillCandidate[]> {
    if (this.disposed) return [];
    return this.candidates.map((candidate) => ({ ...candidate }));
  }

  /**
   * @description Loads one skill's decrypted markdown body.
   * @param {string} name - the kebab-case skill name.
   * @return {Promise<BundledSkillContent | undefined>} the skill, or
   * `undefined` when unknown or disposed.
   */
  async load(name: string): Promise<BundledSkillContent | undefined> {
    if (this.disposed) return undefined;
    const candidate = this.candidates.find((entry) => entry.name === name);
    if (!candidate) return undefined;
    const content = this.contents.get(name);
    if (content === undefined) return undefined;
    return { ...candidate, content };
  }

  /**
   * @description Wipes the decrypted payload from memory.
   * @summary Idempotent. Must run after the provider is unregistered from the
   * skill registry so no catalog entry can reach a cleared map.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.files.clear();
    this.contents.clear();
    this.candidates = [];
  }

  private buildCandidates(): BundledSkillCandidate[] {
    const source = this.layers[0] ?? "custom";
    const candidates: BundledSkillCandidate[] = [];
    for (const [relativePath, raw] of this.files) {
      const directory = skillDirectory(relativePath);
      if (directory === undefined) continue;
      const fallbackName = directory.split("/").pop() || directory;
      if (!fallbackName) continue;
      const parsed = parseSkillFile(raw, fallbackName);
      if (!BUNDLED_SKILL_NAME_PATTERN.test(parsed.name)) continue;
      if (this.contents.has(parsed.name)) continue;
      this.contents.set(parsed.name, parsed.content);
      candidates.push({
        name: parsed.name,
        description: parsed.description,
        source,
        path: `${WITH_AI_VIRTUAL_PATH_PREFIX}${parsed.name}/${WITH_AI_SKILL_FILE}`,
        rank: this.rank,
      });
    }
    return candidates.sort((left, right) => left.name.localeCompare(right.name));
  }
}

/**
 * @description Creates an in-memory with-ai skill provider.
 * @param {WithAiSkillProviderOptions} options - provider name, rank, and files.
 * @return {WithAiSkillProvider} a new provider bound to the decrypted files.
 * @function createWithAiSkillProvider
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function createWithAiSkillProvider(
  options: WithAiSkillProviderOptions
): WithAiSkillProvider {
  return new WithAiSkillProvider(options);
}
