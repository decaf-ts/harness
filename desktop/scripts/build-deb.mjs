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
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { runClean } from "../../bin/clean.mjs";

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

const home = homedir();
const user = (() => {
  try {
    return userInfo().username;
  } catch {
    return process.env.USER ?? "";
  }
})();
const cargoHome = process.env.CARGO_HOME || path.join(home, ".cargo");

if (!noBuild) {
  // No path of the build computer (with its account name) stays in the binary:
  // every prefix is remapped before rustc sees it.
  const remaps = [
    [cargoHome, "/build/cargo"],
    [root, "/build/harness"],
    [home, "/build/home"],
  ]
    .filter(([value]) => value && value.length > 1)
    .map(([value, replacement]) => `--remap-path-prefix=${value}=${replacement}`);
  const rustflags = [process.env.RUSTFLAGS ?? "", ...remaps].filter(Boolean).join(" ");
  run("cargo", ["build", "--release", "--locked", "--features", "custom-protocol", "--manifest-path", path.join(tauri, "Cargo.toml")], {
    env: { ...process.env, RUSTFLAGS: rustflags },
  });
}
const binary = path.join(tauri, "target/release/decaf-harness");
if (!existsSync(binary)) fail("missing release binary; run without --no-build");

// The program and the package must not carry the build path or account name.
function forbiddenIn(file) {
  const data = readFileSync(file);
  const commonUsers = new Set(["root", "user", "ubuntu", "runner", "ci", "build", "builder", "debian", "node"]);
  const needles = [
    home,
    user ? `/home/${user}` : null,
    user.length >= 3 && !commonUsers.has(user) ? user : null,
  ].filter((value) => value && value.length > 2);
  const found = needles.find((needle) => data.includes(Buffer.from(needle)));
  if (found) fail(`${path.relative(root, file)} carries the build path or account name (${found})`);
}
forbiddenIn(binary);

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
// Bubblewrap and its sources travel once: the binary in `bwrap` and the
// documents under `/usr/share/doc`. The pack keeps only the harness code.
const packDestination = path.join(stage, "usr/lib/decaf-harness/pack");
mkdirSync(packDestination, { recursive: true });
cpSync(packDir, packDestination, {
  recursive: true,
  dereference: false,
  verbatimSymlinks: true,
  filter: (source) => {
    const relativeSource = path.relative(packDir, source);
    return relativeSource !== "bubblewrap" && !relativeSource.startsWith(`bubblewrap${path.sep}`);
  },
});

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
    "Categories=Development;",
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

// Changelog of the package and notices of the Rust libraries inside the
// program, generated from the locked dependencies.
const docsDir = path.join(stage, "usr/share/doc/decaf-harness");
mkdirSync(docsDir, { recursive: true });
const date = new Date().toUTCString().replace(/ GMT$/, " +0000");
const changelog = `decaf-harness (${version}) unstable; urgency=medium\n\n  * Release ${version}.\n\n -- decaf-ts <decaf-ts@users.noreply.github.com>  ${date}\n`;
writeFileSync(path.join(docsDir, "changelog.gz"), gzipSync(Buffer.from(changelog), { level: 9 }), { mode: 0o644 });

function thirdPartyNotices() {
  const metadata = JSON.parse(
    execFileSync(
      "cargo",
      ["metadata", "--format-version", "1", "--locked", "--manifest-path", path.join(tauri, "Cargo.toml")],
      { encoding: "utf8", maxBuffer: 128 * 1024 * 1024 }
    )
  );
  const packages = metadata.packages
    .filter((entry) => entry.source)
    .sort((left, right) => left.name.localeCompare(right.name) || left.version.localeCompare(right.version));
  const lines = [
    "# Third-party notices",
    "",
    `The Decaf Harness desktop program includes the following Rust libraries (${packages.length} packages).`,
    "Their licences are listed below; the full licence texts follow each unique file found beside the crate.",
    "",
  ];
  const texts = new Map();
  for (const entry of packages) {
    const license = entry.license ?? "see the package";
    const repository = entry.repository ?? "";
    lines.push(`- ${entry.name} ${entry.version} — ${license}${repository ? ` — ${repository}` : ""}`);
    const manifestDir = entry.manifest_path ? path.dirname(entry.manifest_path) : undefined;
    if (!manifestDir || !existsSync(manifestDir)) continue;
    for (const name of readdirSync(manifestDir)) {
      if (!/^(licen[cs]e|copying|notice)/i.test(name)) continue;
      const file = path.join(manifestDir, name);
      let info;
      try {
        info = lstatSync(file);
      } catch {
        continue;
      }
      if (!info.isFile() || info.size > 512 * 1024) continue;
      const text = readFileSync(file, "utf8");
      const digest = createHash("sha256").update(text).digest("hex");
      if (!texts.has(digest)) texts.set(digest, { file: name, text });
    }
  }
  lines.push("", "## Licence texts", "");
  for (const { file, text } of texts.values()) {
    lines.push(`### ${file}`, "", "```text", text.trimEnd(), "```", "");
  }
  return lines.join("\n");
}
writeFileSync(path.join(docsDir, "THIRD_PARTY_NOTICES.md"), thirdPartyNotices(), { mode: 0o644 });

// Normalize permissions whatever the umask of the builder: folders 0755,
// data files 0644, programs 0755. JavaScript files are libraries run by the
// app's Node, never system scripts, so they carry no execute bit.
function normalizeModes(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      chmodSync(full, 0o755);
      normalizeModes(full);
    } else if (entry.isFile()) {
      const mode = statSync(full).mode & 0o777;
      const javascript = /\.(mjs|cjs|js)$/i.test(entry.name);
      if (!javascript && (mode & 0o111) !== 0) {
        chmodSync(full, 0o755);
      } else {
        chmodSync(full, 0o644);
      }
    }
  }
}
normalizeModes(stage);
forbiddenIn(docsDir + "/THIRD_PARTY_NOTICES.md");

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
    "Depends: libwebkit2gtk-4.1-0, libgtk-3-0t64 | libgtk-3-0, libayatana-appindicator3-1, xz-utils, libcap2, libselinux1, libc6 (>= 2.39)",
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
// The package is complete: clean the desktop intermediates only (the .deb and
// the download cache stay). A failed build left everything to look at.
runClean({ root, light: true, desktopOnly: true });
