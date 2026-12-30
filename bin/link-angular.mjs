#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const harnessRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const nodeModules = path.join(harnessRoot, "node_modules");
const angularDir = path.join(nodeModules, "@angular");
const farmRoot = path.join(nodeModules, "@decaf-ts", "for-angular");

function safeRealpath(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function log(message) {
  process.stdout.write(`[link-angular] ${message}\n`);
}

function fail(message) {
  process.stderr.write(`[link-angular] ${message}\n`);
  process.exitCode = 1;
}

function repoRootFromPackage(packageFile) {
  let dir = path.dirname(packageFile);
  for (let depth = 0; depth < 4; depth += 1) {
    if (
      fs.existsSync(
        path.join(dir, "node_modules", "@angular", "core", "package.json"),
      )
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function farmInfo() {
  const lexical = path.join(farmRoot, "package.json");
  const real = safeRealpath(lexical);
  if (!real) return { inUse: false, repoRoot: null };
  return {
    inUse: real !== lexical,
    repoRoot: repoRootFromPackage(real),
  };
}

function siblingRepoRoot() {
  const candidate = path.resolve(harnessRoot, "..", "for-angular");
  if (candidate.split(path.sep).includes("node_modules")) return null;
  const manifest = readJson(path.join(candidate, "package.json"));
  if (!manifest || manifest.name !== "@decaf-ts/for-angular") return null;
  if (
    !fs.existsSync(
      path.join(candidate, "node_modules", "@angular", "core", "package.json"),
    )
  ) {
    return null;
  }
  return candidate;
}

function expectedAngularVersions() {
  const manifest = readJson(path.join(harnessRoot, "package.json"));
  if (!manifest) return new Map();
  const merged = {
    ...(manifest.dependencies || {}),
    ...(manifest.devDependencies || {}),
  };
  const versions = new Map();
  for (const [name, spec] of Object.entries(merged)) {
    if (!name.startsWith("@angular/")) continue;
    if (typeof spec === "string" && /^\d+\.\d+\.\d+(?:[-+].+)?$/.test(spec)) {
      versions.set(name, spec);
    }
  }
  return versions;
}

function versionMismatches(sourceAngular) {
  const mismatches = [];
  for (const [name, expected] of expectedAngularVersions()) {
    const pkgName = name.slice("@angular/".length);
    const manifest = readJson(
      path.join(sourceAngular, pkgName, "package.json"),
    );
    if (!manifest) {
      mismatches.push(`${name}: missing (expected ${expected})`);
    } else if (manifest.version !== expected) {
      mismatches.push(`${name}: ${manifest.version} != ${expected}`);
    }
  }
  return mismatches;
}

function desiredLinks(sourceAngular) {
  return fs
    .readdirSync(sourceAngular, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith("."))
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort()
    .map((name) => ({
      name,
      source: path.join(sourceAngular, name),
      target: path.join(angularDir, name),
    }));
}

function ensureRealAngularDir() {
  const stat = fs.lstatSync(angularDir, { throwIfNoEntry: false });
  if (!stat) {
    fs.mkdirSync(angularDir, { recursive: true });
    return;
  }
  if (stat.isSymbolicLink()) {
    fs.unlinkSync(angularDir);
    fs.mkdirSync(angularDir, { recursive: true });
    log(`replaced scope symlink ${angularDir} with a real directory`);
    return;
  }
  if (!stat.isDirectory()) {
    fs.rmSync(angularDir, { force: true });
    fs.mkdirSync(angularDir, { recursive: true });
  }
}

function linkPackage(target, source) {
  const targetReal = safeRealpath(target);
  const sourceReal = safeRealpath(source);
  if (targetReal && sourceReal && targetReal === sourceReal) return false;
  const relative = path.relative(path.dirname(target), source);
  const current = fs.lstatSync(target, { throwIfNoEntry: false });
  const backup = `${target}.link-angular-backup-${process.pid}`;
  let moved = false;
  if (current) {
    fs.renameSync(target, backup);
    moved = true;
  }
  try {
    fs.symlinkSync(relative, target, "dir");
  } catch (error) {
    if (moved && !fs.existsSync(target)) {
      fs.renameSync(backup, target);
    }
    throw error;
  }
  if (moved) {
    fs.rmSync(backup, { recursive: true, force: true });
  }
  return true;
}

function ensureFrontendNodeModulesLink() {
  const frontendDir = path.join(harnessRoot, "src", "frontend");
  if (!fs.existsSync(frontendDir)) return;
  const target = path.join(frontendDir, "node_modules");
  const existing = fs.lstatSync(target, { throwIfNoEntry: false });
  if (existing && !existing.isSymbolicLink()) return;
  const expected = path.relative(frontendDir, nodeModules);
  if (existing?.isSymbolicLink()) {
    if (safeRealpath(target) === safeRealpath(nodeModules)) return;
    fs.unlinkSync(target);
  }
  fs.symlinkSync(expected, target, "dir");
  log(`linked ${path.relative(harnessRoot, target)} -> ${expected}`);
}

function main() {
  if (!fs.existsSync(nodeModules) || !fs.existsSync(angularDir)) {
    return;
  }
  ensureFrontendNodeModulesLink();
  const farm = farmInfo();
  const repoRoot = farm.repoRoot ?? siblingRepoRoot();
  if (!repoRoot) {
    if (farm.inUse) {
      fail(
        "for-angular symlink farm is in use but for-angular/node_modules/@angular was not found; cannot keep a single @angular/core copy",
      );
    }
    return;
  }
  const sourceAngular = path.join(repoRoot, "node_modules", "@angular");
  const mismatches = versionMismatches(sourceAngular);
  if (mismatches.length) {
    const message = `for-angular node_modules/@angular does not match harness pins: ${mismatches.join("; ")}`;
    if (farm.inUse) {
      fail(message);
    } else {
      log(`skipping link: ${message}`);
    }
    return;
  }
  const links = desiredLinks(sourceAngular);
  if (!links.length) {
    if (farm.inUse) {
      fail(
        `for-angular symlink farm is in use but ${sourceAngular} has no packages to link`,
      );
    }
    return;
  }
  ensureRealAngularDir();
  let updated = 0;
  for (const { target, source } of links) {
    if (linkPackage(target, source)) updated += 1;
  }
  for (const { target, source } of links) {
    const resolved = safeRealpath(target);
    const expected = safeRealpath(source);
    if (resolved !== expected) {
      fail(`verification failed: ${target} resolves to ${resolved}, expected ${expected}`);
      return;
    }
  }
  const coreVersion = readJson(
    path.join(angularDir, "core", "package.json"),
  )?.version;
  log(
    `linked ${links.length} @angular package(s) (${updated} updated); @angular/core ${coreVersion} resolves to ${safeRealpath(path.join(angularDir, "core"))}`,
  );
}

main();
