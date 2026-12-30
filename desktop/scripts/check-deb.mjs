#!/usr/bin/env node
/**
 * C45 (criteria 37 and 40): checks the built `.deb` of door 1 without installing it.
 *
 * `decaf-harness_<version>_amd64.deb` with the version of the root `package.json`,
 * at most 40 MB, package `decaf-harness`, one menu entry `Name=Decaf Harness` with
 * its icon, `Depends` with the web view, GTK, `xz-utils`, `libcap2`, `libselinux1`
 * and a C library not older than the program asks, the licence and the sources of
 * Bubblewrap, the pinned `bwrap` and the rule file, and install scripts that do
 * nothing but the rule.
 *
 * Prints `ok - no new system package` and exits 0, or `not ok - no new system package: <reason>` and exits 1.
 * Usage: `node desktop/scripts/check-deb.mjs` (after `npm run desktop:deb`).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const desktop = join(root, "desktop");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const deb = join(desktop, `decaf-harness_${version}_amd64.deb`);
const MAX_BYTES = 40 * 1024 * 1024;

class CheckError extends Error {}

function fail(reason) {
  throw new CheckError(reason);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, ...options });
  if (result.error) fail(`${command} could not run: ${result.error.message}`);
  return result;
}

function required(command, args) {
  const result = run(command, args);
  if (result.status !== 0) {
    fail(`${command} ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result.stdout ?? "";
}

function files(dir, prefix = "") {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push(entry.isDirectory() ? `${rel}/` : rel);
    if (entry.isDirectory()) out.push(...files(join(dir, entry.name), rel));
  }
  return out;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/** Highest GLIBC version a binary asks for. */
function requiredGlibc(binary) {
  const text = run("readelf", ["--version-info", binary]).stdout ?? "";
  const versions = [...text.matchAll(/GLIBC_(\d+)\.(\d+)/g)].map((match) => ({
    major: Number(match[1]),
    minor: Number(match[2]),
    text: `${match[1]}.${match[2]}`,
  }));
  versions.sort((left, right) => left.major - right.major || left.minor - right.minor);
  return versions.at(-1)?.text;
}

