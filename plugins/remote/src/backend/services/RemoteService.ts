import "reflect-metadata";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { remoteVisitorOf, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  RemoteMissing,
  RemoteState,
  RemoteStatus,
} from "../../shared/contracts.js";
import { RemoteError, RemoteValidationError } from "../../shared/errors.js";
import type { RemoteSettings } from "../../shared/models/RemoteSettings.js";
import { RemoteDevicesService, parseDeviceCookie } from "./RemoteDevicesService.js";
import { RemoteSettingsService } from "./RemoteSettingsService.js";
import { TailscaleWay, type TailscaleChild } from "../ways/TailscaleWay.js";
import { signInPage } from "../sign-in-page.js";

/** Name of the command that builds the page the entry serves. */
export const REMOTE_CLIENT_COMMAND = "npm run build:client";

/** Environment variable that moves the built client page folder. */
export const REMOTE_CLIENT_ROOT_ENV = "HARNESS__REMOTE__CLIENT_ROOT";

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
}

const MAX_SIGN_IN_BODY_BYTES = 8_192;

function header(headers: Record<string, string | string[] | undefined>, name: string): string {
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
      resolve(value);
    };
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
  private child?: TailscaleChild;
  private settings?: RemoteSettings;
  private starting?: Promise<RemoteState>;
  private stopping = false;
  private disposed = false;
  private configured = false;
  /** Bumped by configure, stop and shutdown so an older start leaves nothing behind. */
  private generation = 0;

  constructor() {
    super();
  }

  /** Receives the environment builder and test hooks from the bundle. */
  configure(options: RemoteServiceOptions = {}): void {
    this.options = options;
    this.configured = true;
    this.generation += 1;
    this.disposed = false;
    this.stopping = false;
    this.starting = undefined;
    this.status = "off";
    this.address = null;
    this.missing = null;
    this.reason = null;
    this.port = null;
    this.hostname = "";
    this.handle = undefined;
    this.child = undefined;
    this.settings = undefined;
    this.devices().configureDisconnect((id) => this.handle?.disconnect(id));
  }

  private settingsService(): RemoteSettingsService {
    return Service.get<RemoteSettingsService>("harness-remote-settings");
  }

  private devices(): RemoteDevicesService {
    return Service.get<RemoteDevicesService>("harness-remote-devices");
  }

  private entry(): RemoteEntryLike {
    return Service.get<any>("harness-remote-entry") as RemoteEntryLike;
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
    return {
      status: this.status,
      way: settings.way,
      tunnel: settings.tunnel,
      address: this.status === "on" ? this.address : null,
      missing: this.missing,
      reason: this.reason,
      port: this.port,
      terminal: settings.terminal,
      devices,
      requests: this.devices().waitingViews(),
    };
  }

  /**
   * @description Save the settings fields that change
   * @param {unknown} patch the fields.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteSettings>} the row saved.
   * @method
   */
  async saveSettings(patch: unknown, ...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    const saved = await this.settingsService().update(patch, ...args);
    this.settings = saved;
    return saved;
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
    const settings = await this.settingsService().get(...args);
    this.settings = settings;
    if (settings.way === "cloudflare") {
      throw new RemoteValidationError(
        "The Cloudflare address is not available in this version; choose Tailscale"
      );
    }
    if (body?.accepted !== undefined && body.accepted !== true) {
      throw new RemoteValidationError("The acceptance must be true");
    }
    const run = this.startInternal(...args);
    this.starting = run;
    try {
      return await run;
    } finally {
      this.starting = undefined;
    }
  }

  /**
   * @description Stop remote control and leave nothing behind
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteState>} the state now.
   * @method
   */
  async stop(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    if (this.starting) {
      try {
        await this.starting;
      } catch {
        // the failed attempt already set the state
      }
    }
    this.stopping = true;
    this.generation += 1;
    try {
      await this.teardown();
      this.status = "off";
      this.address = null;
      this.missing = null;
      this.reason = null;
      this.port = null;
      await this.settingsService().setOpen(false, ...args);
      this.settings = undefined;
    } finally {
      this.stopping = false;
    }
    return this.state(...args);
  }

  /** Closes the listener and ends the child without changing the stored `open` flag. */
  async shutdown(): Promise<void> {
    this.disposed = true;
    this.generation += 1;
    this.stopping = true;
    try {
      await this.teardown();
    } finally {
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
    if (!this.configured) this.configure({});
    const generation = this.generation;
    const settings = await this.settingsService().get(...args);
    if (generation !== this.generation || this.disposed) return;
    if (!settings.restore || !settings.open) return;
    try {
      await this.start(undefined, ...args);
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
  async decide(id: string, admit: boolean, ...args: MaybeContextualArg<any>): Promise<RemoteState> {
    const settings = await this.currentSettings(...args);
    const accepted = await this.devices().decide(
      id,
      admit,
      { way: settings.way, host: this.hostname, enteredBy: "owner" },
      ...args
    );
    if (!accepted) {
      throw new RemoteError("The request to enter was not found", "RemoteNotFoundError", 404);
    }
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
    if (!path.startsWith("/sign-in")) {
      if ((method === "GET" || method === "HEAD") && !path.startsWith("/api")) {
        writeHtml(response, 401, signInPage());
        return true;
      }
      return false;
    }
    if (path === "/sign-in" && (method === "GET" || method === "HEAD")) {
      writeHtml(response, 200, signInPage());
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
      try {
        const settings = await this.currentSettings();
        const created = await this.devices().createRequest(body?.label, this.addressOf(headers, settings));
        writeJson(response, 202, created);
      } catch (error: unknown) {
        const code = Number((error as { code?: number })?.code) || 400;
        writeJson(response, code, {
          statusCode: code,
          message: errorMessage(error),
          error: code === 429 ? "Too Many Requests" : "Bad Request",
        });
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
      response.statusCode = 204;
      response.setHeader("set-cookie", "__Host-harness-device=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");
      response.end();
      return true;
    }
    writeJson(response, 404, { statusCode: 404, message: "Not found", error: "Not Found" });
    return true;
  }

  private addressOf(
    headers: Record<string, string | string[] | undefined>,
    settings: RemoteSettings
  ): string {
    const raw = settings.way === "cloudflare" ? header(headers, "cf-connecting-ip") : header(headers, "x-forwarded-for");
    const first = raw.split(",")[0]?.trim();
    return first && first.length ? first : "remote";
  }

  private async currentSettings(...args: MaybeContextualArg<any>): Promise<RemoteSettings> {
    if (!this.settings) this.settings = await this.settingsService().get(...args);
    return this.settings;
  }

  private clientRoot(): string {
    if (this.options.clientRoot) return this.options.clientRoot();
    const configured = (process.env[REMOTE_CLIENT_ROOT_ENV] ?? "").trim();
    return configured.length ? configured : join(process.cwd(), "build", "client", "browser");
  }

  private clientAvailable(): boolean {
    return existsSync(join(this.clientRoot(), "index.html"));
  }

  private way(entryPort: number): TailscaleWay {
    if (this.options.tailscale) return this.options.tailscale(entryPort);
    return new TailscaleWay({
      path: this.options.path ?? process.env.PATH,
      ...(this.options.procRoot ? { procRoot: this.options.procRoot } : {}),
      childEnvironment:
        this.options.childEnvironment ??
        ((overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) })),
    });
  }

  private async startInternal(...args: MaybeContextualArg<any>): Promise<RemoteState> {
    if (this.disposed) {
      throw new RemoteError("Remote control is shutting down", "RemoteError", 503);
    }
    const generation = this.generation;
    const settings = await this.settingsService().get(...args);
    this.settings = settings;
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
    const way = this.way(settings.port);
    const result = await way.start({ entryPort: settings.port });
    if (generation !== this.generation || this.disposed) {
      if (result.ok) await result.child.stop().catch(() => undefined);
      return this.state(...args);
    }
    if (!result.ok) {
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
    try {
      const handle = await this.entry().open({
        port: settings.port,
        hosts: () => [result.hostname, `${result.hostname}:${result.publicPort}`],
        admit: async (request: any) => {
          const current = await this.currentSettings();
          return this.devices().authenticate(parseDeviceCookie(request?.headers?.cookie), current.terminal);
        },
        answer: (request: any, response: any) => this.answerSignIn(request, response),
        clientRoot: this.clientRoot(),
        ...(this.options.sseCommentMs !== undefined ? { sseCommentMs: this.options.sseCommentMs } : {}),
      });
      if (generation !== this.generation || this.disposed) {
        await handle.close().catch(() => undefined);
        await child.stop().catch(() => undefined);
        return this.state(...args);
      }
      this.handle = handle;
      this.port = handle.port;
      this.address = result.address;
      this.status = "on";
      this.missing = null;
      this.reason = null;
      const saved = await this.settingsService().setOpen(true, ...args);
      this.settings = saved;
      child.onExit((info) => {
        if (this.child !== child || this.stopping) return;
        this.child = undefined;
        this.handle = undefined;
        void handle.close().catch(() => undefined);
        this.status = "failed";
        this.address = null;
        this.port = null;
        this.hostname = "";
        this.missing = null;
        this.reason =
          child.lastOutputLine() ||
          `Tailscale ended (${info.signal ?? info.code ?? "unknown"})`;
        void this.settingsService().setOpen(false).catch(() => undefined);
        this.settings = undefined;
      });
      return this.state(...args);
    } catch (error: unknown) {
      this.child = undefined;
      await child.stop().catch(() => undefined);
      this.status = "failed";
      this.address = null;
      this.port = null;
      this.hostname = "";
      this.missing = {
        code: "port",
        message: errorMessage(error),
      };
      this.reason = errorMessage(error);
      const failure = new RemoteError(errorMessage(error), "RemotePortInUseError", 409);
      throw failure;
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
  }
}
