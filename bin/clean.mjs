#!/usr/bin/env node
/**
 * Removes the logs and temporary folders working in this repository generates,
 * from one list with two groups:
 *
 * - light: root logs and log folders, the Playwright folders, test and
 *   coverage output, the desktop staging/extraction/smoke/install-check
 *   folders and `desktop/pack`, `.tmp-*`, `.reset-guard-*`, the test fixtures
 *   written at the root, `.creator-*`/`.harness-creator-*`, a root `chromium/`,
 *   and the test folders left in the system temporary folder (only our
 *   prefixes, only of this user, older than one hour, none in use);
 * - heavy: `desktop/src-tauri/target` (finished installers found under its
 *   `bundle` folders move to `desktop/` first), `desktop/.cache`, the Angular
 *   caches and the tool caches in `node_modules` (`.cache`, `.vite*`, `.vitest`).
 *
 * Usage: `npm run clean` (both groups), `npm run clean -- --light` (light
 * only), `--dry-run` (list each entry with its size, remove nothing).
 *
 * Never removes installers at `desktop/*.deb`, the packages of `node_modules`, `angular-lib`,
 * `lib`, `dist`, `workdocs/**`, `graphify-out`, `.codegraph`, worktrees, env
 * files, the harness homes, any versioned file (git is asked per target inside
 * the repository) or the contents of a symbolic link (links are not followed).
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");

/** Age above which a system temporary folder of ours may be removed. */
export const TEMP_AGE_MS = 60 * 60 * 1000;

/** Prefixes our tests and desktop checks give to folders in the system temporary folder. */
const TEMP_PREFIXES = [
  ".creator-scaffold-",
  "browser-env-",
  "browser-install-",
  "browser-probe-",
  "browser-tools-",
  "bundled-skills-",
  "chat-theme-",
  "check-decaf-packages-test-",
  "commands-bundle-",
  "creator-decaf-",
  "creator-dotdot-",
  "creator-policy-",
  "creator-runtime-scaffold-",
  "creator-scaffold-",
  "creator-secret-",
  "creator-source-",
  "creator-taken-",
  "creator-wp6-",
  "custom-command-",
  "decaf-check-deb-",
  "decaf-harness-clean-",
  "decaf-harness-splash-playwright",
  "decaf-install-",
  "decaf-isolation-",
  "decaf-modlens-work-",
  "dummy-broken-",
  "harness-",
  "hook-store-",
  "init-env-test-",
  "integrations-sync-",
  "jest_",
  "ng-serve-block-",
  "ng-serve-test-",
  "office-env-",
  "office-unit-",
  "open-in-app-icns-",
  "paperclip-",
  "patch-env-test-",
  "plugin-detail-",
  "plugin-list-",
  "pre-push-clean-",
  "providers-fs-",
  "saa3603-",
  "saa3637-",
  "saa3780-",
  "saa3800-",
  "saa3802-",
  "saa3804-",
  "saa3820-",
  "saa3881-",
  "sandbox-bwrap-",
  "statechart-",
  "terminal-live-",
  "terminal-page-",
  "terminal-pin-",
  "terminal-review-",
  "terminal-tools-unit-",
  "voice-externals-",
  "voice-load-check-",
  "watch-pr-fork-",
];

/**
 * ONE list with two groups. Repo paths support a trailing `*` in a segment;
 * `light.systemTemp` holds the prefixes allowed in the system temporary folder.
 */
export const CLEAN = {
  light: {
    paths: [
      "*.log",
      "logs",
      ".playwright-cli",
      ".playwright-mcp",
      "playwright-report",
      "test-results",
      "blob-report",
      "coverage",
      ".tmp-*",
      ".reset-guard-*",
      ".creator-*",
      ".harness-creator-*",
      ".haness-creator-*",
      "chromium",
      "desktop/pack",
      "desktop/splash/dist",
      "desktop/src-tauri/target/deb-stage",
      "desktop/.cache/smoke.*",
      "desktop/.cache/minimal-bus.*",
      "desktop/.cache/registry-extract-*",
      "desktop/.cache/bwrap-extract-*",
      "desktop/.cache/pack-lock-*",
    ],
    systemTemp: TEMP_PREFIXES,
  },
  heavy: {
    paths: [
      "desktop/src-tauri/target",
      "desktop/.cache",
      ".angular",
      "src/frontend/.angular",
      "node_modules/.cache",
      "node_modules/.vite",
      "node_modules/.vite-temp",
      "node_modules/.vitest",
    ],
  },
};

