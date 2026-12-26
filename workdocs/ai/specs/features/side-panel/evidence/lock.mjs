/**
 * Writes the workspace of the side panel into package-lock.json, as npm would, with no npm and no network.
 * Run from the root of the repository: node workdocs/ai/specs/features/side-panel/evidence/lock.mjs [--check]
 * With --check it writes nothing and fails when the lock and the manifest differ.
 */
import { readFileSync, writeFileSync } from "node:fs";
const file = "package-lock.json";
const text = readFileSync(file, "utf8");
const lock = JSON.parse(text);
const { name, version, license, engines, peerDependencies, peerDependenciesMeta } = JSON.parse(readFileSync("plugins/side-panel/package.json", "utf8"));
lock.packages["node_modules/" + name] = { resolved: "plugins/side-panel", link: true };
lock.packages["plugins/side-panel"] = { name, version, license, engines, peerDependencies, peerDependenciesMeta };
const [root, ...rest] = Object.entries(lock.packages);
lock.packages = Object.fromEntries([root, ...rest.sort(([a], [b]) => a.localeCompare(b, "en"))]);
const next = JSON.stringify(lock, null, 2) + "\n";
if (process.argv.includes("--check")) process.exit(next === text ? 0 : 1);
writeFileSync(file, next);
