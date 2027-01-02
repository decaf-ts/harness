import "reflect-metadata";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  Adapter,
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import { env } from "../config";
import { asFsStore } from "../persistence/fsStore";
import { AccountAttemptLimitError, AccountReadError } from "./errors";
import {
  ACCOUNT_ID,
  ACCOUNT_SESSION_TABLE,
  ACCOUNT_TABLE,
  Account,
  AccountSession,
} from "./models";
import { hashPassword, newSalt, verifyPassword } from "./password";

/** Decaf service key of the account owner. */
export const ACCOUNT_SERVICE_KEY = "harness-account";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Cap of the browser cookie; the cookie is sent again at most once a day. */
const BROWSER_CAP_MS = 400 * DAY_MS;
/** Time between the cookie being sent again and the session row being written. */
const RENEW_MS = DAY_MS;
/** A session unused for this long is dropped at the next login. */
const IDLE_MS = 400 * DAY_MS;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const ADDRESS_LIMIT = 5;
const SHARED_LIMIT = 50;
const MAX_SESSIONS = 50;
/** Requests read the cached account record; it is reread at most once a second. */
const STATE_TTL_MS = 1000;
const MAX_SESSION_DAYS = 3650;
const MIN_USERNAME = 1;
const MAX_USERNAME = 64;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

const LOOPBACK = /^(localhost|::1|\[::1\]|(::ffff:)?127(\.\d{1,3}){3})$/i;

/**
 * @description Result of reading the account record
 * @summary `none` while no account exists, `account` for the readable row and
 * `error` when a record exists but cannot be read (fail closed).
 * @typedef AccountState
 * @category Account
 */
export type AccountState =
  | { readonly kind: "none" }
  | { readonly kind: "account"; readonly account: Account }
  | { readonly kind: "error"; readonly error: string };

/**
 * @description What a session check found
 * @interface SessionCheck
 * @category Account
 */
export interface SessionCheck {
  readonly valid: boolean;
  /** Primary key of the session row (`sha256(token)`). */
  readonly sessionKey?: string;
  /** Set when the cookie has to be sent again, with its new `Max-Age` in seconds. */
  readonly renew?: { readonly maxAge: number };
}

/**
 * @description Account created or signed in, with the session cookie of the caller
 * @interface SessionIssue
 * @category Account
 */
export interface SessionIssue {
  readonly username: string;
  readonly cookieKey: string;
  readonly token: string;
  readonly maxAge: number;
}

/**
 * @description Account created, with the session of the caller and its one-time token
 * @interface AccountCreatedIssue
 * @summary `accountToken` is the value of the account token, answered once; only its
 * hash is stored.
 * @category Account
 */
export interface AccountCreatedIssue extends SessionIssue {
  readonly accountToken: string;
}

/**
 * @description Interface of a connection the account sweep may close
 * @summary Server-sent responses and `/updates` sockets are watched while
 * open; each keeps how it was admitted and how to close itself.
 * @interface TrackedConnection
 * @category Account
 */
export interface TrackedConnection {
  /** Session row key that admitted the connection, when it came with a session cookie. */
  sessionKey?: string;
  /** Whether an admitted remote device opened it. */
  readonly visitor?: boolean;
  /** Set once the first WebSocket message carried the configured bearer token. */
  tokenAdmitted?: boolean;
  close(): void;
}

/** Reader of the stored `sessionDays` setting (`""` = installation default). */
export type SessionDaysReader = () => Promise<string | undefined> | string | undefined;

/**
 * @description Reservation of one credential attempt
 * @summary Counted before the hash is computed, so parallel wrong attempts
 * cannot run more hashes than the limit allows.
 * @interface AttemptTicket
 * @category Account
 */
export interface AttemptTicket {
  readonly allowed: boolean;
  readonly retryAfter?: number;
  /** The credentials matched: clear the address counter. */
  commitSuccess(): void;
  /** The attempt never reached the credential check: give the slot back. */
  release(): void;
}

interface AttemptBucket {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

type ParsedDays =
  | { readonly kind: "empty" }
  | { readonly kind: "invalid" }
  | { readonly kind: "days"; readonly days: number };

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** New account token: 32 random bytes in base64url, with the hash stored for it. */
function newAccountToken(): { readonly token: string; readonly tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256(token) };
}

