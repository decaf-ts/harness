/**
 * @module harness-remote/backend/services/RemoteCodesService
 * @description The one owner of the entry code, the entry PIN and the wrong tries.
 */
import "reflect-metadata";
import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { RemoteWay } from "../../shared/models/RemoteSettings.js";
import {
  RemoteError,
  RemoteLimitError,
  RemoteUnauthorizedError,
  RemoteValidationError,
} from "../../shared/errors.js";
import type { RemoteDevicesService } from "./RemoteDevicesService.js";
import { addressGroup } from "../ways/way.js";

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

/** Digits a chosen entry PIN must have: at least 4, at most 12. */
export const PIN_MIN_DIGITS = 4;
export const PIN_MAX_DIGITS = 12;
/** One entry PIN the person chooses: 4 to 12 digits. */
export const PIN_PATTERN = /^\d{4,12}$/;
/** Wrong tries in a row from everybody together that turn the entry PIN off. */
export const PIN_MAX_WRONGS = 10;
/**
 * The smallest PIN space (4 digits). Ten wrong tries guess it with odds of at
 * most 10 in 10,000 (0.1%); after the tenth the PIN turns itself off.
 */
export const PIN_SPACE = 10_000;
/** Prefix of the stored PIN hash format of a chosen PIN. */
export const PIN_HASH_PREFIX = "v2:";
/** Prefix of the earlier 10-digit PIN hash; it stays valid until the PIN is changed. */
export const LEGACY_PIN_HASH_PREFIX = "10:";
/**
 * Wrong PINs in one window that slow every PIN. The slow bound stays together
 * with the per-address limits; no more than 10 tries in a row reach the PIN
 * before it turns itself off.
 */
export const PIN_RATE_LIMIT = 191;

/** Most sign-in tries that may wait for one address lookup at once. */
export const MAX_PENDING_LOOKUPS = 5;

/** Most address records kept in memory; the oldest leave first. */
export const MAX_ADDRESS_RECORDS = 1_000;

/** Vault value written when a hash could not be deleted: it never parses as a PIN. */
export const PIN_DISABLED = "!";

const SCRYPT_KEY_BYTES = 32;
const SCRYPT_SALT_BYTES = 16;

/** Durable off marker and wrong-try count of the entry PIN, stored with the settings row. */
export interface RemotePinStateStore {
  pinIsOff(...args: MaybeContextualArg<any>[]): Promise<boolean>;
  setPinOff(off: boolean, ...args: MaybeContextualArg<any>[]): Promise<void>;
  /** Wrong tries in a row stored so far. */
  pinWrongCount(...args: MaybeContextualArg<any>[]): Promise<number>;
  /** Counts one wrong try and answers the new count; serialized. */
  addPinWrong(...args: MaybeContextualArg<any>[]): Promise<number>;
  /** Sets the wrong-try count back to 0. */
  resetPinWrongs(...args: MaybeContextualArg<any>[]): Promise<void>;
}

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

/** Reads a stored hash of the current format or of the earlier 10-digit one; an older 8-digit hash has no prefix and is undefined. */
function parseStoredPin(value: string): { salt: Buffer; expected: Buffer } | undefined {
  const prefix = value.startsWith(PIN_HASH_PREFIX)
    ? PIN_HASH_PREFIX
    : value.startsWith(LEGACY_PIN_HASH_PREFIX)
      ? LEGACY_PIN_HASH_PREFIX
      : undefined;
  if (!prefix) return undefined;
  const [saltText, hashText] = value.slice(prefix.length).split(":");
  if (!saltText || !hashText) return undefined;
  try {
    const salt = Buffer.from(saltText, "base64url");
    const expected = Buffer.from(hashText, "base64url");
    if (!salt.length || expected.length !== SCRYPT_KEY_BYTES) return undefined;
    return { salt, expected };
  } catch {
    return undefined;
  }
}

