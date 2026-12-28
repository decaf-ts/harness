/**
 * @module harness/core/externals/privileged
 * @description System packages installed through the permission dialog of the system
 * @summary `pkexec` with an argument list and no shell: the harness never sees the password.
 * The root scripts use absolute programs and a fixed `PATH`; every step has its own exit
 * code from 10 up so 126 and 127 stay the codes of `pkexec` itself.
 */
import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { userInfo } from "node:os";
import {
  installSystemFacts,
  type InstallErrorCode,
  type InstallSystemFacts,
} from "../../../shared/externals";
import type { InstallPlan, InstallScript } from "./types";

/** Process launcher; tests give a fake. */
export type InstallSpawn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

/** Longest wait for the dialog and the install together, in milliseconds. */
export const PRIVILEGED_TIMEOUT_MS = 30 * 60_000;

/** `pkexec` exit codes: the dialog was dismissed, or nothing could show it. */
const PKEXEC_DISMISSED = 126;
const PKEXEC_NOT_AUTHORIZED = 127;

/** How often the run checks whether the permission dialog closed and the process became root. */
const AUTHORIZATION_POLL_MS = 200;

/** Fixed search path exported by every root script. */
const SCRIPT_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

/** Exit codes of the root scripts, from 10 up; 126 and 127 belong to `pkexec`. */
export const INSTALL_STEP_CODES = {
  noCurl: 10,
  tempFolder: 11,
  downloadKey: 12,
  downloadList: 13,
  installKey: 14,
  installList: 15,
  aptUpdate: 16,
  packageInstall: 17,
  serviceEnable: 18,
  operatorSet: 19,
} as const;