function tokenMatches(token: string, tokenHash: string | undefined): boolean {
  if (typeof tokenHash !== "string" || tokenHash.length === 0) return false;
  const left = Buffer.from(sha256(token), "utf8");
  const right = Buffer.from(tokenHash, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function isLoopbackPeer(address: string | undefined): boolean {
  return typeof address === "string" && LOOPBACK.test(address.trim());
}

function parseSessionDays(raw: unknown): ParsedDays {
  if (raw === undefined || raw === null) return { kind: "empty" };
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 0 || raw > MAX_SESSION_DAYS) {
      return { kind: "invalid" };
    }
    return { kind: "days", days: raw };
  }
  if (typeof raw !== "string") return { kind: "invalid" };
  const text = raw.trim();
  if (text === "") return { kind: "empty" };
  if (!/^\d+$/.test(text)) return { kind: "invalid" };
  const days = Number(text);
  if (!Number.isInteger(days) || days < 0 || days > MAX_SESSION_DAYS) return { kind: "invalid" };
  return { kind: "days", days };
}

/**
 * @description Read the session limit of `HARNESS__AUTH__SESSION_DAYS`
 * @summary Empty or `0` is no limit; `1`..`3650` caps the days a login lasts.
 * Any other value is a configuration error.
 * @return {number} days of one session; `0` means no limit.
 * @throws {HarnessError} `ConfigurationError` (400) on an invalid value.
 * @function resolveEnvSessionDays
 * @category Account
 */
export function resolveEnvSessionDays(): number {
  const parsed = parseSessionDays(env.harness.auth?.sessionDays);
  if (parsed.kind === "invalid") {
    throw new HarnessError(
      "HARNESS__AUTH__SESSION_DAYS must be empty or a whole number from 0 to 3650",
      "ConfigurationError",
      400
    );
  }
  return parsed.kind === "days" ? parsed.days : 0;
}

/**
 * @description Fail the start on an invalid session-day value
 * @throws {HarnessError} `ConfigurationError` (400) on an invalid value.
 * @function assertSessionDaysConfiguration
 * @category Account
 */
export function assertSessionDaysConfiguration(): void {
  resolveEnvSessionDays();
}

function normalizeUsername(value: unknown): string {
  if (typeof value !== "string") {
    throw new HarnessError(
      `A user name of ${MIN_USERNAME} to ${MAX_USERNAME} characters is required`,
      "ValidationError",
      400
    );
  }
  const username = value.trim();
  if (username.length < MIN_USERNAME || username.length > MAX_USERNAME) {
    throw new HarnessError(
      `A user name of ${MIN_USERNAME} to ${MAX_USERNAME} characters is required`,
      "ValidationError",
      400
    );
  }
  return username;
}

function normalizePassword(value: unknown): string {
  if (typeof value !== "string" || value.length < MIN_PASSWORD || value.length > MAX_PASSWORD) {
    throw new HarnessError(
      `A password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters is required`,
      "ValidationError",
      400
    );
  }
  return value;
}

function normalizeUsernameOptional(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  return normalizeUsername(value);
}

