/**
 * @module harness-remote/backend/ways/install-commands
 * @description The one table of how to install Tailscale or cloudflared on each system.
 * @summary System facts come only from this computer (`/etc/os-release` and the user of the
 * process); a request never adds a value. `install` is offered only where a plan the core
 * installer can run exists, and a privileged plan only where `pkexec` exists.
 */
import { accessSync, constants } from "node:fs";
import { userInfo } from "node:os";
import { delimiter, join } from "node:path";

/** What can be installed from the missing alert. */
export type RemoteInstallKind = "tailscale" | "cloudflared";

/** The system families the table knows. */
export type InstallFamily = "debian" | "fedora" | "arch" | "macos" | "windows" | "other";

/** The facts of this computer the commands and scripts are chosen from. */
export interface InstallSystem {
  readonly platform: NodeJS.Platform;
  readonly family: InstallFamily;
  /** `/etc/os-release` ID, when it is ubuntu or debian; empty otherwise. */
  readonly distro: string;
  /** `/etc/os-release` codename, lower case letters only when valid; else empty. */
  readonly codename: string;
  /** Login name of the user of the server process, when valid; else empty. */
  readonly user: string;
}

/** Options of the system detection; tests hand a fake system. */
export interface InstallSystemOptions {
  readonly platform?: NodeJS.Platform;
  readonly osRelease?: () => Promise<string>;
  readonly user?: string;
  readonly path?: string;
}

/** One plan of the core installer chosen for an install kind and system. */
export type InstallChoice =
  | { readonly kind: "download" }
  | { readonly kind: "script"; readonly planId: string; readonly script: string };

/** A login name a root script may carry. */
export const INSTALL_USER = /^[a-z_][a-z0-9_-]*$/;
/** A codename a repository address may carry. */
export const INSTALL_CODENAME = /^[a-z]+$/;

/** Ids of the privileged script plans the remote control registers with the core installer. */
export const REMOTE_INSTALL_PLANS = [
  { id: "remote-tailscale-apt", script: "tailscale-apt" },
  { id: "remote-tailscale-dnf", script: "tailscale-dnf" },
  { id: "remote-tailscale-pacman", script: "tailscale-pacman" },
  { id: "remote-tailscale-operator", script: "tailscale-operator" },
  { id: "remote-cloudflared-pacman", script: "cloudflared-pacman" },
] as const;

function field(osRelease: string, name: string): string {
  return new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease)?.[1]?.toLowerCase().trim() ?? "";
}

function familyOf(platform: NodeJS.Platform, osRelease: string): InstallFamily {
  if (platform === "darwin") return "macos";
  if (platform === "win32") return "windows";
  if (platform !== "linux") return "other";
  const families = `${field(osRelease, "ID")} ${field(osRelease, "ID_LIKE")}`.split(/\s+/).filter(Boolean);
  if (families.some((name) => ["debian", "ubuntu"].includes(name))) return "debian";
  if (families.some((name) => ["fedora", "rhel", "centos"].includes(name))) return "fedora";
  if (families.includes("arch")) return "arch";
  return "other";
}

/**
 * @description The system facts of one `/etc/os-release` text
 * @param {string} osRelease - contents of `/etc/os-release`.
 * @param {Object} [options] - platform and user; this process's by default.
 * @return {InstallSystem} the validated facts of the system.
 * @function readInstallSystem
 */
export function readInstallSystem(
  osRelease: string,
  options: { platform?: NodeJS.Platform; user?: string } = {}
): InstallSystem {
  const platform = options.platform ?? process.platform;
  const id = field(osRelease, "ID");
  const distro = ["ubuntu", "debian"].includes(id) ? id : "";
  const rawCodename = field(osRelease, "VERSION_CODENAME") || field(osRelease, "UBUNTU_CODENAME");
  const codename = INSTALL_CODENAME.test(rawCodename) ? rawCodename : "";
  let name = options.user;
  if (name === undefined) {
    try {
      name = userInfo().username;
    } catch {
      name = "";
    }
  }
  const user = INSTALL_USER.test(name ?? "") ? (name as string) : "";
  return { platform, family: familyOf(platform, osRelease), distro, codename, user };
}

/**
 * @description Read the system facts of this computer
 * @param {InstallSystemOptions} [options] - fake platform, os-release, user or PATH.
 * @return {Promise<InstallSystem>} the validated facts.
 * @function detectInstallSystem
 */
export async function detectInstallSystem(options: InstallSystemOptions = {}): Promise<InstallSystem> {
  const read =
    options.osRelease ??
    (() => import("node:fs/promises").then((fs) => fs.readFile("/etc/os-release", "utf8")).catch(() => ""));
  const text = await read().catch(() => "");
  return readInstallSystem(text, {
    ...(options.platform ? { platform: options.platform } : {}),
    ...(options.user !== undefined ? { user: options.user } : {}),
  });
}

