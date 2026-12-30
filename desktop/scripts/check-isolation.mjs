/**
 * Proof of the packaged Bubblewrap isolation rule on a clean Ubuntu 24.04.
 *
 * Starts a fresh QEMU virtual machine with `/dev/kvm` as the current user,
 * gives cloud-init its data over HTTP, installs the pinned Bubblewrap binary
 * and the rule files into the machine, and runs the harness-side and system
 * checks (C50, C51, C52) over SSH. Each case prints one `ok - <title>` line;
 * the first failure prints `not ok` and exits 1. The machine is always ended.
 *
 * Cache files stay in `desktop/.cache` (ignored by git); every run writes to
 * a new qcow2 layer over the official Ubuntu cloud image.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cacheDir = join(root, "desktop", ".cache");
const isolationDir = join(root, "desktop", "isolation");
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

function readRuntime() {
  const file = join(root, "desktop", "runtime.json");
  if (!existsSync(file)) {
    return {
      node: {
        version: "24.24.0",
        file: "node-v24.24.0-linux-x64.tar.xz",
        url: "https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz",
        sha256: "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17",
      },
      bubblewrap: {
        file: "bubblewrap_0.9.0-1ubuntu0.3_amd64.deb",
        url: "https://launchpad.net/ubuntu/+archive/primary/+files/bubblewrap_0.9.0-1ubuntu0.3_amd64.deb",
        sha256: "2461f1beee9cb04c8942739fe1a2b37e7b7c2a3d518f0779dc75f9245baa3094",
        binary: "usr/bin/bwrap",
      },
    };
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    ...options,
  });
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
  const result = run("curl", ["-fSL", "--retry", "3", "-o", tmp, url], {
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(`could not download ${url}`);
  }
  renameSync(tmp, destination);
}

async function ensurePinnedFile({ file, url, sha256 }) {
  const destination = join(cacheDir, file);
  if (!existsSync(destination)) {
    download(url, destination);
  }
  const actual = await sha256File(destination);
  if (actual !== sha256) {
    throw new Error(`checksum of ${file} is ${actual}, expected ${sha256}`);
  }
  return destination;
}

async function ensureCloudImage() {
  const sumsPath = join(cacheDir, "ubuntu-24.04-SHA256SUMS");
  if (!existsSync(sumsPath)) {
    const result = run("curl", ["-fsSL", "--max-time", "60", IMAGE_SUMS_URL]);
    if (result.status !== 0) {
      throw new Error(`could not fetch ${IMAGE_SUMS_URL}`);
    }
    writeFileSync(sumsPath, result.stdout);
  }
  const line = readFileSync(sumsPath, "utf8")
    .split("\n")
    .find((entry) => entry.endsWith(`*${IMAGE_FILE}`));
  if (!line) {
    throw new Error(`no published checksum for ${IMAGE_FILE}`);
  }
  const sha256 = line.trim().split(/\s+/)[0];
  const destination = join(cacheDir, IMAGE_FILE);
  if (!existsSync(destination)) {
    download(IMAGE_URL, destination);
  }
  const actual = await sha256File(destination);
  if (actual !== sha256) {
    throw new Error(`checksum of ${IMAGE_FILE} is ${actual}, expected ${sha256}`);
  }
  return { path: destination, sha256 };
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
    [
      "-q",
      "-r",
      "-i",
      key,
      "-P",
      String(port),
      ...sshOptions,
      ...sources,
      `ubuntu@127.0.0.1:${destination}`,
    ],
    { stdio: "inherit", timeout: 180_000 }
  );
  if (result.status !== 0) {
    throw new Error(`scp to ${destination} failed`);
  }
}

function tailFile(file, lines = 40) {
  if (!existsSync(file)) return "";
  return readFileSync(file, "utf8").split("\n").slice(-lines).join("\n");
}

async function main() {
  mkdirSync(cacheDir, { recursive: true });
  const runtime = readRuntime();
  const image = await ensureCloudImage();
  const nodeTarball = await ensurePinnedFile(runtime.node);
  const bubblewrapDeb = await ensurePinnedFile(runtime.bubblewrap);

  const madeTemp = run("mktemp", ["-d", join(tmpdir(), "decaf-isolation-XXXXXX")]);
  if (madeTemp.status !== 0) {
    throw new Error(`mktemp failed: ${madeTemp.stderr}`);
  }
  const tmp = madeTemp.stdout.trim();
  const proofDir = join(tmp, "proof");
  mkdirSync(proofDir, { recursive: true });

  const key = join(tmp, "id");
  const keygen = run("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", key]);
  if (keygen.status !== 0) {
    throw new Error("ssh-keygen failed");
  }
  const publicKey = readFileSync(`${key}.pub`, "utf8").trim();
  const metaData = `instance-id: decaf-isolation-${Date.now()}\nlocal-hostname: decaf-isolation\n`;
  const userData = `#cloud-config\nssh_authorized_keys:\n  - ${publicKey}\npackage_update: false\npackage_upgrade: false\n`;

  const seedPort = await freePort();
  const seedServer = await startSeedServer(userData, metaData, seedPort);

  for (const name of [
    "decaf-harness-bwrap",
    "postinst",
    "prerm",
    "sandbox-proof.mjs",
    "vm-proof.sh",
  ]) {
    copyFileSync(join(isolationDir, name), join(proofDir, name));
  }
  const debDir = join(tmp, "deb");
  const unpack = run("dpkg-deb", ["-x", bubblewrapDeb, debDir]);
  if (unpack.status !== 0) {
    throw new Error("could not unpack the Bubblewrap package");
  }
  copyFileSync(join(debDir, runtime.bubblewrap.binary), join(proofDir, "bwrap"));
  await build({
    entryPoints: [join(root, "plugins", "sandbox-bwrap", "src", "backend", "BwrapSandboxProvider.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: join(proofDir, "bwrap-provider.bundle.mjs"),
    logLevel: "silent",
  });

  const layer = join(tmp, "layer.qcow2");
  const created = run("qemu-img", [
    "create",
    "-f",
    "qcow2",
    "-F",
    "qcow2",
    "-b",
    image.path,
    layer,
  ]);
  if (created.status !== 0) {
    throw new Error(`qemu-img failed: ${created.stderr}`);
  }

  const sshPort = await freePort();
  const serialLog = join(tmp, "serial.log");
  const qemu = spawn(
    "qemu-system-x86_64",
    [
      "-enable-kvm",
      "-cpu",
      "host",
      "-m",
      "2048",
      "-smp",
      "2",
      "-drive",
      `file=${layer},if=virtio,format=qcow2`,
      "-netdev",
      `user,id=net0,hostfwd=tcp:127.0.0.1:${sshPort}-:22`,
      "-device",
      "virtio-net-pci,netdev=net0",
      "-smbios",
      `type=1,serial=ds=nocloud;s=http://10.0.2.2:${seedPort}/`,
      "-display",
      "none",
      "-serial",
      `file:${serialLog}`,
      "-no-reboot",
    ],
    { stdio: "ignore" }
  );

  let exitCode = 0;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const probe = ssh(sshPort, key, "true", 5_000);
      if (probe.status === 0) {
        ready = true;
        break;
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 2_000));
    }
    if (!ready) {
      throw new Error(`the virtual machine did not answer over SSH:\n${tailFile(serialLog)}`);
    }

    scp(sshPort, key, [proofDir], "/home/ubuntu/proof");
    scp(sshPort, key, [nodeTarball], "/home/ubuntu/node.tar.xz");

    const setup = ssh(
      sshPort,
      key,
      [
        "set -e",
        "chmod +x /home/ubuntu/proof/postinst /home/ubuntu/proof/prerm /home/ubuntu/proof/vm-proof.sh",
        "sudo mkdir -p /usr/lib/decaf-harness /usr/share/decaf-harness/apparmor",
        "sudo install -o root -g root -m 0755 /home/ubuntu/proof/bwrap /usr/lib/decaf-harness/bwrap",
        "sudo install -o root -g root -m 0644 /home/ubuntu/proof/decaf-harness-bwrap /usr/share/decaf-harness/apparmor/decaf-harness-bwrap",
        "sudo install -o root -g root -m 0755 /home/ubuntu/proof/postinst /usr/share/decaf-harness/postinst",
        "sudo install -o root -g root -m 0755 /home/ubuntu/proof/prerm /usr/share/decaf-harness/prerm",
        "mkdir -p /home/ubuntu/node",
        "tar -xJf /home/ubuntu/node.tar.xz -C /home/ubuntu/node",
      ].join(" && "),
      180_000
    );
    if (setup.status !== 0) {
      throw new Error(`VM setup failed:\n${setup.stderr}\n${setup.stdout}`);
    }

    const nodeDir = runtime.node.file.replace(/\.tar\.xz$/u, "");
    const proof = ssh(
      sshPort,
      key,
      `NODE=/home/ubuntu/node/${nodeDir}/bin/node sh /home/ubuntu/proof/vm-proof.sh`,
      300_000
    );
    process.stdout.write(proof.stdout ?? "");
    if (proof.stderr) process.stderr.write(proof.stderr);
    if (proof.status !== 0) {
      process.stderr.write(`\nserial log tail:\n${tailFile(serialLog)}\n`);
      exitCode = 1;
    }
  } finally {
    seedServer.close();
    qemu.kill("SIGTERM");
    await new Promise((resolveWait) => setTimeout(resolveWait, 1_000));
    if (qemu.exitCode === null) {
      qemu.kill("SIGKILL");
      await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    }
    const cleanup = run("npx", ["--no-install", "rimraf", tmp], {
      stdio: "ignore",
    });
    if (cleanup.status !== 0) {
      process.stderr.write(`could not remove temporary folder ${tmp}\n`);
    }
  }
  process.exit(exitCode);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack ?? String(error)}\n`);
  process.exit(1);
});
