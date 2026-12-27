import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { remoteVisitorOf, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  RemoteDownloadView,
  RemoteMissing,
  RemoteQrView,
  RemoteState,
  RemoteStatus,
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
  RemoteDevicesService,
  deviceCookieHeader,
  parseDeviceCookie,
} from "./RemoteDevicesService.js";
import { RemoteCodesService, type RemoteSecretStoreLike } from "./RemoteCodesService.js";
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
import type { ConnectionWay, WayChild } from "../ways/way.js";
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
}

const MAX_SIGN_IN_BODY_BYTES = 8_192;
const SIGN_IN_BODY_TIMEOUT_MS = 10_000;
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
  private downloadPoll?: ReturnType<typeof setInterval>;

  constructor() {
    super();
  }

  /** Receives the environment builder and test hooks from the bundle. */
  configure(options: RemoteServiceOptions = {}): void {
    this.stopDownloadPoll();
    this.unregisterInstaller?.();
    this.unregisterInstaller = undefined;
    this.installer = undefined;
    this.cloudflaredPresent = undefined;
    this.tokenSaved = undefined;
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
    this.endCode();
    this.devices().configureDisconnect((id) => this.handle?.disconnect(id));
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
    const release = cloudflaredRelease(this.options.platform ?? process.platform, process.arch);
    const unregister = installer && release ? installer.register(cloudflaredInstallPlan(release)) : undefined;
    this.unregisterInstaller = unregister;
    return () => {
      unregister?.();
      if (this.unregisterInstaller === unregister) this.unregisterInstaller = undefined;
      if (this.installer === installer) this.installer = undefined;
      this.stopDownloadPoll();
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
    const devices = await this.devices().views(...args);
    const codes = this.codes();
    const pin = await codes.pinEnabled(...args);
    const tokenSaved = await this.tunnelTokenSaved();
    const download = await this.downloadView(settings);
    return {
      status: this.status,
      way: this.running?.way ?? settings.way,
      tunnel: this.running?.tunnel ?? settings.tunnel,
      address: this.status === "on" ? this.address : null,
      missing: this.missing,
      reason: this.reason,
      port: this.port,
      terminal: settings.terminal,
      pin,
      qrExpiresAt: codes.qrExpiresAt(),
      tokenSaved,
      download,
      access: settings.access,
      device: false,
      devices,
      requests: this.devices().waitingViews(),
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
    if (saved.access === "limited" && before.terminal && !saved.terminal) {
      // Turning the terminal switch off cuts the open terminal/other device connections.
      const devices = await this.devices().views(...args);
      for (const device of devices) this.handle?.disconnect(device.id);
    }
    this.notifyChanged();
    return saved;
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
   * @description Turn the entry PIN on with a new 8-digit PIN, or off
   * @param {unknown} on - true or false.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<{ pin?: string }>} the new PIN once when on; empty when off.
   * @throws {RemoteValidationError} 400 when `on` is not a boolean.
   * @method
   */
  async setPin(on: unknown, ...args: MaybeContextualArg<any>): Promise<{ pin?: string }> {
    if (typeof on !== "boolean") {
      throw new RemoteValidationError("on must be true or false");
    }
    if (on) {
      const pin = await this.codes().createPin(...args);
      this.notifyChanged();
      return { pin };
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
    this.cloudflaredPresent = undefined;
    const generation = this.generation;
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
    const run = this.startInternal(way, settings, generation, ...args);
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
    this.endCode();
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
    this.stopDownloadPoll();
    this.endCode();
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
    } finally {
      this.running = undefined;
      this.stopping = false;
      this.status = "off";
      this.address = null;
      this.port = null;
    }
  }

  /**
   * @description Open again after a server restart when restore and open are on
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the attempt finished.
   * @method
   */
  async restore(...args: MaybeContextualArg<any>): Promise<void> {
    this.endCode();
    if (!this.configured) this.configure({});
    const generation = this.generation;
    const settings = await this.settingsService().get(...args);
    this.applySettings(settings);
    if (generation !== this.generation || this.disposed) return;
    if (!settings.restore || !settings.open) return;
    try {
      const way = await this.wayFor(settings);
      if (generation !== this.generation || this.disposed) return;
      const run = this.startInternal(way, settings, generation, ...args);
      this.starting = run;
      try {
        await run;
      } finally {
        if (this.starting === run) this.starting = undefined;
      }
    } catch (error: unknown) {
      if (this.status === "on") return;
      this.status = "failed";
      this.reason = errorMessage(error);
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
        childEnvironment:
          this.options.childEnvironment ??
          ((overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) })),
      });
    }
    if (settings.tunnel === "quick") {
      throw new RemoteValidationError(
        "The temporary Cloudflare address is not available in this version; choose the named tunnel"
      );
    }
    return this.cloudflareWay(settings, await this.readTunnelToken());
  }

  private cloudflareWay(settings: RemoteSettings, token?: string): CloudflareWay {
    const installer = this.installer;
    const release = cloudflaredRelease(this.options.platform ?? process.platform, process.arch);
    return new CloudflareWay({
      path: this.options.path ?? process.env.PATH,
      ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
      ...(this.options.platform ? { platform: this.options.platform } : {}),
      ...(token ? { token } : {}),
      hostname: settings.hostname,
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
    if (this.tokenSaved === false) return undefined;
    const secrets = this.options.secrets;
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
          this.tokenSaved = false;
          return undefined;
        }
      }
    }
    this.tokenSaved = false;
    return undefined;
  }

  private async tunnelTokenSaved(): Promise<boolean> {
    if (this.tokenSaved !== undefined) return this.tokenSaved;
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

  private async startInternal(
    way: ConnectionWay,
    settings: RemoteSettings,
    generation: number,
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
        instruction: REMOTE_CLIENT_COMMAND,
      };
      return this.state(...args);
    }
    if (this.status === "on" && this.handle) return this.state(...args);
    this.status = "starting";
    const controller = new AbortController();
    this.startController = controller;
    try {
      // Plan the way without starting any child, then open the door before the way is served.
      const plan = await way.inspect(settings.port);
      if (generation !== this.generation || this.disposed || controller.signal.aborted) {
        return this.state(...args);
      }
      if (plan.missing || !plan.hostname || plan.publicPort === undefined) {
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
      const hostname = plan.hostname;
      const publicPort = plan.publicPort;
      let handle: { port: number; disconnect(visitorId: string): void; close(): Promise<void> };
      try {
        handle = await this.entry().open({
          port: settings.port,
          hosts: () => way.hosts(hostname, publicPort),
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
          ...(this.options.sseCommentMs !== undefined ? { sseCommentMs: this.options.sseCommentMs } : {}),
        });
      } catch (error: unknown) {
        if (generation !== this.generation || this.disposed) return this.state(...args);
        this.status = "failed";
        this.address = null;
        this.port = null;
        this.hostname = "";
        this.missing = { code: "port", message: errorMessage(error) };
        this.reason = errorMessage(error);
        throw new RemoteError(errorMessage(error), "RemotePortInUseError", 409);
      }
      this.handle = handle;
      this.port = handle.port;
      if (generation !== this.generation || this.disposed || controller.signal.aborted) {
        this.handle = undefined;
        await handle.close().catch(() => undefined);
        return this.state(...args);
      }
      // The door is open; only now does the way start its child.
      let result;
      try {
        result = await way.start({
          entryPort: settings.port,
          hostname,
          publicPort,
          signal: controller.signal,
        });
      } catch (error: unknown) {
        result = { ok: false as const, state: "failed" as const, reason: errorMessage(error) };
      }
      if (generation !== this.generation || this.disposed || controller.signal.aborted) {
        if (result.ok) await result.child.stop().catch(() => undefined);
        if (this.handle === handle) this.handle = undefined;
        await handle.close().catch(() => undefined);
        return this.state(...args);
      }
      if (!result.ok) {
        if (this.handle === handle) this.handle = undefined;
        await handle.close().catch(() => undefined);
        this.status = result.state === "consent" ? "consent" : result.state === "missing" ? "missing" : "failed";
        this.missing = result.missing ?? null;
        this.reason = result.reason ?? null;
        this.address = null;
        this.port = null;
        this.hostname = "";
        return this.state(...args);
      }
      const child = result.child;
      this.child = child;
      this.hostname = result.hostname;
      this.address = result.address;
      this.running = {
        way: settings.way,
        tunnel: settings.tunnel,
        host: result.hostname,
        driver: way,
      };
      this.status = "on";
      this.missing = null;
      this.reason = null;
      const saved = await this.settingsService().setOpen(true, ...args);
      this.settings = saved;
      this.notifyChanged();
      child.onExit((info) => {
        if (this.child !== child || this.stopping) return;
        this.child = undefined;
        this.handle = undefined;
        this.running = undefined;
        this.endCode();
        void handle.close().catch(() => undefined);
        this.status = "failed";
        this.address = null;
        this.port = null;
        this.hostname = "";
        this.missing = null;
        this.reason = child.lastOutputLine() || way.endedReason(info);
        void this.settingsService().setOpen(false).catch(() => undefined);
        this.settings = undefined;
        this.notifyChanged();
      });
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