function compareVersions(left, right) {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function menuEntry(value) {
  const entries = new Map();
  for (const line of value.split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) entries.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return entries;
}

function main() {
  if (!existsSync(deb)) {
    fail(`missing ${relative(root, deb)}; run npm run desktop:deb`);
  }
  const bytes = statSync(deb).size;
  if (bytes > MAX_BYTES) {
    fail(`package is ${(bytes / (1024 * 1024)).toFixed(1)} MB, over 40 MB`);
  }
  const fields = Object.fromEntries(
    required("dpkg-deb", ["--field", deb])
      .split("\n")
      .filter((line) => /^[A-Za-z-]+:/.test(line))
      .map((line) => {
        const at = line.indexOf(":");
        return [line.slice(0, at), line.slice(at + 1).trim()];
      })
  );
  if (fields.Package !== "decaf-harness") fail(`Package is ${fields.Package}`);
  if (fields.Version !== version) fail(`Version is ${fields.Version}, expected ${version}`);
  if (fields.Architecture !== "amd64") fail(`Architecture is ${fields.Architecture}`);

  const depends = fields.Depends ?? "";
  for (const name of ["libwebkit2gtk-4.1-0", "libayatana-appindicator3-1", "xz-utils", "libcap2", "libselinux1"]) {
    if (!new RegExp(`(^|,\\s*)${name}(\\s|,|$)`).test(depends)) fail(`Depends has no ${name}: ${depends}`);
  }
  if (!/(^|,\s*)libgtk-3-0t64(\s|\||,|$)/.test(depends) && !/(^|,\s*)libgtk-3-0(\s|\||,|$)/.test(depends)) {
    fail(`Depends has no GTK: ${depends}`);
  }
  const libc = /libc6\s*\(\s*>=\s*([0-9.]+)\s*\)/.exec(depends);
  if (!libc) fail(`Depends names no minimum libc6: ${depends}`);

  const tmp = mkdtempSync(join(tmpdir(), "decaf-check-deb-"));
  try {
    const control = join(tmp, "control");
    const data = join(tmp, "data");
    required("dpkg-deb", ["-e", deb, control]);
    required("dpkg-deb", ["-x", deb, data]);

    // Install scripts do nothing but the rule: the exact scripts of desktop/isolation.
    for (const script of ["postinst", "prerm"]) {
      const packed = join(control, script);
      if (!existsSync(packed)) fail(`control has no ${script}`);
      const mode = statSync(packed).mode & 0o777;
      if ((mode & 0o111) === 0) fail(`${script} is not executable (mode ${mode.toString(8)})`);
      if (readFileSync(packed, "utf8") !== readFileSync(join(desktop, "isolation", script), "utf8")) {
        fail(`${script} differs from desktop/isolation/${script}`);
      }
    }
    for (const script of readdirSync(control)) {
      if (!["control", "postinst", "prerm", "md5sums"].includes(script)) {
        fail(`unexpected control file ${script}`);
      }
    }

    // One menu entry with the product name and an icon the package carries.
    const applications = join(data, "usr/share/applications");
    const entries = existsSync(applications)
      ? readdirSync(applications).filter((name) => name.endsWith(".desktop"))
      : [];
    if (entries.length !== 1) fail(`expected one menu entry, found ${entries.length}`);
    const menu = menuEntry(readFileSync(join(applications, entries[0]), "utf8"));
    if (menu.get("Name") !== "Decaf Harness") fail(`menu Name is ${menu.get("Name")}`);
    if (menu.get("Exec") !== "decaf-harness") fail(`menu Exec is ${menu.get("Exec")}`);
    if (menu.get("Categories") !== "Development;") {
      fail(`menu Categories is ${menu.get("Categories")}, expected one main category Development;`);
    }
    const icon = menu.get("Icon") ?? "";
    if (!icon) fail("menu entry has no Icon");
    const iconFile = icon.startsWith("/") ? join(data, icon) : undefined;
    const packagedIcons = files(join(data, "usr/share")).filter(
      (file) => !file.endsWith("/") && (file.endsWith(`/${icon}.png`) || file.endsWith(`/${icon}.svg`))
    );
    if (!iconFile && packagedIcons.length === 0) fail(`icon ${icon} is not in the package`);
    if (iconFile && !existsSync(iconFile)) fail(`icon ${icon} is missing`);

    // Bubblewrap and its sources travel once: not inside the pack.
    if (existsSync(join(data, "usr/lib/decaf-harness/pack/bubblewrap"))) {
      fail("bubblewrap travels twice: it must not be inside the pack");
    }

    // Permissions do not come from the builder's umask: folders 0755, files
    // 0644, programs 0755, and JavaScript files are never executable.
    for (const entry of files(join(data, "usr"))) {
      if (entry === "usr/") continue;
      const full = join(data, "usr", entry);
      const info = lstatSync(full);
      if (info.isSymbolicLink()) continue;
      const mode = info.mode & 0o777;
      if (info.isDirectory()) {
        if (mode !== 0o755) fail(`directory ${entry} has mode ${mode.toString(8)}, expected 755`);
      } else if (info.isFile()) {
        if (mode !== 0o644 && mode !== 0o755) {
          fail(`file ${entry} has mode ${mode.toString(8)}, expected 644 or 755`);
        }
        if (/\.(mjs|cjs|js)$/i.test(entry) && (mode & 0o111) !== 0) {
          fail(`JavaScript file ${entry} is executable and asks the system for Node`);
        }
      }
    }

    // Program, pinned Bubblewrap, rule, runtime pins and pack.
    const program = join(data, "usr/bin/decaf-harness");
    if (!existsSync(program)) fail("missing /usr/bin/decaf-harness");
    if ((statSync(program).mode & 0o111) === 0) fail("/usr/bin/decaf-harness is not executable");
    const runtime = JSON.parse(readFileSync(join(desktop, "runtime.json"), "utf8"));
    const bwrap = join(data, "usr/lib/decaf-harness/bwrap");
    if (!existsSync(bwrap)) fail("missing /usr/lib/decaf-harness/bwrap");
    const bwrapMode = statSync(bwrap).mode & 0o777;
    if (bwrapMode !== 0o755) fail(`bwrap mode is ${bwrapMode.toString(8)}, expected 755`);
    if ((lstatSync(bwrap).mode & 0o4000) !== 0) fail("bwrap has the setuid bit");
    const pinnedPackage = join(desktop, ".cache", runtime.bubblewrap.file);
    if (!existsSync(pinnedPackage)) {
      fail(`missing the pinned Bubblewrap package desktop/.cache/${runtime.bubblewrap.file}`);
    }
    if (sha256(pinnedPackage) !== runtime.bubblewrap.sha256) {
      fail(`desktop/.cache/${runtime.bubblewrap.file} is not the pinned Bubblewrap package`);
    }
    const pinnedUnpacked = join(tmp, "bubblewrap-pinned");
    required("dpkg-deb", ["-x", pinnedPackage, pinnedUnpacked]);
    const pinnedBinary = join(pinnedUnpacked, runtime.bubblewrap.binary);
    if (sha256(bwrap) !== sha256(pinnedBinary)) fail("bwrap is not the binary of the pinned Bubblewrap package");
    const rule = join(data, "usr/share/decaf-harness/apparmor/decaf-harness-bwrap");
    if (!existsSync(rule)) fail("missing the AppArmor rule source");
    if (readFileSync(rule, "utf8") !== readFileSync(join(desktop, "isolation/decaf-harness-bwrap"), "utf8")) {
      fail("the rule source differs from desktop/isolation/decaf-harness-bwrap");
    }
    if (!existsSync(join(data, "usr/lib/decaf-harness/runtime.json"))) fail("missing runtime.json");
    const pack = join(data, "usr/lib/decaf-harness/pack/pack.json");
    if (!existsSync(pack)) fail("missing the pack");
    const packInfo = JSON.parse(readFileSync(pack, "utf8"));
    if (typeof packInfo.id !== "string" || packInfo.id.length !== 64) fail("pack.json has no content id");
    if (packInfo.version !== version) fail(`pack.json version is ${packInfo.version}`);
    const orbPage = join(data, "usr/lib/decaf-harness/pack/client/desktop/orb.html");
    if (!existsSync(orbPage) || statSync(orbPage).size === 0) {
      fail("the pack does not carry desktop/orb.html");
    }

    // Licence and sources of Bubblewrap.
    const habitLicense = join(data, "usr/share/doc/decaf-harness/copyright");
    if (!existsSync(habitLicense) || statSync(habitLicense).size === 0) {
      fail("missing the licence of the harness");
    }

    // Changelog of the package.
    const changelog = join(data, "usr/share/doc/decaf-harness/changelog.gz");
    if (!existsSync(changelog)) fail("missing /usr/share/doc/decaf-harness/changelog.gz");
    let changelogText = "";
    try {
      changelogText = gunzipSync(readFileSync(changelog)).toString("utf8");
    } catch (error) {
      fail(`changelog.gz is not valid gzip: ${error.message}`);
    }
    if (!changelogText.includes(`decaf-harness (${version})`)) {
      fail("changelog.gz does not name the package version");
    }

    // Notices of the Rust libraries inside the program.
    const notices = join(data, "usr/share/doc/decaf-harness/THIRD_PARTY_NOTICES.md");
    if (!existsSync(notices) || statSync(notices).size === 0) {
      fail("missing THIRD_PARTY_NOTICES.md");
    }
    const noticesText = readFileSync(notices, "utf8");
    for (const crate of ["tauri", "reqwest", "zbus", "webkit2gtk", "global-hotkey", "arboard", "enigo", "x11rb"]) {
      if (!new RegExp(`^- ${crate} \\d`, "m").test(noticesText)) {
        fail(`THIRD_PARTY_NOTICES.md has no entry for ${crate}`);
      }
    }
    if (!/MIT|Apache|BSD/.test(noticesText) || !noticesText.includes("Licence texts")) {
      fail("THIRD_PARTY_NOTICES.md has no licence text");
    }

    // No build path or account name of the build computer in the program or
    // the package.
    const home = homedir();
    const user = (() => {
      try {
        return userInfo().username;
      } catch {
        return process.env.USER ?? "";
      }
    })();
    const commonUsers = new Set(["root", "user", "ubuntu", "runner", "ci", "build", "builder", "debian", "node"]);
    const needles = [
      home,
      user ? `/home/${user}` : null,
      user.length >= 3 && !commonUsers.has(user) ? user : null,
    ].filter((value) => value && value.length > 2);
    for (const entry of files(join(data, "usr"))) {
      if (entry.endsWith("/")) continue;
      const full = join(data, "usr", entry);
      if (!lstatSync(full).isFile()) continue;
      const content = readFileSync(full);
      for (const needle of needles) {
        if (content.includes(Buffer.from(needle))) {
          fail(`${entry} carries the build path or account name (${needle})`);
        }
      }
    }
    const docs = join(data, "usr/share/doc/decaf-harness/bubblewrap");
    if (!existsSync(docs)) fail("missing /usr/share/doc/decaf-harness/bubblewrap");
    const licence = ["COPYING", "LICENSE"].find((name) => existsSync(join(docs, name)));
    if (!licence) fail("missing the licence of Bubblewrap");
    const licenceText = readFileSync(join(docs, licence), "utf8");
    if (!/GNU (LESSER )?GENERAL PUBLIC LICENSE/i.test(licenceText)) {
      fail("Bubblewrap licence does not name the LGPL");
    }
    for (const source of runtime.bubblewrap.sources ?? []) {
      const file = join(docs, source.file);
      if (!existsSync(file)) fail(`missing Bubblewrap source ${source.file}`);
      if (sha256(file) !== source.sha256) fail(`Bubblewrap source ${source.file} is not the pinned one`);
    }

    // The C library the package asks for is not older than the program's.
    for (const binary of [program, bwrap]) {
      const required = requiredGlibc(binary);
      if (required && compareVersions(libc[1], required) < 0) {
        fail(`${relative(data, binary)} needs GLIBC ${required}, package asks libc6 (>= ${libc[1]})`);
      }
    }
  } finally {
    run("npx", ["--no-install", "rimraf", tmp], { stdio: "ignore" });
  }
  process.stdout.write("ok - no new system package\n");
}

try {
  main();
  process.exit(0);
} catch (error) {
  const reason = error instanceof CheckError ? error.message : (error?.stack ?? String(error));
  process.stdout.write(`not ok - no new system package: ${reason}\n`);
  process.exit(1);
}
