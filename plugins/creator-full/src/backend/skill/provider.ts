import { readdirSync } from "node:fs";
import {
  createBundledSkillProvider,
  type BundledSkillProvider,
} from "@decaf-ts/integrations/plugins/sdk";

/**
 * @description Bundled rank for the five creator skills.
 * @summary Lower wins in the harness catalog, so `50` keeps the shipped creator
 * skills ahead of the materialized decaf subset (`60`).
 * @type {number}
 * @const CREATOR_SKILL_RANK
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const CREATOR_SKILL_RANK = 50;

/**
 * @description Bundled rank for the optional materialized decaf-ts subset.
 * @type {number}
 * @const DECAF_SKILL_RANK
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const DECAF_SKILL_RANK = 60;

/**
 * @description Provider name recorded for the creator skills.
 * @type {string}
 * @const CREATOR_SKILL_PROVIDER_NAME
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const CREATOR_SKILL_PROVIDER_NAME = "harness-creator";

/**
 * @description Provider name recorded for the materialized decaf-ts subset.
 * @type {string}
 * @const DECAF_SKILL_PROVIDER_NAME
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const DECAF_SKILL_PROVIDER_NAME = "harness-creator-decaf";

/**
 * @description Tests whether a directory contains at least one skill directory.
 * @summary A skill directory is a child directory (conventionally holding a
 * `SKILL.md`). A missing or unreadable directory returns `false` instead of
 * throwing, so the full profile can fall back to the lean five-skill set.
 * @param {string} root - the directory to inspect.
 * @return {boolean} `true` when at least one child directory exists.
 * @function hasSkillDirectories
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export function hasSkillDirectories(root: string): boolean {
  try {
    return readdirSync(root, { withFileTypes: true }).some((entry) =>
      entry.isDirectory()
    );
  } catch {
    return false;
  }
}

/**
 * @description Creates the bundled provider for the creator skill directory.
 * @param {string} root - absolute path to the creator `skills/creator` directory.
 * @param {number} [rank=CREATOR_SKILL_RANK] - precedence rank; lower wins.
 * @return {BundledSkillProvider} A provider bound to the creator skill root.
 * @function createCreatorSkillProvider
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export function createCreatorSkillProvider(
  root: string,
  rank: number = CREATOR_SKILL_RANK
): BundledSkillProvider {
  return createBundledSkillProvider({
    name: CREATOR_SKILL_PROVIDER_NAME,
    root,
    rank,
  });
}

/**
 * @description Creates the bundled provider for the materialized decaf-ts subset.
 * @param {string} root - absolute path to the materialized `skills/decaf` directory.
 * @param {number} [rank=DECAF_SKILL_RANK] - precedence rank; lower wins.
 * @return {BundledSkillProvider} A provider bound to the decaf skill root.
 * @function createDecafSkillProvider
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export function createDecafSkillProvider(
  root: string,
  rank: number = DECAF_SKILL_RANK
): BundledSkillProvider {
  return createBundledSkillProvider({
    name: DECAF_SKILL_PROVIDER_NAME,
    root,
    rank,
  });
}
