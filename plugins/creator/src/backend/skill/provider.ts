import { readdirSync } from "node:fs";
import {
  createBundledSkillProvider,
  type BundledSkillProvider,
} from "@decaf-ts/integrations/plugins/sdk";

/**
 * @description Bundled rank for the creator skills.
 * @summary Lower wins in the harness catalog, so `50` keeps the shipped creator
 * skills ahead of project (`100`), custom (`200`), and user (`300`) skills with
 * the same name.
 * @type {number}
 * @const CREATOR_SKILL_RANK
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_SKILL_RANK = 50;

/**
 * @description Provider name recorded in the harness skill catalog.
 * @type {string}
 * @const CREATOR_SKILL_PROVIDER_NAME
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_SKILL_PROVIDER_NAME = "harness-creator";

/**
 * @description Tests whether a directory contains at least one skill directory.
 * @summary A skill directory is a child directory (conventionally holding a
 * `SKILL.md`). Used to decide whether the optional `decaf` subset is present
 * without letting a missing directory fail boot.
 * @param {string} root - the directory to inspect.
 * @return {boolean} `true` when at least one child directory exists; `false`
 * when the directory is empty, missing, or unreadable.
 * @function hasSkillDirectories
 * @memberOf module:harness-creator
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
 * @description Creates the read-only bundled provider for the creator skills.
 * @summary The returned provider has the generic plugin-SDK contract
 * (`discover`/`load`), which is also the shape the harness skill registry
 * accepts.
 * @param {string} root - absolute path to the creator `skills/` directory.
 * @param {number} [rank=CREATOR_SKILL_RANK] - precedence rank; lower wins.
 * @return {BundledSkillProvider} A provider bound to the creator skill root.
 * @function createCreatorSkillProvider
 * @memberOf module:harness-creator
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