const INSTALLER_EXTENSIONS = /\.(deb|exe|msi)$/i;

function contains(parent, child) {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  return `${value.toFixed(1)} ${units[unit]}`;
}

function pathSize(path) {
  let info;
  try {
    info = lstatSync(path);
  } catch {
    return 0;
  }
  if (info.isSymbolicLink()) return 0;
  if (!info.isDirectory()) return info.size;
  let total = 0;
  let entries;
  try {
    entries = readdirSync(path);
  } catch {
    return 0;
  }
  for (const entry of entries) total += pathSize(join(path, entry));
  return total;
}

/** Runs `git ls-files` for one target inside the repository; true when it holds versioned files. */
function isVersioned(rootDir, target) {
  const rel = relative(rootDir, target);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return false;
  const result = spawnSync(
    "git",
    ["--literal-pathspecs", "-C", rootDir, "ls-files", "-z", "--", rel.split(sep).join("/")],
    { encoding: "utf8" }
  );
  return (result.status ?? 1) === 0 && (result.stdout ?? "").length > 0;
}

function segmentRegex(segment) {
  const escaped = segment.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(/\*/g, ".*")}$`);
}

function expandPattern(rootDir, pattern) {
  const segments = pattern.split("/");
  let current = [rootDir];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const last = index === segments.length - 1;
    const next = [];
    for (const directory of current) {
      if (segment.includes("*")) {
        const matcher = segmentRegex(segment);
        let entries;
        try {
          entries = readdirSync(directory, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          if (!matcher.test(entry.name)) continue;
          if (!last && (entry.isSymbolicLink() || !entry.isDirectory())) continue;
          next.push(join(directory, entry.name));
        }
      } else {
        const candidate = join(directory, segment);
        let info;
        try {
          info = lstatSync(candidate);
        } catch {
          continue;
        }
        if (!last && (info.isSymbolicLink() || !info.isDirectory())) continue;
        next.push(candidate);
      }
    }
    current = next;
    if (current.length === 0) break;
  }
  return current;
}

/** First existing absolute path for a computed installer destination. */
function installerDestination(desktopDir, name) {
  const direct = join(desktopDir, name);
  if (!existsSync(direct)) return direct;
  const extension = name.slice(name.lastIndexOf("."));
  const stem = name.slice(0, name.length - extension.length);
  for (let index = 2; index < 1000; index += 1) {
    const candidate = join(desktopDir, `${stem}-${index}${extension}`);
    if (!existsSync(candidate)) return candidate;
  }
  throw new Error(`no free installer name for ${name}`);
}

/**
 * Copies a file between the desktop folders, falling back to copy + unlink
 * when rename cannot cross a device.
 */
function moveFile(source, destination) {
  try {
    renameSync(source, destination);
  } catch {
    copyFileSync(source, destination);
    unlinkSync(source);
  }
}

/** Moves finished installers found under the Tauri bundle folders to `desktop/`. */
function keepInstallers(targetDir, desktopDir) {
  const kept = [];
  for (const bundle of ["release/bundle", "debug/bundle"]) {
    const directory = join(targetDir, ...bundle.split("/"));
    if (!existsSync(directory)) continue;
    const walk = (current) => {
      let entries;
      try {
        entries = readdirSync(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = join(current, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.isFile() || !INSTALLER_EXTENSIONS.test(entry.name)) continue;
        const isDeb = /\.deb$/i.test(entry.name);
        const inBundle = full.split(sep).includes("bundle");
        if (!isDeb && !(inBundle && /\.(exe|msi)$/i.test(entry.name))) continue;
        const destination = installerDestination(desktopDir, basename(full));
        moveFile(full, destination);
        kept.push(basename(destination));
      }
    };
    walk(directory);
  }
  return kept;
}

let openPathsCache;

/** Paths known to be held by a running process (best effort: process cwd and open files on Linux). */
function openPaths() {
  if (openPathsCache) return openPathsCache;
  const paths = [resolve(process.cwd())];
  if (process.platform === "linux") {
    let pids = [];
    try {
      pids = readdirSync("/proc").filter((name) => /^\d+$/.test(name));
    } catch {
      pids = [];
    }
    for (const pid of pids) {
      try {
        paths.push(resolve(readlinkSync(`/proc/${pid}/cwd`)));
      } catch {
        // Process gone or not ours.
      }
      try {
        for (const fd of readdirSync(`/proc/${pid}/fd`)) {
          try {
            const target = readlinkSync(`/proc/${pid}/fd/${fd}`);
            if (isAbsolute(target)) paths.push(resolve(target));
          } catch {
            // Closed meanwhile or not ours.
          }
        }
      } catch {
        // Not ours or gone.
      }
    }
  }
  openPathsCache = paths;
  return paths;
}

function isPathInUse(target) {
  return openPaths().some((held) => contains(target, held));
}

function ownedByCurrentUser(info) {
  if (typeof process.getuid !== "function") return true;
  return info.uid === process.getuid();
}

function collectRepoPaths(rootDir, patterns, group, desktopOnly) {
  const entries = [];
  const skipped = [];
  const realRoot = realpathSync(rootDir);
  for (const pattern of patterns) {
    if (desktopOnly && !pattern.startsWith("desktop/")) continue;
    for (const match of expandPattern(rootDir, pattern)) {
      let info;
      try {
        info = lstatSync(match);
      } catch {
        continue;
      }
      if (info.isSymbolicLink()) {
        skipped.push({ display: relative(rootDir, match), reason: "symbolic link" });
        continue;
      }
      let real;
      try {
        real = realpathSync(match);
      } catch {
        continue;
      }
      if (!contains(rootDir, match) || !contains(realRoot, real)) {
        skipped.push({ display: relative(rootDir, match), reason: "outside its root" });
        continue;
      }
      if (isVersioned(rootDir, match)) {
        skipped.push({ display: relative(rootDir, match), reason: "versioned" });
        continue;
      }
      entries.push({
        path: match,
        display: relative(rootDir, match).split(sep).join("/"),
        size: pathSize(match),
        group,
        kind: "path",
      });
    }
  }
  return { entries, skipped };
}

function collectSystemTemp(tempRoot, prefixes) {
  const entries = [];
  const skipped = [];
  let names;
  try {
    names = readdirSync(tempRoot);
  } catch {
    return { entries, skipped };
  }
  let realRoot;
  try {
    realRoot = realpathSync(tempRoot);
  } catch {
    return { entries, skipped };
  }
  const cutoff = Date.now() - TEMP_AGE_MS;
  for (const name of names) {
    if (!prefixes.some((prefix) => name.startsWith(prefix))) continue;
    const candidate = join(tempRoot, name);
    let info;
    try {
      info = lstatSync(candidate);
    } catch {
      continue;
    }
    if (!info.isDirectory() || info.isSymbolicLink()) continue;
    if (!ownedByCurrentUser(info)) continue;
    if (info.mtimeMs >= cutoff) continue;
    let real;
    try {
      real = realpathSync(candidate);
    } catch {
      continue;
    }
    if (!contains(tempRoot, candidate) || !contains(realRoot, real)) continue;
    if (isPathInUse(real)) continue;
    entries.push({
      path: candidate,
      display: candidate,
      size: pathSize(candidate),
      group: "light",
      kind: "temp",
    });
  }
  return { entries, skipped };
}

/**
 * Runs the clean and prints each entry it removes (or would remove with
 * `--dry-run`).
 * @param {object} [options] - clean options.
 * @param {string} [options.root] - repository root.
 * @param {string} [options.tempRoot] - system temporary folder.
 * @param {boolean} [options.light] - remove only the light group.
 * @param {boolean} [options.dryRun] - list entries and sizes, remove nothing.
 * @param {boolean} [options.desktopOnly] - light group limited to `desktop/` targets.
 * @returns {{removed: Array<{display: string, size: number}>, skipped: Array<{display: string, reason: string}>, keptInstallers: string[], freed: number, failed: number}} the outcome.
 */
export function runClean(options = {}) {
  const rootDir = resolve(options.root ?? REPO_ROOT);
  const tempRoot = resolve(options.tempRoot ?? tmpdir());
  const dryRun = Boolean(options.dryRun);
  const desktopOnly = Boolean(options.desktopOnly);
  const groups = options.light || desktopOnly
    ? [["light", CLEAN.light]]
    : [
        ["light", CLEAN.light],
        ["heavy", CLEAN.heavy],
      ];

  let entries = [];
  let skipped = [];
  for (const [group, definition] of groups) {
    const collected = collectRepoPaths(rootDir, definition.paths, group, desktopOnly);
    entries.push(...collected.entries);
    skipped.push(...collected.skipped);
  }
  if (!desktopOnly) {
    const temp = collectSystemTemp(tempRoot, CLEAN.light.systemTemp);
    entries.push(...temp.entries);
    skipped.push(...temp.skipped);
  }

  const removed = [];
  const keptInstallers = [];
  let freed = 0;
  let failed = 0;

  for (const entry of entries) {
    const isDesktopTarget = entry.kind === "path" &&
      entry.display === "desktop/src-tauri/target";
    if (dryRun) {
      let size = entry.size;
      if (isDesktopTarget) {
        // Installers under bundle are kept: do not count them as freed.
        for (const bundle of ["release/bundle", "debug/bundle"]) {
          const directory = join(entry.path, ...bundle.split("/"));
          if (!existsSync(directory)) continue;
          const walk = (current) => {
            let children;
            try {
              children = readdirSync(current, { withFileTypes: true });
            } catch {
              return;
            }
            for (const child of children) {
              if (child.isSymbolicLink()) continue;
              const full = join(current, child.name);
              if (child.isDirectory()) walk(full);
              else if (child.isFile() && INSTALLER_EXTENSIONS.test(child.name)) {
                size = Math.max(0, size - pathSize(full));
              }
            }
          };
          walk(directory);
        }
      }
      process.stdout.write(`[clean] would remove ${entry.display} (${humanSize(size)})\n`);
      continue;
    }
    try {
      if (isDesktopTarget) {
        const kept = keepInstallers(entry.path, join(rootDir, "desktop"));
        for (const name of kept) {
          keptInstallers.push(name);
          process.stdout.write(`[clean] kept installer desktop/${name}\n`);
        }
      }
      const real = realpathSync(entry.path);
      const realRoot = entry.kind === "temp"
        ? realpathSync(tempRoot)
        : realpathSync(rootDir);
      if (!contains(realRoot, real)) {
        skipped.push({ display: entry.display, reason: "outside its root" });
        continue;
      }
      const size = entry.kind === "path" ? pathSize(entry.path) : entry.size;
      rmSync(entry.path, { recursive: true, force: true });
      freed += size;
      removed.push({ display: entry.display, size });
      process.stdout.write(`[clean] removed ${entry.display} (${humanSize(size)})\n`);
    } catch (error) {
      failed += 1;
      process.stdout.write(
        `[clean] WARNING: could not remove ${entry.display}: ${error?.message ?? error}\n`
      );
    }
  }

  for (const item of skipped) {
    process.stdout.write(`[clean] kept ${item.display} (${item.reason})\n`);
  }

  const count = dryRun ? entries.length : removed.length;
  if (dryRun) {
    const total = entries.reduce((sum, entry) => sum + entry.size, 0);
    process.stdout.write(
      `[clean] dry run: ${entries.length} item(s) would be removed, ${humanSize(total)} would be freed.\n`
    );
  } else {
    process.stdout.write(
      `[clean] removed ${count} item(s), ${skipped.length} kept, ${humanSize(freed)} freed.\n`
    );
  }
  return { removed, skipped, keptInstallers, freed, failed };
}

/**
 * Parses the command line of `bin/clean.mjs`.
 * @param {string[]} argv - arguments after the script name.
 * @returns {{light: boolean, dryRun: boolean, desktopOnly: boolean, root: string, tempRoot: string}} parsed options.
 */
export function parseArgs(argv) {
  const options = {
    light: false,
    dryRun: false,
    desktopOnly: false,
    root: process.env.HARNESS_CLEAN_ROOT || REPO_ROOT,
    tempRoot: process.env.HARNESS_CLEAN_TMP || tmpdir(),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--light") options.light = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--root" || arg === "--tmp") {
      const value = argv[index + 1];
      if (!value) throw new Error(`${arg} requires a folder`);
      if (arg === "--root") options.root = value;
      else options.tempRoot = value;
      index += 1;
    } else throw new Error(`unknown option ${arg}`);
  }
  return options;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const result = runClean(options);
    process.exitCode = result.failed > 0 ? 1 : 0;
  } catch (error) {
    process.stderr.write(`[clean] ${error?.message ?? error}\n`);
    process.exitCode = 2;
  }
}
