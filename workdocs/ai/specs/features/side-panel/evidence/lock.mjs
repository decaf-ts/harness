/**
 * Writes into package-lock.json the entries of the root package and of the plugins whose manifest this work
 * changes, as npm would, with no npm and no network. The order of the entries and of the fields of the file is kept.
 * Run from the root of the repository: node workdocs/ai/specs/features/side-panel/evidence/lock.mjs [--check]
 * With --check it writes nothing and fails when the lock and the manifests differ.
 */
import { readFileSync, writeFileSync } from "node:fs";

const file = "package-lock.json";
const text = readFileSync(file, "utf8");
const lock = JSON.parse(text);
const FIELDS = ["dependencies", "devDependencies", "peerDependencies", "peerDependenciesMeta"];
const MANIFESTS = [
  "",
  "plugins/side-panel",
  "plugins/browser",
  "plugins/files",
  "plugins/git",
  "plugins/terminal",
  "plugins/workspaces",
];

const sorted = (value) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(
        Object.keys(value)
          .sort((a, b) => a.localeCompare(b, "en"))
          .map((key) => [key, sorted(value[key])])
      )
    : value;

const fieldsOf = (manifest) =>
  Object.fromEntries(
    FIELDS.filter((field) => manifest[field] !== undefined).map((field) => [field, sorted(manifest[field])])
  );

const update = (entry, fields) => {
  for (const field of FIELDS) {
    if (field in fields) entry[field] = fields[field];
    else delete entry[field];
  }
};

for (const folder of MANIFESTS) {
  const manifest = JSON.parse(readFileSync(`${folder ? `${folder}/` : ""}package.json`, "utf8"));
  const fields = fieldsOf(manifest);
  if (!folder) {
    update(lock.packages[""], fields);
    continue;
  }
  if (!lock.packages[folder]) {
    const fresh = { name: manifest.name, version: manifest.version, license: manifest.license };
    for (const field of ["dependencies", "devDependencies"]) if (field in fields) fresh[field] = fields[field];
    if (manifest.engines) fresh.engines = manifest.engines;
    for (const field of ["peerDependencies", "peerDependenciesMeta"]) if (field in fields) fresh[field] = fields[field];
    lock.packages[folder] = fresh;
  }
  update(lock.packages[folder], fields);
  const link = `node_modules/${manifest.name}`;
  if (!(link in lock.packages)) lock.packages[link] = { resolved: folder, link: true };
}

const next = JSON.stringify(lock, null, 2) + "\n";
if (process.argv.includes("--check")) process.exit(next === text ? 0 : 1);
writeFileSync(file, next);
