import { constants } from "node:fs";
import { access, lstat } from "node:fs/promises";
import { join } from "node:path";

/**
 * @description The lock files of a Node project and the install command each one names
 * @summary Checked in this order: pnpm, yarn, npm.
 * @const LOCKFILE_INSTALLS
 * @category Tasks
 */
export const LOCKFILE_INSTALLS: ReadonlyArray<readonly [string, string]> = [
  ["pnpm-lock.yaml", "pnpm install --frozen-lockfile"],
  ["yarn.lock", "yarn install --frozen-lockfile"],
  ["package-lock.json", "npm ci"],
];

async function realFile(path: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink() || !info.isFile()) return false;
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * @description The install command of the first lock file of a folder
 * @summary `pnpm-lock.yaml` first, then `yarn.lock`, then `package-lock.json`;
 * a lock file that is a link, or is not a regular file, is ignored.
 * @param {string} folder - the folder of the repository.
 * @return {Promise<string | undefined>} the install command, or `undefined` when no lock file is there.
 * @function detectLockfile
 * @category Tasks
 */
export async function detectLockfile(
  folder: string
): Promise<string | undefined> {
  for (const [file, command] of LOCKFILE_INSTALLS) {
    if (await realFile(join(folder, file))) return command;
  }
  return undefined;
}

/**
 * @description The package manager program named by the lock file of a folder
 * @summary `pnpm` for `pnpm-lock.yaml`, `yarn` for `yarn.lock`, and `npm` for
 * `package-lock.json` or none; a lock file that is a link, or is not a regular
 * file, is ignored.
 * @param {string} folder - the folder of the repository.
 * @return {Promise<('pnpm'|'yarn'|'npm')>} the program that runs its scripts.
 * @function lockfileProgram
 * @category Tasks
 */
export async function lockfileProgram(
  folder: string
): Promise<"pnpm" | "yarn" | "npm"> {
  const install = await detectLockfile(folder);
  const program = install?.split(" ")[0];
  return program === "pnpm" || program === "yarn" ? program : "npm";
}

/**
 * @description The setup of a folder no one configured: the install of its lock file
 * @summary Only a folder with a real `package.json` beside a real lock file
 * names a setup; anything else has none.
 * @param {string} folder - the folder of the task.
 * @return {Promise<string | undefined>} the install command, or `undefined`.
 * @function inferredSetup
 * @category Tasks
 */
export async function inferredSetup(
  folder: string
): Promise<string | undefined> {
  if (!(await realFile(join(folder, "package.json")))) return undefined;
  return detectLockfile(folder);
}
