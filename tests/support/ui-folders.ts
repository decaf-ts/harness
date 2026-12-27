import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");

/**
 * The folders that hold screens, for the rules that walk the UI sources: `src/ui` and the `src/ui` of each
 * plugin that has one.
 * @return {string[]} paths relative to the repository root.
 */
export const uiFolders = (): string[] =>
  ["src/ui", ...readdirSync(resolve(ROOT, "plugins")).map((id) => `plugins/${id}/src/ui`)].filter((folder) => existsSync(resolve(ROOT, folder)));
