/**
 * Writes the workspace of the plugin into package-lock.json, as npm would, with no npm and no network: the present name
 * and the fields of its manifest, and the peers of plugins/workspaces. Run from the root of the repository, after a change of its package.json:
 * node workdocs/ai/specs/features/open-in-app/evidence/lock.mjs [--check]
 * With --check it writes nothing and fails when the lock and the manifest differ.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const file = "package-lock.json";
const text = readFileSync(file, "utf8");
const lock = JSON.parse(text);
const folder = existsSync("plugins/open-in-app/package.json") ? "plugins/open-in-app" : "plugins/open-with";
const manifest = JSON.parse(readFileSync(`${folder}/package.json`, "utf8"));
const FIELDS = ["name", "version", "license", "dependencies", "devDependencies", "engines", "peerDependencies", "peerDependenciesMeta"];
const packages = {};
for (const [path, entry] of Object.entries(lock.packages)) {
  if (path === "plugins/open-with" || path === "node_modules/@decaf-ts/harness-open-with") continue;
  packages[path.replace(/^plugins\/open-with\//, `${folder}/`)] = entry;
}
packages[`node_modules/${manifest.name}`] = { resolved: folder, link: true };
packages[folder] = Object.fromEntries(FIELDS.filter((field) => manifest[field]).map((field) => [field, manifest[field]]));
// The workspaces plugin asks this one for the list of editors: its peers change too.
const user = JSON.parse(readFileSync("plugins/workspaces/package.json", "utf8"));
for (const field of ["peerDependencies", "peerDependenciesMeta"]) packages["plugins/workspaces"][field] = user[field];
const [root, ...rest] = Object.entries(packages);
lock.packages = Object.fromEntries([root, ...rest.sort(([a], [b]) => a.localeCompare(b, "en"))]);
const next = JSON.stringify(lock, null, 2) + "\n";
if (process.argv.includes("--check")) process.exit(next === text ? 0 : 1);
writeFileSync(file, next);
