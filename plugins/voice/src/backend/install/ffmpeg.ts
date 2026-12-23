/**
 * @module harness-voice/backend/install/ffmpeg
 * @description FFmpeg of the machine, or the build kept in `externals`
 * @summary The BtbN build is a separate program, run as a process and never linked. The
 * `PATH` of the server is never changed: only the capture environment gets the folder.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { access, constants, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import type { VoiceInstallPlan } from "./installer.js";

/** Id of the install plan of FFmpeg. */
export const VOICE_FFMPEG_PLAN = "voice.ffmpeg";

const RELEASE = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest";
const MAX_BYTES = 400 * 1024 * 1024;
const BUILDS: Record<string, { asset: string; archive: "tar.xz" | "zip" }> = {
  "linux-x64": { asset: "ffmpeg-master-latest-linux64-gpl.tar.xz", archive: "tar.xz" },
  "win32-x64": { asset: "ffmpeg-master-latest-win64-gpl.zip", archive: "zip" },
};

const executable = (name: string, platform: string): string => (platform === "win32" ? `${name}.exe` : name);

/** Folder of the programs of the installed build, once the plugin got its installer. */
let directory: string | undefined;

/** Keeps the folder the installed build lives in. */
export function setFfmpegDirectory(folder: string | undefined): void {
  directory = folder;
}

/** The folder of the installed build, when there is one on disk. */
export function installedFfmpegDirectory(): string | undefined {
  return directory && existsSync(join(directory, executable("ffmpeg", process.platform)))
    ? directory
    : undefined;
}

/**
 * @description Finds a program in a lookup path
 * @param {string} name - program name without extension.
 * @param {string} path - a `PATH` value.
 * @param {string} platform - Node platform name.
 * @return {Promise<string|undefined>} the full path, or `undefined`.
 * @function findExecutable
 */
export async function findExecutable(name: string, path: string, platform: string): Promise<string | undefined> {
  for (const folder of path.split(delimiter).filter(Boolean)) {
    const candidate = join(folder, executable(name, platform));
    const found = await access(candidate, constants.X_OK)
      .then(async () => (await stat(candidate)).isFile())
      .catch(() => false);
    if (found) return candidate;
  }
  return undefined;
}

function runs(program: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, ["-version"], { stdio: "ignore", env });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(code)));
  });
}

/**
 * @description The plan that installs FFmpeg on this machine
 * @param {string} platform - Node platform name.
 * @param {string} arch - Node architecture name.
 * @param {NodeJS.ProcessEnv} env - scrubbed environment the new program is tried with.
 * @return {VoiceInstallPlan|undefined} `undefined` when there is no build for the machine.
 * @function ffmpegPlan
 */
export function ffmpegPlan(platform: string, arch: string, env: NodeJS.ProcessEnv): VoiceInstallPlan | undefined {
  const build = BUILDS[`${platform}-${arch}`];
  if (!build) return undefined;
  const programs = ["ffmpeg", "ffprobe"].map((name) => `bin/${executable(name, platform)}`);
  return {
    id: VOICE_FFMPEG_PLAN,
    destination: "ffmpeg",
    downloads: [
      {
        url: `${RELEASE}/${build.asset}`,
        hash: { checksumsUrl: `${RELEASE}/checksums.sha256`, asset: build.asset },
        maxBytes: MAX_BYTES,
        archive: build.archive,
        strip: 1,
        keep: programs,
      },
    ],
    verify: (folder) => runs(join(folder, programs[0] as string), env),
  };
}

/**
 * @description The command a person runs where there is no build to download
 * @param {string} platform - Node platform name.
 * @param {string} osRelease - contents of `/etc/os-release`.
 * @return {string} the command of the package manager of the machine.
 * @function ffmpegManualCommand
 */
export function ffmpegManualCommand(platform: string, osRelease: string): string {
  if (platform === "darwin") return "brew install ffmpeg";
  if (platform === "win32") return "winget install ffmpeg";
  if (/^ID(_LIKE)?=.*\b(fedora|rhel|centos)\b/m.test(osRelease)) return "sudo dnf install -y ffmpeg";
  if (/^ID(_LIKE)?=.*\barch\b/m.test(osRelease)) return "sudo pacman -S --needed ffmpeg";
  return "sudo apt-get install -y ffmpeg";
}