/**
 * @description Whether `pkexec` exists on this computer
 * @param {string} [path] - `PATH` search value; the process value by default.
 * @param {NodeJS.Platform} [platform] - system; this one by default.
 * @return {boolean} true when the permission dialog program can be started.
 * @function hasPkexec
 */
export function hasPkexec(path?: string, platform: NodeJS.Platform = process.platform): boolean {
  if (platform !== "linux") return false;
  const value = path ?? process.env.PATH ?? "";
  for (const dir of value.split(delimiter)) {
    if (!dir) continue;
    try {
      accessSync(join(dir, "pkexec"), constants.X_OK);
      return true;
    } catch {
      // keep looking
    }
  }
  return false;
}

/** The command of each system, ready to paste; the download of cloudflared on debian and fedora is ours. */
export const INSTALL_COMMANDS: Readonly<
  Record<RemoteInstallKind, Partial<Record<InstallFamily, string>>>
> = {
  tailscale: {
    debian: "curl -fsSL https://tailscale.com/install.sh | sh",
    fedora: "sudo dnf install -y tailscale && sudo systemctl enable --now tailscaled",
    arch: "sudo pacman -S --needed tailscale && sudo systemctl enable --now tailscaled",
    macos: "brew install --cask tailscale-app",
    windows: "winget install --id Tailscale.Tailscale -e",
  },
  cloudflared: {
    arch: "sudo pacman -S --needed cloudflared",
    macos: "brew install cloudflared",
    windows: "winget install --id Cloudflare.cloudflared -e",
  },
};

/**
 * @description The command that installs one kind on a system
 * @summary Debian and Fedora have no cloudflared command of ours: our own download with its
 * hash is the way, and the command is shown only when that download failed.
 * @param {RemoteInstallKind} kind - what to install.
 * @param {InstallSystem} system - facts of the system.
 * @param {{ downloadFailed?: boolean; releaseUrl?: string }} [options] - fallback of a failed cloudflared download.
 * @return {string | undefined} the command, or undefined when the system has none (link only).
 * @function installCommand
 */
export function installCommand(
  kind: RemoteInstallKind,
  system: InstallSystem,
  options: { downloadFailed?: boolean; releaseUrl?: string } = {}
): string | undefined {
  const command = INSTALL_COMMANDS[kind][system.family];
  if (command) return command;
  if (kind === "cloudflared" && options.downloadFailed && options.releaseUrl) {
    return `curl -fsSL ${options.releaseUrl} -o cloudflared && chmod +x ./cloudflared`;
  }
  return undefined;
}

/**
 * @description The plan of the core installer for one kind and system, when one exists
 * @summary Tailscale needs `pkexec` on Linux and a valid codename and user; the cloudflared
 * download plan is ours and Arch takes the package. `permission` asks only for the operator.
 * @param {RemoteInstallKind} kind - what is missing.
 * @param {InstallSystem} system - facts of the system.
 * @param {{ hasPkexec: boolean; download?: boolean; permission?: boolean }} options - what this computer has.
 * @return {InstallChoice | undefined} the plan, or undefined when Install is not offered.
 * @function installChoice
 */
export function installChoice(
  kind: RemoteInstallKind,
  system: InstallSystem,
  options: { hasPkexec: boolean; download?: boolean; permission?: boolean }
): InstallChoice | undefined {
  if (!options.hasPkexec || system.platform !== "linux") return undefined;
  if (kind === "tailscale") {
    if (options.permission) {
      return system.user
        ? { kind: "script", planId: "remote-tailscale-operator", script: "tailscale-operator" }
        : undefined;
    }
    if (!system.user) return undefined;
    if (system.family === "debian" && system.distro && system.codename) {
      return { kind: "script", planId: "remote-tailscale-apt", script: "tailscale-apt" };
    }
    if (system.family === "fedora") {
      return { kind: "script", planId: "remote-tailscale-dnf", script: "tailscale-dnf" };
    }
    if (system.family === "arch") {
      return { kind: "script", planId: "remote-tailscale-pacman", script: "tailscale-pacman" };
    }
    return undefined;
  }
  if (system.family === "arch") {
    return { kind: "script", planId: "remote-cloudflared-pacman", script: "cloudflared-pacman" };
  }
  if ((system.family === "debian" || system.family === "fedora") && options.download) {
    return { kind: "download" };
  }
  return undefined;
}

/** Whether the download of the latest cloudflared release exists for the system. */
export function cloudflaredDownloadOffered(platform: NodeJS.Platform, arch: string): boolean {
  return (
    (platform === "linux" && (arch === "x64" || arch === "arm64")) ||
    (platform === "win32" && arch === "x64")
  );
}