function sameText(left: string, right: string): boolean {
  const a = Buffer.from(left.toLowerCase(), "utf8");
  const b = Buffer.from(right.toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function validAccountRecord(record: unknown): boolean {
  if (!record || typeof record !== "object") return false;
  const row = record as Record<string, unknown>;
  return (
    row.id === ACCOUNT_ID &&
    typeof row.username === "string" &&
    row.username.trim().length > 0 &&
    typeof row.passwordHash === "string" &&
    row.passwordHash.length > 0 &&
    typeof row.salt === "string" &&
    row.salt.length > 0 &&
    typeof row.cookieKey === "string" &&
    row.cookieKey.length > 0 &&
    (row.tokenHash === undefined || typeof row.tokenHash === "string") &&
    typeof row.generation === "number" &&
    Number.isFinite(row.generation)
  );
}

/**
 * Whether the account table on disk holds a record file that cannot be read.
 * The filesystem adapter skips a corrupt row silently, so the files are checked
 * directly before relying on the adapter's cache.
 */
async function accountFilesBroken(tableDir: string): Promise<boolean> {
  let names: string[];
  try {
    names = await readdir(tableDir);
  } catch {
    return false;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      const payload = JSON.parse(await readFile(join(tableDir, name), "utf8"));
      if (!payload || typeof payload !== "object" || !validAccountRecord(payload.record)) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * @description Owner of the single account of this installation and its sessions
 * @summary Reads the account row and the session rows with the configured
 * persistence, reread from disk at most once a second so a change made by
 * `harness account set` in another process applies without a restart. Holds the
 * in-memory attempt limiter and closes the open streams and updates sockets
 * whose session stops being valid.
 * @class AccountService
 * @extends Service
 * @category Account
 */
@service(ACCOUNT_SERVICE_KEY)
export class AccountService extends Service {
  private accountRepoCache?: ModelService<Account>;
  private sessionRepoCache?: ModelService<AccountSession>;
  private stateCache?: { at: number; state: AccountState };
  private stateQueue: Promise<unknown> = Promise.resolve();
  private writeQueue: Promise<unknown> = Promise.resolve();
  private sessionDaysReader?: SessionDaysReader;
  private limitDays?: number;
  private readonly attempts = new Map<string, AttemptBucket>();
  private sharedOutside?: AttemptBucket;
  private readonly connections = new Set<TrackedConnection>();
  private connectionTimer?: ReturnType<typeof setInterval>;

  constructor() {
    super();
  }

  private accountRepo(): ModelService<Account> {
    this.accountRepoCache ??= ModelService.forModel<Account, ModelService<Account>>(Account);
    return this.accountRepoCache;
  }

  private sessionRepo(): ModelService<AccountSession> {
    this.sessionRepoCache ??= ModelService.forModel<
      AccountSession,
      ModelService<AccountSession>
    >(AccountSession);
    return this.sessionRepoCache;
  }

  /**
   * @description The account state as last read, refreshed at most once a second
   * @param {boolean} [force] - read from disk now.
   * @return {Promise<AccountState>} `none`, `account` or `error`.
   * @method
   */
  async state(force = false): Promise<AccountState> {
    const run = this.stateQueue.then(async () => {
      if (!force && this.stateCache && Date.now() - this.stateCache.at < STATE_TTL_MS) {
        return this.stateCache.state;
      }
      const state = await this.loadState();
      this.stateCache = { at: Date.now(), state };
      await this.applySessionDays(state);
      return state;
    });
    this.stateQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * @description Whether a readable account exists, from the cached read
   * @summary Guards call it synchronously after the account gate of the same
   * request refreshed the state. A corrupt record answers `false`; the gate
   * already refused that caller with `503`.
   * @return {boolean} true when an account was read.
   * @method
   */
  exists(): boolean {
    return this.stateCache?.state.kind === "account";
  }

  /**
   * @description Give the service the reader of the stored `sessionDays` setting
   * @summary Without a reader the environment value holds. When the effective
   * limit changes, the sessions past it are deleted.
   * @param {SessionDaysReader} reader - returns the stored string (`""` = env default).
   * @return {function(): void} stops using this reader.
   * @method
   */
  useSessionDays(reader: SessionDaysReader): () => void {
    this.sessionDaysReader = reader;
    void this.state(true).catch(() => undefined);
    return () => {
      if (this.sessionDaysReader === reader) {
        this.sessionDaysReader = undefined;
        void this.state(true).catch(() => undefined);
      }
    };
  }

  /**
   * @description Effective limit in days (`0` = no limit)
   * @return {Promise<number>} days of one session.
   * @method
   */
  async sessionDays(): Promise<number> {
    await this.state();
    return this.limitDays ?? resolveEnvSessionDays();
  }

  private async storedSessionDays(): Promise<string | undefined> {
    if (!this.sessionDaysReader) return undefined;
    try {
      return await this.sessionDaysReader();
    } catch {
      return undefined;
    }
  }

  private async effectiveDays(): Promise<number> {
    let days = resolveEnvSessionDays();
    const stored = await this.storedSessionDays();
    const parsed = parseSessionDays(stored);
    if (parsed.kind === "days") days = parsed.days;
    return days;
  }

  private async applySessionDays(state: AccountState): Promise<void> {
    const days = await this.effectiveDays();
    const changed = this.limitDays !== undefined && this.limitDays !== days;
    this.limitDays = days;
    if (changed && state.kind === "account") {
      await this.pruneSessions(state.account, days, Date.now()).catch(() => undefined);
    }
  }

  private async loadState(): Promise<AccountState> {
    let store: ReturnType<typeof asFsStore>;
    try {
      store = asFsStore(Adapter.current);
    } catch {
      // No adapter is registered under the process's current flavour (for
      // example a RAM boot of the built module graph); the account
      // repositories already resolve through the adapter the boot registered.
      store = undefined;
    }
    if (store) {
      let broken: boolean;
      try {
        broken = await accountFilesBroken(store.getTablePath(ACCOUNT_TABLE));
      } catch {
        broken = true;
      }
      try {
        await store.hydrateTable(ACCOUNT_TABLE);
        await store.hydrateTable(ACCOUNT_SESSION_TABLE);
      } catch {
        return { kind: "error", error: "The account record cannot be read" };
      }
      if (broken) return { kind: "error", error: "The account record cannot be read" };
    }
    let account: Account;
    try {
      account = await this.accountRepo().read(ACCOUNT_ID);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return { kind: "none" };
      return { kind: "error", error: "The account record cannot be read" };
    }
    if (!validAccountRecord(account)) {
      return { kind: "error", error: "The account record cannot be read" };
    }
    return { kind: "account", account };
  }

  /** Runs one account write at a time, so concurrent creations give one conflict. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private maxAgeSeconds(limitDays: number, createdAt: number, now: number): number {
    const remainingMs =
      limitDays > 0 ? Math.max(0, limitDays * DAY_MS - (now - createdAt)) : BROWSER_CAP_MS;
    return Math.max(0, Math.floor(Math.min(BROWSER_CAP_MS, remainingMs) / 1000));
  }

  private async deleteSession(id: string): Promise<void> {
    try {
      await this.sessionRepo().delete(id);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        // A row already gone is the same as deleted for every caller.
      }
    }
  }

  private async allSessions(): Promise<AccountSession[]> {
    try {
      return (await this.sessionRepo().select().execute()) as AccountSession[];
    } catch {
      return [];
    }
  }

  private sessionExpired(row: AccountSession, limitDays: number, now: number): boolean {
    return limitDays > 0 && now - row.createdAt >= limitDays * DAY_MS;
  }

  private async pruneSessions(account: Account, limitDays: number, now: number): Promise<void> {
    const rows = await this.allSessions();
    for (const row of rows) {
      const idle = now - Math.max(row.usedAt ?? 0, row.createdAt ?? 0) > IDLE_MS;
      if (
        row.generation !== account.generation ||
        this.sessionExpired(row, limitDays, now) ||
        idle
      ) {
        await this.deleteSession(row.id);
      }
    }
  }

  private async trimSessions(keepId: string): Promise<void> {
    const rows = await this.allSessions();
    if (rows.length <= MAX_SESSIONS) return;
    const ordered = [...rows].sort((left, right) => (left.usedAt ?? 0) - (right.usedAt ?? 0));
    let excess = rows.length - MAX_SESSIONS;
    for (const row of ordered) {
      if (excess <= 0) break;
      if (row.id === keepId) continue;
      await this.deleteSession(row.id);
      excess -= 1;
    }
  }

  private async issueSession(account: Account, now: number): Promise<SessionIssue> {
    const limitDays = await this.effectiveDays();
    this.limitDays = limitDays;
    await this.pruneSessions(account, limitDays, now);
    const token = randomBytes(32).toString("base64url");
    const id = sha256(token);
    await this.sessionRepo().create(
      new AccountSession({
        id,
        generation: account.generation,
        createdAt: now,
        usedAt: now,
      })
    );
    await this.trimSessions(id);
    return {
      username: account.username,
      cookieKey: account.cookieKey,
      token,
      maxAge: this.maxAgeSeconds(limitDays, now, now),
    };
  }

  /**
   * @description Check a session token against the account and the stored session
   * @summary Reads the account state (cached, refreshed at most once a second),
   * deletes an expired row and renews the session once a day.
   * @param {string} token - the cookie value.
   * @return {Promise<SessionCheck>} valid, the session key and whether the cookie is sent again.
   * @method
   */
  async checkSession(token: string): Promise<SessionCheck> {
    if (!token) return { valid: false };
    const state = await this.state();
    if (state.kind !== "account") return { valid: false };
    const account = state.account;
    const id = sha256(token);
    let row: AccountSession;
    try {
      row = await this.sessionRepo().read(id);
    } catch {
      return { valid: false };
    }
    if (!row || row.id !== id || row.generation !== account.generation) {
      return { valid: false };
    }
    const now = Date.now();
    const limitDays = this.limitDays ?? (await this.effectiveDays());
    if (this.sessionExpired(row, limitDays, now)) {
      await this.deleteSession(id);
      return { valid: false };
    }
    let renew: { maxAge: number } | undefined;
    if (now - (row.usedAt ?? 0) >= RENEW_MS) {
      try {
        await this.sessionRepo().update(new AccountSession({ ...row, usedAt: now }));
      } catch {
        // A failed renewal keeps the session; the next request tries again.
      }
      renew = { maxAge: this.maxAgeSeconds(limitDays, row.createdAt, now) };
    }
    return { valid: true, sessionKey: id, ...(renew ? { renew } : {}) };
  }

  /**
   * @description Create the account once
   * @summary The account receives a token of 32 random bytes, answered once; only
   * its hash is stored.
   * @param {{ username: unknown; password: unknown; address?: string; loopback?: boolean }} input - credentials.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<AccountCreatedIssue>} the new account, the caller's session and its token.
   * @throws {HarnessError} 400 invalid credentials, 409 the account exists, 503 unreadable.
   * @method
   */
  async createAccount(
    input: { username: unknown; password: unknown; address?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<AccountCreatedIssue> {
    const username = normalizeUsername(input.username);
    const password = normalizePassword(input.password);
    const { log } = await this.logCtx(args, "createAccount", true);
    return this.exclusive(async () => {
      const state = await this.state(true);
      if (state.kind === "error") throw new AccountReadError();
      if (state.kind === "account") {
        throw new HarnessError("An account already exists", "AccountExistsError", 409);
      }
      const salt = newSalt();
      const passwordHash = await hashPassword(password, salt);
      const { token: accountToken, tokenHash } = newAccountToken();
      const now = Date.now();
      const account = new Account({
        id: ACCOUNT_ID,
        username,
        passwordHash,
        salt,
        tokenHash,
        cookieKey: randomBytes(18).toString("base64url"),
        generation: 1,
        createdAt: now,
        updatedAt: now,
      });
      try {
        await this.accountRepo().create(account);
      } catch (error: unknown) {
        if (error instanceof ConflictError) {
          throw new HarnessError("An account already exists", "AccountExistsError", 409);
        }
        throw error;
      }
      this.stateCache = { at: Date.now(), state: { kind: "account", account } };
      const issue = await this.issueSession(account, now);
      await this.sweepConnections();
      log.info("Created the account", { address: input.address ?? "unknown" });
      return { ...issue, accountToken };
    });
  }

  /**
   * @description Reserve one credential attempt for an address
   * @summary Counted before the hash is computed. Five failures in fifteen
   * minutes lock the address, answering `Retry-After` for fifteen minutes;
   * addresses outside this computer also share a limit of fifty. Whether the
   * address is this computer is decided by the caller from the socket peer
   * (`peerOf`), never from a forwarded header alone; without an explicit answer
   * the address text is classified. Stale buckets are dropped on every write.
   * @param {string | undefined} address - peer address of the request.
   * @param {boolean} [loopback] - whether the peer is this computer.
   * @return {AttemptTicket} whether the attempt may run and how to settle it.
   * @method
   */
  reserveAttempt(address: string | undefined, loopback?: boolean): AttemptTicket {
    const now = Date.now();
    const peer = address && address.length > 0 ? address : "unknown";
    const isLocal = loopback ?? isLoopbackPeer(address);
    for (const [entryKey, entry] of [...this.attempts]) {
      const stale =
        entry.lockedUntil !== 0
          ? entry.lockedUntil <= now
          : now - entry.firstAt >= ATTEMPT_WINDOW_MS;
      if (stale) this.attempts.delete(entryKey);
    }
    const key = `addr:${peer}`;
    const existing = this.attempts.get(key);
    if (existing?.lockedUntil && existing.lockedUntil > now) {
      return this.denied(existing.lockedUntil - now);
    }
    let shared = isLocal ? undefined : this.sharedOutside;
    if (shared) {
      if (shared.lockedUntil > now) return this.denied(shared.lockedUntil - now);
      if (shared.lockedUntil !== 0 || now - shared.firstAt >= ATTEMPT_WINDOW_MS) {
        this.sharedOutside = undefined;
        shared = undefined;
      }
    }
    const current = this.attempts.get(key);
    if (current && current.count >= ADDRESS_LIMIT) {
      current.lockedUntil = now + ATTEMPT_WINDOW_MS;
      return this.denied(ATTEMPT_WINDOW_MS);
    }
    if (shared && shared.count >= SHARED_LIMIT) {
      shared.lockedUntil = now + ATTEMPT_WINDOW_MS;
      return this.denied(ATTEMPT_WINDOW_MS);
    }
    const bucket: AttemptBucket = current ?? { count: 0, firstAt: now, lockedUntil: 0 };
    bucket.count += 1;
    if (bucket.count >= ADDRESS_LIMIT) bucket.lockedUntil = now + ATTEMPT_WINDOW_MS;
    this.attempts.set(key, bucket);
    let sharedBucket: AttemptBucket | undefined;
    if (!isLocal) {
      sharedBucket = shared ?? { count: 0, firstAt: now, lockedUntil: 0 };
      sharedBucket.count += 1;
      if (sharedBucket.count >= SHARED_LIMIT) {
        sharedBucket.lockedUntil = now + ATTEMPT_WINDOW_MS;
      }
      this.sharedOutside = sharedBucket;
    }
    let settled = false;
    const adjustShared = (amount: number): void => {
      if (isLocal || !sharedBucket || this.sharedOutside !== sharedBucket) return;
      sharedBucket.count = Math.max(0, sharedBucket.count - amount);
      if (sharedBucket.count === 0) {
        if (this.sharedOutside === sharedBucket) this.sharedOutside = undefined;
      } else if (sharedBucket.lockedUntil !== 0 && sharedBucket.count < SHARED_LIMIT) {
        sharedBucket.lockedUntil = 0;
      }
    };
    return {
      allowed: true,
      commitSuccess: () => {
        if (settled) return;
        settled = true;
        const cleared = bucket.count;
        if (this.attempts.get(key) === bucket) this.attempts.delete(key);
        adjustShared(cleared);
      },
      release: () => {
        if (settled) return;
        settled = true;
        bucket.count = Math.max(0, bucket.count - 1);
        if (bucket.count === 0) {
          if (this.attempts.get(key) === bucket) this.attempts.delete(key);
        } else if (bucket.lockedUntil !== 0 && bucket.count < ADDRESS_LIMIT) {
          bucket.lockedUntil = 0;
        }
        adjustShared(1);
      },
    };
  }

  private denied(retryMs: number): AttemptTicket {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil(retryMs / 1000)),
      commitSuccess: () => undefined,
      release: () => undefined,
    };
  }

  /**
   * @description Verify credentials and sign in
   * @param {{ username: unknown; password: unknown; address?: string; loopback?: boolean }} input - credentials.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<SessionIssue>} the new session of the caller.
   * @throws {HarnessError} 401 wrong credentials, 409 no account, 429 locked out, 503 unreadable.
   * @method
   */
  async login(
    input: { username: unknown; password: unknown; address?: string; loopback?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionIssue> {
    if (typeof input.username !== "string" || typeof input.password !== "string") {
      throw new HarnessError("A user name and a password are required", "ValidationError", 400);
    }
    const { log } = await this.logCtx(args, "login", true);
    const ticket = this.reserveAttempt(input.address, input.loopback);
    if (!ticket.allowed) {
      log.warn("Sign-in refused", { address: input.address ?? "unknown", locked: true });
      throw new AccountAttemptLimitError(ticket.retryAfter ?? 900);
    }
    const state = await this.state(true);
    if (state.kind === "error") {
      ticket.release();
      throw new AccountReadError();
    }
    if (state.kind === "none") {
      ticket.release();
      throw new HarnessError("No account exists on this server", "AccountMissingError", 409);
    }
    const account = state.account;
    const usernameTyped = (input.username ?? "").trim();
    const usernameOk = sameText(usernameTyped, account.username.trim());
    const passwordOk = await verifyPassword(input.password, account.salt, account.passwordHash);
    if (!usernameOk || !passwordOk) {
      log.warn("Sign-in refused", { address: input.address ?? "unknown" });
      throw new HarnessError(
        "The user name or password is not correct",
        "AccountCredentialsError",
        401
      );
    }
    ticket.commitSuccess();
    const issue = await this.exclusive(() => this.issueSession(account, Date.now()));
    log.info("Signed in", { address: input.address ?? "unknown" });
    return issue;
  }

  /**
   * @description Verify the account token and sign in
   * @summary Reserves one attempt for the address, like {@link login}; the token is
   * compared with the stored `tokenHash` in constant time. A wrong token counts an
   * attempt and is refused with `401`; the token value is never logged.
   * @param {{ token: unknown; address?: string; loopback?: boolean }} input - the account token.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<SessionIssue>} the new session of the caller.
   * @throws {HarnessError} 400 missing token, 401 wrong token, 429 locked out, 503 unreadable.
   * @method
   */
  async loginWithAccountToken(
    input: { token: unknown; address?: string; loopback?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionIssue> {
    if (typeof input.token !== "string" || input.token.length === 0) {
      throw new HarnessError("A token is required", "ValidationError", 400);
    }
    const { log } = await this.logCtx(args, "loginWithAccountToken", true);
    const ticket = this.reserveAttempt(input.address, input.loopback);
    if (!ticket.allowed) {
      log.warn("Sign-in refused", { address: input.address ?? "unknown", locked: true });
      throw new AccountAttemptLimitError(ticket.retryAfter ?? 900);
    }
    const state = await this.state(true);
    if (state.kind === "error") {
      ticket.release();
      throw new AccountReadError();
    }
    if (state.kind === "none") {
      ticket.release();
      log.warn("Sign-in refused", { address: input.address ?? "unknown" });
      throw new HarnessError("The token is not valid", "AccountTokenError", 401);
    }
    if (!tokenMatches(input.token, state.account.tokenHash)) {
      log.warn("Sign-in refused", { address: input.address ?? "unknown" });
      throw new HarnessError("The token is not valid", "AccountTokenError", 401);
    }
    ticket.commitSuccess();
    const issue = await this.exclusive(() => this.issueSession(state.account, Date.now()));
    log.info("Signed in", { address: input.address ?? "unknown" });
    return issue;
  }

  /**
   * @description Give the account a new token, refusing the previous one
   * @summary Replaces `tokenHash` with the hash of a new token and answers the value
   * once. The generation stays as it is, so open sessions stay open.
   * @param {{ address?: string }} [input] - peer address for the log.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ token: string }>} the new token value.
   * @throws {HarnessError} 404 no account, 503 unreadable.
   * @method
   */
  async generateAccountToken(
    input: { address?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ token: string }> {
    const { log } = await this.logCtx(args, "generateAccountToken", true);
    return this.exclusive(async () => {
      const state = await this.state(true);
      if (state.kind === "error") throw new AccountReadError();
      if (state.kind === "none") {
        throw new HarnessError("No account exists on this server", "AccountNotFoundError", 404);
      }
      const current = state.account;
      const { token, tokenHash } = newAccountToken();
      const next = new Account({ ...current, tokenHash, updatedAt: Date.now() });
      await this.accountRepo().update(next);
      this.stateCache = { at: Date.now(), state: { kind: "account", account: next } };
      log.info("Generated a new account token", { address: input.address ?? "unknown" });
      return { token };
    });
  }

  /**
   * @description Delete a session and close its open connections
   * @param {string | undefined} token - the session cookie value, when the request had one.
   * @param {{ address?: string }} [meta] - peer address for the log.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ cookieKey?: string }>} the cookie name key to clear, when known.
   * @method
   */
  async logout(
    token: string | undefined,
    meta: { address?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ cookieKey?: string }> {
    const { log } = await this.logCtx(args, "logout", true);
    if (!token) return {};
    const state = await this.state(true);
    if (state.kind === "error") throw new AccountReadError();
    const id = sha256(token);
    await this.exclusive(() => this.deleteSession(id));
    this.closeSession(id);
    if (state.kind === "account") {
      log.info("Signed out", { address: meta.address ?? "unknown" });
      return { cookieKey: state.account.cookieKey };
    }
    return {};
  }

  /**
   * @description Change the password of the signed-in account
   * @summary Needs the current password; ends every other session and its
   * connections, and issues a new cookie to the caller.
   * @param {{ current: unknown; password: unknown; address?: string; loopback?: boolean }} input - passwords.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<SessionIssue>} the new session of the caller.
   * @throws {HarnessError} 400 invalid, 401 wrong current password, 404 no account, 429 limited, 503 unreadable.
   * @method
   */
  async changePassword(
    input: { current: unknown; password: unknown; address?: string; loopback?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<SessionIssue> {
    if (typeof input.current !== "string") {
      throw new HarnessError("The current password is required", "ValidationError", 400);
    }
    const password = normalizePassword(input.password);
    const { log } = await this.logCtx(args, "changePassword", true);
    const ticket = this.reserveAttempt(input.address, input.loopback);
    if (!ticket.allowed) {
      log.warn("Password change refused", {
        address: input.address ?? "unknown",
        locked: true,
      });
      throw new AccountAttemptLimitError(ticket.retryAfter ?? 900);
    }
    const state = await this.state(true);
    if (state.kind === "error") {
      ticket.release();
      throw new AccountReadError();
    }
    if (state.kind === "none") {
      ticket.release();
      throw new HarnessError("No account exists on this server", "AccountNotFoundError", 404);
    }
    const account = state.account;
    const currentOk = await verifyPassword(
      input.current,
      account.salt,
      account.passwordHash
    );
    if (!currentOk) {
      log.warn("Password change refused", { address: input.address ?? "unknown" });
      throw new HarnessError(
        "The current password is not correct",
        "AccountCredentialsError",
        401
      );
    }
    ticket.commitSuccess();
    return this.exclusive(async () => {
      const latest = await this.state(true);
      if (latest.kind === "error") throw new AccountReadError();
      if (latest.kind === "none") {
        throw new HarnessError("No account exists on this server", "AccountNotFoundError", 404);
      }
      const current = latest.account;
      const now = Date.now();
      const salt = newSalt();
      const passwordHash = await hashPassword(password, salt);
      const next = new Account({
        ...current,
        salt,
        passwordHash,
        cookieKey: randomBytes(18).toString("base64url"),
        generation: current.generation + 1,
        updatedAt: now,
      });
      await this.accountRepo().update(next);
      this.stateCache = { at: Date.now(), state: { kind: "account", account: next } };
      const oldIds = (await this.allSessions()).map((row) => row.id);
      for (const id of oldIds) await this.deleteSession(id);
      for (const id of oldIds) this.closeSession(id);
      const issue = await this.issueSession(next, now);
      await this.sweepConnections();
      log.info("Changed the account password", { address: input.address ?? "unknown" });
      return issue;
    });
  }

  /**
   * @description Create the account or replace its password from the command line
   * @summary A new account closes the door; a new password raises the
   * generation and deletes every session, so a running server ends its logins
   * within a second without a restart.
   * @param {{ username?: unknown; password: unknown }} input - user name (optional when updating) and password.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ created: boolean; username: string }>} outcome.
   * @method
   */
  async setAccount(
    input: { username?: unknown; password: unknown },
    ...args: MaybeContextualArg<any>
  ): Promise<{ created: boolean; username: string }> {
    const password = normalizePassword(input.password);
    const requested = normalizeUsernameOptional(input.username);
    const { log } = await this.logCtx(args, "setAccount", true);
    return this.exclusive(async () => {
      const state = await this.state(true);
      if (state.kind === "error") throw new AccountReadError();
      if (
        state.kind === "account" &&
        requested !== undefined &&
        requested !== state.account.username
      ) {
        throw new HarnessError(
          "The user name of the existing account cannot be changed; account set replaces only its password",
          "ValidationError",
          400
        );
      }
      const now = Date.now();
      const salt = newSalt();
      const passwordHash = await hashPassword(password, salt);
      if (state.kind === "none") {
        if (!requested) {
          throw new HarnessError(
            "A user name is required to create the account (--username <name>)",
            "ValidationError",
            400
          );
        }
        const account = new Account({
          id: ACCOUNT_ID,
          username: requested,
          passwordHash,
          salt,
          cookieKey: randomBytes(18).toString("base64url"),
          generation: 1,
          createdAt: now,
          updatedAt: now,
        });
        try {
          await this.accountRepo().create(account);
        } catch (error: unknown) {
          if (error instanceof ConflictError) {
            throw new HarnessError("An account already exists", "AccountExistsError", 409);
          }
          throw error;
        }
        this.stateCache = { at: Date.now(), state: { kind: "account", account } };
        log.info("Created the account", { address: "command line" });
        return { created: true, username: account.username };
      }
      const current = state.account;
      const next = new Account({
        ...current,
        salt,
        passwordHash,
        cookieKey: randomBytes(18).toString("base64url"),
        generation: current.generation + 1,
        updatedAt: now,
      });
      await this.accountRepo().update(next);
      this.stateCache = { at: Date.now(), state: { kind: "account", account: next } };
      const oldIds = (await this.allSessions()).map((row) => row.id);
      for (const id of oldIds) await this.deleteSession(id);
      for (const id of oldIds) this.closeSession(id);
      log.info("Reset the account password", { address: "command line" });
      return { created: false, username: next.username };
    });
  }

  /**
   * @description Keep an open stream or socket under the account sweep
   * @summary While anything is open one unref'd 1 s timer rereads the account
   * and closes what is no longer valid: anonymous connections when the account
   * exists, sessions of an old generation or past the limit.
   * @param {TrackedConnection} connection - the connection to watch.
   * @return {function(): void} stops watching it.
   * @method
   */
  watch(connection: TrackedConnection): () => void {
    this.connections.add(connection);
    if (!this.connectionTimer) {
      this.connectionTimer = setInterval(() => {
        void this.sweepConnections(true).catch(() => undefined);
      }, STATE_TTL_MS);
      this.connectionTimer.unref?.();
    }
    return () => {
      this.connections.delete(connection);
      this.stopTimerWhenIdle();
    };
  }

  /**
   * @description Close the open connections admitted by one session
   * @param {string} sessionKey - session row key.
   * @return {void}
   * @method
   */
  closeSession(sessionKey: string): void {
    for (const connection of [...this.connections]) {
      if (connection.sessionKey === sessionKey) this.closeConnection(connection);
    }
  }

  /**
   * @description Close every open connection
   * @return {void}
   * @method
   */
  closeAllConnections(): void {
    for (const connection of [...this.connections]) this.closeConnection(connection);
  }

  private closeConnection(connection: TrackedConnection): void {
    if (!this.connections.delete(connection)) return;
    try {
      connection.close();
    } catch {
      // A connection already gone needs no second close.
    }
    this.stopTimerWhenIdle();
  }

  private stopTimerWhenIdle(): void {
    if (this.connections.size > 0 || !this.connectionTimer) return;
    clearInterval(this.connectionTimer);
    this.connectionTimer = undefined;
  }

  private async sessionStaysValid(
    sessionKey: string,
    account: Account,
    limitDays: number
  ): Promise<boolean> {
    let row: AccountSession;
    try {
      row = await this.sessionRepo().read(sessionKey);
    } catch {
      return false;
    }
    if (!row || row.id !== sessionKey || row.generation !== account.generation) return false;
    if (this.sessionExpired(row, limitDays, Date.now())) {
      await this.deleteSession(sessionKey);
      return false;
    }
    return true;
  }

  private async sweepConnections(forceRead = false): Promise<void> {
    if (!this.connections.size) return;
    const state = await this.state(forceRead || this.stateCache === undefined);
    if (!this.connections.size) return;
    if (state.kind === "none") return;
    if (state.kind === "error") {
      this.closeAllConnections();
      return;
    }
    const account = state.account;
    const limitDays = this.limitDays ?? (await this.effectiveDays());
    for (const connection of [...this.connections]) {
      if (connection.visitor || connection.tokenAdmitted) continue;
      if (!connection.sessionKey) {
        this.closeConnection(connection);
        continue;
      }
      const valid = await this.sessionStaysValid(connection.sessionKey, account, limitDays);
      if (!valid) this.closeConnection(connection);
    }
  }

  /**
   * @description Stop the sweep and drop every watched connection
   * @return {void}
   * @method
   */
  dispose(): void {
    this.closeAllConnections();
    if (this.connectionTimer) {
      clearInterval(this.connectionTimer);
      this.connectionTimer = undefined;
    }
  }
}
