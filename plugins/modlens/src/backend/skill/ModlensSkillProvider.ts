import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  ModlensSkillCandidate,
  ModlensSkillContent,
  ModlensSkillProviderContract,
} from "../../shared/contracts";
import { MODLENS_SKILL_NAME, MODLENS_SKILL_RANK } from "../../shared/defaults";
import { ModlensError } from "../../shared/errors";

/**
 * @description Registered name of the modlens skill provider
 * @const {string}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const MODLENS_SKILL_PROVIDER_NAME = "harness-modlens";

function parseFrontmatter(raw: string): {
  description: string;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    throw new ModlensError(
      "The bundled modlens SKILL.md has no frontmatter",
      "ModlensSkillError"
    );
  }
  const end = normalized.indexOf("\n---\n", 4);
  if (end < 0) {
    throw new ModlensError(
      "The bundled modlens SKILL.md has unterminated frontmatter",
      "ModlensSkillError"
    );
  }
  const header = normalized.slice(4, end);
  const line = /^description\s*:\s*(.+?)\s*$/mu.exec(header);
  if (!line?.[1]) {
    throw new ModlensError(
      "The bundled modlens SKILL.md frontmatter has no description",
      "ModlensSkillError"
    );
  }
  return {
    description: line[1].replace(/^['"]|['"]$/gu, ""),
    body: normalized.slice(end + 5),
  };
}

/**
 * @description Skill provider for the bundled `modlens` skill
 * @summary Reads `skills/modlens/SKILL.md` from the plugin directory, parses
 * its frontmatter description once, and serves one discoverable, loadable
 * skill. Missing or malformed files raise a modlens error instead of silently
 * returning no skill.
 * @class ModlensSkillProvider
 * @implements {ModlensSkillProviderContract}
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { ModlensSkillProvider } from "@decaf-ts/harness-modlens";
 *
 * const provider = new ModlensSkillProvider(pluginDirectory);
 * const [skill] = await provider.discover();
 * const loaded = await provider.load(skill.name);
 * ```
 */
export class ModlensSkillProvider
  implements ModlensSkillProviderContract
{
  readonly name = MODLENS_SKILL_PROVIDER_NAME;
  readonly description =
    "Bundled provider for the modlens skill covering image understanding through modlens_read_image.";
  private readonly path: string;
  private cached?: { description: string; body: string };

  constructor(pluginDirectory: string) {
    this.path = join(
      pluginDirectory,
      "skills",
      MODLENS_SKILL_NAME,
      "SKILL.md"
    );
  }

  /**
   * @description Absolute path of the bundled skill file
   * @returns {string} path to `skills/modlens/SKILL.md`.
   */
  skillPath(): string {
    return this.path;
  }

  private async read(): Promise<{ description: string; body: string }> {
    if (this.cached) return this.cached;
    let raw: string;
    try {
      raw = await readFile(this.path, "utf8");
    } catch (error: unknown) {
      throw new ModlensError(error, "ModlensSkillError", 500);
    }
    this.cached = parseFrontmatter(raw);
    return this.cached;
  }

  /**
   * @description List the bundled skill
   * @returns {Promise<ModlensSkillCandidate[]>} a single candidate with its description, rank and directory.
   * @throws {ModlensError} when the skill file is missing or malformed.
   */
  async discover(): Promise<ModlensSkillCandidate[]> {
    const { description } = await this.read();
    return [
      {
        name: MODLENS_SKILL_NAME,
        description,
        source: "custom",
        rank: MODLENS_SKILL_RANK,
        path: dirname(this.path),
      },
    ];
  }

  /**
   * @description Load the bundled skill by name
   * @param {string} name - requested skill name.
   * @returns {Promise<ModlensSkillContent | undefined>} the skill body, or `undefined` when the name is not `modlens`.
   * @throws {ModlensError} when the skill file is missing or malformed.
   */
  async load(
    name: string
  ): Promise<ModlensSkillContent | undefined> {
    if (name !== MODLENS_SKILL_NAME) return undefined;
    const { description, body } = await this.read();
    return {
      name: MODLENS_SKILL_NAME,
      description,
      content: body,
      source: "custom",
      rank: MODLENS_SKILL_RANK,
      path: dirname(this.path),
    };
  }
}