/** The failure code each own exit code of a root script means. */
export const INSTALL_STEP_FAILURES: Readonly<Record<number, InstallErrorCode>> = {
  10: "no-curl",
  11: "temp-folder",
  12: "download-key",
  13: "download-list",
  14: "install-key",
  15: "install-list",
  16: "apt-update",
  17: "package-install",
  18: "service-enable",
  19: "operator-set",
};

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
  const { family } = installSystemFacts(osRelease);
  if (family === "debian" && packages.apt?.length) return ["apt-get", "install", "-y", ...packages.apt];
  if ((family === "fedora" || family === "rhel") && packages.dnf?.length) {
    return ["dnf", "install", "-y", ...packages.dnf];
  }
  if (family === "arch" && packages.pacman?.length) {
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

function safeUser(context: InstallScriptContext): string | undefined {
  return INSTALL_USER.test(context.user) ? context.user : undefined;
}

/** Fixed path and absolute programs first, so root never runs a program another folder shadows. */
function scriptPrelude(): string[] {
  return ["set -eu", `PATH=${SCRIPT_PATH}`, "export PATH"];
}

function aptTailscale(context: InstallScriptContext, facts: InstallSystemFacts): string[] | undefined {
  if (!safeUser(context)) return undefined;
  if (facts.family !== "debian" || !facts.distro || !facts.codename) return undefined;
  const base = `https://pkgs.tailscale.com/stable/${facts.distro}/${facts.codename}`;
  const script = [
    ...scriptPrelude(),
    "if command -v curl >/dev/null 2>&1; then",
    "  fetch() { curl -fsSL \"$1\" -o \"$2\"; }",
    "elif command -v wget >/dev/null 2>&1; then",
    "  fetch() { wget -qO \"$2\" \"$1\"; }",
    "else",
    `  exit ${INSTALL_STEP_CODES.noCurl}`,
    "fi",
    `tmp=$(/usr/bin/mktemp -d) || exit ${INSTALL_STEP_CODES.tempFolder}`,
    `trap '/bin/rm -rf "$tmp"' EXIT`,
    `fetch ${base}.noarmor.gpg "$tmp/keyring.gpg" || exit ${INSTALL_STEP_CODES.downloadKey}`,
    `[ -s "$tmp/keyring.gpg" ] || exit ${INSTALL_STEP_CODES.downloadKey}`,
    `fetch ${base}.tailscale-keyring.list "$tmp/tailscale.list" || exit ${INSTALL_STEP_CODES.downloadList}`,
    `[ -s "$tmp/tailscale.list" ] || exit ${INSTALL_STEP_CODES.downloadList}`,
    `/usr/bin/install -d -m 0755 /usr/share/keyrings || exit ${INSTALL_STEP_CODES.installKey}`,
    `/usr/bin/install -m 0644 "$tmp/keyring.gpg" /usr/share/keyrings/tailscale-archive-keyring.gpg || exit ${INSTALL_STEP_CODES.installKey}`,
    `/usr/bin/install -m 0644 "$tmp/tailscale.list" /etc/apt/sources.list.d/tailscale.list || exit ${INSTALL_STEP_CODES.installList}`,
    `/usr/bin/apt-get update || { /bin/rm -f /etc/apt/sources.list.d/tailscale.list; exit ${INSTALL_STEP_CODES.aptUpdate}; }`,
    `/usr/bin/apt-get install -y tailscale || exit ${INSTALL_STEP_CODES.packageInstall}`,
    `/usr/bin/systemctl enable --now tailscaled || exit ${INSTALL_STEP_CODES.serviceEnable}`,
    `/usr/bin/tailscale set --operator=${context.user} || exit ${INSTALL_STEP_CODES.operatorSet}`,
  ].join("\n");
  return ["/bin/sh", "-c", script];
}

function dnfTailscale(context: InstallScriptContext, facts: InstallSystemFacts): string[] | undefined {
  if (!safeUser(context)) return undefined;
  if (facts.family !== "fedora") return undefined;
  return [
    "/bin/sh",
    "-c",
    [
      ...scriptPrelude(),
      `/usr/bin/dnf install -y tailscale || exit ${INSTALL_STEP_CODES.packageInstall}`,
      `/usr/bin/systemctl enable --now tailscaled || exit ${INSTALL_STEP_CODES.serviceEnable}`,
      `/usr/bin/tailscale set --operator=${context.user} || exit ${INSTALL_STEP_CODES.operatorSet}`,
    ].join("\n"),
  ];
}

function pacmanTailscale(context: InstallScriptContext, facts: InstallSystemFacts): string[] | undefined {
  if (!safeUser(context)) return undefined;
  if (facts.family !== "arch") return undefined;
  return [
    "/bin/sh",
    "-c",
    [
      ...scriptPrelude(),
      `/usr/bin/pacman -S --needed --noconfirm tailscale || exit ${INSTALL_STEP_CODES.packageInstall}`,
      `/usr/bin/systemctl enable --now tailscaled || exit ${INSTALL_STEP_CODES.serviceEnable}`,
      `/usr/bin/tailscale set --operator=${context.user} || exit ${INSTALL_STEP_CODES.operatorSet}`,
    ].join("\n"),
  ];
}

function operatorTailscale(context: InstallScriptContext, _facts: InstallSystemFacts): string[] | undefined {
  if (!safeUser(context)) return undefined;
  return [
    "/bin/sh",
    "-c",
    [
      ...scriptPrelude(),
      `/usr/bin/tailscale set --operator=${context.user} || exit ${INSTALL_STEP_CODES.operatorSet}`,
    ].join("\n"),
  ];
}

function pacmanCloudflared(_context: InstallScriptContext, facts: InstallSystemFacts): string[] | undefined {
  if (facts.family !== "arch") return undefined;
  return [
    "/bin/sh",
    "-c",
    [
      ...scriptPrelude(),
      `/usr/bin/pacman -S --needed --noconfirm cloudflared || exit ${INSTALL_STEP_CODES.packageInstall}`,
    ].join("\n"),
  ];
}

/**
 * The constant table of privileged install scripts, by id. The system, codename
 * and user come only from this computer, never from a request; a value that does
 * not pass its pattern gives no command.
 */
export const INSTALL_SCRIPTS: Readonly<
  Record<InstallScript, (context: InstallScriptContext) => string[] | undefined>
> = {
  "tailscale-apt": (context) => aptTailscale(context, installSystemFacts(context.osRelease)),
  "tailscale-dnf": (context) => dnfTailscale(context, installSystemFacts(context.osRelease)),
  "tailscale-pacman": (context) => pacmanTailscale(context, installSystemFacts(context.osRelease)),
  "tailscale-operator": (context) => operatorTailscale(context, installSystemFacts(context.osRelease)),
  "cloudflared-pacman": (context) => pacmanCloudflared(context, installSystemFacts(context.osRelease)),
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

/** How the authorization dialog and the root process are watched; tests give a fake. */
export interface PrivilegedWatch {
  /** Whether the process of an id belongs to another user (root) and can no longer be signalled. */
  readonly authorized?: (pid: number) => boolean;
  /** How often the watch asks; the default is 200 ms. */
  readonly pollMs?: number;
}

/** Whether the process of `pid` refuses our signals: it belongs to root after the authorization. */
function rootOwned(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException | undefined)?.code === "EPERM";
  }
}

