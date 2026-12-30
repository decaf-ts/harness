/**
 * @module harness-remote/backend/ways/TailscaleWay
 * @description Runs `tailscale serve` in the foreground for the entry and reads its state.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { accessSync, constants, existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { isIP } from "node:net";
import type { RemoteMissing } from "../../shared/contracts.js";
import {
  detectInstallSystem,
  hasPkexec,
  installChoice,
  installCommand,
  type InstallSystem,
} from "./install-commands.js";
import {
  CHILD_OUTPUT_MAX,
  childOwnerMarker,
  endLeftoverChildren,
  programNamed,
  redactLine,
  spawnForegroundChild,
  type ChildLineDecision,
  type ChildOutputHelpers,
} from "./child.js";
import {
  headerText,
  type ConnectionWay,
  type WayExitInfo,
  type WayHeaders,
  type WayInspection,
  type WayNotStarted,
  type WayStartRequest,
  type WayStarted,
  type WayChild,
  type WayVisitor,
} from "./way.js";

/** Longest wait for the serve command to say it is serving. */
export const TAILSCALE_START_TIMEOUT_MS = 30_000;

/** Longest wait for `tailscale up` to print its sign-in link. */
export const TAILSCALE_LOGIN_TIMEOUT_MS = 15_000;

/** Install link shown when the command is missing. */
export const TAILSCALE_INSTALL_LINK = "https://tailscale.com/download";

/** Most `tailscale whois` programs this process runs at once. */
export const WHOIS_MAX_CONCURRENT = 2;

let whoisActive = 0;
const whoisQueue: Array<() => void> = [];

function acquireWhoisSlot(): Promise<() => void> {
  const grant = (): (() => void) => {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      whoisActive = Math.max(0, whoisActive - 1);
      const next = whoisQueue.shift();
      if (next) next();
    };
  };
  if (whoisActive < WHOIS_MAX_CONCURRENT) {
    whoisActive += 1;
    return Promise.resolve(grant());
  }
  return new Promise<() => void>((resolve) => {
    whoisQueue.push(() => {
      whoisActive += 1;
      resolve(grant());
    });
  });
}

/**
 * @description Validate an address hint before it reaches `tailscale whois`
 * @summary Accepts one IPv4 or IPv6 address, with an optional port on IPv4 or a bracketed IPv6;
 * any value that could be read as an option or is not an address returns null.
 * @param {string} raw - candidate value from the request chain.
 * @return {string | null} the bare IP address, or null.
 * @function normalizeWhoisAddress
 */
export function normalizeWhoisAddress(raw: string): string | null {
  let value = String(raw ?? "").trim();
  if (!value || value.startsWith("-")) return null;
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end <= 1) return null;
    const inner = value.slice(1, end);
    const rest = value.slice(end + 1);
    if (rest && !/^:\d{1,5}$/.test(rest)) return null;
    return isIP(inner) === 6 ? inner : null;
  }
  const ipv4Port = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/.exec(value);
  if (ipv4Port) value = ipv4Port[1];
  return isIP(value) ? value : null;
}

/** What this computer lacks, for `tailscale serve`. */
export type TailscaleMissingCode = "command" | "login" | "stopped" | "https" | "permission" | "ports" | "status" | "address";

export interface TailscaleWayOptions {
  /** Explicit binary path; found on `PATH` when absent. */
  readonly binary?: string;
  readonly platform?: NodeJS.Platform;
  /** `PATH`-like search value; tests point it at the fake program folder. */
  readonly path?: string;
  /** Builder of the child environment, from `ctx.commandEnvironment`. */
  readonly childEnvironment: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  /** Folder holding `proc` to scan for a leftover child; defaults to `/proc` on Linux. */
  readonly procRoot?: string;
  /** Contents of `/etc/os-release`; this computer's when absent. */
  readonly osRelease?: () => Promise<string>;
  /** User of the server process, carried by the install script; this user when absent. */
  readonly user?: string;
  readonly startTimeoutMs?: number;
}

