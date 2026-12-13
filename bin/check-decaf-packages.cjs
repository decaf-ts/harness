#!/usr/bin/env node
"use strict";

/**
 * Guard the installed dependency tree for the zero-symlink start path.
 *
 * `npm run start` must run from published npm packages. The runtime rule is:
 * every @decaf-ts library (including the first-party `@decaf-ts/harness-*`
 * plugin packages and `@decaf-ts/harness-plugin-sdk`) must be a single physical
 * package installed from the registry, never a workspace symlink and never a
 * second nested copy. A symlinked or duplicated `@decaf-ts/ui-decorators`
 * surfaces at boot as "Library already @decaf-ts/ui-decorators registered with
 * version ...".
 *
 * `.bin/*` entries are executable shims npm always creates; they are not module
 * resolution and are the only symlinks this guard ignores. Every other symlink
 * under `node_modules` fails the check.
 */

const { lstatSync, readdirSync, readFileSync, realpathSync, existsSync } =
  require("node:fs");
const { join, relative, resolve, basename } = require("node:path");

const root = resolve(__dirname, "..");
const nodeModules = join(root, "node_modules");

const packages = new Map();
const straySymlinks = [];
const duplicates = [];

function readManifest(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  } catch {
    return undefined;
  }
}

function recordPackage(dir, symlink) {
  const manifest = readManifest(dir);
  if (!manifest || typeof manifest.name !== "string") return;
  let physical;
  try {
    physical = realpathSync(dir);
  } catch {
    return;
  }
  if (manifest.name.startsWith("@decaf-ts/")) {
    const bucket = packages.get(manifest.name) ?? new Map();
    const existing = bucket.get(physical);
    if (existing) {
      existing.locations.add(relative(root, dir));
    } else {
      bucket.set(physical, {
        version: manifest.version,
        locations: new Set([relative(root, dir)]),
      });
    }
    packages.set(manifest.name, bucket);
  }
  if (symlink) {
    let target = "";
    try {
      target = realpathSync(dir);
    } catch {
      target = "<unresolvable>";
    }
    straySymlinks.push({
      name: manifest.name,
      path: relative(root, dir),
      target: relative(root, target),
    });
  }
}

function noteStraySymlink(fullPath) {
  let target;
  try {
    target = relative(root, realpathSync(fullPath));
  } catch {
    target = "<unresolvable>";
  }
  straySymlinks.push({ name: undefined, path: relative(root, fullPath), target });
}

/**
 * Walk a `node_modules` directory without following symlinks. Records every
 * `@decaf-ts/*` package (by physical realpath, for duplicate detection) and
 * every symlink that is not an executable `.bin` shim.
 */
function walkModules(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    let stat;
    try {
      stat = lstatSync(full);
    } catch {
      continue;
    }

    if (entry.name === ".bin") {
      continue;
    }

    if (stat.isSymbolicLink()) {
      if (entry.name.startsWith("@decaf-ts/") || dir.includes("@decaf-ts")) {
        recordPackage(full, true);
      } else {
        noteStraySymlink(full);
      }
      continue;
    }

    if (!stat.isDirectory()) continue;

    if (entry.name.startsWith("@")) {
      let scoped;
      try {
        scoped = readdirSync(full, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const pkg of scoped) {
        const pkgPath = join(full, pkg.name);
        let pkgStat;
        try {
          pkgStat = lstatSync(pkgPath);
        } catch {
          continue;
        }
        if (!pkgStat.isDirectory() && !pkgStat.isSymbolicLink()) continue;
        recordPackage(pkgPath, pkgStat.isSymbolicLink());
        let real = pkgPath;
        if (pkgStat.isSymbolicLink()) {
          try {
            real = realpathSync(pkgPath);
          } catch {
            continue;
          }
        }
        const nested = join(real, "node_modules");
        if (existsSync(nested)) walkModules(nested);
      }
      continue;
    }

    const nested = join(full, "node_modules");
    if (existsSync(nested)) walkModules(nested);
  }
}

if (!existsSync(nodeModules)) {
  process.stderr.write(
    "check-decaf-packages: node_modules is missing. Run `npm install` from the registry before starting.\n"
  );
  process.exit(1);
}

walkModules(nodeModules);

for (const [name, copies] of packages) {
  if (copies.size > 1) {
    const detail = [...copies.entries()]
      .map(([physical, info]) => {
        return `    ${info.version} -> ${relative(root, physical)} (${[...info.locations].join(", ")})`;
      })
      .join("\n");
    duplicates.push(`${name} has ${copies.size} physical copies:\n${detail}`);
  }
}

const problems = [];
for (const entry of straySymlinks) {
  const label = entry.name ? `${entry.name} (` : "";
  const close = entry.name ? ")" : "";
  problems.push(
    `symlink ${label}${entry.path}${close} -> ${entry.target}; install the npm package physically (no workspace or linked packages)`
  );
}
problems.push(...duplicates);

const uiDecorators = packages.get("@decaf-ts/ui-decorators");
if (!uiDecorators) {
  problems.push("@decaf-ts/ui-decorators is not installed");
} else {
  for (const [physical, info] of uiDecorators) {
    process.stdout.write(
      `check-decaf-packages: @decaf-ts/ui-decorators@${info.version} at ${relative(root, physical)}\n`
    );
  }
}

const packageCount = [...packages.keys()].length;

if (problems.length) {
  process.stderr.write(
    `check-decaf-packages: dependency tree is not zero-symlink / deduplicated:\n${problems
      .map((problem) => `  - ${problem}`)
      .join("\n")}\n`
  );
  process.stderr.write(
    "check-decaf-packages: run `npm ci` from the registry at the repository root (no workspaces, no local @decaf-ts links) before starting.\n"
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `check-decaf-packages: zero package symlinks; one physical copy each of ${packageCount} @decaf-ts package(s)\n`
  );
}
