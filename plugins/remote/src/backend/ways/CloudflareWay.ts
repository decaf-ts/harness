/**
 * @module harness-remote/backend/ways/CloudflareWay
 * @description Runs `cloudflared tunnel ... run` in the foreground for the entry.
 */
import { accessSync, chmodSync, constants, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { chmod } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { delimiter, dirname, join } from "node:path";
import { isIP } from "node:net";
import { WEBSOCKET_NODE_RANGE, websocketSupport as nodeWebsocketSupport } from "@decaf-ts/harness-plugin-sdk/backend";
import type { RemoteMissing } from "../../shared/contracts.js";
import {
  detectInstallSystem,
  hasPkexec,
  installChoice,
  installCommand,
} from "./install-commands.js";
import type { RemoteTunnel } from "../../shared/models/RemoteSettings.js";
import {
  childOwnerMarker,
  endLeftoverChildren,
  redactLine,
  spawnForegroundChild,
  type ChildLineDecision,
  type ChildOutputHelpers,
} from "./child.js";
import {
  isDnsName,
  type ConnectionWay,
  type WayExitInfo,
  type WayHeaders,
  type WayInspection,
  type WayNotStarted,
  type WayStartRequest,
  type WayStartResult,
  type WayVisitor,
  headerText,
} from "./way.js";

/** Version of the official release this plugin downloads. */
export const CLOUDFLARED_VERSION = "2026.12.2";

/** Base address of the pinned official release. */
export const CLOUDFLARED_RELEASES =
  "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2";

/** Page that lists the official downloads and instructions. */
export const CLOUDFLARED_DOWNLOAD_PAGE =
  "https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/";

/** Instruction shown on macOS, where no pinned file is downloaded. */
export const CLOUDFLARED_MAC_INSTRUCTION = "brew install cloudflared";

/** Longest wait for the first registered connection. */
export const CLOUDFLARED_START_TIMEOUT_MS = 30_000;

/** Id of the install plan of the downloaded program. */
export const CLOUDFLARED_PLAN_ID = `cloudflared-${CLOUDFLARED_VERSION}`;

/** Folder inside `externals` that holds the downloaded program. */
export const CLOUDFLARED_DESTINATION = `cloudflared-${CLOUDFLARED_VERSION}`;

/** Suffix of the temporary addresses Cloudflare gives without an account. */
export const QUICK_TUNNEL_SUFFIX = ".trycloudflare.com";

/**
 * @description Read a temporary Cloudflare address from a raw output line
 * @summary Accepts only HTTPS and one lower-case label of letters, digits and hyphens before
 * `.trycloudflare.com`, never `api.`.
 * @param {string} line - raw child output line, before any redaction.
 * @return {string | undefined} the host name, or undefined when the line names none.
 * @function quickTunnelAddress
 * @category Plugins
 */
export function quickTunnelAddress(line: string): string | undefined {
  const match = /https:\/\/([a-z0-9-]+)\.trycloudflare\.com(?=$|[^a-z0-9.-])/.exec(line);
  if (!match || match[1] === "api") return undefined;
  return `${match[1]}${QUICK_TUNNEL_SUFFIX}`;
}

/** One official file offered for download. */
export interface CloudflaredRelease {
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** The release files with their size and sha-256. */
export const CLOUDFLARED_RELEASES_TABLE: readonly CloudflaredRelease[] = [
  {
    platform: "linux",
    arch: "x64",
    file: "cloudflared-linux-amd64",
    bytes: 40_733_367,
    sha256: "758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2",
  },
  {
    platform: "linux",
    arch: "arm64",
    file: "cloudflared-linux-arm64",
    bytes: 38_129_246,
    sha256: "4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947",
  },
  {
    platform: "win32",
    arch: "x64",
    file: "cloudflared-windows-amd64.exe",
    bytes: 56_006_800,
    sha256: "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264",
  },
];

/**
 * @description The release file for a system, when one is offered
 * @param {NodeJS.Platform} [platform] - system; this one by default.
 * @param {string} [arch] - processor; this one by default.
 * @return {CloudflaredRelease | undefined} the release file, or undefined on macOS and others.
 * @function cloudflaredRelease
 * @category Plugins
 */
export function cloudflaredRelease(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): CloudflaredRelease | undefined {
  return CLOUDFLARED_RELEASES_TABLE.find((entry) => entry.platform === platform && entry.arch === arch);
}

/** Full download address of one release file. */
export function cloudflaredReleaseUrl(release: CloudflaredRelease): string {
  return `${CLOUDFLARED_RELEASES}/${release.file}`;
}

/** State of an install plan, the shape of the core installer answers. */
export interface RemoteInstallStateLike {
  readonly id: string;
  readonly state:
    | "absent"
    | "downloading"
    | "verifying"
    | "extracting"
    | "authorizing"
    | "ready"
    | "failed";
  readonly progress?: number;
  readonly code?:
    | "network"
    | "integrity"
    | "too-large"
    | "extract"
    | "verify"
    | "unsupported"
    | "declined"
    | "unavailable"
    | "cancelled"
    | "failed";
  readonly manualCommand?: string;
}

/** One file of an install plan. */
export interface RemoteInstallDownloadLike {
  readonly url: string;
  readonly hash:
    | { readonly sha256: string }
    | { readonly sha512: string }
    | { readonly checksumsUrl: string; readonly asset: string };
  readonly bytes?: number;
  readonly maxBytes: number;
  readonly archive?: "tgz" | "tar.xz" | "zip";
  readonly strip?: number;
  readonly into?: string;
  readonly keep?: string[];
}

/** A download plan of the core installer. */
export interface RemoteInstallDownloadPlanLike {
  readonly id: string;
  readonly destination: string;
  readonly downloads: RemoteInstallDownloadLike[];
  verify?(folder: string): Promise<void>;
}

/** A constant privileged script plan of the core installer; `script` is an id, never free text. */
export interface RemoteInstallScriptPlanLike {
  readonly id: string;
  readonly script: string;
  verify?(): Promise<void>;
}

/** A plan of the core installer. */
export type RemoteInstallPlanLike = RemoteInstallDownloadPlanLike | RemoteInstallScriptPlanLike;

/** The part of the core installer the plugin uses, as structural types. */
export interface RemoteInstallerLike {
  register(plan: RemoteInstallPlanLike): () => void;
  start(id: string): RemoteInstallStateLike;
  cancel(id: string): Promise<RemoteInstallStateLike>;
  state(id: string): Promise<RemoteInstallStateLike>;
  path(...segments: string[]): string;
}

/**
 * @description The install plan of one release file
 * @summary Downloads the pinned official file with its exact size and sha-256
 * and marks it executable in `verify`, before the installer makes the folder real.
 * @param {CloudflaredRelease} release - the release row of this system.
 * @return {RemoteInstallPlanLike} the plan to register with the installer.
 * @function cloudflaredInstallPlan
 * @category Plugins
 */
export function cloudflaredInstallPlan(release: CloudflaredRelease): RemoteInstallPlanLike {
  return {
    id: CLOUDFLARED_PLAN_ID,
    destination: CLOUDFLARED_DESTINATION,
    downloads: [
      {
        url: cloudflaredReleaseUrl(release),
        hash: { sha256: release.sha256 },
        bytes: release.bytes,
        maxBytes: release.bytes,
      },
    ],
    verify: async (folder: string): Promise<void> => {
      await chmod(join(folder, release.file), 0o755);
    },
  };
}

/** What the named tunnel needs to run. */
export interface CloudflareWayOptions {
  /** Explicit binary path; found on `PATH` when absent. */
  readonly binary?: string;
  /** The downloaded program path, when an install plan made it available. */
  readonly downloadedBinary?: string;
  readonly platform?: NodeJS.Platform;
  /** `PATH`-like search value; tests point it at the fake program folder. */
  readonly path?: string;
  /** Builder of the child environment, from `ctx.commandEnvironment`. */
  readonly childEnvironment: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  /** Inherited environment to find the TUNNEL_* names to remove; `process.env` by default. */
  readonly environment?: () => NodeJS.ProcessEnv;
  /** Folder holding `proc` to scan for a leftover child; defaults to `/proc` on Linux. */
  readonly procRoot?: string;
  /** Contents of `/etc/os-release`; this computer's when absent. */
  readonly osRelease?: () => Promise<string>;
  /** User of the server process, carried by the install script; this user when absent. */
  readonly user?: string;
  readonly startTimeoutMs?: number;
  /** File written with `0600`, holding only `no-autoupdate: true`. */
  readonly configPath: string;
  /** Domain of the named tunnel, one lower-case DNS name; not used by the temporary address. */
  readonly hostname: string;
  /** Token from the vault; given to the child only by its environment; not used by the temporary address. */
  readonly token?: string;
  /** Tunnel kind; the temporary address is `quick`. */
  readonly tunnel?: RemoteTunnel;
  /** Pinned sha-256 of the downloaded program, checked again before each run. */
  readonly downloadedSha256?: string;
  /** Test hook for the WebSocket capability of this Node. */
  readonly websocketSupport?: () => string | undefined;
}

function baseMissingProgram(platform: NodeJS.Platform): RemoteMissing {
  if (platform === "darwin") {
    return {
      code: "program",
      message: "cloudflared is not installed.",
      instruction: CLOUDFLARED_MAC_INSTRUCTION,
      link: CLOUDFLARED_DOWNLOAD_PAGE,
    };
  }
  return {
    code: "program",
    message: "cloudflared is not installed.",
    instruction: `Download cloudflared from ${CLOUDFLARED_DOWNLOAD_PAGE}`,
    link: CLOUDFLARED_DOWNLOAD_PAGE,
  };
}

function missingToken(): RemoteMissing {
  return {
    code: "token",
    message: "The Cloudflare tunnel token is not saved.",
    instruction: "Save the tunnel token in the settings.",
  };
}

function missingDomain(): RemoteMissing {
  return {
    code: "domain",
    message: "The Cloudflare tunnel domain is missing or not valid.",
    instruction: "Type one DNS name in lower case, without scheme, port or path.",
  };
}

function missingWebsocket(): RemoteMissing {
  return {
    code: "websocket",
    message: `The temporary address carries live updates over WebSocket, which this Node cannot take; use Node ${WEBSOCKET_NODE_RANGE}.`,
    instruction: `Use Node ${WEBSOCKET_NODE_RANGE}`,
  };
}

function expandIpv6(address: string): string | undefined {
  let text = address.toLowerCase();
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const parts = tail.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
      return undefined;
    }
    text =
      text.slice(0, lastColon + 1) +
      `${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }
  let groups: string[];
  if (text.includes("::")) {
    const [head, rest] = text.split("::");
    const left = head ? head.split(":") : [];
    const right = rest ? rest.split(":") : [];
    const missing = 8 - left.length - right.length;
    if (missing < 0) return undefined;
    groups = [...left, ...Array.from({ length: missing }, () => "0"), ...right];
  } else {
    groups = text.split(":");
    if (groups.length !== 8) return undefined;
  }
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return undefined;
  return groups.map((group) => group.padStart(4, "0")).join(":");
}

function cloudflareLimitKey(headers: WayHeaders): string {
  const raw = headerText(headers, "cf-connecting-ip").trim();
  if (!raw || raw.includes(",")) return "shared";
  const version = isIP(raw);
  if (version === 4) return `cf:${raw}`;
  if (version === 6) {
    const expanded = expandIpv6(raw);
    if (!expanded) return "shared";
    return `cf:${expanded.split(":").slice(0, 3).join(":")}`;
  }
  return "shared";
}

/**
 * Trust of a downloaded program by path and pinned sha-256, kept across
 * instances so a state read does not hash the file again while size and time
 * stay the same.
 */
const downloadedChecks = new Map<string, { size: number; mtimeMs: number; ok: boolean }>();

/**
 * @description The Cloudflare tunnel way
 * @summary Starts the pinned `cloudflared` for the entry with an own configuration
 * file. The named tunnel takes the token only in the child environment and its domain;
 * the temporary address asks for no account and reads the name from the box of the
 * program. Readiness is the first registered connection (and, for the temporary address,
 * the address too); a leftover child is ended only when it carries our owner marker and
 * the server that owns it is gone.
 * @class CloudflareWay
 * @category Plugins
 */
export class CloudflareWay implements ConnectionWay {
  readonly requiresAcceptance = true;
  readonly needsRequestCode = true;
  private readonly platform: NodeJS.Platform;
  private readonly startTimeoutMs: number;
  private readonly owner = randomUUID();

  constructor(private readonly options: CloudflareWayOptions) {
    this.platform = options.platform ?? process.platform;
    this.startTimeoutMs = options.startTimeoutMs ?? CLOUDFLARED_START_TIMEOUT_MS;
  }

  private get quick(): boolean {
    return this.options.tunnel === "quick";
  }

  private async programMissing(): Promise<RemoteMissing> {
    const base = baseMissingProgram(this.platform);
    const system = await detectInstallSystem({
      platform: this.platform,
      ...(this.options.osRelease ? { osRelease: this.options.osRelease } : {}),
      ...(this.options.user !== undefined ? { user: this.options.user } : {}),
    });
    const pkexec = hasPkexec(this.options.path, this.platform);
    const command = installCommand("cloudflared", system);
    const install = installChoice("cloudflared", system, {
      hasPkexec: pkexec,
      download: cloudflaredRelease(this.platform, process.arch) !== undefined,
    });
    return {
      ...base,
      ...(command ? { command } : {}),
      ...(install ? { install: "cloudflared" as const } : {}),
    };
  }

  private downloadedTrusted(binary: string, force = false): boolean {
    if (!this.options.downloadedSha256 || binary !== this.options.downloadedBinary) return true;
    try {
      const info = statSync(binary);
      const key = `${binary}\0${this.options.downloadedSha256}`;
      const cached = downloadedChecks.get(key);
      if (
        !force &&
        cached &&
        cached.size === info.size &&
        cached.mtimeMs === info.mtimeMs
      ) {
        return cached.ok;
      }
      const ok = createHash("sha256").update(readFileSync(binary)).digest("hex") === this.options.downloadedSha256;
      downloadedChecks.set(key, { size: info.size, mtimeMs: info.mtimeMs, ok });
      if (downloadedChecks.size > 32) {
        const oldest = downloadedChecks.keys().next().value;
        if (oldest !== undefined) downloadedChecks.delete(oldest);
      }
      return ok;
    } catch {
      return false;
    }
  }

  /** The command found on `PATH`, else the downloaded one, else the given one. */
  findBinary(force = false): string | undefined {
    if (this.options.binary) return this.options.binary;
    const names = this.platform === "win32" ? ["cloudflared.exe"] : ["cloudflared"];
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
    if (this.options.downloadedBinary) {
      try {
        accessSync(this.options.downloadedBinary, constants.X_OK);
        if (this.downloadedTrusted(this.options.downloadedBinary, force)) return this.options.downloadedBinary;
      } catch {
        // not installed yet
      }
    }
    return undefined;
  }

  /**
   * @description Check the program, token and domain before starting anything
   * @param {number} entryPort - port of the entry listener on 127.0.0.1.
   * @return {Promise<WayInspection>} the domain and port, or what is missing.
   * @method
   */
  async inspect(entryPort: number): Promise<WayInspection> {
    void entryPort;
    if (!this.findBinary()) return { missing: await this.programMissing() };
    if (this.quick) {
      const unavailable = (this.options.websocketSupport ?? nodeWebsocketSupport)();
      if (unavailable !== undefined) return { missing: missingWebsocket() };
      return { publicPort: 443 };
    }
    if (!this.options.token) return { missing: missingToken() };
    const hostname = this.options.hostname.trim();
    if (!isDnsName(hostname)) return { missing: missingDomain() };
    return { hostname, publicPort: 443 };
  }

  /**
   * @description Start the named tunnel for the entry
   * @param {WayStartRequest} request - port of the entry and optional plan values.
   * @return {Promise<WayStartResult>} the child and address, or why it did not start.
   * @method
   */
  async start(request: WayStartRequest): Promise<WayStartResult> {
    if (request.signal?.aborted) {
      return { ok: false, state: "failed", reason: "The start was cancelled" };
    }
    const binary = this.findBinary(true);
    const missing = await this.programMissing();
    if (!binary) return { ok: false, state: "missing", missing };
    if (this.quick) {
      const unavailable = (this.options.websocketSupport ?? nodeWebsocketSupport)();
      if (unavailable !== undefined) {
        return { ok: false, state: "missing", missing: missingWebsocket() };
      }
    }
    const token = this.quick ? undefined : this.options.token;
    if (!this.quick && !token) return { ok: false, state: "missing", missing: missingToken() };
    const hostname = this.quick ? "" : (request.hostname ?? this.options.hostname).trim();
    if (!this.quick && !isDnsName(hostname)) {
      return { ok: false, state: "missing", missing: missingDomain() };
    }
    await this.endLeftover(binary);
    if (request.signal?.aborted) {
      return { ok: false, state: "failed", reason: "The start was cancelled" };
    }
    mkdirSync(dirname(this.options.configPath), { recursive: true });
    writeFileSync(this.options.configPath, "no-autoupdate: true\n", { mode: 0o600 });
    chmodSync(this.options.configPath, 0o600);
    const source = this.options.environment?.() ?? process.env;
    const tunnelOverrides: NodeJS.ProcessEnv = {};
    for (const name of Object.keys(source)) {
      if (name.startsWith("TUNNEL_")) tunnelOverrides[name] = undefined;
    }
    const env = {
      ...tunnelOverrides,
      ...(token ? { TUNNEL_TOKEN: token } : {}),
      HARNESS_REMOTE_CHILD_OWNER: childOwnerMarker(this.owner),
    };
    const args = [
      "tunnel",
      "--config",
      this.options.configPath,
      "--no-autoupdate",
      "--protocol",
      "http2",
      "--metrics",
      "127.0.0.1:0",
      "--grace-period",
      "2s",
    ];
    if (this.quick) {
      args.push("--url", `http://127.0.0.1:${request.entryPort}`);
    } else {
      args.push("run");
    }
    let quickHost: string | undefined;
    let registered = false;
    const result = await spawnForegroundChild({
      binary,
      args,
      childEnvironment: this.options.childEnvironment,
      env,
      startTimeoutMs: this.startTimeoutMs,
      timeoutReason: (helpers: ChildOutputHelpers): string =>
        helpers.lastErrorLine() ||
        `Cloudflare did not start serving within ${Math.round(this.startTimeoutMs / 1000)} s`,
      ...(request.signal ? { signal: request.signal } : {}),
      ...(token ? { secrets: [token] } : {}),
      onLine: (line): ChildLineDecision => {
        if (this.quick) {
          if (!quickHost) quickHost = quickTunnelAddress(line);
          if (line.includes("Registered tunnel connection")) registered = true;
          return quickHost && registered ? { kind: "ready" } : { kind: "continue" };
        }
        return line.includes("Registered tunnel connection")
          ? { kind: "ready" }
          : { kind: "continue" };
      },
      onExit: ({ code, signal, output }, helpers): WayNotStarted => ({
        ok: false,
        state: "failed",
        reason:
          helpers.lastErrorLine() ||
          this.endedReason({ code, signal, output }),
      }),
      onError: (error): WayNotStarted => {
        if (error.code === "ENOENT") {
          return { ok: false, state: "missing", missing };
        }
        return {
          ok: false,
          state: "failed",
          reason: `Cloudflare could not start: ${redactLine(error.message, token ? [token] : [])}`,
        };
      },
    });
    if (!result.ok) return result;
    if (this.quick) {
      if (!quickHost) {
        await result.child.stop().catch(() => undefined);
        return { ok: false, state: "failed", reason: "Cloudflare gave no temporary address" };
      }
      return {
        ok: true,
        hostname: quickHost,
        publicPort: 443,
        address: `https://${quickHost}`,
        child: result.child,
      };
    }
    return {
      ok: true,
      hostname,
      publicPort: 443,
      address: `https://${hostname}`,
      child: result.child,
    };
  }

  /**
   * @description Hosts the entry answers for this way
   * @param {string} hostname - the domain.
   * @param {number} publicPort - unused; the address has no port.
   * @return {readonly string[]} only the domain.
   * @method
   */
  hosts(hostname: string, publicPort: number): readonly string[] {
    void publicPort;
    if (!hostname) return [];
    return [hostname];
  }

  /**
   * @description The text used when the child ended without a useful line
   * @param {WayExitInfo} info - how the child ended.
   * @return {string} the ended reason.
   * @method
   */
  endedReason(info: WayExitInfo): string {
    return `Cloudflare ended (${info.signal ?? info.code ?? "unknown"})`;
  }

  /**
   * @description The display address under Cloudflare is never known
   * @param {WayHeaders} headers - request headers.
   * @return {Promise<null>} always null.
   * @method
   */
  async addressOf(headers: WayHeaders): Promise<null> {
    void headers;
    return null;
  }

  /**
   * @description The limit key from `cf-connecting-ip`, or the shared key
   * @summary Only a valid address is a key; IPv6 counts by its first 64 bits.
   * @param {WayHeaders} headers - request headers.
   * @return {Promise<string>} a key for the limits, never an admitted identity.
   * @method
   */
  async limitKeyOf(headers: WayHeaders): Promise<string> {
    return cloudflareLimitKey(headers);
  }

  /**
   * @description Under Cloudflare the address and identity are unknown; only the limit key is read
   * @param {WayHeaders} headers - request headers.
   * @return {Promise<WayVisitor>} unknown address and identity, and the limit key.
   * @method
   */
  async identify(headers: WayHeaders): Promise<WayVisitor> {
    return { address: null, identity: null, limitKey: cloudflareLimitKey(headers) };
  }

  /**
   * @description No identity header is trusted under Cloudflare
   * @param {WayHeaders} headers - request headers.
   * @return {null} always null.
   * @method
   */
  identityOf(headers: WayHeaders): null {
    void headers;
    return null;
  }

  /**
   * @description End a child of this program a dead server left behind
   * @param {number} entryPort - unused by Cloudflare; kept for the way contract.
   * @return {Promise<number>} how many children were ended.
   * @method
   */
  async sweepLeftover(entryPort: number): Promise<number> {
    void entryPort;
    const binary = this.findBinary();
    if (!binary) return 0;
    return this.endLeftover(binary);
  }

  private async endLeftover(binary: string): Promise<number> {
    return endLeftoverChildren({
      platform: this.platform,
      ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
      binary,
      includes: [],
      isProgram: () => true,
      requireOwnerMarker: true,
      owner: this.owner,
    });
  }
}
