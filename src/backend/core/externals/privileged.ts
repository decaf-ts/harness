/**
 * @module harness/core/externals/privileged
 * @description System packages installed through the permission dialog of the system
 * @summary `pkexec` with an argument list and no shell: the harness never sees the password.
 */
import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { userInfo } from "node:os";
import type { InstallErrorCode } from "../../../shared/externals";
import type { InstallPlan, InstallScript } from "./types";

/** Process launcher; tests give a fake. */
export type InstallSpawn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

/** Longest wait for the dialog and the install together, in milliseconds. */
export const PRIVILEGED_TIMEOUT_MS = 30 * 60_000;

/** `pkexec` exit codes: the dialog was dismissed, or nothing could show it. */
const PKEXEC_DISMISSED = 126;
const PKEXEC_NOT_AUTHORIZED = 127;

/**
 * @description The package manager command of this system for a plan
 * @param {Object} packages - package names by manager.
 * @param {string} osRelease - contents of `/etc/os-release`.
 * @return {string[]|undefined} program and arguments, or `undefined` for another system.
 * @function packageCommand
 */
export function packageCommand(
  packages: Extract<InstallPlan, { packages: unknown }>["packages"],
  osRelease: string
): string[] | undefined {
  const field = (name: string): string =>
    new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease)?.[1]?.toLowerCase() ?? "";
  const families = `${field("ID")} ${field("ID_LIKE")}`.split(/\s+/);
  const has = (...names: string[]): boolean => names.some((name) => families.includes(name));
  if (has("debian", "ubuntu") && packages.apt?.length) return ["apt-get", "install", "-y", ...packages.apt];
  if (has("fedora", "rhel", "centos") && packages.dnf?.length) return ["dnf", "install", "-y", ...packages.dnf];
  if (has("arch") && packages.pacman?.length) {
    return ["pacman", "-S", "--needed", "--noconfirm", ...packages.pacman];
  }
  return undefined;
}

/** Values of this computer a constant script is built from; never from a request. */
export interface InstallScriptContext {
  /** Contents of `/etc/os-release`. */
  readonly osRelease: string;
  readonly platform: NodeJS.Platform;
  /** User of the process of the server, already validated. */
  readonly user: string;
}

/** A login name a root script may carry: lower case letters, digits and the usual marks. */
export const INSTALL_USER = /^[a-z_][a-z0-9_-]*$/;

/** A codename a repository address may carry: lower case letters only. */
export const INSTALL_CODENAME = /^[a-z]+$/;

function osField(osRelease: string, name: string): string {
  return new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease)?.[1]?.toLowerCase().trim() ?? "";
}

function osFamilies(osRelease: string): string[] {
  const id = osField(osRelease, "ID");
  return `${id} ${osField(osRelease, "ID_LIKE")}`.split(/\s+/).filter(Boolean);
}

function safeUser(context: InstallScriptContext): string | undefined {
  return INSTALL_USER.test(context.user) ? context.user : undefined;
}

function aptTailscale(context: InstallScriptContext): string[] | undefined {
  if (!safeUser(context)) return undefined;
  const id = osField(context.osRelease, "ID");
  const families = osFamilies(context.osRelease);
  const distro = ["ubuntu", "debian"].includes(id)
    ? id
    : ["ubuntu", "debian"].find((name) => families.includes(name));
  const codename = osField(context.osRelease, "VERSION_CODENAME") || osField(context.osRelease, "UBUNTU_CODENAME");
  if (!distro || !INSTALL_CODENAME.test(codename)) return undefined;
  const base = `https://pkgs.tailscale.com/stable/${distro}/${codename}`;
  const script = [
    "set -eu",
    "install -d -m 0755 /usr/share/keyrings",
    `curl -fsSL ${base}.noarmor.gpg -o /usr/share/keyrings/tailscale-archive-keyring.gpg`,
    `curl -fsSL ${base}.tailscale-keyring.list -o /etc/apt/sources.list.d/tailscale.list`,
    "chmod 0644 /usr/share/keyrings/tailscale-archive-keyring.gpg /etc/apt/sources.list.d/tailscale.list",
    "apt-get update",
    "apt-get install -y tailscale",
    "systemctl enable --now tailscaled",
    `tailscale set --operator=${context.user}`,
  ].join("\n");
  return ["sh", "-c", script];
}

