import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  GenuiSkillCandidate,
  GenuiSkillContent,
  GenuiSkillProviderContract,
} from "../../shared/contracts";
import { GenuiError } from "../../shared/errors";

/**
 * @description Provider name recorded in the harness skill catalog
 * @const GENUI_SKILL_PROVIDER_NAME
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_SKILL_PROVIDER_NAME = "harness-genui";

/**
 * @description Bundled precedence rank
 * @summary Lower wins in the harness catalog; `50` makes the audited bundled
 * `genui` skill beat project (`100`), custom (`200`), and user (`300`) skills
 * with the same name, preserving the upstream `source: bundled` semantics.
 * @const GENUI_SKILL_RANK
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_SKILL_RANK = 50;

function parseFrontmatter(raw: string): {
  description: string;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    throw new GenuiError(
      "The bundled genui SKILL.md has no frontmatter",
      "GenuiSkillError"
    );
  }
  const end = normalized.indexOf("\n---\n", 4);
  if (end < 0) {
    throw new GenuiError(
      "The bundled genui SKILL.md has unterminated frontmatter",
      "GenuiSkillError"
    );
  }
  const header = normalized.slice(4, end);
  const line = /^description\s*:\s*(.+?)\s*$/mu.exec(header);
  if (!line) {
    throw new GenuiError(
      "The bundled genui SKILL.md frontmatter has no description",
      "GenuiSkillError"
    );
  }
  return {
    description: line[1]!.replace(/^['"]|['"]$/gu, ""),
    body: normalized.slice(end + 5),
  };
}

/**
 * @description Read-only provider for the bundled `genui` skill
 * @summary Ships the audited `SKILL.md` as static package content under
 * `skills/genui`. The file is the single source of the routing description and
 * the component reference; nothing is copied into code.
 * @class GenuiSkillProvider
 * @implements GenuiSkillProvider
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * const provider = new GenuiSkillProvider("/opt/harness-genui");
 * const catalog = await provider.discover();
 * const skill = await provider.load("genui");
 * ```
 */
export class GenuiSkillProvider implements GenuiSkillProviderContract {
  readonly name = GENUI_SKILL_PROVIDER_NAME;
  readonly description =
    "Bundled provider for the genui skill covering the decaf-ui fence and component vocabulary.";
  private readonly path: string;
  private cached?: { description: string; body: string };

  constructor(pluginDirectory: string) {
    this.path = join(pluginDirectory, "skills", "genui", "SKILL.md");
  }

  /**
   * @description Absolute path to the bundled SKILL.md
   * @return {string} the file path.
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
      throw new GenuiError(
        error,
        "GenuiSkillError",
        500
      );
    }
    this.cached = parseFrontmatter(raw);
    return this.cached;
  }

  async discover(): Promise<GenuiSkillCandidate[]> {
    const { description } = await this.read();
    return [
      {
        name: "genui",
        description,
        source: "custom",
        rank: GENUI_SKILL_RANK,
        path: dirname(this.path),
      } as GenuiSkillCandidate,
    ];
  }

  async load(name: string): Promise<GenuiSkillContent | undefined> {
    if (name !== "genui") return undefined;
    const { description, body } = await this.read();
    return {
      name: "genui",
      description,
      content: body,
      source: "custom",
      rank: GENUI_SKILL_RANK,
      path: dirname(this.path),
    } as GenuiSkillContent;
  }
}
