/**
 * @module harness-remote/backend/ways/TailscaleWay
 * @description Runs `tailscale serve` in the foreground for the entry and reads its state.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { accessSync, constants, existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, delimiter, join } from "node:path";
import { isIP } from "node:net";
import type { RemoteMissing } from "../../shared/contracts.js";

/** Longest wait for the serve command to say it is serving. */
export const TAILSCALE_START_TIMEOUT_MS = 30_000;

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
  readonly startTimeoutMs?: number;
}

/** What a successful start gives. */
export interface TailscaleStarted {
  readonly ok: true;
  readonly hostname: string;
  readonly publicPort: number;
  readonly address: string;
  readonly child: TailscaleChild;
}

/** What a failed start gives: a reason the owner acts on. */
export interface TailscaleNotStarted {
  readonly ok: false;
  readonly state: "missing" | "consent" | "failed";
  readonly missing?: RemoteMissing;
  readonly reason?: string;
}

export type TailscaleStartResult = TailscaleStarted | TailscaleNotStarted;

export interface TailscaleExitInfo {
  readonly code: number | null;
  readonly signal: string | null;
  readonly output: string;
}

/** The foreground `tailscale serve` child. */
export interface TailscaleChild {
  readonly pid?: number;
  readonly hostname: string;
  readonly publicPort: number;
  readonly address: string;
  /** Ends the child and removes only the port this start created. */
  stop(): Promise<void>;
  /** Tells when the child ends by itself. */
  onExit(listener: (info: TailscaleExitInfo) => void): () => void;
  /** The last useful line of its output, without secrets. */
  lastOutputLine(): string;
  /** Everything it wrote, bounded. */
  output(): string;
}

interface RunResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly errorCode?: string;
}

const OUTPUT_MAX = 16_384;

function stripAnsi(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "");
}

function withoutControl(value: string, replacement: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    out += code < 32 || code === 127 ? replacement : char;
  }
  return out;
}