/** What a successful start gives. */
export interface TailscaleStarted extends WayStarted {
  readonly child: TailscaleChild;
}

/** What a failed start gives: a reason the owner acts on. */
export type TailscaleNotStarted = WayNotStarted;

export type TailscaleStartResult = TailscaleStarted | TailscaleNotStarted;

export type TailscaleExitInfo = WayExitInfo;

/** The foreground `tailscale serve` child. */
export interface TailscaleChild extends WayChild {
  readonly hostname: string;
  readonly publicPort: number;
  readonly address: string;
}

interface RunResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly errorCode?: string;
}

const OUTPUT_MAX = CHILD_OUTPUT_MAX;

function permissionText(text: string): boolean {
  return /permission denied|access denied|not permitted|operation not permitted|must be run as root|requires root|not an operator|operator permission|set --operator/i.test(
    text
  );
}

function basePermissionMissing(): RemoteMissing {
  return {
    code: "permission",
    message: "Tailscale needs permission to serve from this user.",
    command: "sudo tailscale set --operator=$USER",
  };
}

/** Only the official sign-in host is accepted as a sign-in link. */
function authLinkOf(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^https:\/\/[^\s]+$/.test(value)) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "login.tailscale.com" ? value : undefined;
  } catch {
    return undefined;
  }
}

function hostnameOf(value: unknown): string {
  return typeof value === "string"
    ? value.trim().replace(/\.$/, "").toLowerCase()
    : "";
}

function addressOf(hostname: string, publicPort: number): string {
  return `https://${hostname}${publicPort === 443 ? "" : `:${publicPort}`}`;
}

/**
 * @description The Tailscale way: `tailscale serve` in the foreground with HTTPS
 * @summary It never installs Tailscale, never runs `sudo` and never signs in by itself:
 * `signIn` starts `tailscale up` only when the person asks, reads the link it prints and
 * stops listening. It never resets or turns off a serve configuration it did not create.
 * A missing program, sign-in, stopped tailscaled, HTTPS consent or operator permission
 * gives its own reason and the command or phrase that fixes it.
 * @class TailscaleWay
 * @category Plugins
 */
export class TailscaleWay implements ConnectionWay {
  readonly requiresAcceptance = false;
  readonly needsRequestCode = false;
  private readonly platform: NodeJS.Platform;
  private readonly startTimeoutMs: number;
  /** Identifies the children this way instance spawns, through their environment. */
  private readonly owner = randomUUID();

  constructor(private readonly options: TailscaleWayOptions) {
    this.platform = options.platform ?? process.platform;
    this.startTimeoutMs = options.startTimeoutMs ?? TAILSCALE_START_TIMEOUT_MS;
  }

  /** The command found on `PATH`, at the macOS app path, or the given one. */
  findBinary(): string | undefined {
    if (this.options.binary) {
      return this.options.binary;
    }
    const names = this.platform === "win32" ? ["tailscale.exe"] : ["tailscale"];
    const pathValue = this.options.path ?? process.env.PATH ?? "";
    for (const dir of pathValue.split(delimiter)) {
      if (!dir) continue;
      for (const name of names) {
        const candidate = join(dir, name);
        try {
          accessSync(candidate, constants.X_OK);
          return candidate;
        } catch {
          // keep looking
        }
      }
    }
    if (this.platform === "darwin") {
      const app = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
      if (existsSync(app)) return app;
    }
    return undefined;
  }

  private async installContext(): Promise<{ system: InstallSystem; pkexec: boolean }> {
    const system = await detectInstallSystem({
      platform: this.platform,
      ...(this.options.osRelease ? { osRelease: this.options.osRelease } : {}),
      ...(this.options.user !== undefined ? { user: this.options.user } : {}),
    });
    return { system, pkexec: hasPkexec(this.options.path, this.platform) };
  }

