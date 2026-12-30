import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { remoteVisitorOf, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  RemoteDownloadView,
  RemoteInstallView,
  RemoteMissing,
  RemoteQrView,
  RemoteState,
  RemoteStatus,
  RemoteSignInView,
} from "../../shared/contracts.js";
import {
  RemoteConflictError,
  RemoteError,
  RemoteValidationError,
} from "../../shared/errors.js";
import type {
  RemoteSettings,
  RemoteTunnel,
  RemoteWay,
} from "../../shared/models/RemoteSettings.js";
import {
  MAX_VISIBLE_WAITING,
  RemoteDevicesService,
  deviceCookieHeader,
  parseDeviceCookie,
} from "./RemoteDevicesService.js";
import { PIN_PATTERN, RemoteCodesService, type RemoteSecretStoreLike } from "./RemoteCodesService.js";
import { RemoteSettingsService } from "./RemoteSettingsService.js";
import { TailscaleWay } from "../ways/TailscaleWay.js";
import {
  CLOUDFLARED_DESTINATION,
  CLOUDFLARED_PLAN_ID,
  CLOUDFLARED_VERSION,
  CloudflareWay,
  cloudflaredInstallPlan,
  cloudflaredRelease,
  cloudflaredReleaseUrl,
  type RemoteInstallStateLike,
  type RemoteInstallerLike,
} from "../ways/CloudflareWay.js";
import {
  detectInstallSystem,
  hasPkexec,
  installChoice,
  REMOTE_INSTALL_PLANS,
} from "../ways/install-commands.js";
import type { ConnectionWay, WayChild, WayExitInfo } from "../ways/way.js";
import { CONNECTION_TYPE, type ConnectionType } from "@decaf-ts/harness-plugin-sdk/utils";
import { signInPage } from "../sign-in-page.js";
import { REMOTE_CHANGE_CHANNEL } from "../updates/RemoteUpdateSource.js";

/** Name of the command that builds the page the entry serves. */
export const REMOTE_CLIENT_COMMAND = "npm run build:client";

/** Environment variable that moves the built client page folder. */
export const REMOTE_CLIENT_ROOT_ENV = "HARNESS__REMOTE__CLIENT_ROOT";

/** Vault secret that holds the Cloudflare tunnel token. */
export const TUNNEL_TOKEN_SECRET = "remote.tunnel-token";

/** Vault-safe fallback for stores whose secret-name rule refuses a dot. */
export const TUNNEL_TOKEN_VAULT_FALLBACK = "remote-tunnel-token";

function invalidSecretName(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "");
  const message = String((error as { message?: unknown })?.message ?? "");
  return code === "SECRET_INVALID_NAME" || /invalid secret name/i.test(message);
}

/** What the core entry service offers a plugin. */
interface RemoteEntryLike {
  open(options: {
    port?: number;
    hosts: () => readonly string[];
    admit: (request: any) => Promise<RemoteVisitor | undefined>;
    answer?: (request: any, response: any) => Promise<boolean | void> | boolean | void;
    clientRoot?: string;
    sseCommentMs?: number;
    connection?: ConnectionType;
  }): Promise<{
    port: number;
    disconnect(visitorId: string): void;
    close(): Promise<void>;
  }>;
}

export interface RemoteServiceOptions {
  /** Builder of the child environment, from `ctx.commandEnvironment`. */
  readonly childEnvironment?: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  /** Folder of the built client page; defaults to `build/client/browser`. */
  readonly clientRoot?: () => string;
  /** Way of this computer; tests may hand a fake binary or platform. */
  readonly tailscale?: (entryPort: number) => TailscaleWay;
  /** Comment time of silent SSE streams; tests lower it. */
  readonly sseCommentMs?: number;
  /** `PATH` used to find `tailscale`; defaults to the process value at start. */
  readonly path?: string;
  /** `proc` root scanned for a leftover child; tests point it at a temp folder. */
  readonly procRoot?: string;
  /** Platform of this computer; tests may hand another. */
  readonly platform?: NodeJS.Platform;
  /** Secret vault that holds the tunnel token. */
  readonly secrets?: RemoteSecretStoreLike;
  /** Contents of `/etc/os-release`; this computer's when absent. */
  readonly osRelease?: () => Promise<string>;
  /** User of the server process, carried by the install script; this user when absent. */
  readonly user?: string;
}

const MAX_SIGN_IN_BODY_BYTES = 8_192;
const SIGN_IN_BODY_TIMEOUT_MS = 3_000;
/** First and longest pause of a failed restore, while the server runs. */
export const RESTORE_RETRY_BASE_MS = 1_000;
export const RESTORE_RETRY_MAX_MS = 300_000;
/** How long an address must stay up before the pause goes back to its first value. */
export const RESTORE_STABLE_MS = 180_000;
const ENTRANT_COOKIE = "__Host-harness-entrant";

function parseEntrantCookie(headerValue: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(headerValue) ? headerValue.join("; ") : (headerValue ?? "");
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== ENTRANT_COOKIE) continue;
    const value = rest.join("=").trim();
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  }
  return undefined;
}

