#!/usr/bin/env node
/**
 * C46 (criteria 37, 38, 39, 40 to 42): installs the built `.deb` on a clean
 * Ubuntu 24.04 virtual machine, starts the app under xvfb and a private session
 * bus, and proves the install, the update that keeps the data, the update that
 * cannot install and falls back to the older code, the isolation notice when
 * the AppArmor rule is taken away, and the purge.
 *
 * Each proof prints one `ok - <title>` line; the first failure prints `not ok`
 * and exits 1. The machine is always ended. Cache files stay in `desktop/.cache`
 * (ignored by git); every run writes to a new qcow2 layer over the official
 * Ubuntu 24.04 cloud image, with its own free loopback ports.
 *
 * Usage: `node desktop/scripts/check-install.mjs` (after `npm run desktop:deb`).
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const desktop = join(root, "desktop");
const cacheDir = join(desktop, ".cache");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const deb = join(desktop, `decaf-harness_${version}_amd64.deb`);
const sshOptions = [
  "-o",
  "StrictHostKeyChecking=no",
  "-o",
  "UserKnownHostsFile=/dev/null",
  "-o",
  "LogLevel=ERROR",
  "-o",
  "ConnectTimeout=5",
];
const IMAGE_FILE = "ubuntu-24.04-server-cloudimg-amd64.img";
const IMAGE_URL =
  "https://cloud-images.ubuntu.com/releases/24.04/release/ubuntu-24.04-server-cloudimg-amd64.img";
const IMAGE_SUMS_URL =
  "https://cloud-images.ubuntu.com/releases/24.04/release/SHA256SUMS";

function fail(message) {
  throw new Error(message);
}

function run(command, args, options = {}) {
  return spawnSync(command, args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
}

function required(command, args, options = {}) {
  const result = run(command, args, options);
  if (result.error) fail(`${command} could not run: ${result.error.message}`);
  if (result.status !== 0) fail(`${command} ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`);
  return result.stdout ?? "";
}

function sha256File(file) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolveHash(hash.digest("hex")));
  });
}

function download(url, destination) {
  const tmp = `${destination}.part.${process.pid}`;
  const result = run("curl", ["-fSL", "--retry", "3", "-o", tmp, url], { stdio: "inherit" });
  if (result.status !== 0) fail(`could not download ${url}`);
  renameSync(tmp, destination);
}

async function ensureCloudImage() {
  mkdirSync(cacheDir, { recursive: true });
  const sumsPath = join(cacheDir, "ubuntu-24.04-SHA256SUMS");
  if (!existsSync(sumsPath)) {
    const result = run("curl", ["-fsSL", "--max-time", "60", IMAGE_SUMS_URL]);
    if (result.status !== 0) fail(`could not fetch ${IMAGE_SUMS_URL}`);
    writeFileSync(sumsPath, result.stdout);
  }
  const line = readFileSync(sumsPath, "utf8")
    .split("\n")
    .find((entry) => entry.endsWith(`*${IMAGE_FILE}`));
  if (!line) fail(`no published checksum for ${IMAGE_FILE}`);
  const sha256 = line.trim().split(/\s+/)[0];
  const destination = join(cacheDir, IMAGE_FILE);
  if (!existsSync(destination)) download(IMAGE_URL, destination);
  const actual = await sha256File(destination);
  if (actual !== sha256) fail(`checksum of ${IMAGE_FILE} is ${actual}, expected ${sha256}`);
  return destination;
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function startSeedServer(userData, metaData, port) {
  return new Promise((resolveServer, reject) => {
    const server = createServer((request, response) => {
      const path = request.url ?? "/";
      if (path === "/meta-data") {
        response.setHeader("Content-Type", "text/plain");
        response.end(metaData);
        return;
      }
      if (path === "/user-data") {
        response.setHeader("Content-Type", "text/cloud-config");
        response.end(userData);
        return;
      }
      response.statusCode = 404;
      response.end("not found");
    });
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => resolveServer(server));
  });
}

function ssh(port, key, command, timeout = 120_000) {
  return run(
    "ssh",
    ["-i", key, "-p", String(port), ...sshOptions, "ubuntu@127.0.0.1", command],
    { timeout }
  );
}

function scp(port, key, sources, destination) {
  const result = run(
    "scp",
    ["-q", "-r", "-i", key, "-P", String(port), ...sshOptions, ...sources, `ubuntu@127.0.0.1:${destination}`],
    { stdio: "inherit", timeout: 300_000 }
  );
  if (result.status !== 0) fail(`scp to ${destination} failed`);
}

function tailFile(file, lines = 40) {
  if (!existsSync(file)) return "";
  return readFileSync(file, "utf8").split("\n").slice(-lines).join("\n");
}

function bumpVersion(value) {
  const parts = value.split(".");
  while (parts.length < 3) parts.push("0");
  const last = Number(parts[parts.length - 1]);
  if (!Number.isInteger(last)) return `${value}.1`;
  parts[parts.length - 1] = String(last + 1);
  return parts.join(".");
}

function packFiles(dir, prefix = "") {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...packFiles(join(dir, entry.name), rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out.sort();
}

/** Same content id as `desktop/scripts/pack.mjs`: sha256 of every file path and its bytes. */
function packId(packDir) {
  const hash = createHash("sha256");
  for (const rel of packFiles(packDir)) {
    if (rel === "pack.json") continue;
    hash.update(`${rel}\0`);
    hash.update(readFileSync(join(packDir, rel)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function bumpControlVersion(dir, nextVersion) {
  const control = join(dir, "DEBIAN", "control");
  const text = readFileSync(control, "utf8").replace(/^Version:.*$/m, `Version: ${nextVersion}`);
  writeFileSync(control, text);
}

function writePackInfo(packDir, id, packVersion) {
  writeFileSync(join(packDir, "pack.json"), `${JSON.stringify({ id, version: packVersion }, null, 2)}\n`);
}

/**
 * Builds the two extra packages the update proofs need from the built `.deb`:
 * a newer one with one packed plugin file changed, and a newer one whose pack
 * cannot pass `npm ci`.
 */
function buildUpdatePackages(workDir) {
  const changedDir = join(workDir, "changed");
  required("dpkg-deb", ["-R", deb, changedDir]);
  const changedVersion = bumpVersion(version);
  bumpControlVersion(changedDir, changedVersion);
  const packDir = join(changedDir, "usr/lib/decaf-harness/pack");
  const candidates = packFiles(join(packDir, "server/plugins")).filter(
    (rel) => rel.startsWith("usage/") && rel.endsWith(".js")
  );
  const target = candidates.length ? candidates[0] : packFiles(join(packDir, "server/plugins")).find((rel) => rel.endsWith(".js"));
  if (!target) fail("the pack has no plugin file to change");
  const changedFile = join(packDir, "server/plugins", target);
  writeFileSync(changedFile, `${readFileSync(changedFile, "utf8")}\n// update check: this plugin changed\n`);
  const changedId = packId(packDir);
  writePackInfo(packDir, changedId, changedVersion);
  const changedDeb = join(workDir, `decaf-harness_${changedVersion}_amd64.deb`);
  required("dpkg-deb", ["--root-owner-group", "-Zxz", "--build", changedDir, changedDeb]);

  const brokenDir = join(workDir, "broken");
  required("dpkg-deb", ["-R", deb, brokenDir]);
  const brokenVersion = bumpVersion(changedVersion);
  bumpControlVersion(brokenDir, brokenVersion);
  const brokenPack = join(brokenDir, "usr/lib/decaf-harness/pack");
  const manifestPath = join(brokenPack, "server/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.dependencies = { ...(manifest.dependencies ?? {}), "@decaf-ts/core": "^9.9.9" };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const brokenId = packId(brokenPack);
  writePackInfo(brokenPack, brokenId, brokenVersion);
  const brokenDeb = join(workDir, `decaf-harness_${brokenVersion}_amd64.deb`);
  required("dpkg-deb", ["--root-owner-group", "-Zxz", "--build", brokenDir, brokenDeb]);
  return {
    changedDeb,
    changedId,
    brokenDeb,
    brokenId,
    notice: JSON.parse(readFileSync(join(root, "src/frontend/src/assets/i18n/en.json"), "utf8"))
      .desktop.isolation.refused,
  };
}

async function main() {
  if (!existsSync(deb)) fail(`missing desktop/decaf-harness_${version}_amd64.deb; run npm run desktop:deb`);
  const image = await ensureCloudImage();
  const tmp = mkdtempSync(join(tmpdir(), "decaf-install-"));
  const key = join(tmp, "id");
  required("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", key]);
  const publicKey = readFileSync(`${key}.pub`, "utf8").trim();
  const metaData = `instance-id: decaf-install-${Date.now()}\nlocal-hostname: decaf-install\n`;
  const userData = `#cloud-config\nssh_authorized_keys:\n  - ${publicKey}\npackage_update: false\npackage_upgrade: false\n`;
  const seedPort = await freePort();
  const seedServer = await startSeedServer(userData, metaData, seedPort);

  let qemu;
  let exitCode = 0;
  const serialLog = join(tmp, "serial.log");
  try {
    const { changedDeb, changedId, brokenDeb, brokenId, notice } = buildUpdatePackages(tmp);
    const layer = join(tmp, "layer.qcow2");
    required("qemu-img", ["create", "-f", "qcow2", "-F", "qcow2", "-b", image, layer]);
    // The cloud image grows to the disk on first boot (cloud-init growpart).
    required("qemu-img", ["resize", layer, "12G"]);

    const sshPort = await freePort();
    qemu = spawn(
      "qemu-system-x86_64",
      [
        "-enable-kvm",
        "-cpu", "host",
        "-m", "2048",
        "-smp", "2",
        "-drive", `file=${layer},if=virtio,format=qcow2`,
        "-netdev", `user,id=net0,hostfwd=tcp:127.0.0.1:${sshPort}-:22`,
        "-device", "virtio-net-pci,netdev=net0",
        "-smbios", `type=1,serial=ds=nocloud;s=http://10.0.2.2:${seedPort}/`,
        "-display", "none",
        "-serial", `file:${serialLog}`,
        "-no-reboot",
      ],
      { stdio: "ignore" }
    );

    let ready = false;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const probe = ssh(sshPort, key, "true", 5_000);
      if (probe.status === 0) {
        ready = true;
        break;
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 2_000));
    }
    if (!ready) fail(`the virtual machine did not answer over SSH:\n${tailFile(serialLog)}`);

    const vmScript = join(desktop, "scripts", "check-install-vm.sh");
    scp(sshPort, key, [deb, changedDeb, brokenDeb, vmScript], "/home/ubuntu");

    const quote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
    const remote = [
      `DEB=${quote(`decaf-harness_${version}_amd64.deb`)}`,
      `DEB2=${quote(changedDeb.split("/").at(-1))}`,
      `DEB3=${quote(brokenDeb.split("/").at(-1))}`,
      `NEW_ID=${quote(changedId)}`,
      `BROKEN_ID=${quote(brokenId)}`,
      `EXPECTED_NOTICE=${quote(notice)}`,
      "sh /home/ubuntu/check-install-vm.sh",
    ].join(" ");
    const result = ssh(sshPort, key, remote, 1_200_000);
    process.stdout.write(result.stdout ?? "");
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.status !== 0) {
      process.stderr.write(`\nserial log tail:\n${tailFile(serialLog)}\n`);
      exitCode = 1;
    }
  } finally {
    seedServer.close();
    if (qemu) {
      qemu.kill("SIGTERM");
      await new Promise((resolveWait) => setTimeout(resolveWait, 1_000));
      if (qemu.exitCode === null) {
        qemu.kill("SIGKILL");
        await new Promise((resolveWait) => setTimeout(resolveWait, 500));
      }
    }
    run("npx", ["--no-install", "rimraf", tmp], { stdio: "ignore" });
  }
  process.exit(exitCode);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack ?? String(error)}\n`);
  process.exit(1);
});
