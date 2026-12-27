/**
 * @module harness-remote/backend/services/RemoteCodesService
 * @description The one owner of the entry code, the entry PIN and the wrong tries.
 */
import "reflect-metadata";
import {
  createHash,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { RemoteWay } from "../../shared/models/RemoteSettings.js";
import {
  RemoteError,
  RemoteLimitError,
  RemoteUnauthorizedError,
} from "../../shared/errors.js";
import type { RemoteDevicesService } from "./RemoteDevicesService.js";

/** Name of the vault secret that holds the entry PIN; its presence means on. */
export const ENTRY_PIN_SECRET = "remote.entry-pin";

/** Vault-safe fallback for stores whose secret-name rule refuses a dot. */
export const ENTRY_PIN_VAULT_FALLBACK = "remote-entry-pin";

function invalidSecretName(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "");
  const message = String((error as { message?: unknown })?.message ?? "");
  return code === "SECRET_INVALID_NAME" || /invalid secret name/i.test(message);
}

/** Lifetime of one entry code in milliseconds. */
export const CODE_TTL_MS = 120_000;

/** Wrong tries of one confirmed address allowed in the window. */
export const ADDRESS_WRONG_LIMIT = 5;

/** Window and pause of the per-address limit in milliseconds. */
export const WRONG_WINDOW_MS = 60_000;

/** Wrong PINs from everybody that pause the entry PIN, and the pause bounds. */
export const PIN_WRONG_LIMIT = 50;
export const PIN_PAUSE_BASE_MS = 60_000;
export const PIN_PAUSE_MAX_MS = 3_600_000;

/** Most sign-in tries that may wait for one address lookup at once. */
export const MAX_PENDING_LOOKUPS = 5;

/** Most address records kept in memory; the oldest leave first. */
export const MAX_ADDRESS_RECORDS = 1_000;

const SCRYPT_KEY_BYTES = 32;
const SCRYPT_SALT_BYTES = 16;

/** Structural vault surface the plugin uses for the entry PIN hash. */
export interface RemoteSecretStoreLike {
  store(name: string, value: string): Promise<void>;
  retrieve(name: string): Promise<string>;
  exists(name: string): Promise<boolean>;
  delete(name: string): Promise<void>;
}

/** Where a phone enters from, for the device row the entry creates. */
export interface RemoteEntryContext {
  readonly label: string;
  readonly way: RemoteWay;
  readonly host: string;
  readonly enteredBy: string;
}

interface EntryCode {
  readonly hash: Buffer;
  readonly expiresAt: number;
}

interface AddressRecord {
  tries: number[];
  blockedUntil: number;
}