  private missingCommand(system: InstallSystem, pkexec: boolean): RemoteMissing {
    const command = installCommand("tailscale", system);
    const install = installChoice("tailscale", system, { hasPkexec: pkexec });
    return {
      code: "command",
      message: "Tailscale is not installed.",
      link: TAILSCALE_INSTALL_LINK,
      ...(command
        ? { command }
        : { instruction: `Install Tailscale from ${TAILSCALE_INSTALL_LINK}` }),
      ...(install ? { install: "tailscale" as const } : {}),
    };
  }

  private missingPermission(system: InstallSystem, pkexec: boolean): RemoteMissing {
    const install = installChoice("tailscale", system, { hasPkexec: pkexec, permission: true });
    return {
      ...basePermissionMissing(),
      ...(install ? { install: "tailscale" as const } : {}),
    };
  }

  private loginCommand(operatorMissing: boolean): string {
    return operatorMissing ? "sudo tailscale up" : "tailscale up";
  }

  private missingLogin(operatorMissing: boolean, authUrl?: string): RemoteMissing {
    return {
      code: "login",
      message: "Tailscale needs sign-in.",
      command: this.loginCommand(operatorMissing),
      ...(authUrl ? { link: authUrl } : {}),
    };
  }

  private missingStopped(operatorMissing: boolean): RemoteMissing {
    return {
      code: "stopped",
      message: "Tailscale is stopped.",
      command: this.loginCommand(operatorMissing),
    };
  }

  /**
   * @description Whether the operator of tailscaled is not this user, so `up` and `serve` need `sudo`
   * @summary Only Linux checks the operator. Elsewhere every connected user may write, so no operator
   * is asked for; on Linux it reads `OperatorUser` from `tailscale debug prefs`, which any local user
   * may read; an empty, refused or unreadable answer counts as no operator.
   */
  private async operatorMissing(binary: string): Promise<boolean> {
    if (this.platform !== "linux") return false;
    const result = await this.run(binary, ["debug", "prefs"], 4_000);
    if (result.code !== 0) return true;
    try {
      const prefs = JSON.parse(result.stdout) as { OperatorUser?: unknown };
      return typeof prefs?.OperatorUser !== "string" || prefs.OperatorUser.trim().length === 0;
    } catch {
      return true;
    }
  }

  /**
   * @description The missing step when this user is not the operator of tailscaled
   * @return {Promise<RemoteMissing>} the permission step with its command and install offer of this system.
   * @method
   */
  async missingOperator(): Promise<RemoteMissing> {
    const { system, pkexec } = await this.installContext();
    return this.missingPermission(system, pkexec);
  }

