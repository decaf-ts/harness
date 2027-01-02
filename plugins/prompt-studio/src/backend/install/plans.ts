/**
 * @module harness-prompt-studio/backend/install/plans
 * @description The pinned install plan of the isolated-vm sandbox package
 * @summary Built only from the constants below: nothing of a request takes part. The package
 * and its only dependency are fetched from the npm registry as pinned tarballs checked by
 * SHA-512 when the plugin is turned on.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import type { PromptStudioInstallPlan } from "./installer.js";

/** Installer id of the code sandbox plan. */
export const CODE_SANDBOX_PLAN_ID = "prompt-studio.code-sandbox";

/** Folder of the sandbox packages inside `externals`. */
export const CODE_SANDBOX_FOLDER = "prompt-studio/code-sandbox";

/**
 * Targets with a prebuilt `isolated-vm` binary in the pinned tarball. Any other platform+arch
 * would need a source build and an install script the installer never runs, so it is refused
 * before any download is started.
 */
export const CODE_SANDBOX_PREBUILT_TARGETS = [
  "linux-x64",
  "linux-arm64",
  "darwin-arm64",
  "win32-x64",
] as const;

/**
 * @description Whether the running platform has a prebuilt `isolated-vm` binary
 * @param {string} [platform] - Node platform name; defaults to `process.platform`.
 * @param {string} [arch] - Node architecture; defaults to `process.arch`.
 * @return {boolean} true when the pinned package carries the binary for this target.
 */
export function codeSandboxPlatformSupported(
  platform: string = process.platform,
  arch: string = process.arch
): boolean {
  return (CODE_SANDBOX_PREBUILT_TARGETS as readonly string[]).includes(`${platform}-${arch}`);
}

/** A pinned npm archive. */
export interface CodeSandboxPackage {
  name: string;
  version: string;
  /** SHA-512 of the tarball in hex. */
  sha512: string;
}

/** The isolate package of the code evaluator. */
export const ISOLATED_VM_PACKAGE: CodeSandboxPackage = {
  name: "isolated-vm",
  version: "6.2.0",
  sha512:
    "52e4a5c521d6b7642e2795af061ce5209c7655564dfdae384aa05b11914a35dbee4b284ebe19b20e8f1243e9e355b86787f9e3a0bfda5b46d44e2158969c1e19",
};

/** The only dependency of isolated-vm, which loads its prebuilt binary. */
export const NODE_GYP_BUILD_PACKAGE: CodeSandboxPackage = {
  name: "node-gyp-build",
  version: "4.8.4",
  sha512:
    "2c0e198f096751b947560ab4a01177265ffa87f36fb397f304bc1d105e27bb19c576c7da8dd7b859fc6d26bdc26a21fe17a7b070807fab88d0e14ccfca277e09",
};

const MAX_PACKAGE_BYTES = 64 * 1024 * 1024;

function archive(pack: CodeSandboxPackage): PromptStudioInstallPlan["downloads"][number] {
  const file = `${pack.name}-${pack.version}.tgz`;
  return {
    url: `https://registry.npmjs.org/${pack.name}/-/${file}`,
    hash: { sha512: pack.sha512 },
    maxBytes: MAX_PACKAGE_BYTES,
    archive: "tgz",
    strip: 1,
    into: `node_modules/${pack.name}`,
  };
}

/**
 * @description Loads isolated-vm once in a process apart, so a missing prebuilt binary fails
 * the install instead of every evaluation
 * @param {string} folder - the unpacked install folder.
 * @return {Promise<void>} rejects with what the child said when the package does not load.
 */
function checkLoad(folder: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const entry = join(folder, "node_modules", "isolated-vm");
    const child = spawn(
      process.execPath,
      [
        "--no-warnings",
        "--no-node-snapshot",
        "-e",
        "const ivm = require(process.argv[1]); if (typeof ivm.Isolate !== 'function') process.exit(2);",
        entry,
      ],
      { stdio: ["ignore", "ignore", "pipe"], env: {}, timeout: 30_000 }
    );
    let said = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => (said = (said + chunk).slice(-4000)));
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(said || `exit ${code}`))));
  });
}

/**
 * @description The install plan of the code sandbox packages
 * @return {PromptStudioInstallPlan} the plan of isolated-vm and node-gyp-build.
 */
export function codeSandboxPlan(): PromptStudioInstallPlan {
  return {
    id: CODE_SANDBOX_PLAN_ID,
    destination: CODE_SANDBOX_FOLDER,
    downloads: [archive(ISOLATED_VM_PACKAGE), archive(NODE_GYP_BUILD_PACKAGE)],
    verify: (folder) => checkLoad(folder),
  };
}