/**
 * @description Runs one command as root through `pkexec`
 * @param {string[]} argv - program and arguments.
 * @param {InstallSpawn} start - process launcher.
 * @param {PrivilegedWatch} [watch] - how the authorization is detected; tests give a fake.
 * @return {Object} `outcome` resolves with the failure code, or `undefined` when it ended
 * well; `closed` resolves once the process is gone, which may be later than `outcome`;
 * `authorized` resolves once the password dialog closed and the process belongs to root;
 * `stop` gives up only while the dialog is still open: once authorized the process cannot
 * be signalled, so the job keeps its place until `close`.
 * @function runPrivileged
 */
export function runPrivileged(
  argv: readonly string[],
  start: InstallSpawn = spawn,
  watch: PrivilegedWatch = {}
): {
  outcome: Promise<InstallErrorCode | undefined>;
  closed: Promise<void>;
  authorized: Promise<void>;
  stop(): void;
} {
  let settle!: (code: InstallErrorCode | undefined) => void;
  let gone!: () => void;
  let isAuthorized!: () => void;
  const outcome = new Promise<InstallErrorCode | undefined>((resolve) => (settle = resolve));
  const closed = new Promise<void>((resolve) => (gone = resolve));
  const authorized = new Promise<void>((resolve) => (isAuthorized = resolve));
  let finished = false;
  let authorizedNow = false;
  let stopping = false;
  let expiring = false;
  let cancelled = false;
  const child = start("pkexec", argv, { stdio: "ignore" });
  const probe = watch.authorized ?? rootOwned;
  const pollMs = watch.pollMs ?? AUTHORIZATION_POLL_MS;

  const clearTimers = (): void => {
    clearTimeout(timer);
    if (poll) clearInterval(poll);
  };
  const settleOutcome = (code: InstallErrorCode | undefined): void => {
    if (finished) return;
    finished = true;
    settle(code);
  };
  const finish = (code: InstallErrorCode | undefined): void => {
    clearTimers();
    settleOutcome(code);
    gone();
  };
  const markAuthorized = (): void => {
    if (authorizedNow) return;
    authorizedNow = true;
    if (poll) clearInterval(poll);
    isAuthorized();
  };
  // The dialog became root: the root process cannot be stopped and goes on until it closes.
  const giveUp = (code: InstallErrorCode): void => {
    if (authorizedNow) {
      settleOutcome(code);
      return;
    }
    stopping = true;
    cancelled = code === "cancelled";
    let signalled: boolean;
    try {
      signalled = child.kill("SIGTERM");
    } catch {
      signalled = false;
    }
    if (!signalled) {
      // An error from kill is not the end of the command: the watch confirms or close says so.
      stopping = false;
    }
  };
  const timer = setTimeout(() => {
    // The time limit ends the wait; a root command still alive keeps its place until close.
    expiring = true;
    if (!authorizedNow) {
      try {
        child.kill("SIGTERM");
      } catch {
        // the root command cannot be signalled; close still comes
      }
    }
    settleOutcome("failed");
  }, PRIVILEGED_TIMEOUT_MS);
  timer.unref?.();
  const pidValue = child.pid;
  const pid = typeof pidValue === "number" && pidValue > 0 ? pidValue : 0;
  const poll =
    watch.authorized || pid > 0
      ? setInterval(() => {
          if (authorizedNow || finished) return;
          if (probe(pid)) markAuthorized();
        }, pollMs)
      : undefined;
  poll?.unref?.();
  child.once("error", () => {
    if (stopping || expiring) {
      // kill was refused: the command belongs to root and cannot be stopped. Its result is
      // told by close, and the job keeps its place until then.
      stopping = false;
      expiring = false;
      cancelled = false;
      markAuthorized();
      return;
    }
    finish("unavailable");
  });
  child.once("close", (code) => {
    if (cancelled) finish("cancelled");
    else if (code === 0) finish(undefined);
    else if (code === PKEXEC_DISMISSED) finish("declined");
    else if (code === PKEXEC_NOT_AUTHORIZED) finish("unavailable");
    else finish(code !== null && code in INSTALL_STEP_FAILURES ? INSTALL_STEP_FAILURES[code] : "failed");
  });
  return {
    outcome,
    closed,
    authorized,
    stop: () => {
      if (authorizedNow || finished) return;
      giveUp("cancelled");
    },
  };
}