function dnfTailscale(context: InstallScriptContext): string[] | undefined {
  if (!safeUser(context)) return undefined;
  if (!osFamilies(context.osRelease).some((name) => ["fedora", "rhel", "centos"].includes(name))) return undefined;
  return [
    "sh",
    "-c",
    [
      "set -eu",
      "dnf install -y tailscale",
      "systemctl enable --now tailscaled",
      `tailscale set --operator=${context.user}`,
    ].join("\n"),
  ];
}

function pacmanTailscale(context: InstallScriptContext): string[] | undefined {
  if (!safeUser(context)) return undefined;
  if (!osFamilies(context.osRelease).includes("arch")) return undefined;
  return [
    "sh",
    "-c",
    [
      "set -eu",
      "pacman -S --needed --noconfirm tailscale",
      "systemctl enable --now tailscaled",
      `tailscale set --operator=${context.user}`,
    ].join("\n"),
  ];
}

function operatorTailscale(context: InstallScriptContext): string[] | undefined {
  if (!safeUser(context)) return undefined;
  return ["tailscale", "set", `--operator=${context.user}`];
}

function pacmanCloudflared(context: InstallScriptContext): string[] | undefined {
  if (!osFamilies(context.osRelease).includes("arch")) return undefined;
  return ["sh", "-c", "set -eu\npacman -S --needed --noconfirm cloudflared"];
}

/**
 * The constant table of privileged install scripts, by id. The system, codename
 * and user come only from this computer, never from a request; a value that does
 * not pass its pattern gives no command.
 */
export const INSTALL_SCRIPTS: Readonly<
  Record<InstallScript, (context: InstallScriptContext) => string[] | undefined>
> = {
  "tailscale-apt": aptTailscale,
  "tailscale-dnf": dnfTailscale,
  "tailscale-pacman": pacmanTailscale,
  "tailscale-operator": operatorTailscale,
  "cloudflared-pacman": pacmanCloudflared,
};

/** Whether a text names one script of the constant table. */
export function isInstallScript(value: unknown): value is InstallScript {
  return typeof value === "string" && Object.hasOwn(INSTALL_SCRIPTS, value);
}

/**
 * @description The command of one constant privileged script for this computer
 * @param {InstallScript} script - id of the script in the constant table.
 * @param {Partial<InstallScriptContext>} [context] - system values; this computer's by default.
 * @return {string[] | undefined} program and arguments, or undefined for an unsupported system or value.
 * @function scriptCommand
 */
export function scriptCommand(
  script: InstallScript,
  context: Partial<InstallScriptContext> = {}
): string[] | undefined {
  const platform = context.platform ?? process.platform;
  if (platform !== "linux") return undefined;
  let user = context.user;
  if (user === undefined) {
    try {
      user = userInfo().username;
    } catch {
      user = "";
    }
  }
  return INSTALL_SCRIPTS[script]({
    osRelease: context.osRelease ?? "",
    platform,
    user: user ?? "",
  });
}

/**
 * @description Runs one command as root through `pkexec`
 * @param {string[]} argv - program and arguments.
 * @param {InstallSpawn} start - process launcher.
 * @return {Object} `outcome` resolves with the failure code, or `undefined` when it ended
 * well; `closed` resolves once the process is gone, which may be later than `outcome`:
 * after the authorization it belongs to root and cannot be signalled. `stop` gives up.
 * @function runPrivileged
 */
export function runPrivileged(
  argv: readonly string[],
  start: InstallSpawn = spawn
): { outcome: Promise<InstallErrorCode | undefined>; closed: Promise<void>; stop(): void } {
  let settle!: (code: InstallErrorCode | undefined) => void;
  let gone!: () => void;
  const outcome = new Promise<InstallErrorCode | undefined>((resolve) => (settle = resolve));
  const closed = new Promise<void>((resolve) => (gone = resolve));
  const child = start("pkexec", argv, { stdio: "ignore" });
  const giveUp = (code: InstallErrorCode): void => {
    child.kill("SIGTERM");
    settle(code);
  };
  const timer = setTimeout(() => giveUp("failed"), PRIVILEGED_TIMEOUT_MS);
  const end = (code: InstallErrorCode | undefined): void => {
    clearTimeout(timer);
    settle(code);
    gone();
  };
  child.once("error", () => end("unavailable"));
  child.once("close", (code) => {
    if (code === 0) end(undefined);
    else if (code === PKEXEC_DISMISSED) end("declined");
    else end(code === PKEXEC_NOT_AUTHORIZED ? "unavailable" : "failed");
  });
  return { outcome, closed, stop: () => giveUp("cancelled") };
}
