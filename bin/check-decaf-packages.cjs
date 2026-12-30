#!/usr/bin/env node
"use strict";

/**
 * Guard the installed dependency tree against module-duplicating layouts.
 *
 * The runtime rule is: every @decaf-ts library the harness process loads must be
 * a single physical package. Two copies of a decorated library in one process
 * surface at boot as "Library already @decaf-ts/<name> registered with version
 * ...", so both the workspace links npm creates and any stray nested copy are
 * reported here instead of failing somewhere inside decoration registration.
 *
 * Two modes:
 *
 * - start mode (default, run by `prestart`): this repository is an npm
 *   workspace checkout, so npm links the `@decaf-ts/harness-*` workspace
 *   packages into `node_modules`. Those links are allowed when they resolve
 *   inside a declared workspace, the vendored `@decaf-ts/for-angular` link
 *   into `angular-lib/` (created by `npm run lib:sync`) is allowed, the
 *   documented `node_modules/@angular/*` sibling links created by
 *   `bin/link-angular.mjs` (`npm run link:angular`) that resolve into the
 *   sibling `for-angular/node_modules/@angular` checkout are allowed, and
 *   nested copies inside an expressly dev-only tool package
 *   (`DEV_ONLY_PACKAGES`, never imported by the server) are ignored. A link
 *   that resolves to nothing and points directly inside the folder of a `/*`
 *   pattern of `workspaces` is a leftover of a renamed or removed workspace:
 *   nothing can be loaded through it, so it is reported with the `npm install`
 *   that cleans it and the start goes on. Any other symlink and any duplicate
 *   physical copy of a runtime package still fails.
 *
 * - strict mode (`--strict` or `CHECK_DEPS_STRICT=1`): the published-install
 *   gate. Every @decaf-ts package must be a physical registry install with no
 *   workspace links and exactly one copy. Run it against a tarball/consumer
 *   install, not this working tree.
 *
 * `.bin/*` entries are executable shims npm always creates; they are not module
 * resolution and are the only symlinks ignored in both modes.
 */

const {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  readlinkSync,
  existsSync,
} = require("node:fs");
const { dirname, join, relative, resolve, sep } = require("node:path");

const strict =
  process.argv.includes("--strict") || process.env.CHECK_DEPS_STRICT === "1";

/**
 * Packages whose dependency graph is isolated dev tooling, never imported by
 * the harness process, so their nested copies are not runtime duplicates.
 * `@decaf-ts/cli` arrives through the creator workspace's `@decaf-ts/with-ai`
 * devDependency and pins the previous decaf line (`decoration ^0.20`,
 * `logging ^0.30`), which npm nests beside the runtime `1.0.0` installs.
 */
const DEV_ONLY_PACKAGES = new Set(["@decaf-ts/cli"]);

const root = resolve(__dirname, "..");
const nodeModules = join(root, "node_modules");

const packages = new Map();
const devOnlyCopies = new Map();
const straySymlinks = [];
const workspaceLinks = [];
const duplicates = [];

function readManifest(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  } catch {
    return undefined;
  }
}

/** Resolve the package roots declared by the root `workspaces` field. */
function readWorkspaceDirs() {
  const manifest = readManifest(root);
  const patterns = Array.isArray(manifest?.workspaces)
    ? manifest.workspaces
    : [];
  const dirs = new Set();
  for (const pattern of patterns) {
    const segments = pattern.split("/");
    const star = segments.indexOf("*");
    if (star === -1) {
      dirs.add(resolve(root, pattern));
      continue;
    }
    if (star !== segments.length - 1) continue;
    const base = resolve(root, ...segments.slice(0, -1));
    let entries;
    try {
      entries = readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) dirs.add(join(base, entry.name));
    }
  }
  return [...dirs].map((dir) => {
    try {
      return realpathSync(dir);
    } catch {
      return dir;
    }
  });
}

const workspaceDirs = readWorkspaceDirs();

/** Folders named by the `/*` patterns of `workspaces`; a removed folder leaves links here. */
function readWorkspaceGlobBases() {
  const manifest = readManifest(root);
  const patterns = Array.isArray(manifest?.workspaces)
    ? manifest.workspaces
    : [];
  const bases = new Set();
  for (const pattern of patterns) {
    if (typeof pattern !== "string") continue;
    const segments = pattern.split("/");
    if (segments.length < 2 || segments[segments.length - 1] !== "*") continue;
    bases.add(resolve(root, ...segments.slice(0, -1)));
  }
  return [...bases];
}

const workspaceGlobBases = readWorkspaceGlobBases();
const vendoredLib = join(root, "angular-lib");
const siblingAngular = join(
  resolve(root, ".."),
  "for-angular",
  "node_modules",
  "@angular"
);
const leftoverLinks = [];

function isWorkspaceTarget(physical) {
  return (
    physical === vendoredLib ||
    workspaceDirs.some(
      (dir) => physical === dir || physical.startsWith(dir + sep)
    )
  );
}

function isSiblingAngularLink(path, physical) {
  return (
    path.startsWith(join("node_modules", "@angular") + sep) &&
    (physical === siblingAngular || physical.startsWith(siblingAngular + sep))
  );
}

/**
 * Target of a symlink that resolves to nothing, when it sits directly inside a
 * workspace folder matched by a `/*` pattern: the workspace it named was
 * renamed or removed, and the next `npm install` removes the link.
 */
