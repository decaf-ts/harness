import "reflect-metadata";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { RemoteAccess, RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { RemoteDevice } from "../models/RemoteDevice.js";
import {
  RemoteError,
  RemoteLimitError,
  RemoteValidationError,
} from "../../shared/errors.js";
import { addressGroup } from "../ways/way.js";
import type {
  RemoteDeviceView,
  RemoteRequestView,
} from "../../shared/contracts.js";
import type { RemoteWay } from "../../shared/models/RemoteSettings.js";

/** Name of the cookie that carries the credential of a device. */
export const REMOTE_DEVICE_COOKIE = "__Host-harness-device";

/** Lifetime of a device: 30 days, not renewed. */
export const DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Lifetime of a request to enter. */
export const REQUEST_TTL_MS = 5 * 60 * 1000;

/** Longest name a request to enter may carry. */
export const LABEL_MAX = 40;

/** Large total bound of waiting requests, and the bound of one address group. */
export const MAX_WAITING_REQUESTS = 10_000;
export const MAX_WAITING_PER_DEVICE = 2;
/** Kept for callers of the earlier name. */
export const MAX_WAITING_PER_ADDRESS = MAX_WAITING_PER_DEVICE;
/** At most this many waiting requests are drawn in a state answer. */
export const MAX_VISIBLE_WAITING = 5;

/** Most request records kept in memory, waiting or finished. */
export const MAX_REQUESTS = 12_000;

/**
 * Strangers may add a burst at once, then one every interval: the steady rate
 * is slower than a place lasts (5 min gives at most 150 waiting), so a crowd
 * cannot fill the large total and lock the owner out.
 */
export const REQUEST_ADD_BURST = 100;
export const REQUEST_ADD_INTERVAL_MS = 2_000;

const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const MAX_TIMEOUT_MS = 2_147_483_647;

/** The exact `Set-Cookie` value of door 3. */
export function deviceCookieHeader(value: string): string {
  return `${REMOTE_DEVICE_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE_SECONDS}`;
}

/** Clears the device cookie on the browser that leaves. */
export function clearDeviceCookieHeader(): string {
  return `${REMOTE_DEVICE_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** Reads the device cookie value from a `Cookie` header. */
export function parseDeviceCookie(header: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(header) ? header.join("; ") : (header ?? "");
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== REMOTE_DEVICE_COOKIE) continue;
    const value = rest.join("=").trim();
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  }
  return undefined;
}

/** SHA-256 of a cookie value, hex. */
export function hashDeviceToken(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

type RequestState = "waiting" | "admitted" | "denied" | "expired";

interface EnterRecord {
  readonly id: string;
  readonly label: string;
  readonly address: string | null;
  readonly identity?: string | null;
  /** The confirmed address when known, else the entrant cookie key, else the door's shared key. */
  readonly deviceKey: string;
  readonly code: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  state: RequestState;
  /** Whether admitting this request needs the phone code; fixed when it is made. */
  readonly needsCode: boolean;
  /** The single admission in progress for this request, when any. */
  admitting?: Promise<boolean>;
  /** Wrong codes typed by the owner when admitting under Cloudflare. */
  wrongAdmitCodes: number;
  /** Plain cookie waiting for the one question of the phone; never persisted. */
  cookie?: string;
}

export interface RequestAnswer {
  readonly state: RequestState;
  /** The cookie, only the first time an admitted phone asks. */
  readonly setCookie?: string;
}

function withoutControl(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code >= 32 && code !== 127) out += char;
  }
  return out;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function requestCode(): string {
  const bytes = randomBytes(6);
  let out = "";
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

function cleanLabel(value: unknown): string {
  if (typeof value !== "string") {
    throw new RemoteValidationError("The name must be a text");
  }
  // Control characters leave the name; the rest is shown as text.
  const clean = withoutControl(value).trim();
  if (!clean.length) throw new RemoteValidationError("The name must not be empty");
  if (clean.length > LABEL_MAX) {
    throw new RemoteValidationError(`The name must be at most ${LABEL_MAX} characters`);
  }
  return clean;
}

interface MutableVisitor {
  readonly id: string;
  label: string;
  terminal: boolean;
  access: RemoteAccess;
}

/** Effective terminal permission of a visitor, from the access choice and its switch. */
function effectiveTerminal(access: RemoteAccess, terminal: boolean): boolean {
  return access === "full" ? true : terminal;
}

/**
 * @description Requests to enter and admitted devices of remote control
 * @summary A device is one row of `harness_remote_devices`, its cookie kept
 * only as a SHA-256 hash. Requests to enter and wrong tries live in memory;
 * a request lasts 5 minutes, 2 wait for one address group, the total is large
 * and strangers add them slower than they expire.
 * @class RemoteDevicesService
 * @category Plugins
 */
@service("harness-remote-devices")
export class RemoteDevicesService extends Service {
  private readonly devices = new Map<string, RemoteDevice>();
  private readonly requests = new Map<string, EnterRecord>();
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly seenAt = new Map<string, number>();
  /** One mutable visitor per admitted device: its access follows the owner's choice. */
  private readonly visitors = new Map<string, MutableVisitor>();
  private reserved = 0;
  private requestBudget = REQUEST_ADD_BURST;
  private requestBudgetAt = Date.now();
  private loaded = false;
  private loading?: Promise<void>;
  private disconnect?: (visitorId: string) => void;
  private hostActive?: (host: string) => boolean;
  private persistence?: ModelService<RemoteDevice>;

  constructor() {
    super();
  }

  /** Tells the service how to end the open connections of a device. */
  configureDisconnect(disconnect: (visitorId: string) => void): void {
    this.disconnect = disconnect;
  }

  /** Tells the service whether an address is still open before a new device row stays. */
  configureHostActive(check: ((host: string) => boolean) | undefined): void {
    this.hostActive = check;
  }

  /**
   * @description Create the one row of an admitted device and give its cookie
   * @summary The single place that creates a device; `decide` and the entry code
   * and PIN routes all go through it. Only the SHA-256 of the cookie is stored.
   * @param {string} label - the name the owner sees.
   * @param {RemoteWay} way - the way that admitted it.
   * @param {string} host - the host of the entry.
   * @param {string} enteredBy - how it entered (`owner`, `qr` or `pin`).
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string>} the plain cookie value, given to the phone once.
   * @method
   */
  async createDevice(
    label: string,
    way: RemoteWay,
    host: string,
    enteredBy: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    await this.ensureLoaded(...args);
    const now = Date.now();
    const cookie = randomBytes(32).toString("base64url");
    const device = new RemoteDevice({
      id: randomUUID(),
      label,
      tokenHash: hashDeviceToken(cookie),
      way,
      host,
      enteredBy,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + DEVICE_TTL_MS,
    });
    await this.repo().create(device, ...args);
    if (this.hostActive && !this.hostActive(host)) {
      try {
        await this.repo().delete(device.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
      throw new RemoteError("The address ended before the device entered", "RemoteAddressEndedError", 409);
    }
    this.devices.set(device.id, device);
    this.scheduleExpiry(device);
    return cookie;
  }

  /**
   * @description The cookie of a device, read as a visitor
   * @param {string | undefined} cookie the device cookie value.
   * @param {boolean} terminal whether "Terminal on devices" is on (limited choice).
   * @param {RemoteAccess} [access="limited"] the access read at the door.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteVisitor | undefined>} the visitor, or undefined when invalid or expired.
   * @method
   */
  async authenticate(
    cookie: string | undefined,
    terminal: boolean,
    access: RemoteAccess = "limited",
    ...args: MaybeContextualArg<any>
  ): Promise<RemoteVisitor | undefined> {
    if (!cookie) return undefined;
    await this.ensureLoaded(...args);
    const hash = hashDeviceToken(cookie);
    const now = Date.now();
    const device = [...this.devices.values()].find((row) => row.tokenHash === hash);
    if (!device) return undefined;
    if (device.expiresAt <= now) {
      this.endDevice(device.id);
      return undefined;
    }
    device.lastSeenAt = now;
    const seen = this.seenAt.get(device.id) ?? 0;
    if (now - seen >= 5_000) {
      this.seenAt.set(device.id, now);
      void this.persistUpdate(device, ...args).catch(() => undefined);
    }
    const effective = effectiveTerminal(access, terminal);
    const existing = this.visitors.get(device.id);
    if (existing) {
      existing.label = device.label;
      existing.terminal = effective;
      existing.access = access;
      return existing;
    }
    const visitor: MutableVisitor = {
      id: device.id,
      label: device.label,
      terminal: effective,
      access,
    };
    this.visitors.set(device.id, visitor);
    return visitor;
  }

  /**
   * @description Apply the owner's access choice to every admitted visitor now
   * @summary The visitor objects of open connections are the same objects kept
   * here, so changing the choice reaches them at once.
   * @param {RemoteAccess} access the access now.
   * @param {boolean} terminal whether "Terminal on devices" is on (limited choice).
   * @return {void}
   * @method
   */
  syncSettings(access: RemoteAccess, terminal: boolean): void {
    const effective = effectiveTerminal(access, terminal);
    for (const visitor of this.visitors.values()) {
      visitor.access = access;
      visitor.terminal = effective;
    }
  }

  /**
   * @description Check a name before the door starts any lookup
   * @param {unknown} label - name sent by the phone.
   * @return {void}
   * @throws {RemoteValidationError} 400 when the name is invalid.
   * @method
   */
  validateRequestLabel(label: unknown): void {
    cleanLabel(label);
  }

  /**
   * @description Reserve one of the door's waiting places before any lookup starts
   * @summary The door has five places in all; a reservation is released by the caller.
   * @return {function(): void} call to release the place.
   * @throws {RemoteLimitError} 429 when the door is already full.
   * @method
   */
  reserveRequestSlot(): () => void {
    const now = Date.now();
    this.pruneRequests(now);
    if (this.waitingCount() + this.reserved >= MAX_WAITING_REQUESTS) {
      throw new RemoteLimitError(`At most ${MAX_WAITING_REQUESTS} requests may wait at once`);
    }
    this.reserved += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.reserved = Math.max(0, this.reserved - 1);
    };
  }

  /**
   * @description Ask to enter with a name
   * @summary Refused with 429 over 5 waiting requests or 2 for the address. When an address
   * is confirmed, requests from that address share the per-device place even without a cookie.
   * @param {unknown} label the name given by the phone.
   * @param {string} address the visitor address, as the open way labels it.
   * @param {object} [options] entrant cookie key, identity and whether a place was reserved.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<{ id: string }>} the id the phone polls.
   * @method
   */
  async createRequest(
    label: unknown,
    address: string | null,
    options: {
      deviceKey?: string;
      identity?: string | null;
      reservedSlot?: boolean;
      limitKey?: string | null;
      needsCode?: boolean;
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; code: string }> {
    const clean = cleanLabel(label);
    const now = Date.now();
    this.pruneRequests(now);
    const limitKey = options.limitKey?.trim();
    const addressKey = address?.trim();
    const deviceKey = limitKey
      ? addressGroup(limitKey)
      : addressKey
        ? addressGroup(addressKey)
        : options.deviceKey?.trim() || "door";
    const waiting = [...this.requests.values()]
      .filter((row) => row.state === "waiting")
      .sort((a, b) => a.createdAt - b.createdAt);
    if (waiting.filter((row) => row.deviceKey === deviceKey).length >= MAX_WAITING_PER_DEVICE) {
      throw new RemoteLimitError(`At most ${MAX_WAITING_PER_DEVICE} requests may wait from one device`);
    }
    const held = options.reservedSlot ? 1 : 0;
    if (waiting.length + this.reserved - held >= MAX_WAITING_REQUESTS) {
      throw new RemoteLimitError(`At most ${MAX_WAITING_REQUESTS} requests may wait at once`);
    }
    if (!this.takeRequestToken(now)) {
      throw new RemoteLimitError("Too many requests to enter are being added; try again shortly");
    }
    const id = randomBytes(16).toString("base64url");
    const code = requestCode();
    const record: EnterRecord = {
      id,
      label: clean,
      address,
      ...(options.identity ? { identity: options.identity } : {}),
      deviceKey,
      code,
      createdAt: now,
      expiresAt: now + REQUEST_TTL_MS,
      state: "waiting",
      needsCode: options.needsCode === true,
      wrongAdmitCodes: 0,
    };
    this.requests.set(id, record);
    const { log } = (await this.logCtx(args, "createRequest", true)).for(this.createRequest);
    log.info("A device asked to enter", { id });
    return { id, code };
  }

  /**
   * @description The state of one request to enter; gives the cookie once
   * @param {string} id the request id.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RequestAnswer | undefined>} the state, or undefined when unknown.
   * @method
   */
  async requestState(id: string, ...args: MaybeContextualArg<any>): Promise<RequestAnswer | undefined> {
    void args;
    const record = this.requests.get(id);
    if (!record) return undefined;
    this.expireRequests(Date.now());
    if (record.state === "admitted" && record.cookie !== undefined) {
      const cookie = record.cookie;
      record.cookie = undefined;
      return { state: "admitted", setCookie: deviceCookieHeader(cookie) };
    }
    return { state: record.state };
  }

  /**
   * @description Admit or deny a waiting request
   * @param {string} id the request id.
   * @param {boolean} admit true to admit, false to deny.
   * @param {{ way: RemoteWay; host: string; enteredBy?: string }} context where and by whom.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} false when the request is unknown or expired.
   * @method
   */
  async decide(
    id: string,
    admit: boolean,
    context: {
      way: RemoteWay;
      host: string;
      enteredBy?: string;
      requireCode?: boolean;
      code?: unknown;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const record = this.requests.get(id);
    if (!record) return false;
    this.expireRequests(Date.now());
    if (record.state === "expired") return false;
    if (record.state !== "waiting") return true;
    if (!admit) {
      record.state = "denied";
      return true;
    }
    let target = record;
    if (record.needsCode || context.requireCode) {
      const candidate = typeof context.code === "string" ? context.code.trim().toUpperCase() : "";
      const candidateBytes = Buffer.from(candidate, "utf8");
      let matched: EnterRecord | undefined;
      // Constant-time match against every waiting request; a match picks that request.
      for (const row of this.requests.values()) {
        if (row.state !== "waiting") continue;
        const expected = Buffer.from(row.code, "utf8");
        const same =
          candidate.length > 0 &&
          candidate.length === row.code.length &&
          candidateBytes.length === expected.length &&
          timingSafeEqual(candidateBytes, expected);
        if (same) matched = row;
      }
      if (!matched) {
        record.wrongAdmitCodes += 1;
        if (record.wrongAdmitCodes >= 5) {
          record.state = "denied";
          record.cookie = undefined;
        }
        throw new RemoteValidationError("The code shown on the phone is missing or wrong");
      }
      target = matched;
    }
    if (target.admitting) return target.admitting;
    const work = (async (): Promise<boolean> => {
      await this.ensureLoaded(...args);
      if (target.state !== "waiting") return true;
      let cookie: string;
      try {
        cookie = await this.createDevice(
          target.label,
          context.way,
          context.host,
          context.enteredBy ?? "owner",
          ...args
        );
      } catch (error: unknown) {
        if (target.state === "waiting") {
          target.state = "expired";
          target.cookie = undefined;
        }
        throw error;
      }
      if (target.state !== "waiting") {
        await this.leave(cookie, ...args).catch(() => undefined);
        return false;
      }
      target.state = "admitted";
      target.cookie = cookie;
      const { log } = (await this.logCtx(args, "decide", true)).for(this.decide);
      log.info("Admitted a device", { id: target.id });
      return true;
    })();
    target.admitting = work;
    try {
      return await work;
    } finally {
      if (target.admitting === work) target.admitting = undefined;
    }
  }

  /**
   * @description End every waiting request when its address closes
   * @return {number} how many requests were ended.
   * @method
   */
  endWaiting(): number {
    const now = Date.now();
    this.pruneRequests(now);
    let ended = 0;
    for (const record of this.requests.values()) {
      if (record.state !== "waiting") continue;
      record.state = "expired";
      record.cookie = undefined;
      ended += 1;
    }
    return ended;
  }

  /**
   * @description Put out every device that entered by one address
   * @summary Ends their open connections first, then deletes their rows.
   * @param {string} host - the address that ended.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string[]>} ids of the devices put out.
   * @method
   */
  async revokeByHost(host: string, ...args: MaybeContextualArg<any>): Promise<string[]> {
    await this.ensureLoaded(...args);
    const wanted = host.trim().toLowerCase();
    if (!wanted) return [];
    const ids = [...this.devices.values()]
      .filter((row) => String(row.host ?? "").trim().toLowerCase() === wanted)
      .map((row) => row.id);
    return this.removeDevices(ids, ...args);
  }

  /**
   * @description Put out every device of a temporary Cloudflare address
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string[]>} ids of the devices put out.
   * @method
   */
  async revokeTemporary(...args: MaybeContextualArg<any>): Promise<string[]> {
    await this.ensureLoaded(...args);
    const ids = [...this.devices.values()]
      .filter((row) => String(row.host ?? "").trim().toLowerCase().endsWith(".trycloudflare.com"))
      .map((row) => row.id);
    return this.removeDevices(ids, ...args);
  }

  private async removeDevices(ids: string[], ...args: MaybeContextualArg<any>): Promise<string[]> {
    for (const id of ids) {
      this.devices.delete(id);
      this.visitors.delete(id);
      this.clearTimer(id);
      this.disconnect?.(id);
    }
    for (const id of ids) {
      try {
        await this.repo().delete(id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
    return ids;
  }

  /** How many requests wait now. */
  waitingCount(): number {
    this.expireRequests(Date.now());
    return [...this.requests.values()].filter((row) => row.state === "waiting").length;
  }

  /** Whether the waiting list has no room for another request now. */
  waitingFull(): boolean {
    this.pruneRequests(Date.now());
    return this.waitingCount() + this.reserved >= MAX_WAITING_REQUESTS;
  }

  /** Waiting requests, each with the time it has left; a limit shortens the list for a screen. */
  waitingViews(includeCode = true, limit?: number): RemoteRequestView[] {
    const now = Date.now();
    this.expireRequests(now);
    const rows = [...this.requests.values()]
      .filter((row) => row.state === "waiting")
      .sort((a, b) => a.createdAt - b.createdAt);
    const shown = limit === undefined ? rows : rows.slice(0, Math.max(0, limit));
    return shown.map((row) => ({
        id: row.id,
        label: row.label,
        address: row.address,
        ...(row.identity ? { identity: row.identity } : {}),
        ...(includeCode ? { code: row.code } : {}),
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        timeLeftMs: Math.max(0, row.expiresAt - now),
      }));
  }

  /** Admitted devices still valid, newest first. */
  async views(...args: MaybeContextualArg<any>): Promise<RemoteDeviceView[]> {
    await this.ensureLoaded(...args);
    const now = Date.now();
    return [...this.devices.values()]
      .filter((row) => row.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        id: row.id,
        label: row.label,
        way: row.way,
        host: row.host,
        enteredBy: row.enteredBy,
        createdAt: row.createdAt,
        lastSeenAt: row.lastSeenAt,
        expiresAt: row.expiresAt,
      }));
  }

  /**
   * @description Put one device out
   * @param {string} id the device id.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} false when unknown.
   * @method
   */
  async revokeDevice(id: string, ...args: MaybeContextualArg<any>): Promise<boolean> {
    await this.ensureLoaded(...args);
    const device = this.devices.get(id);
    if (!device) return false;
    this.devices.delete(id);
    this.visitors.delete(id);
    this.clearTimer(id);
    // Cut the connections first: a failed delete must not leave them open.
    this.disconnect?.(id);
    try {
      await this.repo().delete(id, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
    return true;
  }

  /**
   * @description Put every device out
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string[]>} ids of the devices put out.
   * @method
   */
  async revokeAll(...args: MaybeContextualArg<any>): Promise<string[]> {
    await this.ensureLoaded(...args);
    return this.removeDevices([...this.devices.keys()], ...args);
  }

  /**
   * @description A device leaves: its own row ends
   * @param {string | undefined} cookie the device cookie value.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when a device was removed.
   * @method
   */
  async leave(cookie: string | undefined, ...args: MaybeContextualArg<any>): Promise<boolean> {
    if (!cookie) return false;
    await this.ensureLoaded(...args);
    const hash = hashDeviceToken(cookie);
    const device = [...this.devices.values()].find((row) => row.tokenHash === hash);
    if (!device) return false;
    this.devices.delete(device.id);
    this.visitors.delete(device.id);
    this.clearTimer(device.id);
    this.disconnect?.(device.id);
    try {
      await this.repo().delete(device.id, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
    return true;
  }

  /** Ends timers and forgets in-memory devices (tests and shutdown). */
  async dispose(): Promise<void> {
    for (const timer of this.expiryTimers.values()) clearTimeout(timer);
    this.expiryTimers.clear();
    this.requests.clear();
    this.devices.clear();
    this.visitors.clear();
    this.seenAt.clear();
    this.reserved = 0;
    this.requestBudget = REQUEST_ADD_BURST;
    this.requestBudgetAt = Date.now();
    this.loaded = false;
    this.loading = undefined;
  }

  private takeRequestToken(now: number): boolean {
    if (now < this.requestBudgetAt) this.requestBudgetAt = now;
    if (now > this.requestBudgetAt) {
      const refill = Math.floor((now - this.requestBudgetAt) / REQUEST_ADD_INTERVAL_MS);
      if (refill > 0) {
        this.requestBudget = Math.min(REQUEST_ADD_BURST, this.requestBudget + refill);
        this.requestBudgetAt += refill * REQUEST_ADD_INTERVAL_MS;
      }
    }
    if (this.requestBudget <= 0) return false;
    this.requestBudget -= 1;
    return true;
  }

  private expireRequests(now: number): void {
    for (const record of this.requests.values()) {
      if (record.state === "waiting" && record.expiresAt <= now) {
        record.state = "expired";
        record.cookie = undefined;
      }
    }
  }

  /** Expire old requests and keep the map bounded; finished records leave first. */
  private pruneRequests(now: number): void {
    this.expireRequests(now);
    for (const [id, record] of this.requests) {
      if (
        record.state !== "waiting" &&
        record.expiresAt + REQUEST_TTL_MS <= now
      ) {
        this.requests.delete(id);
      }
    }
    while (this.requests.size >= MAX_REQUESTS) {
      let oldest: EnterRecord | undefined;
      for (const record of this.requests.values()) {
        if (record.state === "waiting") continue;
        if (!oldest || record.createdAt < oldest.createdAt) oldest = record;
      }
      if (!oldest) break;
      this.requests.delete(oldest.id);
    }
  }

  private async ensureLoaded(...args: MaybeContextualArg<any>): Promise<void> {
    if (this.loaded) return;
    this.loading ??= (async () => {
      const rows = (await this.repo().select().execute(...args)) as RemoteDevice[];
      for (const row of rows) {
        const device = new RemoteDevice(row);
        this.devices.set(device.id, device);
        this.scheduleExpiry(device);
      }
      this.loaded = true;
    })();
    try {
      await this.loading;
    } catch (error: unknown) {
      this.loading = undefined;
      throw error;
    }
  }

  private async persistUpdate(device: RemoteDevice, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.repo().update(device, ...args);
  }

  private scheduleExpiry(device: RemoteDevice): void {
    this.clearTimer(device.id);
    const arm = (): void => {
      const remaining = device.expiresAt - Date.now();
      if (remaining <= 0) {
        this.expiryTimers.delete(device.id);
        if (this.devices.has(device.id)) this.disconnect?.(device.id);
        return;
      }
      const delay = Math.min(remaining, MAX_TIMEOUT_MS);
      const timer = setTimeout(() => {
        this.expiryTimers.delete(device.id);
        if (this.devices.has(device.id)) arm();
      }, delay);
      timer.unref?.();
      this.expiryTimers.set(device.id, timer);
    };
    arm();
  }

  private clearTimer(id: string): void {
    const timer = this.expiryTimers.get(id);
    if (timer) clearTimeout(timer);
    this.expiryTimers.delete(id);
  }

  private endDevice(id: string): void {
    this.visitors.delete(id);
    this.clearTimer(id);
    this.disconnect?.(id);
  }

  private repo(): ModelService<RemoteDevice> {
    this.persistence ??= ModelService.forModel<RemoteDevice, ModelService<RemoteDevice>>(RemoteDevice);
    return this.persistence;
  }
}
