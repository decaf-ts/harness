/**
 * @module shared/skills
 * @description Pure-skill contracts shared by the harness runtime, the server and the frontend.
 * @summary Defines the invocation policy, the catalog entry shape returned by `GET /skills`,
 * the bounded source view returned by `GET /skills/:name/source`, and the transport contract
 * the client uses to read them. Shared TypeScript only: no `node:*`, Nest or Angular imports.
 */

/**
 * @description Kebab-case pattern accepted for skill names
 * @summary One or more lowercase alphanumeric segments separated by single hyphens.
 * @const SKILL_NAME_PATTERN
 * @category Skills
 */
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * @description Whether a value is a valid kebab-case skill name
 * @param {unknown} value - the value to test.
 * @return {boolean} true when the value is a string matching {@link SKILL_NAME_PATTERN}.
 * @function isSkillName
 * @category Skills
 */
export function isSkillName(value: unknown): value is string {
  return typeof value === "string" && SKILL_NAME_PATTERN.test(value);
}

/**
 * @description Who may invoke a skill
 * @summary `modelInvocable` allows the `skill` tool and the session catalog to use the
 * skill; `userInvocable` allows the `/name` gesture. Omitted frontmatter keys default both
 * to `true`.
 * @interface SkillInvocationPolicy
 * @category Skills
 */
export interface SkillInvocationPolicy {
  /** Whether the model may load the skill through the `skill` tool. */
  modelInvocable: boolean;
  /** Whether the user may invoke the skill with `/name`. */
  userInvocable: boolean;
}

/**
 * @description Default invocation policy when a skill declares no policy keys
 * @const DEFAULT_SKILL_INVOCATION_POLICY
 * @category Skills
 */
export const DEFAULT_SKILL_INVOCATION_POLICY: Readonly<SkillInvocationPolicy> =
  {
    modelInvocable: true,
    userInvocable: true,
  };

/**
 * @description Catalog entry returned by the skill registry and `GET /skills`
 * @summary Carries the validated name, normalized description, owning source layer,
 * optional source path and invocation policy.
 * @interface SkillCatalogEntry
 * @category Skills
 */
export interface SkillCatalogEntry {
  /** Validated kebab-case skill name. */
  name: string;
  /** Short description supplied by the provider, or an empty string. */
  description: string;
  /** Source layer that won catalog resolution for this name. */
  source: string;
  /** Optional provider-specific source path. */
  path?: string;
  /** Who may invoke the skill. */
  invocation: SkillInvocationPolicy;
}

/**
 * @description Bounded raw source returned by `GET /skills/:name/source`
 * @summary `content` is the raw `SKILL.md` text (frontmatter included), at most 256 KiB;
 * `truncated` is true when the file was cut. `path` is present only when the winning
 * provider listed a path for the skill.
 * @interface SkillSourceView
 * @category Skills
 */
export interface SkillSourceView {
  /** Skill name. */
  name: string;
  /** Source path listed by the winning provider, when it has one. */
  path?: string;
  /** Raw skill source text, at most 256 KiB. */
  content: string;
  /** Whether the source was cut at the size limit. */
  truncated: boolean;
}

/**
 * @description Client transport used to read the skill catalog and skill sources
 * @summary Bound to the `AGENT_SKILL_TRANSPORT` injection token by the application shell.
 * The skill UI reads through this contract so `src/ui` never imports the frontend.
 * @interface SkillTransport
 * @category Skills
 */
export interface SkillTransport {
  /** List the merged, de-duplicated skill catalog. */
  catalog(): Promise<SkillCatalogEntry[]>;
  /** Read one listed skill's bounded raw source. */
  source(name: string): Promise<SkillSourceView>;
}

export * from "./library";