function leftoverWorkspaceTarget(linkPath) {
  let raw;
  try {
    raw = readlinkSync(linkPath);
  } catch {
    return undefined;
  }
  const target = resolve(dirname(linkPath), raw);
  return workspaceGlobBases.includes(dirname(target)) ? target : undefined;
}

function noteSymlink(dir, name, physical) {
  const entry = {
    name,
    path: relative(root, dir),
    target: physical ? relative(root, physical) : "<unresolvable>",
  };
  if (
    !strict &&
    physical &&
    (isWorkspaceTarget(physical) || isSiblingAngularLink(entry.path, physical))
  ) {
    workspaceLinks.push(entry);
    return;
  }
  if (!strict && !physical) {
    const leftover = leftoverWorkspaceTarget(dir);
    if (leftover) {
      leftoverLinks.push({ ...entry, target: relative(root, leftover) });
      return;
    }
  }
  straySymlinks.push(entry);
}

function recordPackage(dir, symlink, devOnly) {
  const manifest = readManifest(dir);
  const name =
    manifest && typeof manifest.name === "string" ? manifest.name : undefined;
  let physical;
  try {
    physical = realpathSync(dir);
  } catch {
    physical = undefined;
  }
  if (name && physical && name.startsWith("@decaf-ts/")) {
    const location = relative(root, dir);
    if (devOnly) {
      const bucket = devOnlyCopies.get(name) ?? new Set();
      bucket.add(`${manifest.version} -> ${relative(root, physical)}`);
      devOnlyCopies.set(name, bucket);
    } else {
      const bucket = packages.get(name) ?? new Map();
      const existing = bucket.get(physical);
      if (existing) {
        existing.locations.add(location);
      } else {
        bucket.set(physical, {
          version: manifest.version,
          locations: new Set([location]),
        });
      }
      packages.set(name, bucket);
    }
  }
  if (symlink) noteSymlink(dir, name, physical);
}

/**
 * Walk a `node_modules` directory without following symlinks. Records every
 * `@decaf-ts/*` package (by physical realpath, for duplicate detection) and
 * every symlink that is not an executable `.bin` shim.
 */
function walkModules(dir, devOnly) {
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
        recordPackage(full, true, devOnly);
      } else {
        let physical;
        try {
          physical = realpathSync(full);
        } catch {
          physical = undefined;
        }
        noteSymlink(full, undefined, physical);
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
        const manifest = readManifest(pkgPath);
        const nestedDevOnly =
          devOnly ||
          (!strict &&
            !!manifest &&
            typeof manifest.name === "string" &&
            DEV_ONLY_PACKAGES.has(manifest.name));
        recordPackage(pkgPath, pkgStat.isSymbolicLink(), devOnly);
        let real = pkgPath;
        if (pkgStat.isSymbolicLink()) {
          try {
            real = realpathSync(pkgPath);
          } catch {
            continue;
          }
        }
        const nested = join(real, "node_modules");
        if (existsSync(nested)) walkModules(nested, nestedDevOnly);
      }
      continue;
    }

    const nested = join(full, "node_modules");
    if (existsSync(nested)) walkModules(nested, devOnly);
  }
}

if (!existsSync(nodeModules)) {
  process.stderr.write(
    "check-decaf-packages: node_modules is missing. Run `npm install` from the registry before starting.\n"
  );
  process.exit(1);
}

walkModules(nodeModules, false);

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

if (leftoverLinks.length) {
  process.stdout.write(
    `check-decaf-packages: leftover link(s) of a removed workspace: ${leftoverLinks
      .map((entry) => entry.name ?? entry.path)
      .join(", ")}; run \`npm install\` to clean\n`
  );
}

const problems = [];
for (const entry of straySymlinks) {
  const label = entry.name ? `${entry.name} (` : "";
  const close = entry.name ? ")" : "";
  const hint = strict
    ? "install the npm package physically (no workspace or linked packages)"
    : "link it from a declared workspace, the vendored angular-lib, or install the npm package physically";
  problems.push(
    `symlink ${label}${entry.path}${close} -> ${entry.target}; ${hint}`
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
    `check-decaf-packages: dependency tree is not ${strict ? "zero-symlink / " : ""}deduplicated:\n${problems
      .map((problem) => `  - ${problem}`)
      .join("\n")}\n`
  );
  process.stderr.write(
    strict
      ? "check-decaf-packages: run `npm ci` from the registry at the repository root (no workspaces, no local @decaf-ts links) before starting.\n"
      : "check-decaf-packages: start mode allows this repository's own workspace links; remove the duplicates above, or run `npm run check:deps:strict` to validate a published install.\n"
  );
  process.exitCode = 1;
} else {
  const devOnlyCount = [...devOnlyCopies.values()].reduce(
    (total, bucket) => total + bucket.size,
    0
  );
  const devOnlyNote = devOnlyCount
    ? `; ignored ${devOnlyCount} dev-only nested copy(ies) under ${[...DEV_ONLY_PACKAGES].join(", ")}`
    : "";
  process.stdout.write(
    strict
      ? `check-decaf-packages: zero package symlinks; one physical copy each of ${packageCount} @decaf-ts package(s)\n`
      : `check-decaf-packages: ${workspaceLinks.length} workspace link(s) allowed; one physical copy each of ${packageCount} @decaf-ts runtime package(s)${devOnlyNote}\n`
  );
}
