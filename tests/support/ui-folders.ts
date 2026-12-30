import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");

/**
 * The folders that hold screens, for the rules that walk the UI sources: `src/ui`, the `src/ui` of each plugin
 * that has one and the `src/cli/ui` second screen entry of the plugins that have one.
 * @return {string[]} paths relative to the repository root.
 */
export const uiFolders = (): string[] =>
  [
    "src/ui",
    ...readdirSync(resolve(ROOT, "plugins")).flatMap((id) => [`plugins/${id}/src/ui`, `plugins/${id}/src/cli/ui`]),
  ].filter((folder) => existsSync(resolve(ROOT, folder)));