function redactLine(line: string): string {
  return withoutControl(stripAnsi(line), " ")

    .replace(/([A-Za-z0-9+/=_-]{32,})/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function permissionText(text: string): boolean {
  return /permission denied|access denied|not permitted|operation not permitted|must be run as root|requires root|not an operator|operator permission|set --operator/i.test(
    text
  );
}

function missingPermission(): RemoteMissing {
  return {
    code: "permission",
    message: "Tailscale needs permission to serve from this user.",
    instruction: "sudo tailscale set --operator=$USER",
  };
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
 * @summary It never installs Tailscale, never signs in, never runs `sudo`, and
 * never resets or turns off a serve configuration it did not create. A missing
 * program, sign-in, stopped tailscaled, HTTPS consent or operator permission
 * gives its own reason and the instruction that fixes it.
 * @class TailscaleWay
 * @category Plugins
 */
export class TailscaleWay {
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
   * @description Read what Tailscale can do now, before starting anything
   * @param {number} entryPort port of the entry listener on 127.0.0.1.
   * @return {Promise<{ missing?: RemoteMissing; hostname?: string; publicPort?: number }>} the plan or what is missing.
   * @method
   */
  async inspect(
    entryPort: number
  ): Promise<{ missing?: RemoteMissing; hostname?: string; publicPort?: number }> {
    const binary = this.findBinary();
    if (!binary) {
      return {
        missing: {
          code: "command",
          message: "Tailscale is not installed.",
          link: TAILSCALE_INSTALL_LINK,
          instruction: `Install Tailscale from ${TAILSCALE_INSTALL_LINK}`,
        },
      };
    }
    const status = await this.run(binary, ["status", "--json"], 8_000);
    if (status.errorCode === "ENOENT") {
      return {
        missing: {
          code: "command",
          message: "Tailscale is not installed.",
          link: TAILSCALE_INSTALL_LINK,
          instruction: `Install Tailscale from ${TAILSCALE_INSTALL_LINK}`,
        },
      };
    }
    const statusText = `${status.stdout}\n${status.stderr}`;
    if (permissionText(statusText)) return { missing: missingPermission() };
    let parsed: any;
    try {
      parsed = JSON.parse(status.stdout);
    } catch {
      parsed = undefined;
    }
    if (!parsed) {
      if (/needs login|log in|not logged in/i.test(statusText)) {
        return {
          missing: {
            code: "login",
            message: "Tailscale needs sign-in.",
            instruction: "tailscale up",
          },
        };
      }
      const line = redactLine(status.stderr.split("\n").find((text) => text.trim()) ?? "");
      return {
        missing: {
          code: "status",
          message: line ? `Tailscale did not answer: ${line}` : "Tailscale did not answer.",
          instruction: "tailscale status",
        },
      };
    }
    const backendState = typeof parsed.BackendState === "string" ? parsed.BackendState : "";
    if (backendState !== "Running") {
      if (backendState === "NeedsLogin") {
        return {
          missing: {
            code: "login",
            message: "Tailscale needs sign-in.",
            instruction: "tailscale up",
          },
        };
      }
      return {
        missing: {
          code: "stopped",
          message:
            backendState === "Stopped" || backendState === "NoState"
              ? "Tailscale is stopped."
              : `Tailscale is not connected (${backendState || "unknown"}).`,
          instruction: "tailscale up",
        },
      };
    }
    const hostname = hostnameOf(parsed.Self?.DNSName);
    if (!hostname) {
      return {
        missing: {
          code: "address",
          message: "Tailscale gave no address for this computer.",
          instruction: "tailscale status",
        },
      };
    }
    const ports = await this.servePorts(binary, entryPort);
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
  async start(request: {
    entryPort: number;
    hostname?: string;
    publicPort?: number;
    signal?: AbortSignal;
  }): Promise<TailscaleStartResult> {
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
    entryPort: number
  ): Promise<{ publicPort?: number; missing?: RemoteMissing }> {
    const result = await this.run(binary, ["serve", "status", "--json"], 8_000);
    const text = `${result.stdout}\n${result.stderr}`;
    if (permissionText(text)) {
      return { missing: missingPermission() };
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
   * Ends a `tailscale serve` child a killed server left behind, after checking
   * that its command line is the one this computer started for this entry.
   */
  private async endLeftover(
    binary: string,
    publicPort: number,
    entryPort: number
  ): Promise<number> {
    const procRoot = this.options.procRoot ?? (this.platform === "linux" ? "/proc" : undefined);
    if (!procRoot || !existsSync(procRoot)) return 0;
    const wanted = ["serve", `--https=${publicPort}`, `http://127.0.0.1:${entryPort}`];
    let entries: string[];
    try {
      entries = readdirSync(procRoot);
    } catch {
      return 0;
    }
    let ended = 0;
    for (const entry of entries) {
      if (!/^\d+$/.test(entry)) continue;
      const pid = Number(entry);
      if (pid === process.pid) continue;
      let cmdline: string;
      try {
        cmdline = readFileSync(join(procRoot, entry, "cmdline"), "utf8");
      } catch {
        continue;
      }
      const argv = cmdline.split("\u0000").filter((part) => part.length > 0);
      if (!argv.length) continue;
      if (!wanted.every((part) => argv.includes(part))) continue;
      const named = argv.some(
        (part) =>
          part === binary ||
          basename(part) === basename(binary) ||
          /(^|[\\/])tailscale(\.exe)?$/i.test(part)
      );
      if (!named) continue;
      if (await this.hasLiveOwner(procRoot, entry, pid)) continue;
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        continue;
      }
      ended += 1;
      await this.waitGone(procRoot, pid, 1_000);
    }
    return ended;
  }

  /**
   * A child of another live server (or another way instance in this process) carries an owner
   * marker different from ours while its parent is still alive. Never touch it. A child without
   * a marker, or one whose parent is gone (reparented/1), is a leftover of a killed server.
   */
  private async hasLiveOwner(procRoot: string, entry: string, pid: number): Promise<boolean> {
    let env: string;
    try {
      env = readFileSync(join(procRoot, entry, "environ"), "utf8");
    } catch {
      return false;
    }
    const marker = env
      .split("\u0000")
      .find((part) => part.startsWith("HARNESS_REMOTE_CHILD_OWNER="));
    if (!marker) return false;
    const owner = marker.slice("HARNESS_REMOTE_CHILD_OWNER=".length);
    if (owner === this.owner) return false;
    return this.parentAlive(procRoot, entry, pid);
  }

  private parentAlive(procRoot: string, entry: string, pid: number): boolean {
    let stat: string;
    try {
      stat = readFileSync(join(procRoot, entry, "stat"), "utf8");
    } catch {
      return false;
    }
    const close = stat.lastIndexOf(")");
    if (close < 0) return false;
    const fields = stat.slice(close + 1).trim().split(/\s+/);
    const parent = Number(fields[1]);
    if (!Number.isInteger(parent) || parent <= 1) return false;
    if (parent === pid) return false;
    try {
      process.kill(parent, 0);
      return true;
    } catch {
      return existsSync(join(procRoot, String(parent)));
    }
  }

  private async waitGone(procRoot: string, pid: number, timeoutMs: number): Promise<void> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      if (!existsSync(join(procRoot, String(pid)))) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }

  private spawnServe(
    binary: string,
    args: readonly string[],
    plan: { hostname: string; publicPort: number; signal?: AbortSignal }
  ): Promise<TailscaleStartResult> {
    const address = addressOf(plan.hostname, plan.publicPort);
    if (plan.signal?.aborted) {
      return Promise.resolve({ ok: false, state: "failed", reason: "The start was cancelled" });
    }
    return new Promise<TailscaleStartResult>((resolve) => {
      let settled = false;
      let terminating = false;
      let output = "";
      let pending = "";
      let sawAvailable = false;
      const exitListeners = new Set<(info: TailscaleExitInfo) => void>();
      let exited = false;
      let exitInfo: TailscaleExitInfo = { code: null, signal: null, output: "" };
      const child: ChildProcess = spawn(binary, [...args], {
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
        windowsHide: true,
        env: this.options.childEnvironment({
          HARNESS_REMOTE_CHILD_OWNER: this.owner,
        }),
      });

      const kill = (): void => {
        try {
          child.kill("SIGTERM");
        } catch {
          // already gone
        }
      };

      const onAbort = (): void => {
        if (settled || terminating) return;
        terminating = true;
        kill();
        void this.waitExit(child, 1_000).then(async (gone) => {
          if (!gone) {
            try {
              child.kill("SIGKILL");
            } catch {
              // already gone
            }
            await this.waitExit(child, 1_000);
          }
          settle({ ok: false, state: "failed", reason: "The start was cancelled" });
        });
      };
      const settle = (result: TailscaleStartResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        plan.signal?.removeEventListener("abort", onAbort);
        resolve(result);
      };

      const fail = (result: TailscaleNotStarted, killChild = true): void => {
        if (settled || terminating) return;
        if (!killChild) {
          settle(result);
          return;
        }
        terminating = true;
        kill();
        void this.waitExit(child, 1_000).then(async (gone) => {
          if (!gone) {
            try {
              child.kill("SIGKILL");
            } catch {
              // already gone
            }
            await this.waitExit(child, 1_000);
          }
          settle(result);
        });
      };

      const ready = (): void => {
        if (settled) return;
        const handle: TailscaleChild = {
          pid: child.pid,
          hostname: plan.hostname,
          publicPort: plan.publicPort,
          address,
          stop: async (): Promise<void> => {
            if (!exited) {
              kill();
              const done = await this.waitExit(child, 5_000);
              if (!done) {
                try {
                  child.kill("SIGKILL");
                } catch {
                  // already gone
                }
                await this.waitExit(child, 1_000);
              }
            }
            // Removes only the port this start created; never resets another.
            await this.run(binary, ["serve", `--https=${plan.publicPort}`, "off"], 3_000).catch(
              () => undefined
            );
          },
          onExit: (listener) => {
            if (exited) {
              listener(exitInfo);
              return () => undefined;
            }
            exitListeners.add(listener);
            return () => void exitListeners.delete(listener);
          },
          lastOutputLine: () => this.lastLine(output),
          output: () => output,
        };
        settle({
          ok: true,
          hostname: plan.hostname,
          publicPort: plan.publicPort,
          address,
          child: handle,
        });
      };

      const handleLine = (raw: string): void => {
        const line = stripAnsi(raw).trim();
        if (!line) return;
        if (permissionText(line) && !/available within/i.test(line)) {
          fail({ ok: false, state: "missing", missing: missingPermission() });
          return;
        }
        if (/Available within your tailnet/i.test(line)) {
          sawAvailable = true;
          ready();
          return;
        }
        const urls = line.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
        for (const candidate of urls) {
          try {
            const url = new URL(candidate);
            const host = hostnameOf(url.hostname);
            if (host === plan.hostname) {
              ready();
              return;
            }
            if (
              /login\.tailscale\.com|consent|authoriz|enable https|certificate|https.*not enabled/i.test(
                `${line} ${candidate}`
              ) ||
              /^login\.tailscale\.com$/i.test(host)
            ) {
              fail({
                ok: false,
                state: "consent",
                missing: {
                  code: "https",
                  message: "Tailscale needs permission to enable HTTPS.",
                  link: candidate,
                  instruction: "Open the link to allow HTTPS, then start remote control again.",
                },
              });
              return;
            }
          } catch {
            // not a URL
          }
        }
        if (sawAvailable && /proxy|serving/i.test(line)) ready();
      };

      const onChunk = (chunk: Buffer): void => {
        const text = chunk.toString("utf8");
        output = (output + text).slice(-OUTPUT_MAX);
        pending += text;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() ?? "";
        for (const line of lines) {
          handleLine(line);
          if (settled) return;
        }
      };
      child.stdout?.on("data", onChunk);
      child.stderr?.on("data", onChunk);

      const timer = setTimeout(() => {
        fail({
          ok: false,
          state: "failed",
          reason: `Tailscale did not start serving within ${Math.round(this.startTimeoutMs / 1000)} s`,
        });
      }, this.startTimeoutMs);
      timer.unref?.();
      plan.signal?.addEventListener("abort", onAbort, { once: true });
      if (plan.signal?.aborted) onAbort();

      let exitHandled = false;
      const onExit = (code: number | null, signal: string | null): void => {
        if (exitHandled) return;
        exitHandled = true;
        if (pending.trim()) handleLine(pending);
        exited = true;
        exitInfo = { code, signal, output };
        for (const listener of [...exitListeners]) {
          try {
            listener(exitInfo);
          } catch {
            // listener failures do not affect the others
          }
        }
        if (settled || terminating) return;
        const text = output;
        if (permissionText(text)) {
          settle({ ok: false, state: "missing", missing: missingPermission() });
          return;
        }
        fail(
          {
            ok: false,
            state: "failed",
            reason: this.lastLine(output) || `Tailscale ended (${signal ?? code ?? "unknown"})`,
          },
          false
        );
      };
      child.once("exit", onExit);
      child.once("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") {
          fail(
            {
              ok: false,
              state: "missing",
              missing: {
                code: "command",
                message: "Tailscale is not installed.",
                link: TAILSCALE_INSTALL_LINK,
                instruction: `Install Tailscale from ${TAILSCALE_INSTALL_LINK}`,
              },
            },
            false
          );
          return;
        }
        fail(
          {
            ok: false,
            state: "failed",
            reason: `Tailscale could not start: ${error.message}`,
          },
          false
        );
      });
    });
  }

  private waitExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
    if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        child.removeListener("exit", done);
        resolve(false);
      }, timeoutMs);
      timer.unref?.();
      const done = (): void => {
        clearTimeout(timer);
        resolve(true);
      };
      child.once("exit", done);
    });
  }

  private lastLine(output: string): string {
    const lines = output
      .split(/\r?\n/)
      .map(redactLine)
      .filter((line) => line.length > 0);
    return lines.at(-1) ?? "";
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
