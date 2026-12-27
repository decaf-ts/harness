import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service } from "@decaf-ts/core";
import {
  SkillError,
  isSkillName,
  type SkillRegistryService,
  type SkillSummary,
} from "../../skills/SkillRegistryService";
import type { AgentProfileService } from "../../studio/AgentProfileService";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool";
import type { ToolRegistry } from "../ToolRegistry";

/**
 * @description Registered name of the skill tool
 * @const SKILL_TOOL_NAME
 * @category Tools
 */
export const SKILL_TOOL_NAME = "skill";

/**
 * @description A parsed `/skill-name` composer invocation
 * @summary `name` is the kebab-case skill name without the leading slash;
 * `rest` is the remaining text after the command (empty when none).
 * @interface SkillInvocation
 * @category Tools
 */
export interface SkillInvocation {
  name: string;
  rest: string;
}

/**
 * @description Slash-command metadata exposed to the composer for one skill
 * @summary `command` includes the leading slash (for example `/code-review`),
 * while `name` is the bare skill name.
 * @interface SkillSlashCommand
 * @category Tools
 */
export interface SkillSlashCommand {
  command: string;
  name: string;
  description: string;
}

/**
 * @description Escape text for safe inclusion in skill markup
 * @summary Replaces `&`, `<`, and `>` with their HTML entities. Intended for
 * element text, not attribute values.
 * @param {string} value - the text to escape.
 * @returns {string} the escaped text.
 * @function escapeSkillText
 * @category Tools
 */
export function escapeSkillText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * @description Escape text for safe inclusion in a skill markup attribute
 * @summary Applies {@link escapeSkillText} and additionally replaces double
 * quotes with `&quot;`.
 * @param {string} value - the attribute value to escape.
 * @returns {string} the escaped attribute value.
 * @function escapeSkillAttr
 * @category Tools
 */
export function escapeSkillAttr(value: string): string {
  return escapeSkillText(value)
    .replaceAll('"', "&quot;");
}

/**
 * @description Parse a composer `/skill-name` invocation
 * @summary Accepts a trimmed string of the form `/<kebab-case-name>` optionally
 * followed by whitespace and arbitrary text. Returns `null` for non-strings or
 * anything that does not match the slash-command shape.
 * @param {string} text - the composer input.
 * @returns {SkillInvocation | null} the parsed name and remainder, or null.
 * @function parseSkillInvocation
 * @category Tools
 */
export function parseSkillInvocation(text: string): SkillInvocation | null {
  if (typeof text !== "string") return null;
  const match = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+([\s\S]*))?$/.exec(
    text.trim()
  );
  if (!match) return null;
  return { name: match[1], rest: match[2] ?? "" };
}

/**
 * @description Project a skill catalog into composer slash commands
 * @summary Preserves catalog order and maps each skill's name and description
 * into a `/name` command entry.
 * @param {Array<SkillSummary>} catalog - the available skills.
 * @returns {Array<SkillSlashCommand>} one command per skill.
 * @function skillSlashCommands
 * @category Tools
 */
export function skillSlashCommands(
  catalog: readonly SkillSummary[]
): SkillSlashCommand[] {
  return catalog.map((skill) => ({
    command: `/${skill.name}`,
    name: skill.name,
    description: skill.description,
  }));
}

/**
 * @description Render the `<available_skills>` catalog block
 * @summary Lists each skill as `- name (source): description` with names
 * attribute-escaped and descriptions text-escaped. An empty catalog still
 * returns the opening and closing tags.
 * @param {Array<SkillSummary>} catalog - the available skills.
 * @returns {string} the catalog markup.
 * @function renderSkillCatalog
 * @category Tools
 */
export function renderSkillCatalog(catalog: readonly SkillSummary[]): string {
  if (catalog.length === 0) return "<available_skills>\n</available_skills>";
  return [
    "<available_skills>",
    ...catalog.map(
      (skill) =>
        `- ${escapeSkillAttr(skill.name)} (${skill.source}): ${escapeSkillText(
          skill.description
        )}`
    ),
    "</available_skills>",
  ].join("\n");
}

/**
 * @description Neutralize envelope tags inside a skill body
 * @summary Escapes the `<` of the block's own opening and closing
 * `skill_content`/`skill_instructions` tags so a body cannot close the
 * envelope early. Every other `<` and `&` in the body stays as written.
 * @param {string} content - the raw skill instructions body.
 * @return {string} the body with envelope tags neutralized.
 * @function neutralizeSkillEnvelope
 * @category Tools
 */
export function neutralizeSkillEnvelope(content: string): string {
  return content.replace(/<(?=\/?skill_(?:content|instructions)\b)/gi, "&lt;");
}

/**
 * @description Render a loaded skill as a `<skill_content>` block
 * @summary Emits the resource guidance followed by the full skill instructions.
 * When the skill has a `SKILL.md` path, the base directory (the path with the
 * trailing `/SKILL.md` removed) is reported; otherwise the owning layer is named.
 * Names and source labels are attribute/text-escaped. The body is printed raw
 * except that its own envelope opening/closing tags are neutralized so code in
 * a skill keeps its `<` and `&`.
 * @param {Object} skill - the loaded skill: `name`, `source`, and `content`
 * strings plus an optional `path` string pointing at its `SKILL.md`.
 * @returns {string} the skill content markup.
 * @function renderSkillContent
 * @category Tools
 */