function entrantCookieHeader(value: string): string {
  return `${ENTRANT_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

function headerValue(headers: Record<string, string | string[] | undefined>, name: string): string {
  const value = headers[name];
  return Array.isArray(value) ? value.join(",") : (value ?? "");
}

function writeJson(response: any, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  const text = JSON.stringify(body);
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.setHeader("content-length", String(Buffer.byteLength(text, "utf8")));
  for (const [name, value] of Object.entries(extraHeaders ?? {})) response.setHeader(name, value);
  response.end(text);
}

function writeHtml(response: any, status: number, html: string): void {
  response.statusCode = status;
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.setHeader("content-length", String(Buffer.byteLength(html, "utf8")));
  response.end(html);
}

function readBody(request: any): Promise<string | undefined> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (value: string | undefined): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      finish(undefined);
      try {
        request.destroy?.();
      } catch {
        // the connection is already gone
      }
    }, SIGN_IN_BODY_TIMEOUT_MS);
    timer.unref?.();
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_SIGN_IN_BODY_BYTES) {
        finish(undefined);
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    request.on("end", () => finish(Buffer.concat(chunks).toString("utf8")));
    request.on("error", () => finish(undefined));
  });
}

function errorMessage(error: unknown): string {
  const message = (error as { message?: unknown })?.message;
  return typeof message === "string" && message.length ? message : String(error);
}

function errorLabel(code: number): string {
  if (code === 401) return "Unauthorized";
  if (code === 403) return "Forbidden";
  if (code === 409) return "Conflict";
  if (code === 429) return "Too Many Requests";
  return code >= 500 ? "Internal Server Error" : "Bad Request";
}

/**
 * @description Short device name for a phone that enters by code or PIN
 * @summary Only one of these fixed names, chosen from the user agent; the
 * header is never shown as text.
 * @param {string} value - the User-Agent header value.
 * @return {string} iPhone, iPad, Android, Mac, Windows, Linux or Device.
 * @function deviceLabelFromUserAgent
 * @category Plugins
 */
export function deviceLabelFromUserAgent(value: string): string {
  const ua = String(value ?? "").toLowerCase();
  if (ua.includes("ipad")) return "iPad";
  if (ua.includes("iphone") || ua.includes("ipod")) return "iPhone";
  if (ua.includes("android")) return "Android";
  if (ua.includes("windows")) return "Windows";
  if (ua.includes("macintosh") || ua.includes("mac os x")) return "Mac";
  if (ua.includes("linux")) return "Linux";
  return "Device";
}

/**
 * @description Remote control of this computer from another device
 * @summary Owns the connection state: opens the entry of the core while a way
 * is serving, starts and stops the way child, restores it after a restart,
 * answers the sign-in routes without a device and tells the screens what
 * changed. A process left behind by a killed server is ended at the next
 * start only after its command line proves it is the one this service started.
 * @class RemoteService
 * @category Plugins
 */
@service("harness-remote-service")
export class RemoteService extends Service {
  private options: RemoteServiceOptions = {};
  private status: RemoteStatus = "off";
  private address: string | null = null;
  private missing: RemoteMissing | null = null;
  private reason: string | null = null;
  private port: number | null = null;
  private hostname = "";
  private handle?: { port: number; disconnect(visitorId: string): void; close(): Promise<void> };
  private child?: WayChild;
  private running?: {
    readonly way: RemoteWay;
    readonly tunnel: RemoteTunnel;
    readonly host: string;
    readonly driver: ConnectionWay;
  };
  private settings?: RemoteSettings;
  private starting?: Promise<RemoteState>;
  private startController?: AbortController;
  private stopping = false;
  private disposed = false;
  private configured = false;
  /** Bumped by configure, stop and shutdown so an older start leaves nothing behind. */
  private generation = 0;
  private installer?: RemoteInstallerLike;
  private unregisterInstaller?: () => void;
  /** One disk probe of the tunnel program per start, save or end of a download. */
  private cloudflaredPresent?: boolean;
  private tokenSaved?: boolean;
  private tokenVaultError?: string;
  private sweep?: Promise<void>;
  private restoreTimer?: ReturnType<typeof setTimeout>;
  private restoreStableTimer?: ReturnType<typeof setTimeout>;
  private restoreDelayMs = RESTORE_RETRY_BASE_MS;
  private personStarted = false;
  private downloadPoll?: ReturnType<typeof setInterval>;
  private installJob?: { kind: "tailscale" | "cloudflared"; planId: string };
  private installPoll?: ReturnType<typeof setInterval>;
  /** Last ended install view, kept so a failure stays readable until it is retried or settings change. */
  private installLast?: RemoteInstallView;
  private loginPoll?: ReturnType<typeof setInterval>;
  private loginPollTicks = 0;

  constructor() {
    super();
  }

  /** Receives the environment builder and test hooks from the bundle. */
  configure(options: RemoteServiceOptions = {}): void {
    this.clearRestoreRetry();
    this.clearRestoreStable();
    this.restoreDelayMs = RESTORE_RETRY_BASE_MS;
    this.personStarted = false;
    const previousTemporaryHost =
      this.running?.way === "cloudflare" && this.running?.tunnel === "quick" ? this.running.host : undefined;
    this.stopDownloadPoll();
    this.stopInstallPoll();
    this.stopLoginPoll();
    this.installJob = undefined;
    this.installLast = undefined;
    this.unregisterInstaller?.();
    this.unregisterInstaller = undefined;
    this.installer = undefined;
    this.cloudflaredPresent = undefined;
    this.tokenSaved = undefined;
    this.tokenVaultError = undefined;
    this.options = options;
    this.configured = true;
    this.generation += 1;
    this.disposed = false;
    this.stopping = false;
    this.starting = undefined;
    this.startController = undefined;
    this.status = "off";
    this.address = null;
    this.missing = null;
    this.reason = null;
    this.port = null;
    this.hostname = "";
    this.handle = undefined;
    this.child = undefined;
    this.settings = undefined;
    this.running = undefined;
    this.endAddress();
    this.devices().configureDisconnect((id) => this.handle?.disconnect(id));
    this.devices().configureHostActive((host) => this.hostIsActive(host));
    this.sweep = this.sweepTemporary(previousTemporaryHost);
  }

  private hostIsActive(host: string): boolean {
    const wanted = host.trim().toLowerCase();
    if (!wanted.endsWith(".trycloudflare.com")) return true;
    return (
      this.running?.way === "cloudflare" &&
      this.running?.tunnel === "quick" &&
      String(this.running.host ?? "").trim().toLowerCase() === wanted
    );
  }

  private async sweepTemporary(previousHost?: string): Promise<void> {
    try {
      if (previousHost) await this.devices().revokeByHost(previousHost).catch(() => undefined);
      await this.devices().revokeTemporary().catch(() => undefined);
    } catch {
      // the devices owner is optional in a bare boot
    }
  }

  private async readySweep(): Promise<void> {
    if (this.sweep) await this.sweep.catch(() => undefined);
  }

  private async sweepFor(settings: RemoteSettings, driver?: ConnectionWay): Promise<void> {
    try {
      const way = driver ?? (await this.wayFor(settings));
      await way.sweepLeftover?.(settings.port);
    } catch {
      // a sweep never blocks the state or the stop
    }
  }

  private async sweepEveryWay(settings: RemoteSettings): Promise<void> {
    const tailscale =
      this.options.tailscale?.(settings.port) ??
      new TailscaleWay({
        path: this.options.path ?? process.env.PATH,
        ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
        ...(this.options.platform ? { platform: this.options.platform } : {}),
        ...(this.options.osRelease ? { osRelease: this.options.osRelease } : {}),
        ...(this.options.user !== undefined ? { user: this.options.user } : {}),
        childEnvironment:
          this.options.childEnvironment ??
          ((overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) })),
      });
    const cloudflare = this.cloudflareWay(settings, undefined, true);
    await tailscale.sweepLeftover?.(settings.port).catch(() => undefined);
    await cloudflare.sweepLeftover?.(settings.port).catch(() => undefined);
  }

  private clearRestoreRetry(): void {
    if (this.restoreTimer) clearTimeout(this.restoreTimer);
    this.restoreTimer = undefined;
  }

  private clearRestoreStable(): void {
    if (this.restoreStableTimer) clearTimeout(this.restoreStableTimer);
    this.restoreStableTimer = undefined;
  }

  private armRestoreStableReset(generation: number): void {
    this.clearRestoreStable();
    const timer = setTimeout(() => {
      this.restoreStableTimer = undefined;
      if (this.disposed || this.stopping || this.personStarted || generation !== this.generation) return;
      if (this.status !== "on") return;
      this.restoreDelayMs = RESTORE_RETRY_BASE_MS;
    }, RESTORE_STABLE_MS);
    timer.unref?.();
    this.restoreStableTimer = timer;
  }

  private scheduleRestoreRetry(generation: number, ...args: MaybeContextualArg<any>[]): void {
    this.clearRestoreRetry();
    const delay = this.restoreDelayMs;
    this.restoreDelayMs = Math.min(this.restoreDelayMs * 2, RESTORE_RETRY_MAX_MS);
    const timer = setTimeout(() => {
      this.restoreTimer = undefined;
      if (this.disposed || this.stopping || this.personStarted || generation !== this.generation) return;
      void this.restore(...args);
    }, delay);
    timer.unref?.();
    this.restoreTimer = timer;
  }

  /**
   * @description Take the installer of the host and register the tunnel program plan for this system
   * @param {RemoteInstallerLike} [installer] - the host installer, when present.
   * @return {function(): void} disposer: unregisters the plan and ends its timer.
   * @method
   */
  attachInstaller(installer?: RemoteInstallerLike): () => void {
    this.unregisterInstaller?.();
    this.unregisterInstaller = undefined;
    this.installer = installer;
    this.cloudflaredPresent = undefined;
    this.stopDownloadPoll();
    this.stopInstallPoll();
    this.installJob = undefined;
    const release = cloudflaredRelease(this.options.platform ?? process.platform, process.arch);
    const unregisters: Array<() => void> = [];
    if (installer && release) unregisters.push(installer.register(cloudflaredInstallPlan(release)));
    if (installer) {
      for (const plan of REMOTE_INSTALL_PLANS) {
        unregisters.push(installer.register({ id: plan.id, script: plan.script }));
      }
    }
    const unregister = unregisters.length ? () => unregisters.forEach((dispose) => dispose()) : undefined;
    this.unregisterInstaller = unregister;
    return () => {
      unregister?.();
      if (this.unregisterInstaller === unregister) this.unregisterInstaller = undefined;
      if (this.installer === installer) this.installer = undefined;
      this.stopDownloadPoll();
      this.stopInstallPoll();
      this.installJob = undefined;
      this.cloudflaredPresent = undefined;
    };
  }

  private settingsService(): RemoteSettingsService {
    return Service.get<RemoteSettingsService>("harness-remote-settings");
  }

  private devices(): RemoteDevicesService {
    return Service.get<RemoteDevicesService>("harness-remote-devices");
  }

  private codes(): RemoteCodesService {
    return Service.get<RemoteCodesService>("harness-remote-codes");
  }

  /** End the one entry code; stop, restore, shutdown, a child end and configure call it. */
  private endCode(): void {
    try {
      this.codes().clearCode();
    } catch {
      // the codes owner is optional in a bare boot
    }
  }

  /** End the entry code and its waiting requests when the address closes. */
  private endAddress(): void {
    this.endCode();
    try {
      this.devices().endWaiting();
    } catch {
      // the devices owner is optional in a bare boot
    }
  }

  private entry(): RemoteEntryLike {
    return Service.get<any>("harness-remote-entry") as RemoteEntryLike;
  }

  /**
   * @description Read the settings once and hand the access choice to its owner
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves after the owner has the stored choice.
   * @method
   */
  async initializeAccess(...args: MaybeContextualArg<any>): Promise<void> {
    this.applySettings(await this.settingsService().get(...args));
  }

  /**
   * @description The state the screen reads; never a secret
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state now.
   * @method
   */
  async state(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const settings = await this.currentSettings(...args);
    const devices = this.devices();
    const codes = this.codes();
    // Independent reads: all start before any answer, so no one waits for another.
    const [views, pin, tokenSaved, download, pinTurnedOff, install] = await Promise.all([
      devices.views(...args),
      codes.pinEnabled(...args),
      this.tunnelTokenSaved(),
      this.downloadView(settings),
      codes.pinTurnedOff(...args),
      this.installViewNow(),
    ]);
    if (!this.running && !this.starting && !this.disposed) await this.sweepFor(settings);
    const publicDoor = (this.running?.driver?.needsRequestCode ?? settings.way === "cloudflare") === true;
    const vaultMissing =
      this.tokenVaultError && settings.way === "cloudflare" && settings.tunnel === "named" && !this.missing
        ? {
            code: "vault" as const,
            message: "The Cloudflare tunnel token could not be read from the vault.",
            instruction: "Try again; the vault did not answer.",
          }
        : null;
    return {
      status: this.status,
      way: this.running?.way ?? settings.way,
      tunnel: this.running?.tunnel ?? settings.tunnel,
      address: this.status === "on" ? this.address : null,
      missing: this.missing ?? vaultMissing,
      reason: this.reason,
      port: this.port,
      terminal: settings.terminal,
      pin,
      pinTurnedOff,
      qrExpiresAt: codes.qrExpiresAt(),
      tokenSaved,
      download,
      install,
      access: settings.access,
      device: false,
      devices: views,
      requests: devices.waitingViews(!publicDoor, publicDoor ? MAX_VISIBLE_WAITING : undefined),
      waitingCount: devices.waitingCount(),
      requestsFull: devices.waitingFull(),
    };
  }

  /** Keep the one access owner and the visitors of open connections in step with the saved row. */
  private applySettings(settings: RemoteSettings): void {
    this.settings = settings;
    try {
      Service.get<any>("harness-remote-access")?.set?.(settings.access);
    } catch {
      // the access owner is optional in a bare boot
    }
    try {
      this.devices().syncSettings(settings.access, settings.terminal);
    } catch {
      // the devices service is optional in a bare boot
    }
  }

  /**
   * @description Save the settings fields that change
   * @param {unknown} patch the fields.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteSettings>} the row saved.
   * @method
   */
  async saveSettings(patch: unknown, ...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    const before = await this.currentSettings(...args);
    const saved = await this.settingsService().update(patch, ...args);
    this.applySettings(saved);
    this.cloudflaredPresent = undefined;
    const closes =
      saved.way !== before.way ||
      saved.tunnel !== before.tunnel ||
      String(saved.hostname ?? "") !== String(before.hostname ?? "");
    // A failure of another way or tunnel no longer belongs to the page.
    if (closes) {
      this.installLast = undefined;
      this.stopLoginPoll();
    }
    if (closes && (this.status === "on" || this.starting || this.running)) {
      // A change of way, tunnel or domain closes remote control at once and puts every device out.
      try {
        await this.stop(...args);
      } catch {
        // the state is read again below; the old connection is gone either way
      }
      await this.devices().revokeAll(...args).catch(() => undefined);
      this.applySettings(saved);
    }
    if (saved.access === "limited" && before.terminal && !saved.terminal) {
      // Turning the terminal switch off cuts the open terminal/other device connections.
      const devices = await this.devices().views(...args);
      for (const device of devices) this.handle?.disconnect(device.id);
    }
    this.notifyChanged();
    return saved;
  }

  /**
   * @description Whether the entry PIN is on
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} true while the entry PIN is on.
   * @method
   */
  entryPinEnabled(...args: MaybeContextualArg<any>): Promise<boolean> {
    return this.codes().pinEnabled(...args);
  }

  /**
   * @description Check the entry PIN before a code of entry is made
   * @summary Uses the wrong-try count and the turn-off rule of the entry PIN; when the
   * wrong tries turn the PIN off, the pages are told. The PIN is never logged.
   * @param {unknown} pin - the entry PIN the person typed.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the PIN is right.
   * @throws {RemoteUnauthorizedError} 401 when the PIN is not valid.
   * @method
   */
  async verifyEntryPin(pin: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    try {
      await this.codes().verifyEntryPin(pin, ...args);
    } catch (error: unknown) {
      if (await this.codes().pinTurnedOff(...args).catch(() => false)) this.notifyChanged();
      throw error;
    }
  }

  /**
   * @description Make one new code of entry and its sign-in link
   * @summary Only while remote control is on. A new code ends any code before;
   * the link carries the code only in its fragment and is returned once.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteQrView>} the link and when the code ends.
   * @throws {RemoteConflictError} 409 when remote control is not on.
   * @method
   */
  async showQr(...args: MaybeContextualArg<any>): Promise<RemoteQrView> {
    void args;
    if (this.status !== "on" || !this.address) {
      throw new RemoteConflictError("Remote control is not on");
    }
    const code = this.codes().createCode();
    this.notifyChanged();
    return {
      link: `${this.address.replace(/\/+$/, "")}/sign-in#code=${code.code}`,
      expiresAt: code.expiresAt,
    };
  }

  /**
   * @description End the current code of entry
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state now.
   * @method
   */
  async cancelQr(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    this.codes().clearCode();
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Turn the entry PIN on with the PIN the person chose, or off
   * @summary Turning on takes a PIN of 4 to 12 digits; it is never answered back,
   * logged or kept in the state. Turning off kills it at once.
   * @param {unknown} on - true or false.
   * @param {unknown} [pin] - the entry PIN the person chose; required when turning on.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<{ pin?: string }>} empty; the PIN is never answered back.
   * @throws {RemoteValidationError} 400 when `on` is not a boolean or the PIN is not 4 to 12 digits.
   * @method
   */
  async setPin(on: unknown, pin?: unknown, ...args: MaybeContextualArg<any>): Promise<{ pin?: string }> {
    if (typeof on !== "boolean") {
      throw new RemoteValidationError("on must be true or false");
    }
    if (on) {
      if (typeof pin !== "string" || !PIN_PATTERN.test(pin)) {
        throw new RemoteValidationError("The entry PIN needs 4 to 12 digits");
      }
      await this.codes().setPin(pin, ...args);
      this.notifyChanged();
      return {};
    }
    try {
      await this.codes().clearPin(...args);
    } finally {
      this.notifyChanged();
    }
    return {};
  }

  /**
   * @description Save the Cloudflare tunnel token in the vault
   * @summary Empty text keeps the token already saved; the token is never logged or returned.
   * @param {unknown} token - the token text.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<{ saved: boolean }>} whether a token is saved now.
   * @throws {RemoteValidationError} 400 when the token is not text or has invalid characters.
   * @throws {RemoteError} 503 when the vault is not available.
   * @method
   */
  async setTunnelToken(token: unknown, ...args: MaybeContextualArg<any>): Promise<{ saved: boolean }> {
    const { log } = (await this.logCtx(args, "setTunnelToken", true)).for(this.setTunnelToken);
    if (typeof token !== "string") {
      throw new RemoteValidationError("The tunnel token must be text");
    }
    if (token.length === 0) {
      return { saved: await this.tunnelTokenSaved() };
    }
    if (token.length > 4_096 || !/^[A-Za-z0-9+/=_-]+$/.test(token)) {
      throw new RemoteValidationError("The tunnel token has characters a token does not have");
    }
    const secrets = this.options.secrets;
    if (!secrets) {
      throw new RemoteError("The secret vault is not available", "RemoteVaultError", 503);
    }
    try {
      await secrets.store(TUNNEL_TOKEN_SECRET, token);
    } catch (error: unknown) {
      if (!invalidSecretName(error)) throw error;
      await secrets.store(TUNNEL_TOKEN_VAULT_FALLBACK, token);
    }
    this.tokenSaved = true;
    log.info("Saved the tunnel token");
    this.notifyChanged();
    return { saved: true };
  }

  /**
   * @description Start the download of the tunnel program after the acceptance
   * @param {unknown} accepted - must be true.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state with the download.
   * @throws {RemoteValidationError} 400 without the acceptance.
   * @throws {RemoteConflictError} 409 when it is already there, not offered or no installer.
   * @method
   */
  async startCloudflaredDownload(accepted: unknown, ...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const { log } = (await this.logCtx(args, "startCloudflaredDownload", true)).for(
      this.startCloudflaredDownload
    );
    if (accepted !== true) {
      throw new RemoteValidationError(
        "Downloading cloudflared needs the owner's acceptance because it comes from the network"
      );
    }
    const release = cloudflaredRelease(this.options.platform ?? process.platform, process.arch);
    if (!release) {
      throw new RemoteConflictError("The cloudflared download is not offered for this system");
    }
    const installer = this.installer;
    if (!installer) {
      throw new RemoteConflictError("The installer is not available");
    }
    this.cloudflaredPresent = undefined;
    const settings = await this.currentSettings(...args);
    if (await this.cloudflaredFound(settings)) {
      throw new RemoteConflictError("cloudflared is already installed");
    }
    let started: RemoteInstallStateLike;
    try {
      started = installer.start(CLOUDFLARED_PLAN_ID);
    } catch (error: unknown) {
      throw new RemoteConflictError(errorMessage(error));
    }
    this.startDownloadPoll();
    log.info("Started the cloudflared download", { state: started.state });
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Cancel the download of the tunnel program and leave nothing behind
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state after the cancel.
   * @method
   */
  async cancelCloudflaredDownload(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const { log } = (await this.logCtx(args, "cancelCloudflaredDownload", true)).for(
      this.cancelCloudflaredDownload
    );
    if (this.installer) {
      await this.installer.cancel(CLOUDFLARED_PLAN_ID).catch(() => undefined);
    }
    this.stopDownloadPoll();
    this.cloudflaredPresent = undefined;
    log.info("Cancelled the cloudflared download");
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Start remote control
   * @summary The built page and the way are checked first; nothing opens or
   * runs while one is missing. A taken entry port answers 409 and leaves the
   * state saying so.
   * @param {{ accepted?: unknown }} [body] acceptance of a public address.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state after the attempt.
   * @method
   */
  async start(body?: { accepted?: unknown }, ...args: MaybeContextualArg<any>): Promise<RemoteState> {
    if (this.starting) return this.starting;
    const generation = this.generation;
    await this.readySweep();
    if (generation !== this.generation || this.disposed) return this.state(...args);
    const settings = await this.settingsService().get(...args);
    this.applySettings(settings);
    const way = await this.wayFor(settings);
    if (generation !== this.generation || this.disposed) return this.state(...args);
    if (way.requiresAcceptance && body?.accepted !== true) {
      throw new RemoteValidationError(
        "Starting this way needs the owner's acceptance because the address is public"
      );
    }
    if (body?.accepted !== undefined && body.accepted !== true) {
      throw new RemoteValidationError("The acceptance must be true");
    }
    if (this.starting) return this.starting;
    if (this.status === "on" && this.handle) return this.state(...args);
    // Only an accepted start that really begins is the person's; a refused 400
    // or a start while already on leaves restore tries running.
    this.personStarted = true;
    this.clearRestoreRetry();
    this.clearRestoreStable();
    this.restoreDelayMs = RESTORE_RETRY_BASE_MS;
    this.cloudflaredPresent = undefined;
    await this.settingsService().setOpen(false, ...args);
    if (generation !== this.generation || this.disposed) return this.state(...args);
    const run = this.startInternal(way, settings, generation, "start", ...args);
    this.starting = run;
    try {
      return await run;
    } finally {
      if (this.starting === run) this.starting = undefined;
    }
  }

  /**
   * @description Stop remote control and leave nothing behind
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state now.
   * @method
   */
  async stop(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    this.clearRestoreRetry();
    this.clearRestoreStable();
    this.restoreDelayMs = RESTORE_RETRY_BASE_MS;
    const quickHost =
      this.running?.way === "cloudflare" && this.running?.tunnel === "quick" ? this.running.host : undefined;
    const driver = this.running?.driver;
    this.endAddress();
    this.stopping = true;
    this.generation += 1;
    this.startController?.abort();
    if (this.starting) {
      try {
        await this.starting;
      } catch {
        // the failed attempt already set the state
      }
    }
    try {
      await this.teardown();
      if (quickHost) await this.devices().revokeByHost(quickHost, ...args).catch(() => undefined);
      await this.sweepFor(await this.currentSettings(...args), driver);
      this.running = undefined;
      this.status = "off";
      this.address = null;
      this.missing = null;
      this.reason = null;
      this.port = null;
      await this.settingsService().setOpen(false, ...args);
      this.settings = undefined;
      this.notifyChanged();
    } finally {
      this.stopping = false;
    }
    return this.state(...args);
  }

  /** Closes the listener and ends the child without changing the stored `open` flag. */
  async shutdown(): Promise<void> {
    this.clearRestoreRetry();
    this.clearRestoreStable();
    const quickHost =
      this.running?.way === "cloudflare" && this.running?.tunnel === "quick" ? this.running.host : undefined;
    this.stopDownloadPoll();
    this.stopInstallPoll();
    this.stopLoginPoll();
    this.endAddress();
    this.disposed = true;
    this.generation += 1;
    this.stopping = true;
    this.startController?.abort();
    if (this.starting) {
      try {
        await this.starting;
      } catch {
        // the cancelled start leaves nothing behind
      }
    }
    try {
      await this.teardown();
      if (quickHost) await this.devices().revokeByHost(quickHost).catch(() => undefined);
    } finally {
      this.running = undefined;
      this.stopping = false;
      this.status = "off";
      this.address = null;
      this.port = null;
      this.hostname = "";
    }
  }

  /**
   * @description Open again after a server restart when restore and open are on
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the attempt finished.
   * @method
   */
  async restore(...args: MaybeContextualArg<any>): Promise<void> {
    this.endAddress();
    if (!this.configured) this.configure({});
    await this.readySweep();
    const generation = this.generation;
    const settings = await this.settingsService().get(...args);
    this.applySettings(settings);
    if (generation !== this.generation || this.disposed || this.personStarted) return;
    await this.sweepEveryWay(settings);
    if (generation !== this.generation || this.disposed || this.personStarted) return;
    if (settings.way === "cloudflare" && settings.tunnel === "quick") return;
    if (this.starting || this.running) return;
    const accepted = this.acceptedSettings(settings);
    if (!settings.restore || !settings.open || !accepted) return;
    try {
      const way = await this.wayFor(settings);
      if (generation !== this.generation || this.disposed || this.personStarted || this.starting || this.running) return;
      const run = this.startInternal(way, settings, generation, "restore", ...args);
      this.starting = run;
      let restored: RemoteState;
      try {
        restored = await run;
      } finally {
        if (this.starting === run) this.starting = undefined;
      }
      if (restored.status === "on") {
        this.clearRestoreRetry();
        this.armRestoreStableReset(generation);
        return;
      }
      if (!this.disposed && !this.stopping && generation === this.generation) {
        this.scheduleRestoreRetry(generation, ...args);
      }
    } catch (error: unknown) {
      if (this.status === "on") return;
      this.status = "failed";
      this.reason = errorMessage(error);
      if (!this.disposed && !this.stopping && generation === this.generation) {
        this.scheduleRestoreRetry(generation, ...args);
      }
    }
  }

  /**
   * @description Admit or deny a request to enter
   * @param {string} id the request id.
   * @param {boolean} admit true to admit, false to deny.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state after the decision.
   * @method
   */
  async decide(id: string, admit: boolean, code?: unknown, ...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const settings = await this.currentSettings(...args);
    const driver = this.running?.driver;
    let accepted: boolean;
    try {
      accepted = await this.devices().decide(
        id,
        admit,
        {
          way: this.running?.way ?? settings.way,
          host: this.running?.host ?? (this.hostname || settings.hostname),
          enteredBy: "owner",
          ...(driver?.needsRequestCode ? { requireCode: true, code } : {}),
        },
        ...args
      );
    } catch (error: unknown) {
      this.notifyChanged();
      throw error;
    }
    if (!accepted) {
      throw new RemoteError("The request to enter was not found", "RemoteNotFoundError", 404);
    }
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Put one device out
   * @param {string} id the device id.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state after.
   * @method
   */
  async revokeDevice(id: string, ...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const found = await this.devices().revokeDevice(id, ...args);
    if (!found) {
      throw new RemoteError("The device was not found", "RemoteNotFoundError", 404);
    }
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Put every device out
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state after.
   * @method
   */
  async revokeAll(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    await this.devices().revokeAll(...args);
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Answer the sign-in routes and the sign-in page at the entry
   * @param {any} request the raw request.
   * @param {any} response the raw response.
   * @return {Promise<boolean>} true when it answered.
   * @method
   */
  async answerSignIn(request: any, response: any): Promise<boolean> {
    const rawUrl = String(request?.url ?? "/");
    const path = rawUrl.split("?", 1)[0];
    const method = String(request?.method ?? "GET").toUpperCase();
    const headers = (request?.headers ?? {}) as Record<string, string | string[] | undefined>;
    if (path !== "/sign-in" && !path.startsWith("/sign-in/")) {
      if ((method === "GET" || method === "HEAD") && !path.startsWith("/api")) {
        writeHtml(response, 401, signInPage(await this.codes().pinEnabled()));
        return true;
      }
      return false;
    }
    if (path === "/sign-in" && (method === "GET" || method === "HEAD")) {
      writeHtml(response, 200, signInPage(await this.codes().pinEnabled()));
      return true;
    }
    if (path === "/sign-in/ask" && method === "POST") {
      const raw = await readBody(request);
      let body: any;
      try {
        body = JSON.parse(raw ?? "");
      } catch {
        writeJson(response, 400, { statusCode: 400, message: "A JSON body is required", error: "Bad Request" });
        return true;
      }
      let releaseSlot: (() => void) | undefined;
      try {
        const devices = this.devices();
        devices.validateRequestLabel(body?.label);
        // Count the door as a whole before any whois program is started.
        releaseSlot = devices.reserveRequestSlot();
        let deviceKey = parseEntrantCookie(headers.cookie);
        let entrantCookie: string | undefined;
        if (!deviceKey) {
          deviceKey = randomBytes(32).toString("base64url");
          entrantCookie = entrantCookieHeader(deviceKey);
        }
        const described = await this.describeEntry(headers);
        const created = await devices.createRequest(body?.label, described.address, {
          deviceKey,
          identity: described.identity,
          reservedSlot: true,
          limitKey: described.limitKey,
          needsCode: this.running?.driver?.needsRequestCode === true,
        });
        writeJson(response, 202, created, entrantCookie ? { "set-cookie": entrantCookie } : undefined);
        this.notifyChanged();
      } catch (error: unknown) {
        const code = Number((error as { code?: number })?.code) || 400;
        writeJson(response, code, {
          statusCode: code,
          message: errorMessage(error),
          error: code === 429 ? "Too Many Requests" : "Bad Request",
        });
      } finally {
        releaseSlot?.();
      }
      return true;
    }
    const stateMatch = /^\/sign-in\/ask\/([A-Za-z0-9_-]+)$/.exec(path);
    if (stateMatch && method === "GET") {
      const answer = await this.devices().requestState(stateMatch[1]);
      if (!answer) {
        writeJson(response, 404, { statusCode: 404, message: "The request was not found", error: "Not Found" });
        return true;
      }
      writeJson(
        response,
        200,
        { state: answer.state },
        answer.setCookie ? { "set-cookie": answer.setCookie } : undefined
      );
      return true;
    }
    if (path === "/sign-in/qr" && method === "POST") {
      const raw = await readBody(request);
      if (remoteVisitorOf(request)) {
        writeJson(response, 200, {});
        return true;
      }
      let body: any;
      try {
        body = JSON.parse(raw ?? "{}");
      } catch {
        body = {};
      }
      const settings = await this.currentSettings();
      try {
        const cookie = await this.codes().enterByCode(
          body?.code,
          {
            label: deviceLabelFromUserAgent(headerValue(headers, "user-agent")),
            way: this.running?.way ?? settings.way,
            host: this.running?.host ?? this.hostname,
            enteredBy: "qr",
          },
          () => this.signInLimitKey(headers)
        );
        writeJson(response, 200, {}, { "set-cookie": deviceCookieHeader(cookie) });
        this.notifyChanged();
      } catch (error: unknown) {
        const status = Number((error as { code?: number })?.code) || 400;
        writeJson(response, status, {
          statusCode: status,
          message: errorMessage(error),
          error: errorLabel(status),
        });
      }
      return true;
    }
    if (path === "/sign-in/pin" && method === "POST") {
      const raw = await readBody(request);
      if (remoteVisitorOf(request)) {
        writeJson(response, 200, {});
        return true;
      }
      let body: any;
      try {
        body = JSON.parse(raw ?? "{}");
      } catch {
        body = {};
      }
      const settings = await this.currentSettings();
      const wasEnabled = await this.codes().pinEnabled();
      try {
        const cookie = await this.codes().enterByPin(
          body?.pin,
          {
            label: deviceLabelFromUserAgent(headerValue(headers, "user-agent")),
            way: this.running?.way ?? settings.way,
            host: this.running?.host ?? this.hostname,
            enteredBy: "pin",
          },
          () => this.signInLimitKey(headers)
        );
        writeJson(response, 200, {}, { "set-cookie": deviceCookieHeader(cookie) });
        this.notifyChanged();
      } catch (error: unknown) {
        if (wasEnabled && (await this.codes().pinTurnedOff())) this.notifyChanged();
        const status = Number((error as { code?: number })?.code) || 400;
        writeJson(response, status, {
          statusCode: status,
          message: errorMessage(error),
          error: errorLabel(status),
        });
      }
      return true;
    }
    if (path === "/sign-in/leave" && method === "POST") {
      const cookie = parseDeviceCookie(headers.cookie);
      const visitor = remoteVisitorOf(request);
      if (!visitor || !cookie) {
        writeJson(response, 401, { statusCode: 401, message: "A device is required", error: "Unauthorized" });
        return true;
      }
      const left = await this.devices().leave(cookie);
      if (!left) {
        writeJson(response, 401, { statusCode: 401, message: "A device is required", error: "Unauthorized" });
        return true;
      }
      this.notifyChanged();
      response.statusCode = 204;
      response.setHeader("set-cookie", "__Host-harness-device=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");
      response.end();
      return true;
    }
    writeJson(response, 404, { statusCode: 404, message: "Not found", error: "Not Found" });
    return true;
  }

  private async signInLimitKey(
    headers: Record<string, string | string[] | undefined>
  ): Promise<string | null> {
    const driver = this.running?.driver;
    if (!driver) return null;
    return driver.limitKeyOf(headers);
  }

  private async describeEntry(
    headers: Record<string, string | string[] | undefined>
  ): Promise<{ address: string | null; identity: string | null; limitKey: string | null }> {
    const driver = this.running?.driver;
    if (!driver) return { address: null, identity: null, limitKey: null };
    return driver.identify(headers);
  }

  private notifyChanged(): void {
    try {
      const bus = Service.get<any>("harness-event-bus");
      void bus?.dispatch?.(REMOTE_CHANGE_CHANNEL, {})?.catch?.(() => undefined);
    } catch {
      // the updates source is optional
    }
  }

  private async currentSettings(...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    if (!this.settings) this.applySettings(await this.settingsService().get(...args));
    return this.settings!;
  }

  private clientRoot(): string {
    if (this.options.clientRoot) return this.options.clientRoot();
    const configured = (process.env[REMOTE_CLIENT_ROOT_ENV] ?? "").trim();
    return configured.length ? configured : join(process.cwd(), "build", "client", "browser");
  }

  private clientAvailable(): boolean {
    return existsSync(join(this.clientRoot(), "index.html"));
  }

  /** The one place that chooses a way from the settings. */
  private async wayFor(settings: RemoteSettings): Promise<ConnectionWay> {
    if (settings.way === "tailscale") {
      if (this.options.tailscale) return this.options.tailscale(settings.port);
      return new TailscaleWay({
        path: this.options.path ?? process.env.PATH,
        ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
        ...(this.options.osRelease ? { osRelease: this.options.osRelease } : {}),
        ...(this.options.user !== undefined ? { user: this.options.user } : {}),
        childEnvironment:
          this.options.childEnvironment ??
          ((overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) })),
      });
    }
    if (settings.tunnel === "quick") return this.cloudflareWay(settings, undefined, true);
    const token = await this.readTunnelToken();
    if (!token && this.tokenVaultError) {
      throw new RemoteError(
        `The Cloudflare tunnel token could not be read from the vault: ${this.tokenVaultError}`,
        "RemoteVaultError",
        503
      );
    }
    return this.cloudflareWay(settings, token, false);
  }

  private cloudflareWay(settings: RemoteSettings, token?: string, quick = settings.tunnel === "quick"): CloudflareWay {
    const installer = this.installer;
    const release = cloudflaredRelease(this.options.platform ?? process.platform, process.arch);
    return new CloudflareWay({
      path: this.options.path ?? process.env.PATH,
      ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
      ...(this.options.platform ? { platform: this.options.platform } : {}),
      ...(this.options.osRelease ? { osRelease: this.options.osRelease } : {}),
      ...(this.options.user !== undefined ? { user: this.options.user } : {}),
      ...(token ? { token } : {}),
      hostname: quick ? "" : settings.hostname,
      tunnel: quick ? "quick" : "named",
      ...(release ? { downloadedSha256: release.sha256 } : {}),
      configPath: installer
        ? installer.path("cloudflared", "config.yml")
        : join(tmpdir(), "harness-remote-cloudflared", "config.yml"),
      ...(installer && release
        ? { downloadedBinary: installer.path(CLOUDFLARED_DESTINATION, release.file) }
        : {}),
      childEnvironment:
        this.options.childEnvironment ??
        ((overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) })),
    });
  }

  /** Reads the tunnel token from the vault; never logged or returned by state. */
  private async readTunnelToken(): Promise<string | undefined> {
    if (this.tokenSaved === false && !this.tokenVaultError) return undefined;
    const secrets = this.options.secrets;
    this.tokenVaultError = undefined;
    if (!secrets) {
      this.tokenSaved = false;
      return undefined;
    }
    for (const name of [TUNNEL_TOKEN_SECRET, TUNNEL_TOKEN_VAULT_FALLBACK]) {
      try {
        if (await secrets.exists(name)) {
          this.tokenSaved = true;
          return await secrets.retrieve(name);
        }
      } catch (error: unknown) {
        if (!invalidSecretName(error)) {
          this.tokenVaultError = errorMessage(error);
          this.tokenSaved = undefined;
          return undefined;
        }
      }
    }
    this.tokenSaved = false;
    return undefined;
  }

  private async tunnelTokenSaved(): Promise<boolean> {
    if (this.tokenSaved !== undefined && !this.tokenVaultError) return this.tokenSaved;
    return !!(await this.readTunnelToken());
  }

  /** Whether the tunnel program is found, probing the disk only once per start, save or end. */
  private async cloudflaredFound(settings: RemoteSettings): Promise<boolean> {
    if (this.cloudflaredPresent === undefined) {
      this.cloudflaredPresent = this.cloudflareWay(settings).findBinary() !== undefined;
    }
    return this.cloudflaredPresent;
  }

  /** The download view while this way is chosen and no program was found. */
  private async downloadView(settings: RemoteSettings): Promise<RemoteDownloadView | null> {
    if (settings.way !== "cloudflare") return null;
    const release = cloudflaredRelease(this.options.platform ?? process.platform, process.arch);
    if (!release) return null;
    if (await this.cloudflaredFound(settings)) return null;
    let state: RemoteInstallStateLike = { id: CLOUDFLARED_PLAN_ID, state: "absent" };
    if (this.installer) {
      try {
        state = await this.installer.state(CLOUDFLARED_PLAN_ID);
      } catch {
        state = { id: CLOUDFLARED_PLAN_ID, state: "absent" };
      }
    }
    return {
      version: CLOUDFLARED_VERSION,
      source: cloudflaredReleaseUrl(release),
      bytes: release.bytes,
      state: state.state,
      progress:
        typeof state.progress === "number" ? state.progress : state.state === "ready" ? 1 : 0,
      ...(state.code ? { code: state.code } : {}),
    };
  }

  private startDownloadPoll(): void {
    if (this.downloadPoll) return;
    const timer = setInterval(() => {
      void (async () => {
        const installer = this.installer;
        if (!installer) {
          this.stopDownloadPoll();
          return;
        }
        let state: RemoteInstallStateLike;
        try {
          state = await installer.state(CLOUDFLARED_PLAN_ID);
        } catch {
          this.stopDownloadPoll();
          return;
        }
        this.notifyChanged();
        if (state.state === "ready" || state.state === "failed" || state.state === "absent") {
          this.stopDownloadPoll();
          this.cloudflaredPresent = undefined;
          this.notifyChanged();
        }
      })();
    }, 500);
    timer.unref?.();
    this.downloadPoll = timer;
  }

  private stopDownloadPoll(): void {
    if (this.downloadPoll) clearInterval(this.downloadPoll);
    this.downloadPoll = undefined;
  }

  private viewOf(job: { kind: "tailscale" | "cloudflared"; planId: string }, state: RemoteInstallStateLike): RemoteInstallView {
    return {
      kind: job.kind,
      state: state.state,
      progress:
        typeof state.progress === "number" ? state.progress : state.state === "ready" ? 1 : 0,
      ...(state.code ? { code: state.code } : {}),
      ...(state.manualCommand ? { manualCommand: state.manualCommand } : {}),
    };
  }

  private async installViewNow(): Promise<RemoteInstallView | null> {
    const job = this.installJob;
    const installer = this.installer;
    if (!job || !installer) return this.installLast ?? null;
    let state: RemoteInstallStateLike;
    try {
      state = await installer.state(job.planId);
    } catch {
      state = { id: job.planId, state: "absent" };
    }
    return this.viewOf(job, state);
  }

  /**
   * @description Install what is missing with one click through the core installer
   * @summary Needs `{ accepted: true }`; only what the missing alert offers on this
   * computer can start, and one job runs at a time. The script never takes a value
   * of a request.
   * @param {unknown} accepted - must be true.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state with the install view.
   * @throws {RemoteValidationError} 400 without the acceptance.
   * @throws {RemoteConflictError} 409 when nothing is offered, no installer or another install runs.
   * @method
   */
  async startInstall(accepted: unknown, ...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const { log } = (await this.logCtx(args, "startInstall", true)).for(this.startInstall);
    if (accepted !== true) {
      throw new RemoteValidationError(
        "Installing what is missing needs the owner's acceptance because it changes this computer"
      );
    }
    const installer = this.installer;
    if (!installer) {
      throw new RemoteConflictError("The installer is not available");
    }
    if (this.installJob) {
      const view = await this.installViewNow();
      if (view && view.state !== "failed" && view.state !== "absent" && view.state !== "ready") {
        return this.state(...args);
      }
    }
    const current = await this.state(...args);
    const missing = current.missing;
    if (!missing?.install) {
      throw new RemoteConflictError("Install is not offered for this system");
    }
    const platform = this.options.platform ?? process.platform;
    const system = await detectInstallSystem({
      platform,
      ...(this.options.osRelease ? { osRelease: this.options.osRelease } : {}),
      ...(this.options.user !== undefined ? { user: this.options.user } : {}),
    });
    const pkexec = hasPkexec(this.options.path, platform);
    const choice =
      missing.install === "tailscale"
        ? installChoice("tailscale", system, { hasPkexec: pkexec, permission: missing.code === "permission" })
        : installChoice("cloudflared", system, {
            hasPkexec: pkexec,
            download: cloudflaredRelease(platform, process.arch) !== undefined,
          });
    if (!choice) {
      throw new RemoteConflictError("Install is not offered for this system");
    }
    const planId = choice.kind === "download" ? CLOUDFLARED_PLAN_ID : choice.planId;
    let started: RemoteInstallStateLike;
    try {
      started = installer.start(planId);
    } catch (error: unknown) {
      throw new RemoteConflictError(errorMessage(error));
    }
    this.installLast = undefined;
    this.installJob = { kind: missing.install, planId };
    this.startInstallPoll();
    log.info("Started the install", { kind: missing.install, state: started.state });
    this.notifyChanged();
    return this.state(...args);
  }

  /**
   * @description Cancel the one-click install of what is missing
   * @summary The installer answers only once the job is gone: while the password dialog
   * waits it stops at once, after the authorization the root command keeps the job and
   * its place until it closes.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state after the cancel.
   * @method
   */
  async cancelInstall(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const { log } = (await this.logCtx(args, "cancelInstall", true)).for(this.cancelInstall);
    const job = this.installJob;
    let ended: RemoteInstallStateLike | undefined;
    if (job && this.installer) {
      ended = await this.installer.cancel(job.planId).catch(() => undefined);
    }
    this.stopInstallPoll();
    this.installJob = undefined;
    if (job && ended && (ended.state === "ready" || ended.state === "failed")) {
      // The root command could not be stopped and ended by itself: its result stays readable.
      this.installLast = this.viewOf(job, ended);
    } else if (this.installLast?.state !== "ready") {
      this.installLast = undefined;
    }
    this.cloudflaredPresent = undefined;
    await this.refreshMissing().catch(() => undefined);
    log.info("Cancelled the install");
    this.notifyChanged();
    return this.state(...args);
  }

  private startInstallPoll(): void {
    if (this.installPoll) return;
    const timer = setInterval(() => {
      void (async () => {
        const job = this.installJob;
        const installer = this.installer;
        if (!job || !installer) {
          this.stopInstallPoll();
          return;
        }
        let state: RemoteInstallStateLike;
        try {
          state = await installer.state(job.planId);
        } catch {
          this.stopInstallPoll();
          return;
        }
        this.notifyChanged();
        if (state.state === "ready" || state.state === "failed" || state.state === "absent") {
          this.stopInstallPoll();
          this.installLast = this.viewOf(job, state);
          this.installJob = undefined;
          this.cloudflaredPresent = undefined;
          // The page looks again after every end, a failure included, to show the next step.
          await this.refreshMissing().catch(() => undefined);
          this.notifyChanged();
        }
      })();
    }, 500);
    timer.unref?.();
    this.installPoll = timer;
  }

  private stopInstallPoll(): void {
    if (this.installPoll) clearInterval(this.installPoll);
    this.installPoll = undefined;
  }

  /**
   * @description Start the Tailscale login and read the sign-in link it prints
   * @summary Runs `tailscale up` only when the person asks, never on its own; answers the
   * official link when it came, the permission step when the lack of the operator refused it,
   * and follows the state until the sign-in changes it.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteSignInView>} the link printed by `tailscale up` when it came, or `refused`.
   * @throws {RemoteConflictError} 409 when the way is not Tailscale or has no login.
   * @method
   */
  async startSignIn(...args: MaybeContextualArg<any>): Promise<RemoteSignInView> {
    const { log } = (await this.logCtx(args, "startSignIn", true)).for(this.startSignIn);
    const settings = await this.currentSettings(...args);
    if (settings.way !== "tailscale") {
      throw new RemoteConflictError("Sign-in is only for Tailscale");
    }
    const way = await this.wayFor(settings);
    if (typeof (way as TailscaleWay).signIn !== "function") {
      throw new RemoteConflictError("Sign-in is not available");
    }
    const link = await (way as TailscaleWay).signIn();
    if (link === "refused") {
      this.missing = await (way as TailscaleWay).missingOperator();
      if (this.status !== "on") this.status = "missing";
      log.info("The Tailscale sign-in was refused");
      this.notifyChanged();
      return { refused: true };
    }
    if (link) {
      const base = this.missing && this.missing.code === "login" ? this.missing : undefined;
      this.missing = {
        code: "login",
        message: "Tailscale needs sign-in.",
        command: base?.command ?? "tailscale up",
        link,
      };
      if (this.status !== "on") this.status = "missing";
    }
    this.startLoginPoll();
    log.info("Started the Tailscale sign-in", { link: !!link });
    this.notifyChanged();
    return link ? { link } : {};
  }

  private startLoginPoll(): void {
    this.stopLoginPoll();
    this.loginPollTicks = 0;
    const timer = setInterval(() => {
      void (async () => {
        this.loginPollTicks += 1;
        await this.refreshMissing().catch(() => undefined);
        this.notifyChanged();
        if (this.missing?.code !== "login" || this.loginPollTicks >= 300) this.stopLoginPoll();
      })();
    }, 1_000);
    timer.unref?.();
    this.loginPoll = timer;
  }

  private stopLoginPoll(): void {
    if (this.loginPoll) clearInterval(this.loginPoll);
    this.loginPoll = undefined;
  }

  /** Looks again at the way after an install or sign-in changed something, so the screen shows the next step. */
  private async refreshMissing(): Promise<void> {
    const settings = await this.currentSettings();
    try {
      const way = await this.wayFor(settings);
      const plan = await way.inspect(settings.port);
      if (plan.missing) {
        this.missing = plan.missing;
        this.status = "missing";
      } else {
        this.missing = null;
        if (this.status === "missing") this.status = "off";
      }
    } catch {
      // the state keeps what it had
    }
  }

  private acceptedSettings(settings: RemoteSettings): boolean {
    return this.settingsService().acceptedMatches(settings);
  }

  private isPortTaken(error: unknown): boolean {
    const message = errorMessage(error);
    return /already in use|EADDRINUSE/i.test(message);
  }

  private async startInternal(
    way: ConnectionWay,
    settings: RemoteSettings,
    generation: number,
    mode: "start" | "restore",
    ...args: MaybeContextualArg<any>
  ): Promise<RemoteState> {
    if (this.disposed) {
      throw new RemoteError("Remote control is shutting down", "RemoteError", 503);
    }
    if (generation !== this.generation) return this.state(...args);
    this.missing = null;
    this.reason = null;
    if (!this.clientAvailable()) {
      this.status = "missing";
      this.address = null;
      this.port = null;
      this.missing = {
        code: "client",
        message: "The built client page is missing.",
        command: REMOTE_CLIENT_COMMAND,
      };
      return this.state(...args);
    }
    if (this.status === "on" && this.handle) return this.state(...args);
    this.status = "starting";
    const quick = settings.way === "cloudflare" && settings.tunnel === "quick";
    const controller = new AbortController();
    this.startController = controller;
    let handle: { port: number; disconnect(visitorId: string): void; close(): Promise<void> } | undefined;
    let child: WayChild | undefined;
    let startedHostname = "";
    let publicPort = 443;
    const cleanup = async (status: "failed" | "off", reason?: string): Promise<void> => {
      const currentChild = child;
      const currentHandle = handle;
      child = undefined;
      handle = undefined;
      this.child = undefined;
      this.handle = undefined;
      if (currentHandle) await currentHandle.close().catch(() => undefined);
      if (currentChild) await currentChild.stop().catch(() => undefined);
      this.running = undefined;
      this.endAddress();
      if (quick && startedHostname) {
        await this.devices().revokeByHost(startedHostname, ...args).catch(() => undefined);
      }
      if (mode !== "restore") await this.settingsService().setOpen(false, ...args).catch(() => undefined);
      else this.clearRestoreStable();
      this.status = status;
      this.address = null;
      this.port = null;
      this.hostname = "";
      this.missing = null;
      this.reason = reason ?? null;
      this.settings = undefined;
      this.notifyChanged();
    };
    try {
      // Plan the way without starting any child, then open the door before the way is served.
      const plan = await way.inspect(settings.port);
      if (generation !== this.generation || this.disposed || controller.signal.aborted) {
        return this.state(...args);
      }
      if (plan.missing || plan.publicPort === undefined || (!quick && !plan.hostname)) {
        this.status = "missing";
        this.missing = plan.missing ?? {
          code: "address",
          message: "The way gave no address for this computer.",
        };
        this.address = null;
        this.port = null;
        this.hostname = "";
        return this.state(...args);
      }
      publicPort = plan.publicPort;
      startedHostname = quick ? "" : plan.hostname!;
      const openEntry = (port: number) =>
        this.entry().open({
          port,
          hosts: () => way.hosts(startedHostname, publicPort),
          admit: async (request: any) => {
            const current = await this.currentSettings();
            return this.devices().authenticate(
              parseDeviceCookie(request?.headers?.cookie),
              current.terminal,
              current.access
            );
          },
          answer: (request: any, response: any) => this.answerSignIn(request, response),
          clientRoot: this.clientRoot(),
          ...(quick ? { connection: CONNECTION_TYPE.WEBSOCKET } : {}),
          ...(this.options.sseCommentMs !== undefined ? { sseCommentMs: this.options.sseCommentMs } : {}),
        });
      try {
        handle = await openEntry(settings.port);
      } catch (error: unknown) {
        if (quick && this.isPortTaken(error)) {
          handle = await openEntry(0);
        } else {
          if (generation !== this.generation || this.disposed) return this.state(...args);
          this.status = "failed";
          this.address = null;
          this.port = null;
          this.hostname = "";
          this.missing = { code: "port", message: errorMessage(error) };
          this.reason = errorMessage(error);
          throw new RemoteError(errorMessage(error), "RemotePortInUseError", 409);
        }
      }
      this.handle = handle;
      this.port = handle.port;
      if (generation !== this.generation || this.disposed || controller.signal.aborted) {
        await cleanup("off");
        return this.state(...args);
      }
      // The door is open; only now does the way start its child.
      let result;
      try {
        result = await way.start({
          entryPort: handle.port,
          ...(quick ? {} : { hostname: startedHostname }),
          publicPort,
          signal: controller.signal,
        });
      } catch (error: unknown) {
        result = { ok: false as const, state: "failed" as const, reason: errorMessage(error) };
      }
      if (generation !== this.generation || this.disposed || controller.signal.aborted) {
        if (result.ok) await result.child.stop().catch(() => undefined);
        await cleanup("off");
        return this.state(...args);
      }
      if (!result.ok) {
        await cleanup(result.state === "consent" ? "off" : "off");
        this.status = result.state === "consent" ? "consent" : result.state === "missing" ? "missing" : "failed";
        this.missing = result.missing ?? null;
        this.reason = result.reason ?? null;
        return this.state(...args);
      }
      child = result.child;
      const startedChild = child;
      this.child = startedChild;
      startedHostname = result.hostname;
      this.hostname = result.hostname;
      this.address = result.address;
      this.running = {
        way: settings.way,
        tunnel: settings.tunnel,
        host: result.hostname,
        driver: way,
      };
      let exited = false;
      let exitReason: string | undefined;
      child.onExit((info: WayExitInfo) => {
        exited = true;
        exitReason = startedChild.lastOutputLine() || way.endedReason(info);
        if (this.child !== startedChild) return;
        this.child = undefined;
        if (this.handle === handle) this.handle = undefined;
        this.running = undefined;
        this.endAddress();
        if (handle) void handle.close().catch(() => undefined);
        if (quick && this.hostname) void this.devices().revokeByHost(this.hostname).catch(() => undefined);
        this.status = "failed";
        this.address = null;
        this.port = null;
        this.hostname = "";
        this.missing = null;
        this.reason = exitReason ?? null;
        if (mode !== "restore") void this.settingsService().setOpen(false).catch(() => undefined);
        else {
          this.clearRestoreStable();
          if (!this.stopping && !this.disposed) this.scheduleRestoreRetry(generation, ...args);
        }
        this.settings = undefined;
        this.notifyChanged();
      });
      if (this.child !== startedChild || exited) {
        await cleanup("failed", exitReason ?? "Remote control ended while starting");
        return this.state(...args);
      }
      if (this.child !== startedChild || exited || generation !== this.generation || this.disposed || controller.signal.aborted) {
        await cleanup("failed", exitReason ?? "Remote control ended while starting");
        return this.state(...args);
      }
      let saved: RemoteSettings | undefined;
      try {
        saved = quick
          ? await this.settingsService().setOpen(false, ...args)
          : await this.settingsService().acceptOpen(settings, ...args);
      } catch (error: unknown) {
        await cleanup("failed", errorMessage(error));
        return this.state(...args);
      }
      if (!saved) {
        await cleanup("failed", "The remote settings changed while remote control was starting.");
        return this.state(...args);
      }
      if (this.child !== startedChild || exited || this.stopping || generation !== this.generation || this.disposed) {
        await cleanup("failed", exitReason ?? "Remote control ended while starting");
        return this.state(...args);
      }
      this.status = "on";
      this.missing = null;
      this.reason = null;
      this.settings = saved;
      this.notifyChanged();
      return this.state(...args);
    } finally {
      if (this.startController === controller) this.startController = undefined;
    }
  }

  private async teardown(): Promise<void> {
    const child = this.child;
    const handle = this.handle;
    this.child = undefined;
    this.handle = undefined;
    if (handle) {
      await handle.close().catch(() => undefined);
    }
    if (child) {
      await child.stop().catch(() => undefined);
    }
    this.running = undefined;
  }
}
