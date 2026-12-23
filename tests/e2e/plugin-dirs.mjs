import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../plugins");

/**
 * Every plugin folder of the repository, for the `pluginDirs` of a test server. The server does not find
 * `plugins/dummy` by itself, as it is marked `decaf.plugin.reference`; giving `pluginDirs` replaces its own
 * search, so all of them go.
 */
export const PLUGIN_DIRS = readdirSync(ROOT).map((name) => join(ROOT, name));