/**
 * @description Creates the entry code and the entry PIN, and owns their tries
 * @summary One code lasts 120 s and is kept only as a SHA-256 hash. The entry
 * PIN is 4 to 12 digits the person chooses, kept in the vault as a scrypt hash
 * with its own salt; the vault secret's presence means on. Ten wrong tries in a
 * row from everybody together turn it off, and that count is stored with the
 * settings row; a try is counted and stored before the PIN is compared, one at
 * a time, and a write the store refuses refuses the try without comparing. A
 * right PIN sets the count back to 0. Limits are checked before the code or PIN
 * is looked at, and memory stays bounded without a timer for each address. A
 * code is taken out of memory in the turn it is found right, before any await,
 * so two phones make one device.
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
  private pinState?: RemotePinStateStore;
  private pinDisabled = false;
  private pinGeneration = 0;
  private pinWrongs: number[] = [];
  private pinPausedUntil = 0;
  private pinPauseMs = PIN_PAUSE_BASE_MS;
  private pinWrongsFallback = 0;
  /** One PIN try at a time: counted and stored before comparing. */
  private pinQueue: Promise<void> = Promise.resolve();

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

  /**
   * @description Bind the durable marker that keeps the entry PIN off across a restart
   * @param {RemotePinStateStore | undefined} pinState - the settings-backed marker, when wired.
   * @return {void}
   * @method
   */
  attachPinState(pinState: RemotePinStateStore | undefined): void {
    this.pinState = pinState;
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
    if (this.pinDisabled) return false;
    if (await this.pinStateOff(...args)) return false;
    const value = await this.readVaultPinValue();
    return value !== undefined && value !== PIN_DISABLED && parseStoredPin(value) !== undefined;
  }

  /**
   * @description Keep the chosen entry PIN as its scrypt hash with its own salt
   * @summary The previous PIN stops working; devices already in stay. The plain
   * PIN is never returned, stored in clear or logged. A text outside 4 to 12
   * digits is refused with 400.
   * @param {unknown} pin - the entry PIN the person chose.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the hash is stored and the PIN is on.
   * @throws {RemoteValidationError} 400 when the PIN is not 4 to 12 digits.
   * @method
   */
  async setPin(pin: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    if (typeof pin !== "string" || !PIN_PATTERN.test(pin)) {
      throw new RemoteValidationError("The entry PIN needs 4 to 12 digits");
    }
    this.pinGeneration += 1;
    const { log } = (await this.logCtx(args, "setPin", true)).for(this.setPin);
    const secrets = this.secrets;
    if (!secrets) {
      throw new RemoteError("The secret vault is not available", "RemoteVaultError", 503);
    }
    const salt = randomBytes(SCRYPT_SALT_BYTES);
    const hash = await scryptAsync(pin, salt, SCRYPT_KEY_BYTES);
    const value = `${PIN_HASH_PREFIX}${salt.toString("base64url")}:${hash.toString("base64url")}`;
    let storedName: string;
    try {
      await secrets.store(ENTRY_PIN_SECRET, value);
      storedName = ENTRY_PIN_SECRET;
    } catch (error: unknown) {
      if (!invalidSecretName(error)) throw error;
      await secrets.store(ENTRY_PIN_VAULT_FALLBACK, value);
      storedName = ENTRY_PIN_VAULT_FALLBACK;
    }
    this.pinSecret = storedName;
    try {
      await this.pinState?.setPinOff(false, ...args);
      await this.resetPinWrongCount(...args);
    } catch (error: unknown) {
      this.pinDisabled = true;
      this.pinSecret = undefined;
      throw error;
    }
    this.pinDisabled = false;
    this.resetPinPause();
    log.info("Enabled the entry PIN");
  }

  /**
   * @description Turn the entry PIN off
   * @summary The PIN stops entering in the same turn, before the vault is asked to
   * delete its hash. A durable off marker keeps it dead after a restart when the
   * vault refuses the delete; that failure still reaches the owner.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the hash is gone and the off marker saved.
   * @throws {RemoteError} 500 when the vault or the durable marker could not be written.
   * @method
   */
  async clearPin(...args: MaybeContextualArg<any>): Promise<void> {
    this.pinGeneration += 1;
    this.pinDisabled = true;
    this.pinSecret = undefined;
    this.resetPinPause();
    const { log } = (await this.logCtx(args, "clearPin", true)).for(this.clearPin);
    let failure: unknown;
    try {
      await this.pinState?.setPinOff(true, ...args);
    } catch (error: unknown) {
      failure ??= error;
    }
    const secrets = this.secrets;
    if (secrets) {
      for (const name of [ENTRY_PIN_SECRET, ENTRY_PIN_VAULT_FALLBACK]) {
        let exists = false;
        try {
          exists = await secrets.exists(name);
        } catch (error: unknown) {
          if (invalidSecretName(error)) continue;
          failure ??= error;
        }
        if (!exists) continue;
        try {
          await secrets.delete(name);
        } catch (error: unknown) {
          failure ??= error;
          try {
            await secrets.store(name, PIN_DISABLED);
          } catch (storeError: unknown) {
            failure ??= storeError;
          }
        }
      }
    }
    if (failure) {
      log.warn("The entry PIN is off, but the vault did not delete its hash");
      throw new RemoteError("The entry PIN could not be turned off completely", "RemotePinOffError", 500);
    }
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
    const now = Date.now();
    const current = this.currentCode(now);
    if (current !== undefined && matchesHash(code, current.hash)) {
      // A right code is taken in this same turn, before any await and before
      // any address lookup: wrong tries never hold the owner's right code out.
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
    // Only a wrong code looks for the address, to key its limits.
    const address = await this.lookup(lookup);
    if (address) {
      const key = this.addressKey(address);
      const stamp = this.beginAddressTry(key, Date.now());
      this.finishAddressWrong(key, stamp, Date.now());
    }
    throw new RemoteUnauthorizedError("The entry code is not valid");
  }

  /**
   * @description Check the entry PIN of the owner routes before a code of entry is made
   * @summary Uses the wrong-try count and the turn-off rule of the entry PIN: a try is
   * counted and stored before the PIN is compared, one try at a time, and a store that
   * refuses the write refuses the try without comparing. Ten wrong tries in a row from
   * everybody turn the PIN off; a right PIN sets the count back to 0. The plain PIN is
   * never logged or returned.
   * @param {unknown} pin - the entry PIN the person typed.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the PIN is right.
   * @throws {RemoteUnauthorizedError} 401 when the PIN is not valid.
   * @method
   */
  async verifyEntryPin(pin: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    const generation = this.pinGeneration;
    return this.serializedPinTry(async () => {
      const right = await this.verifyPinTry(pin, generation, args, {
        wrong: () => undefined,
        abort: () => undefined,
      });
      if (!right) throw new RemoteUnauthorizedError("The entry PIN is not valid");
      await this.resetPinWrongCount(...args).catch(() => undefined);
    });
  }

  /**
   * @description Enter by the chosen entry PIN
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
    const generation = this.pinGeneration;
    const { log } = (await this.logCtx(args, "enterByPin", true)).for(this.enterByPin);
    this.assertPinRate(Date.now());
    const address = await this.lookup(lookup);
    const now = Date.now();
    this.assertPinRate(now);
    const key = address ? this.addressKey(address) : "pin:shared";
    const clean = this.addressClean(key, now);
    if (this.pinPausedUntil > now && !clean) {
      throw new RemoteLimitError("Too many wrong entry PINs; try again later");
    }
    const stamp = this.beginAddressTry(key, now);
    const pinStamp = this.beginPinTry(now);
    return this.serializedPinTry(async () => {
      const right = await this.verifyPinTry(pin, generation, args, {
        wrong: () => {
          const end = Date.now();
          this.finishAddressWrong(key, stamp, end);
          this.finishPinWrong(pinStamp, end);
        },
        abort: () => {
          this.removeAddressTry(key, stamp);
          this.removePinTry(pinStamp);
        },
      });
      if (!right) throw new RemoteUnauthorizedError("The entry PIN is not valid");
      this.removeAddressTry(key, stamp);
      this.removePinTry(pinStamp);
      this.resetPinPause();
      await this.resetPinWrongCount(...args).catch(() => undefined);
      const cookie = await this.devicesService().createDevice(
        context.label,
        context.way,
        context.host,
        context.enteredBy,
        ...args
      );
      if (generation !== this.pinGeneration || this.pinDisabled) {
        await this.devicesService().leave(cookie, ...args).catch(() => undefined);
        throw new RemoteUnauthorizedError("The entry PIN is not valid");
      }
      log.info("A device entered by the entry PIN");
      return cookie;
    });
  }

  /**
   * Counts one entry PIN try, compares the PIN with the stored one and sets the count
   * back to 0 on a right PIN; wrong tries up to the limit turn the PIN off.
   * @param {unknown} pin - the typed PIN.
   * @param {number} generation - the PIN generation the try belongs to.
   * @param {MaybeContextualArg<any>[]} args - trailing decaf contextual arguments.
   * @param {{ wrong: () => void; abort: () => void }} hooks - undo the caller's own try
   * marks: `wrong` for a counted wrong try, `abort` when the stored PIN was gone or changed.
   * @return {Promise<boolean>} true when the PIN is right and still the same generation.
   * @method
   */
  private async verifyPinTry(
    pin: unknown,
    generation: number,
    args: MaybeContextualArg<any>[],
    hooks: { readonly wrong: () => void; readonly abort: () => void }
  ): Promise<boolean> {
    const stored = await this.readPin(...args);
    if (!stored) {
      hooks.abort();
      return false;
    }
    const counted = await this.countPinTry(...args);
    if (!counted.ok) {
      hooks.wrong();
      return false;
    }
    if (counted.count > PIN_MAX_WRONGS) {
      await this.turnOffPin(generation, args);
      hooks.wrong();
      return false;
    }
    const valid = await this.verifyPin(pin, stored);
    if (!valid) {
      if (counted.count >= PIN_MAX_WRONGS) await this.turnOffPin(generation, args);
      hooks.wrong();
      return false;
    }
    if (generation !== this.pinGeneration || this.pinDisabled) {
      hooks.abort();
      return false;
    }
    return true;
  }

  /** Runs one PIN try after the one before it ended. */
  private serializedPinTry<T>(step: () => Promise<T>): Promise<T> {
    const run = this.pinQueue.then(step, step);
    this.pinQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /** Counts and stores the try before the PIN is compared; refuses when the store does not take it. */
  private async countPinTry(
    ...args: MaybeContextualArg<any>[]
  ): Promise<{ ok: true; count: number } | { ok: false }> {
    if (!this.pinState) return { ok: true, count: ++this.pinWrongsFallback };
    try {
      const count = Number(await this.pinState.addPinWrong(...args));
      return Number.isFinite(count) ? { ok: true, count } : { ok: false };
    } catch {
      return { ok: false };
    }
  }

  /** Turns the PIN off when its stored count reached the limit, for this generation only. */
  private async turnOffPin(generation: number, args: MaybeContextualArg<any>[]): Promise<void> {
    if (generation !== this.pinGeneration) return;
    try {
      await this.clearPin(...args);
    } catch {
      // the PIN is already dead in memory; the durable marker is still written by clearPin
    }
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
    return `addr:${addressGroup(address)}`;
  }

  private addressClean(key: string, now: number): boolean {
    const record = this.addresses.get(key);
    if (!record) return true;
    return record.blockedUntil <= now && this.recent(record.tries, now).length === 0;
  }

  private assertPinRate(now: number): void {
    this.pinWrongs = this.recent(this.pinWrongs, now);
    if (this.pinWrongs.length >= PIN_RATE_LIMIT) {
      throw new RemoteLimitError("Too many wrong entry PINs; try again later");
    }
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

  private beginPinTry(now: number): number {
    this.pinWrongs = this.recent(this.pinWrongs, now);
    if (this.pinPausedUntil <= now && this.pinWrongs.length >= PIN_WRONG_LIMIT) {
      this.pausePin(now);
    }
    this.pinWrongs.push(now);
    return now;
  }

  private finishPinWrong(stamp: number, now: number): void {
    this.pinWrongs = this.recent(this.pinWrongs, now);
    if (!this.pinWrongs.includes(stamp)) this.pinWrongs.push(stamp);
    if (this.pinPausedUntil <= now && this.pinWrongs.length >= PIN_WRONG_LIMIT) {
      this.pausePin(now);
    }
  }

  private removePinTry(stamp: number): void {
    const index = this.pinWrongs.lastIndexOf(stamp);
    if (index >= 0) this.pinWrongs.splice(index, 1);
  }

  private pausePin(now: number): void {
    this.pinPausedUntil = now + this.pinPauseMs;
    this.pinPauseMs = Math.min(this.pinPauseMs * 2, PIN_PAUSE_MAX_MS);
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

  private async readPin(...args: MaybeContextualArg<any>[]): Promise<string | undefined> {
    if (await this.pinStateOff(...args)) return undefined;
    const value = await this.readVaultPinValue();
    if (!value || value === PIN_DISABLED) return undefined;
    return parseStoredPin(value) ? value : undefined;
  }

  private async pinStateOff(...args: MaybeContextualArg<any>[]): Promise<boolean> {
    if (this.pinDisabled) return true;
    if (!this.pinState) return false;
    try {
      return await this.pinState.pinIsOff(...args);
    } catch {
      return true;
    }
  }

  private async readVaultPinValue(): Promise<string | undefined> {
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

  /**
   * @description Whether the entry PIN turned itself off after too many wrong tries
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<boolean>} true when the PIN is off and the stored wrong-try count reached the limit.
   * @method
   */
  async pinTurnedOff(...args: MaybeContextualArg<any>[]): Promise<boolean> {
    if (await this.pinEnabled(...args)) return false;
    try {
      return (await this.pinWrongCount(...args)) >= PIN_MAX_WRONGS;
    } catch {
      return false;
    }
  }

  private async pinWrongCount(...args: MaybeContextualArg<any>[]): Promise<number> {
    if (!this.pinState) return this.pinWrongsFallback;
    return Number(await this.pinState.pinWrongCount(...args));
  }

  private async resetPinWrongCount(...args: MaybeContextualArg<any>[]): Promise<void> {
    this.pinWrongsFallback = 0;
    await this.pinState?.resetPinWrongs(...args);
  }

  private async verifyPin(pin: unknown, stored: string): Promise<boolean> {
    if (typeof pin !== "string" || !PIN_PATTERN.test(pin)) return false;
    const parsed = parseStoredPin(stored);
    if (!parsed) return false;
    try {
      const actual = await scryptAsync(pin, parsed.salt, SCRYPT_KEY_BYTES);
      return actual.length === parsed.expected.length && timingSafeEqual(actual, parsed.expected);
    } catch {
      return false;
    }
  }
}