function hashOf(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function matchesHash(value: unknown, expected: Buffer): boolean {
  if (typeof value !== "string") return false;
  const actual = hashOf(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function scryptAsync(password: string, salt: Buffer, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

/**
 * @description Creates the entry code and the entry PIN, and owns their tries
 * @summary One code lasts 120 s and is kept only as a SHA-256 hash. The entry
 * PIN is 8 random digits kept in the vault as a scrypt hash with its own salt;
 * the vault secret's presence means on. Limits are checked before the code or
 * PIN is looked at, a try is counted when it arrives and given back when right,
 * and memory stays bounded without a timer for each address. A code is taken
 * out of memory in the turn it is found right, before any await, so two phones
 * make one device.
 * @class RemoteCodesService
 * @extends Service
 * @category Plugins
 */
@service("harness-remote-codes")
export class RemoteCodesService extends Service {
  private code?: EntryCode;
  private secrets?: RemoteSecretStoreLike;
  private devices?: RemoteDevicesService;
  private pendingLookups = 0;
  private readonly addresses = new Map<string, AddressRecord>();
  private pinSecret?: string;
  private pinWrongs: number[] = [];
  private pinPausedUntil = 0;
  private pinPauseMs = PIN_PAUSE_BASE_MS;

  constructor() {
    super();
  }

  /**
   * @description Bind the secret vault that holds the entry PIN hash
   * @param {RemoteSecretStoreLike | undefined} secrets - the vault, when wired.
   * @return {void}
   * @method
   */
  attachSecrets(secrets: RemoteSecretStoreLike | undefined): void {
    this.secrets = secrets;
  }

  /**
   * @description Bind the service that creates the device row
   * @param {RemoteDevicesService} devices - the remote devices service.
   * @return {void}
   * @method
   */
  attachDevices(devices: RemoteDevicesService): void {
    this.devices = devices;
  }

  private devicesService(): RemoteDevicesService {
    return this.devices ?? Service.get<RemoteDevicesService>("harness-remote-devices");
  }

  /**
   * @description Make the one current code of entry
   * @summary A new code ends the one before and is returned plain once; only
   * its SHA-256 hash stays in memory.
   * @return {{ code: string; expiresAt: number }} the code for the link and its end.
   * @method
   */
  createCode(): { code: string; expiresAt: number } {
    const code = randomBytes(32).toString("base64url");
    const expiresAt = Date.now() + CODE_TTL_MS;
    this.code = { hash: hashOf(code), expiresAt };
    return { code, expiresAt };
  }

  /** Ends the current code; Cancel and the end of remote control call it. */
  clearCode(): void {
    this.code = undefined;
  }

  /**
   * @description When the current code ends, or null when none is current
   * @param {number} [now] - the instant to compare with; tests use it.
   * @return {number | null} the end of the current code.
   * @method
   */
  qrExpiresAt(now: number = Date.now()): number | null {
    if (this.code && this.code.expiresAt <= now) this.code = undefined;
    return this.code ? this.code.expiresAt : null;
  }

  /**
   * @description Check whether the entry PIN is on
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when a PIN exists in the vault.
   * @method
   */
  async pinEnabled(...args: MaybeContextualArg<any>): Promise<boolean> {
    void args;
    const secrets = this.secrets;
    if (!secrets) return false;
    return !!(await this.pinVaultName(secrets));
  }

  /**
   * @description Make a new 8-digit entry PIN and keep only its scrypt hash
   * @summary The previous PIN stops working; devices already in stay. The plain
   * PIN is returned once and never stored or logged.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string>} the new entry PIN.
   * @method
   */
  async createPin(...args: MaybeContextualArg<any>): Promise<string> {
    const { log } = (await this.logCtx(args, "createPin", true)).for(this.createPin);
    const secrets = this.secrets;
    if (!secrets) {
      throw new RemoteError("The secret vault is not available", "RemoteVaultError", 503);
    }
    const pin = String(randomInt(0, 100_000_000)).padStart(8, "0");
    const salt = randomBytes(SCRYPT_SALT_BYTES);
    const hash = await scryptAsync(pin, salt, SCRYPT_KEY_BYTES);
    const value = `${salt.toString("base64url")}:${hash.toString("base64url")}`;
    try {
      await secrets.store(ENTRY_PIN_SECRET, value);
      this.pinSecret = ENTRY_PIN_SECRET;
    } catch (error: unknown) {
      if (!invalidSecretName(error)) throw error;
      await secrets.store(ENTRY_PIN_VAULT_FALLBACK, value);
      this.pinSecret = ENTRY_PIN_VAULT_FALLBACK;
    }
    this.resetPinPause();
    log.info("Enabled the entry PIN");
    return pin;
  }

  /**
   * @description Turn the entry PIN off
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the secret is gone or absent.
   * @method
   */
  async clearPin(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "clearPin", true)).for(this.clearPin);
    this.resetPinPause();
    const secrets = this.secrets;
    const name = secrets ? await this.pinVaultName(secrets) : undefined;
    if (secrets && name) {
      await secrets.delete(name).catch(() => undefined);
    }
    this.pinSecret = undefined;
    log.info("Turned the entry PIN off");
  }

  /**
   * @description Enter by the one code of entry
   * @param {unknown} code - the code the phone sent.
   * @param {RemoteEntryContext} context - label, way, host and how it entered.
   * @param {function(): Promise<string | null>} [lookup] - confirms the address for this request.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string>} the device cookie value.
   * @method
   */
  async enterByCode(
    code: unknown,
    context: RemoteEntryContext,
    lookup?: () => Promise<string | null>,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const { log } = (await this.logCtx(args, "enterByCode", true)).for(this.enterByCode);
    const address = await this.lookup(lookup);
    const now = Date.now();
    const key = address ? this.addressKey(address) : undefined;
    const stamp = key ? this.beginAddressTry(key, now) : undefined;
    const current = this.currentCode(now);
    const valid = current !== undefined && matchesHash(code, current.hash);
    if (!valid) {
      if (key && stamp !== undefined) this.finishAddressWrong(key, stamp, Date.now());
      throw new RemoteUnauthorizedError("The entry code is not valid");
    }
    if (key && stamp !== undefined) this.removeAddressTry(key, stamp);
    // Take the code out in this same turn, before any await: two phones make one device.
    this.code = undefined;
    const cookie = await this.devicesService().createDevice(
      context.label,
      context.way,
      context.host,
      context.enteredBy,
      ...args
    );
    log.info("A device entered by QR code");
    return cookie;
  }

  /**
   * @description Enter by the 8-digit entry PIN
   * @param {unknown} pin - the PIN the phone sent.
   * @param {RemoteEntryContext} context - label, way, host and how it entered.
   * @param {function(): Promise<string | null>} [lookup] - confirms the address for this request.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<string>} the device cookie value.
   * @method
   */
  async enterByPin(
    pin: unknown,
    context: RemoteEntryContext,
    lookup?: () => Promise<string | null>,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const { log } = (await this.logCtx(args, "enterByPin", true)).for(this.enterByPin);
    this.assertPinNotPaused(Date.now());
    const address = await this.lookup(lookup);
    const now = Date.now();
    this.assertPinNotPaused(now);
    const key = address ? this.addressKey(address) : "pin:shared";
    const stamp = this.beginAddressTry(key, now);
    const pinStamp = this.beginPinTry(now);
    const stored = await this.readPin();
    if (!stored) {
      this.removeAddressTry(key, stamp);
      this.removePinTry(pinStamp);
      throw new RemoteUnauthorizedError("The entry PIN is not valid");
    }
    const valid = await this.verifyPin(pin, stored);
    if (!valid) {
      const end = Date.now();
      this.finishAddressWrong(key, stamp, end);
      this.finishPinWrong(pinStamp, end);
      throw new RemoteUnauthorizedError("The entry PIN is not valid");
    }
    this.removeAddressTry(key, stamp);
    this.removePinTry(pinStamp);
    this.resetPinPause();
    const cookie = await this.devicesService().createDevice(
      context.label,
      context.way,
      context.host,
      context.enteredBy,
      ...args
    );
    log.info("A device entered by the entry PIN");
    return cookie;
  }

  private lookup(lookup?: () => Promise<string | null>): Promise<string | null> {
    if (!lookup) return Promise.resolve(null);
    if (this.pendingLookups >= MAX_PENDING_LOOKUPS) {
      return Promise.reject(
        new RemoteLimitError("Too many sign-in checks are waiting for an address lookup")
      );
    }
    this.pendingLookups += 1;
    return Promise.resolve()
      .then(() => lookup())
      .catch(() => null)
      .finally(() => {
        this.pendingLookups = Math.max(0, this.pendingLookups - 1);
      });
  }

  private currentCode(now: number): EntryCode | undefined {
    if (this.code && this.code.expiresAt <= now) this.code = undefined;
    return this.code;
  }

  private addressKey(address: string): string {
    return `addr:${address}`;
  }

  private recent(tries: number[], now: number): number[] {
    return tries.filter((stamp) => now - stamp < WRONG_WINDOW_MS);
  }

  private addressRecord(key: string, now: number): AddressRecord {
    let record = this.addresses.get(key);
    if (!record) {
      while (this.addresses.size >= MAX_ADDRESS_RECORDS) {
        const oldest = this.addresses.keys().next().value;
        if (oldest === undefined) break;
        this.addresses.delete(oldest);
      }
      record = { tries: [], blockedUntil: 0 };
      this.addresses.set(key, record);
    }
    record.tries = this.recent(record.tries, now);
    if (record.blockedUntil <= now) record.blockedUntil = 0;
    return record;
  }

  private beginAddressTry(key: string, now: number): number {
    const record = this.addressRecord(key, now);
    if (record.blockedUntil > now) {
      throw new RemoteLimitError("Too many wrong entry attempts from this address; try again later");
    }
    if (record.tries.length >= ADDRESS_WRONG_LIMIT) {
      record.blockedUntil = now + WRONG_WINDOW_MS;
      record.tries = [];
      throw new RemoteLimitError("Too many wrong entry attempts from this address; try again later");
    }
    record.tries.push(now);
    return now;
  }

  private finishAddressWrong(key: string, stamp: number, now: number): void {
    const record = this.addressRecord(key, now);
    if (!record.tries.includes(stamp)) record.tries.push(stamp);
    if (record.tries.length >= ADDRESS_WRONG_LIMIT) {
      record.blockedUntil = now + WRONG_WINDOW_MS;
      record.tries = [];
    }
  }

  private removeAddressTry(key: string, stamp: number): void {
    const record = this.addresses.get(key);
    if (!record) return;
    const index = record.tries.lastIndexOf(stamp);
    if (index >= 0) record.tries.splice(index, 1);
    if (!record.tries.length && record.blockedUntil <= Date.now()) {
      this.addresses.delete(key);
    }
  }

  private assertPinNotPaused(now: number): void {
    if (this.pinPausedUntil > now) {
      throw new RemoteLimitError("Too many wrong entry PINs; try again later");
    }
  }

  private beginPinTry(now: number): number {
    this.pinWrongs = this.recent(this.pinWrongs, now);
    if (this.pinWrongs.length >= PIN_WRONG_LIMIT) {
      this.pausePin(now);
      throw new RemoteLimitError("Too many wrong entry PINs; try again later");
    }
    this.pinWrongs.push(now);
    return now;
  }

  private finishPinWrong(stamp: number, now: number): void {
    this.pinWrongs = this.recent(this.pinWrongs, now);
    if (!this.pinWrongs.includes(stamp)) this.pinWrongs.push(stamp);
    if (this.pinWrongs.length >= PIN_WRONG_LIMIT) this.pausePin(now);
  }

  private removePinTry(stamp: number): void {
    const index = this.pinWrongs.lastIndexOf(stamp);
    if (index >= 0) this.pinWrongs.splice(index, 1);
  }

  private pausePin(now: number): void {
    this.pinPausedUntil = now + this.pinPauseMs;
    this.pinPauseMs = Math.min(this.pinPauseMs * 2, PIN_PAUSE_MAX_MS);
    this.pinWrongs = [];
  }

  private resetPinPause(): void {
    this.pinPausedUntil = 0;
    this.pinPauseMs = PIN_PAUSE_BASE_MS;
    this.pinWrongs = [];
  }

  private async pinVaultName(secrets: RemoteSecretStoreLike): Promise<string | undefined> {
    if (this.pinSecret) return this.pinSecret;
    for (const name of [ENTRY_PIN_SECRET, ENTRY_PIN_VAULT_FALLBACK]) {
      try {
        if (await secrets.exists(name)) {
          this.pinSecret = name;
          return name;
        }
      } catch (error: unknown) {
        if (!invalidSecretName(error)) return undefined;
      }
    }
    return undefined;
  }

  private async readPin(): Promise<string | undefined> {
    const secrets = this.secrets;
    if (!secrets) return undefined;
    const name = await this.pinVaultName(secrets);
    if (!name) return undefined;
    try {
      return await secrets.retrieve(name);
    } catch {
      return undefined;
    }
  }

  private async verifyPin(pin: unknown, stored: string): Promise<boolean> {
    if (typeof pin !== "string") return false;
    const [saltText, hashText] = stored.split(":");
    if (!saltText || !hashText) return false;
    try {
      const salt = Buffer.from(saltText, "base64url");
      const expected = Buffer.from(hashText, "base64url");
      if (!salt.length || expected.length !== SCRYPT_KEY_BYTES) return false;
      const actual = await scryptAsync(pin, salt, SCRYPT_KEY_BYTES);
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }
}
