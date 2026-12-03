/**
 * The workflow role manifest.
 *
 * Role keys are matched exactly after whitespace and comma normalization.
 * Commas belong to some keys (`feature, refactoring`), so a key is never split
 * on a comma. Role behavior comes from the bundled `setup-pstack` skill.
 */

/**
 * @description Whether a role holds one route or a list of routes
 * @const ROLE_SHAPES
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const ROLE_SHAPES = ["single", "list"] as const;

/**
 * @description Shape of a role's configured route list
 * @typedef {"single" | "list"} RoleShape
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export type RoleShape = (typeof ROLE_SHAPES)[number];

/**
 * @description One role in the workflow role manifest
 * @interface RoleSpec
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface RoleSpec {
  /** Exact key as written in the role configuration. Commas belong to the key. */
  readonly key: string;
  /** Whether the role accepts one route or a list of routes. */
  readonly shape: RoleShape;
}

/**
 * @description The nine workflow roles, in the order `setup-pstack` documents them
 * @const ROLE_MANIFEST
 * @type {ReadonlyArray<RoleSpec>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const ROLE_MANIFEST = [
  { key: "feature, refactoring", shape: "single" },
  { key: "bug-fix", shape: "single" },
  { key: "perf-issue", shape: "single" },
  { key: "hillclimb", shape: "single" },
  { key: "judgment and prose", shape: "single" },
  { key: "arena runners", shape: "list" },
  { key: "arena cross-judge pool", shape: "list" },
  { key: "swarm workers", shape: "list" },
  { key: "interrogate reviewers", shape: "list" },
] as const satisfies readonly RoleSpec[];

/**
 * @description Role key carried by the manifest
 * @typedef RoleKey
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export type RoleKey = (typeof ROLE_MANIFEST)[number]["key"];

/**
 * @description Roles upstream retired
 * @summary An older role configuration may still name one; readers drop it
 * silently instead of reporting an unknown role.
 * @const RETIRED_ROLE_KEYS
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const RETIRED_ROLE_KEYS = [
  "hardest tasks",
  "how explorer",
  "how explainer",
  "why investigators",
  "why synthesizer",
  "reflect tooling",
  "reflect judgment, divergent, synthesizer",
  "architect runners",
] as const;

const RETIRED_ROLE_KEY_SET = new Set<string>(RETIRED_ROLE_KEYS);

/**
 * @description Whether a key names a retired upstream role
 * @param {string} raw - the role key to normalize and test.
 * @return {boolean} true when the role was retired upstream.
 * @function isRetiredRoleKey
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function isRetiredRoleKey(raw: string): boolean {
  return RETIRED_ROLE_KEY_SET.has(normalizeRoleName(raw));
}

/**
 * @description Normalize role-key spacing and comma formatting
 * @summary Does not split on commas, because commas belong to some role keys.
 * @param {string} raw - the raw role key.
 * @return {string} the normalized key.
 * @function normalizeRoleName
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function normalizeRoleName(raw: string): string {
  return raw
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/:+$/, "")
    .trim();
}

/**
 * @description Look up one role by its exact normalized key
 * @param {string} raw - the raw role key.
 * @return {RoleSpec | undefined} the matching role, or undefined.
 * @function findRole
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function findRole(raw: string): RoleSpec | undefined {
  const key = normalizeRoleName(raw);
  return ROLE_MANIFEST.find((role) => role.key === key);
}

/**
 * @description Whether a string is one of the manifest role keys
 * @param {string} raw - the value to test.
 * @return {boolean} true when the value names a manifest role.
 * @function isRoleKey
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function isRoleKey(raw: string): raw is RoleKey {
  return findRole(raw) !== undefined;
}
