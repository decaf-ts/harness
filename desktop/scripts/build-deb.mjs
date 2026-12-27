#!/usr/bin/env node
/**
 * Builds `decaf-harness_<version>_amd64.deb` (door 1, criteria 37 and 40).
 *
 * Takes the release binary of `desktop/src-tauri`, the pack, `runtime.json`,
 * the packaged `bwrap` with its licence and sources, the AppArmor rule and its
 * `postinst`/`prerm`, the icon and the menu entry, lays them out and calls
 * `dpkg-deb`. The version comes from the root `package.json`.
 *
 * Usage: `node desktop/scripts/build-deb.mjs [--no-build]`
 * `--no-build` reuses the release binary already built.
 */
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const desktop = path.join(root, "desktop");
const tauri = path.join(desktop, "src-tauri");
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const noBuild = process.argv.includes("--no-build");

function fail(message) {
  console.error(`build-deb: ${message}`);
  process.exit(1);
}

function requireFile(relative) {
  const full = path.join(root, relative);
  if (!existsSync(full)) fail(`missing ${relative}`);
  return full;
}

function run(program, args, options = {}) {
  return execFileSync(program, args, { stdio: "inherit", ...options });
}

function put(source, destination, mode) {
  mkdirSync(path.dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: statSync(source).isDirectory(), dereference: false, verbatimSymlinks: true });
  if (mode) chmodSync(destination, mode);
}

function dirSize(folder) {
  let total = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    total += entry.isDirectory() ? dirSize(full) : statSync(full).size;
  }
  return total;
}

const packDir = requireFile("desktop/pack/pack.json").replace(/\/pack\.json$/, "");
requireFile("desktop/runtime.json");
const bwrapBinary = requireFile("desktop/pack/bubblewrap/bwrap");
const postinst = requireFile("desktop/isolation/postinst");
const prerm = requireFile("desktop/isolation/prerm");
const apparmorRule = requireFile("desktop/isolation/decaf-harness-bwrap");
const license = requireFile("LICENSE.md");

run(process.execPath, [path.join(desktop, "splash/prepare.mjs")]);

if (!noBuild) {
  run("cargo", ["build", "--release", "--manifest-path", path.join(tauri, "Cargo.toml")]);
}
const binary = path.join(tauri, "target/release/decaf-harness");
if (!existsSync(binary)) fail("missing release binary; run without --no-build");

const stage = path.join(tauri, "target/deb-stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

// Program and its own resources.
put(binary, path.join(stage, "usr/bin/decaf-harness"), 0o755);
try {
  execFileSync("strip", ["--strip-unneeded", path.join(stage, "usr/bin/decaf-harness")], { stdio: "ignore" });
} catch {
  /* no strip on this machine: the package stays larger */
}
put(path.join(desktop, "runtime.json"), path.join(stage, "usr/lib/decaf-harness/runtime.json"));
put(bwrapBinary, path.join(stage, "usr/lib/decaf-harness/bwrap"), 0o755);
cpSync(packDir, path.join(stage, "usr/lib/decaf-harness/pack"), { recursive: true });

// Menu entry and icon (door 1, criterion 37).
const icons = path.join(tauri, "icons");
put(path.join(icons, "256x256.png"), path.join(stage, "usr/share/icons/hicolor/256x256/apps/decaf-harness.png"));
put(path.join(icons, "512x512.png"), path.join(stage, "usr/share/icons/hicolor/512x512/apps/decaf-harness.png"));
put(path.join(icons, "256x256.png"), path.join(stage, "usr/share/pixmaps/decaf-harness.png"));
mkdirSync(path.join(stage, "usr/share/applications"), { recursive: true });
writeFileSync(
  path.join(stage, "usr/share/applications/decaf-harness.desktop"),
  [
    "[Desktop Entry]",
    "Type=Application",
    "Name=Decaf Harness",
    "Comment=Decaf Harness desktop application",
    "Exec=decaf-harness",
    "Icon=decaf-harness",
    "Terminal=false",
    "Categories=Development;Utility;",
    "StartupWMClass=decaf-harness",
    "",
  ].join("\n"),
  { mode: 0o644 }
);

// Isolation rule, its install scripts and the licences with Bubblewrap sources.
put(apparmorRule, path.join(stage, "usr/share/decaf-harness/apparmor/decaf-harness-bwrap"), 0o644);
put(license, path.join(stage, "usr/share/doc/decaf-harness/copyright"), 0o644);
const bwrapDocs = path.join(stage, "usr/share/doc/decaf-harness/bubblewrap");
mkdirSync(bwrapDocs, { recursive: true });
for (const name of readdirSync(path.join(desktop, "pack/bubblewrap"))) {
  if (name === "bwrap") continue;
  put(path.join(desktop, "pack/bubblewrap", name), path.join(bwrapDocs, name), 0o644);
}
mkdirSync(path.join(stage, "DEBIAN"), { recursive: true });
put(postinst, path.join(stage, "DEBIAN/postinst"), 0o755);
put(prerm, path.join(stage, "DEBIAN/prerm"), 0o755);

const installedKb = Math.ceil(dirSize(stage) / 1024);
writeFileSync(
  path.join(stage, "DEBIAN/control"),
  [
    "Package: decaf-harness",
    `Version: ${version}`,
    "Section: devel",
    "Priority: optional",
    "Architecture: amd64",
    "Maintainer: decaf-ts <decaf-ts@users.noreply.github.com>",
    `Installed-Size: ${installedKb}`,
    "Depends: libwebkit2gtk-4.1-0, libgtk-3-0t64 | libgtk-3-0, xz-utils, libcap2, libselinux1, libc6 (>= 2.39)",
    "Description: Decaf Harness desktop application",
    " Client-server AI harness in its own window, with its server and tools",
    " packaged for the Linux desktop.",
    "",
  ].join("\n")
);

const output = path.join(desktop, `decaf-harness_${version}_amd64.deb`);
rmSync(output, { force: true });
run("dpkg-deb", ["--root-owner-group", "-Zxz", "--build", stage, output]);
rmSync(stage, { recursive: true, force: true });
const megabytes = (statSync(output).size / (1024 * 1024)).toFixed(1);
console.log(`built ${path.relative(root, output)} (${megabytes} MB)`);