export function renderSkillContent(skill: {
  name: string;
  path?: string;
  source: string;
  content: string;
}): string {
  const resources = skill.path
    ? `Base directory for this skill: ${escapeSkillText(
        skill.path.replace(/\/SKILL\.md$/, "")
      )}`
    : `Resources for this skill are managed by the "${escapeSkillText(
        skill.source
      )}" layer.`;
  return [
    `<skill_content name="${escapeSkillAttr(skill.name)}">`,
    "<skill_resources>",
    resources,
    "Resolve relative paths mentioned by this skill against the base directory before using them. Load referenced resources only as needed.",
    "</skill_resources>",
    "",
    "<skill_instructions>",
    neutralizeSkillEnvelope(skill.content),
    "</skill_instructions>",
    "</skill_content>",
  ].join("\n");
}

const SKILL_TOOL_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    name: {
      type: "string",
      description:
        "Exact kebab-case skill name from the available skills catalog. Omit to list the catalog.",
    },
  },
};

/**
 * @description Built-in `skill` tool backed by a skill registry
 * @summary With no name it returns the `<available_skills>` catalog of
 * model-invocable skills and exposes catalog data plus composer slash commands
 * in `meta`. With a name it validates kebab-case, loads the winning skill,
 * rejects a skill whose `modelInvocable` is false, and returns its
 * `<skill_content>` block.
 * @class SkillTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new SkillTool(skillRegistry);
 * const catalog = await tool.execute({}, context);
 * const loaded = await tool.execute({ name: "code-review" }, context);
 * ```
 */
export class SkillTool extends Tool {
  /**
   * @description Tool name, `skill`
   */
  readonly name = SKILL_TOOL_NAME;

  /**
   * @description Model-facing description of the skill tool
   */
  readonly description =
    "List the available skills, or load one skill's full instructions. Call it before acting on a task that names or clearly matches a skill in the catalog.";

  /**
   * @description JSON schema accepting an optional kebab-case `name`
   */
  readonly parameters = SKILL_TOOL_PARAMETERS;

  /**
   * @description Create a skill tool over a skill registry
   * @param {SkillRegistryService} skills - the registry used to list and load
   * skills.
   */
  constructor(private readonly skills: SkillRegistryService) {
    super();
  }

  /**
   * @description List the skill catalog or load one skill
   * @summary An omitted, `null`, or empty `name` lists the model-invocable
   * catalog and returns `skills`, `commands`, and `sessionId` metadata.
   * Otherwise the name must be kebab-case; a skill with
   * `modelInvocable: false` is rejected as not available for model invocation.
   * The loaded skill's name, source, path, and invocation are returned in
   * `meta`.
   * @param {Record<string, any>} args - optional `name`.
   * @param {ToolExecutionContext} context - supplies the session id.
   * @returns {Promise<ToolOutput>} the catalog or skill content markup.
   * @throws {SkillError} when the name is not kebab-case, the skill is unknown
   * or disappeared while loading (`SKILL_NOT_FOUND`, 404), or the skill is not
   * model-invocable (`SKILL_NOT_MODEL_INVOCABLE`, 403).
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const chosen = await this.chosenSkills(context.sessionId);
    if (args.name === undefined || args.name === null || args.name === "") {
      const snapshot = await this.skills.snapshot();
      const catalog = snapshot.skills.filter(
        (entry) =>
          entry.invocation.modelInvocable &&
          (!chosen || chosen.includes(entry.name))
      );
      return {
        content: renderSkillCatalog(catalog),
        meta: { skills: catalog, commands: skillSlashCommands(catalog), sessionId: context.sessionId },
      };
    }
    const name = String(args.name);
    if (!isSkillName(name)) {
      throw new SkillError(
        `Invalid skill name "${name}"; expected kebab-case`
      );
    }
    if (chosen && !chosen.includes(name)) {
      throw new SkillError(
        `Skill "${name}" is not available to this agent`,
        "SKILL_NOT_AVAILABLE",
        403
      );
    }
    const skill = await this.skills.load(name);
    if (!skill.invocation.modelInvocable) {
      throw new SkillError(
        `Skill "${name}" is not available for model invocation`,
        "SKILL_NOT_MODEL_INVOCABLE",
        403
      );
    }
    return {
      content: renderSkillContent(skill),
      meta: {
        name: skill.name,
        source: skill.source,
        path: skill.path,
        invocation: { command: `/${skill.name}`, name: skill.name },
        sessionId: context.sessionId,
      },
    };
  }

  private async chosenSkills(
    sessionId: string | undefined
  ): Promise<readonly string[] | undefined> {
    if (!sessionId) return undefined;
    let profiles: AgentProfileService | undefined;
    try {
      profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    } catch {
      return undefined;
    }
    return profiles.skillsForSession(sessionId);
  }
}

/**
 * @description Register a {@link SkillTool} on a tool registry
 * @summary Convenience wrapper that constructs the tool over the supplied skill
 * registry and returns the registration's disposer.
 * @param {ToolRegistry} registry - the target tool registry.
 * @param {SkillRegistryService} skills - the skill registry backing the tool.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @returns {function(): void} the registration disposer.
 * @throws {HarnessError} when the `skill` name is already registered.
 * @function registerSkillTool
 * @category Tools
 */
export function registerSkillTool(
  registry: ToolRegistry,
  skills: SkillRegistryService,
  ...args: MaybeContextualArg<any>
): () => void {
  return registry.register(new SkillTool(skills), ...args);
}