  /**
   * @description Starts the Tailscale login as this user and reads the sign-in link it prints
   * @summary Runs `tailscale up` with the child environment and stops listening once the link
   * is printed or the time limit passes. Called only when the person asks to sign in.
   * @param {number} [timeoutMs] - longest wait for the link, in milliseconds.
   * @return {Promise<string | "refused" | undefined>} the official sign-in link, `"refused"` when the
   * output is a permission refusal, or undefined when none came.
   * @method
   */
  signIn(timeoutMs: number = TAILSCALE_LOGIN_TIMEOUT_MS): Promise<string | "refused" | undefined> {
    const binary = this.findBinary();
    if (!binary) return Promise.resolve(undefined);
    return new Promise<string | "refused" | undefined>((resolve) => {
      let settled = false;
      let output = "";
      let child: ChildProcess;
      const finish = (link?: string | "refused"): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(link);
      };
      const outcome = (): string | "refused" | undefined => {
        const match = /https:\/\/login\.tailscale\.com\/[^\s"'<>]+/.exec(output);
        if (match) {
          const link = authLinkOf(match[0]);
          if (link) return link;
        }
        return permissionText(output) ? "refused" : undefined;
      };
      try {
        child = spawn(binary, ["up"], {
          stdio: ["ignore", "pipe", "pipe"],
          shell: false,
          windowsHide: true,
          env: this.options.childEnvironment(),
        });
      } catch {
        resolve(undefined);
        return;
      }
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // already gone
        }
        finish(undefined);
      }, timeoutMs);
      timer.unref?.();
      const read = (chunk: Buffer): void => {
        output = (output + chunk.toString("utf8")).slice(-OUTPUT_MAX);
        const match = /https:\/\/login\.tailscale\.com\/[^\s"'<>]+/.exec(output);
        if (!match) return;
        const link = authLinkOf(match[0]);
        if (!link) return;
        try {
          child.kill("SIGTERM");
        } catch {
          // already gone
        }
        finish(link);
      };
      child.stdout?.on("data", read);
      child.stderr?.on("data", read);
      child.once("error", () => finish(undefined));
      child.once("close", () => finish(outcome()));
    });
  }

  /**
   * @description Ask Tailscale which node an address belongs to, when it can tell.
   * @param {string} address - candidate address from the request chain.
   * @return {Promise<string | null>} the proven node address, or null when unknown.
   * @method
   */
  async whois(address: string): Promise<string | null> {
    const binary = this.findBinary();
    const input = normalizeWhoisAddress(address);
    if (!binary || !input) return null;
    const release = await acquireWhoisSlot();
    try {
      const result = await this.run(binary, ["whois", "--json", input], 5_000);
      if (result.code !== 0) return null;
      let doc: any;
      try {
        doc = JSON.parse(result.stdout);
      } catch {
        return null;
      }
      const addresses = Array.isArray(doc?.Node?.Addresses) ? doc.Node.Addresses : [];
      const normalized = addresses.find((entry: unknown) => typeof entry === "string");
      return typeof normalized === "string" && normalized.length ? normalized : null;
    } finally {
      release();
    }
  }

  /**
   * @description Confirm the visitor address for this very request with `tailscale whois`
   * @param {WayHeaders} headers - request headers, read only for the lookup hint.
   * @return {Promise<string | null>} the node address Tailscale proves, or null.
   * @method
   */
  async addressOf(headers: WayHeaders): Promise<string | null> {
    const raw = headerText(headers, "x-forwarded-for");
    const last = raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .at(-1);
    const hint = normalizeWhoisAddress(last ?? "");
    if (!hint) return null;
    // The confirmation belongs to this very request: nothing is remembered.
    try {
      return await this.whois(hint);
    } catch {
      return null;
    }
  }

  /**
   * @description The confirmed address is also the key of the limits
   * @param {WayHeaders} headers - request headers.
   * @return {Promise<string | null>} the confirmed address, or null.
   * @method
   */
  async limitKeyOf(headers: WayHeaders): Promise<string | null> {
    return this.addressOf(headers);
  }

  /**
   * @description Address, identity and limit key with one whois for this request
   * @param {WayHeaders} headers - request headers.
   * @return {Promise<WayVisitor>} what Tailscale proves for this request.
   * @method
   */
  async identify(headers: WayHeaders): Promise<WayVisitor> {
    const address = await this.addressOf(headers);
    return { address, identity: this.identityOf(headers), limitKey: address };
  }

  /**
   * @description The Tailscale identity headers, for display only
   * @param {WayHeaders} headers - request headers.
   * @return {string | null} the display name, login, or null.
   * @method
   */
  identityOf(headers: WayHeaders): string | null {
    const login = headerText(headers, "tailscale-user-login").trim();
    const display = headerText(headers, "tailscale-user-name").trim();
    return display || login || null;
  }

  /**
   * @description Hosts the entry answers for this way
   * @param {string} hostname - host Tailscale gave.
   * @param {number} publicPort - public HTTPS port.
   * @return {readonly string[]} hostname and hostname:port.
   * @method
   */
  hosts(hostname: string, publicPort: number): readonly string[] {
    return [hostname, `${hostname}:${publicPort}`];
  }

  /**
   * @description The text used when the child ended without a useful line
   * @param {WayExitInfo} info - how the child ended.
   * @return {string} the ended reason.
   * @method
   */
  endedReason(info: WayExitInfo): string {
    return `Tailscale ended (${info.signal ?? info.code ?? "unknown"})`;
  }

  /**
   * @description Read what Tailscale can do now, before starting anything
   * @param {number} entryPort port of the entry listener on 127.0.0.1.
   * @return {Promise<{ missing?: RemoteMissing; hostname?: string; publicPort?: number }>} the plan or what is missing.
   * @method
   */
  async inspect(entryPort: number): Promise<WayInspection> {
    const { system, pkexec } = await this.installContext();
    const binary = this.findBinary();
    if (!binary) {
      return { missing: this.missingCommand(system, pkexec) };
    }
    const status = await this.run(binary, ["status", "--json"], 8_000);
    if (status.errorCode === "ENOENT") {
      return { missing: this.missingCommand(system, pkexec) };
    }
    const statusText = `${status.stdout}\n${status.stderr}`;
    if (permissionText(statusText)) return { missing: this.missingPermission(system, pkexec) };
    let parsed: any;
    try {
      parsed = JSON.parse(status.stdout);
    } catch {
      parsed = undefined;
    }
    if (!parsed) {
      if (/needs login|log in|not logged in/i.test(statusText)) {
        const match = /https:\/\/login\.tailscale\.com\/[^\s"'<>]+/.exec(statusText);
        return {
          missing: this.missingLogin(
            await this.operatorMissing(binary),
            match ? authLinkOf(match[0]) : undefined
          ),
        };
      }
      const line = redactLine(status.stderr.split("\n").find((text) => text.trim()) ?? "");
      return {
        missing: {
          code: "status",
          message: line ? `Tailscale did not answer: ${line}` : "Tailscale did not answer.",
          command: "tailscale status",
        },
      };
    }
    const backendState = typeof parsed.BackendState === "string" ? parsed.BackendState : "";
    if (backendState !== "Running") {
      if (backendState === "NeedsLogin") {
        return { missing: this.missingLogin(await this.operatorMissing(binary), authLinkOf(parsed.AuthURL)) };
      }
      return {
        missing:
          backendState === "Stopped" || backendState === "NoState"
            ? this.missingStopped(await this.operatorMissing(binary))
            : {
                code: "stopped",
                message: `Tailscale is not connected (${backendState || "unknown"}).`,
                command: this.loginCommand(await this.operatorMissing(binary)),
              },
      };
    }
    const hostname = hostnameOf(parsed.Self?.DNSName);
    if (!hostname) {
      return {
        missing: {
          code: "address",
          message: "Tailscale gave no address for this computer.",
          command: "tailscale status",
        },
      };
    }
    const ports = await this.servePorts(binary, entryPort, this.missingPermission(system, pkexec));
    if (ports.missing) return { missing: ports.missing };
    if (ports.publicPort === undefined) {
      return {
        missing: {
          code: "ports",
          message: "Tailscale ports 443 and 8443 are both already serving something else.",
        },
      };
    }
    return { hostname, publicPort: ports.publicPort };
  }

  /**
   * @description Start `tailscale serve` in the foreground for the entry
   * @param {{ entryPort: number }} request port of the entry listener.
   * @return {Promise<TailscaleStartResult>} the child and address, or what is missing.
   * @method
   */
  async start(request: WayStartRequest): Promise<TailscaleStartResult> {
    if (request.signal?.aborted) {
      return { ok: false, state: "failed", reason: "The start was cancelled" };
    }
    const inspected =
      request.hostname && request.publicPort !== undefined
        ? { hostname: request.hostname, publicPort: request.publicPort }
        : await this.inspect(request.entryPort);
    if ("missing" in inspected && inspected.missing) {
      return { ok: false, state: "missing", missing: inspected.missing };
    }
    const hostname = inspected.hostname;
    const publicPort = inspected.publicPort;
    if (!hostname || publicPort === undefined) {
      return {
        ok: false,
        state: "missing",
        missing: { code: "address", message: "Tailscale gave no address for this computer." },
      };
    }
    const binary = this.findBinary()!;
    await this.endLeftover(binary, publicPort, request.entryPort);
    if (request.signal?.aborted) {
      return { ok: false, state: "failed", reason: "The start was cancelled" };
    }
    const args = ["serve", `--https=${publicPort}`, `http://127.0.0.1:${request.entryPort}`];
    return this.spawnServe(binary, args, {
      hostname,
      publicPort,
      signal: request.signal,
    });
  }

  /** Occupied ports of 443 and 8443 from `tailscale serve status --json`. */
  private async servePorts(
    binary: string,
    entryPort: number,
    permissionMissing: RemoteMissing
  ): Promise<{ publicPort?: number; missing?: RemoteMissing }> {
    const result = await this.run(binary, ["serve", "status", "--json"], 8_000);
    const text = `${result.stdout}\n${result.stderr}`;
    if (permissionText(text)) {
      return { missing: permissionMissing };
    }
    let doc: any;
    try {
      doc = JSON.parse(result.stdout);
    } catch {
      doc = undefined;
    }
    const occupied = new Map<number, { ours: boolean }>();
    if (doc && typeof doc === "object") {
      const tcp = doc.TCP && typeof doc.TCP === "object" ? doc.TCP : {};
      for (const [key, value] of Object.entries(tcp)) {
        const port = Number(key);
        if (Number.isInteger(port) && value) occupied.set(port, { ours: false });
      }
      const web = doc.Web && typeof doc.Web === "object" ? doc.Web : {};
      const ownProxy = `http://127.0.0.1:${entryPort}`;
      for (const [key, value] of Object.entries(web)) {
        const match = /:(\d+)$/.exec(key);
        const port = match ? Number(match[1]) : 443;
        const handlers =
          value && typeof value === "object" && (value as any).Handlers
            ? Object.values((value as any).Handlers)
            : [];
        const ours =
          handlers.length > 0 &&
          handlers.every(
            (handler: any) =>
              typeof handler?.Proxy === "string" &&
              handler.Proxy.replace(/\/$/, "") === ownProxy
          );
        occupied.set(port, { ours });
      }
    }
    for (const port of [443, 8443]) {
      const taken = occupied.get(port);
      if (!taken || taken.ours) return { publicPort: port };
    }
    return {};
  }

  /**
   * @description End a `tailscale serve` child a dead server left behind
   * @param {number} entryPort - port of the entry listener.
   * @return {Promise<number>} how many children were ended.
   * @method
   */
  async sweepLeftover(entryPort: number): Promise<number> {
    const binary = this.findBinary();
    if (!binary) return 0;
    let ended = 0;
    for (const port of [443, 8443]) {
      ended += await this.endLeftover(binary, port, entryPort);
    }
    return ended;
  }

  /**
   * Ends a `tailscale serve` child a killed server left behind, after checking
   * that its command line is the one this computer started for this entry.
   */
  private async endLeftover(
    binary: string,
    publicPort: number,
    entryPort: number
  ): Promise<number> {
    return endLeftoverChildren({
      platform: this.platform,
      ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
      binary,
      includes: ["serve", `--https=${publicPort}`, `http://127.0.0.1:${entryPort}`],
      isProgram: programNamed(/(^|[\\/])tailscale(\.exe)?$/i),
      requireOwnerMarker: false,
      owner: this.owner,
    });
  }

  private async spawnServe(
    binary: string,
    args: readonly string[],
    plan: { hostname: string; publicPort: number; signal?: AbortSignal }
  ): Promise<TailscaleStartResult> {
    const address = addressOf(plan.hostname, plan.publicPort);
    const { system, pkexec } = await this.installContext();
    const permissionMissing = this.missingPermission(system, pkexec);
    let sawAvailable = false;
    const result = await spawnForegroundChild({
      binary,
      args,
      childEnvironment: this.options.childEnvironment,
      env: {
        HARNESS_REMOTE_CHILD_OWNER: childOwnerMarker(this.owner),
      },
      startTimeoutMs: this.startTimeoutMs,
      timeoutReason: `Tailscale did not start serving within ${Math.round(this.startTimeoutMs / 1000)} s`,
      ...(plan.signal ? { signal: plan.signal } : {}),
      onLine: (line): ChildLineDecision => {
        if (permissionText(line) && !/available within/i.test(line)) {
          return {
            kind: "failed",
            result: { ok: false, state: "missing", missing: permissionMissing },
          };
        }
        if (/Available within your tailnet/i.test(line)) {
          sawAvailable = true;
          return { kind: "ready" };
        }
        const urls = line.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
        for (const candidate of urls) {
          try {
            const url = new URL(candidate);
            const host = hostnameOf(url.hostname);
            if (host === plan.hostname) {
              return { kind: "ready" };
            }
            if (
              /login\.tailscale\.com|consent|authoriz|enable https|certificate|https.*not enabled/i.test(
                `${line} ${candidate}`
              ) ||
              /^login\.tailscale\.com$/i.test(host)
            ) {
              return {
                kind: "failed",
                result: {
                  ok: false,
                  state: "consent",
                  missing: {
                    code: "https",
                    message: "Tailscale needs permission to enable HTTPS.",
                    ...(host === "login.tailscale.com" ? { link: candidate } : {}),
                    instruction: "Open the link to allow HTTPS, then start remote control again.",
                  },
                },
              };
            }
          } catch {
            // not a URL
          }
        }
        if (sawAvailable && /proxy|serving/i.test(line)) return { kind: "ready" };
        return { kind: "continue" };
      },
      onExit: ({ code, signal, output }, helpers: ChildOutputHelpers): WayNotStarted => {
        if (permissionText(output)) {
          return { ok: false, state: "missing", missing: permissionMissing };
        }
        return {
          ok: false,
          state: "failed",
          reason:
            helpers.lastLine() ||
            this.endedReason({ code, signal, output }),
        };
      },
      onError: (error): WayNotStarted => {
        if (error.code === "ENOENT") {
          return {
            ok: false,
            state: "missing",
            missing: {
              code: "command",
              message: "Tailscale is not installed.",
              link: TAILSCALE_INSTALL_LINK,
              instruction: `Install Tailscale from ${TAILSCALE_INSTALL_LINK}`,
            },
          };
        }
        return {
          ok: false,
          state: "failed",
          reason: `Tailscale could not start: ${error.message}`,
        };
      },
      onStop: async (): Promise<void> => {
        // Removes only the port this start created; never resets another.
        await this.run(binary, ["serve", `--https=${plan.publicPort}`, "off"], 3_000).catch(
          () => undefined
        );
      },
    });
    if (!result.ok) return result;
    const base = result.child;
    const child: TailscaleChild = {
      pid: base.pid,
      hostname: plan.hostname,
      publicPort: plan.publicPort,
      address,
      stop: () => base.stop(),
      onExit: (listener) => base.onExit(listener),
      lastOutputLine: () => base.lastOutputLine(),
      output: () => base.output(),
    };
    return {
      ok: true,
      hostname: plan.hostname,
      publicPort: plan.publicPort,
      address,
      child,
    };
  }

  private run(binary: string, args: readonly string[], timeoutMs: number): Promise<RunResult> {
    return new Promise<RunResult>((resolve) => {
      let stdout = "";
      let stderr = "";
      let settled = false;
      const done = (result: RunResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };
      let child: ChildProcess;
      try {
        child = spawn(binary, [...args], {
          stdio: ["ignore", "pipe", "pipe"],
          shell: false,
          windowsHide: true,
          env: this.options.childEnvironment(),
        });
      } catch (error: unknown) {
        resolve({
          code: null,
          stdout: "",
          stderr: "",
          errorCode: (error as NodeJS.ErrnoException | undefined)?.code,
        });
        return;
      }
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // already gone
        }
        done({ code: null, stdout, stderr });
      }, timeoutMs);
      timer.unref?.();
      child.stdout?.on("data", (chunk: Buffer) => {
        stdout = (stdout + chunk.toString("utf8")).slice(0, OUTPUT_MAX);
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        stderr = (stderr + chunk.toString("utf8")).slice(0, OUTPUT_MAX);
      });
      child.once("error", (error: NodeJS.ErrnoException) => {
        done({ code: null, stdout, stderr, errorCode: error.code });
      });
      child.once("close", (code) => {
        done({ code, stdout, stderr });
      });
    });
  }
}
