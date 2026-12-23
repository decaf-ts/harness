import "reflect-metadata";
import { constants, type Stats } from "node:fs";
import { chmod, lstat, mkdir, open } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import {
  Repository,
  service,
  Service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import {
  ModelSecretService,
  Secret,
  type CredentialReferenceStore,
  type SecretPayload,
} from "@decaf-ts/integrations/secrets";

const KEY_SECRET_ENV = "HARNESS__SECRETS__KEY_SECRET";
const KEY_SECRET_FILE_ENV = "HARNESS__SECRETS__KEY_SECRET_FILE";
const KEY_ID_ENV = "HARNESS__SECRETS__KEY_ID";
const HOME_ENV = "HARNESS__HOME";
const ENV_CREDENTIAL_ALLOWLIST_ENV = "HARNESS__PROVIDERS__ENV_CREDENTIALS";
const MIN_MASTER_KEY_LENGTH = 16;

import type { ProviderSecretStoreLike } from "./types";
import { noteSecretWrite } from "./secretWrites";

export type { ProviderSecretStoreLike } from "./types";

/**
 * @description The names listed in `HARNESS__PROVIDERS__ENV_CREDENTIALS`
 * @param {Record<string, string | undefined>} env - environment to read.
 * @returns {string[]} the comma-separated names, trimmed, without empty ones.
 * @function envCredentialNames
 */
export function envCredentialNames(env: Record<string, string | undefined>): string[] {
  return (env[ENV_CREDENTIAL_ALLOWLIST_ENV] ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * @description Expand a leading `~` home marker in a configured path.
 * @param {string} value - raw path value.
 * @returns {string} the expanded path.
 * @function expandHome
 * @private
 */
function expandHome(value: string): string {
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return join(homedir(), value.slice(2));
  }
  return value;
}

/**
 * @description Resolve the default generated master-key file path.
 * @summary Uses `HARNESS__HOME` when set, otherwise `~/.decaf-harness`, and
 * places `provider-secrets.key` inside it.
 * @returns {string} the absolute default key-file path.
 * @function defaultKeyFile
 * @private
 */
function defaultKeyFile(): string {
  const home = process.env[HOME_ENV]?.trim() || "~/.decaf-harness";
  const expanded = expandHome(home);
  const base = isAbsolute(expanded) ? expanded : resolve(expanded);
  return join(base, "provider-secrets.key");
}

/**
 * @description Return the current process user id when the platform exposes one.
 * @returns {(number|undefined)} the numeric uid, or `undefined` when unavailable.
 * @function currentUid
 * @private
 */
function currentUid(): number | undefined {
  return typeof process.getuid === "function" ? process.getuid() : undefined;
}

/**
 * @description Build a configuration error for secret-store key failures.
 * @param {string} message - failure description.
 * @returns {HarnessError} a `ConfigurationError`.
 * @function keyError
 * @private
 */
function keyError(message: string): HarnessError {
  return new HarnessError(message, "ConfigurationError", 500);
}

/**
 * @description Enforce the minimum master-key length and trim the value.
 * @param {string} value - candidate master key.
 * @param {string} origin - human-readable key source for error messages.
 * @returns {string} the trimmed master key.
 * @throws {HarnessError} `ConfigurationError` when the key is too short.
 * @function assertKeyStrength
 * @private
 */
function assertKeyStrength(value: string, origin: string): string {
  const trimmed = value.trim();
  if (trimmed.length < MIN_MASTER_KEY_LENGTH) {
    throw keyError(
      `The harness secrets master key from ${origin} must be at least ${MIN_MASTER_KEY_LENGTH} characters`
    );
  }
  return trimmed;
}

/**
 * @description Validate ownership, type, and permissions of a key file.
 * @summary Refuses symlinks, non-regular files, files owned by another user,
 * and files accessible by group or others.
 * @param {Stats} stat - file status to validate.
 * @param {string} path - key-file path for error messages.
 * @returns {void}
 * @throws {HarnessError} `ConfigurationError` when the file is unsafe to use.
 * @function assertKeyFileStat
 * @private
 */
function assertKeyFileStat(stat: Stats, path: string): void {
  if (stat.isSymbolicLink()) {
    throw keyError(`Refusing to use the secrets key file "${path}": it is a symbolic link`);
  }
  if (!stat.isFile()) {
    throw keyError(`Refusing to use the secrets key file "${path}": it is not a regular file`);
  }
  const uid = currentUid();
  if (uid !== undefined && stat.uid !== uid) {
    throw keyError(
      `Refusing to use the secrets key file "${path}": it is not owned by the current user`
    );
  }
  if ((stat.mode & 0o077) !== 0) {
    throw keyError(
      `Refusing to use the secrets key file "${path}": it must not be readable by group or other (chmod 600)`
    );
  }
}

/**
 * @description Ensure the key directory is a real, user-owned 0700 directory.
 * @summary Creates missing directories with mode 0700, refuses symlinks and
 * non-directories, repairs over-permissive modes, and rejects directories
 * owned by another user.
 * @param {string} path - key-file path whose parent directory is secured.
 * @returns {Promise<void>} resolves once the directory is safe.
 * @throws {HarnessError} `ConfigurationError` when the directory is unsafe.
 * @function secureKeyDirectory
 * @private
 */
async function secureKeyDirectory(path: string): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const stat = await lstat(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw keyError(`Refusing to use the secrets key directory "${dir}": it is not a real directory`);
  }
  const uid = currentUid();
  if (uid !== undefined && stat.uid !== uid) {
    throw keyError(`Refusing to use the secrets key directory "${dir}": it is not owned by the current user`);
  }
  if ((stat.mode & 0o077) !== 0) {
    await chmod(dir, 0o700);
    const repaired = await lstat(dir);
    if ((repaired.mode & 0o077) !== 0) {
      throw keyError(`Refusing to use the secrets key directory "${dir}": it is accessible by group or other`);
    }
  }
}

/**
 * @description Read and validate an existing master-key file without following symlinks.
 * @param {string} path - key-file path.
 * @returns {Promise<string>} the validated master key.
 * @throws {HarnessError} `ConfigurationError` when the file is unsafe or short.
 * @function readKeyFile
 * @private
 */
async function readKeyFile(path: string): Promise<string> {
  const stat = await lstat(path);
  assertKeyFileStat(stat, path);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const opened = await handle.stat();
    assertKeyFileStat(opened, path);
    return assertKeyStrength(await handle.readFile({ encoding: "utf8" }), `key file "${path}"`);
  } finally {
    await handle.close();
  }
}

/**
 * @description Load the generated master key, creating it exclusively when absent.
 * @summary Creates a fresh 32-byte base64 key at mode 0600 with `O_EXCL |
 * O_NOFOLLOW`; if another process created the file first, reads the existing
 * key instead of replacing it.
 * @param {string} path - key-file path.
 * @returns {Promise<string>} the master key.
 * @throws {HarnessError} `ConfigurationError` when the directory or file is unsafe.
 * @function machineKey
 * @private
 */
async function machineKey(path: string): Promise<string> {
  await secureKeyDirectory(path);
  let present = true;
  try {
    await lstat(path);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") present = false;
    else throw error;
  }
  if (present) return readKeyFile(path);
  const generated = randomBytes(32).toString("base64");
  let handle;
  try {
    handle = await open(
      path,
      constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
      0o600
    );
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "EEXIST") {
      return readKeyFile(path);
    }
    throw error;
  }
  try {
    await handle.writeFile(generated, "utf8");
  } finally {
    await handle.close();
  }
  return generated;
}

/**
 * @description Encrypted-at-rest provider credential store
 * @summary Persists provider API keys as AES-encrypted `Secret` rows through
 * `@decaf-ts/integrations/secrets`. The master key is the operator-supplied
 * `HARNESS__SECRETS__KEY_SECRET`, which must be at least 16 characters, or a
 * generated key file under the harness home. The key file is created with
 * `O_CREAT | O_EXCL | O_NOFOLLOW` at mode 0600 and read with `O_NOFOLLOW`,
 * inside a 0700 directory that must be a real directory owned by the current
 * user. An existing key file that is a symlink, is not a regular file, is not
 * owned by the current user, or is group/other-readable (for example 0644) is
 * refused instead of used. A generated key is never silently replaced: the
 * exclusive create either writes a fresh 32-byte key or falls back to reading
 * the key already present. The store never logs or returns a key except to the
 * credential resolver that requested it.
 * @class HarnessSecretStore
 * @extends Service
 * @category Credentials
 */
@service("harness-secret-store")
export class HarnessSecretStore
  extends Service
  implements ProviderSecretStoreLike
{
  private secretService?: ModelSecretService;
  private initializing?: Promise<ModelSecretService>;
  private keySignature?: string;
  private pendingSignature?: string;

  constructor() {
    super();
  }

  /**
   * @description Fingerprint the configured master-key environment values.
   * @summary Used to rebuild the inner secret service when the key-related
   * environment changes between calls without a restart.
   * @returns {string} a signature covering the key secret, key file, and key id.
   * @private
   */
  private configuredKeySignature(): string {
    const configured = process.env[KEY_SECRET_ENV]?.trim() ?? "";
    const file = process.env[KEY_SECRET_FILE_ENV]?.trim() ?? "";
    const keyId = process.env[KEY_ID_ENV]?.trim() ?? "";
    return `${configured.length}:${configured}\u0000${file}\u0000${keyId}`;
  }

  /**
   * @description Lazily create or rebuild the inner encrypted secret service.
   * @summary Reuses the cached service while the key configuration signature is
   * unchanged, shares one pending initialization across concurrent callers, and
   * clears the pending state on failure so a later call can retry.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<ModelSecretService>} the ready inner secret service.
   * @private
   */
  private async service(
    ...args: MaybeContextualArg<any>
  ): Promise<ModelSecretService> {
    const signature = this.configuredKeySignature();
    if (this.secretService && this.keySignature === signature) {
      return this.secretService;
    }
    if (!this.initializing || this.pendingSignature !== signature) {
      this.pendingSignature = signature;
      this.initializing = this.build(...args)
        .then((instance) => {
          this.keySignature = signature;
          return instance;
        })
        .catch((error) => {
          this.initializing = undefined;
          this.pendingSignature = undefined;
          throw error;
        });
    }
    return this.initializing;
  }

  /**
   * @description Construct and boot the inner encrypted secret service.
   * @summary Uses `HARNESS__SECRETS__KEY_SECRET` when configured, otherwise the
   * generated key file, and boots `ModelSecretService` over the `Secret` model
   * repository with the configured or default key id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<ModelSecretService>} the booted inner service.
   * @private
   */
  private async build(
    ...args: MaybeContextualArg<any>
  ): Promise<ModelSecretService> {
    const configured = process.env[KEY_SECRET_ENV]?.trim();
    const keySecret =
      configured && configured.length > 0
        ? assertKeyStrength(configured, KEY_SECRET_ENV)
        : await machineKey(
            process.env[KEY_SECRET_FILE_ENV]?.trim() || defaultKeyFile()
          );
    const keyId = process.env[KEY_ID_ENV]?.trim() || "harness-provider";
    const instance = new ModelSecretService();
    await instance.boot(
      { provider: "model", keySecret, keyId },
      Repository.forModel(Secret),
      ...args
    );
    this.secretService = instance;
    return instance;
  }

  /**
   * @description Store or replace a provider credential
   * @summary An existing secret is rotated in place; a new name is created.
   * The value is trimmed and rejected when empty.
   * @param {string} name - the secret name.
   * @param {string} value - the raw credential value.
   * @return {Promise<void>} resolves once the secret is persisted.
   * @throws {HarnessError} when the value is empty.
   */
  async store(name: string, value: string): Promise<void> {
    const service = await this.service();
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed) {
      throw new HarnessError(
        "A provider credential value is required",
        "ValidationError",
        400
      );
    }
    try {
      if (await service.exists(name)) await service.rotate(name, trimmed);
      else await service.store(name, trimmed as SecretPayload);
    } finally {
      // also after a failure, which may have written
      noteSecretWrite();
    }
  }

  /**
   * @description Retrieve a provider credential
   * @param {string} name - the secret name.
   * @return {Promise<string>} the decrypted credential value.
   */
  async retrieve(name: string): Promise<string> {
    const service = await this.service();
    const payload = await service.retrieve<string>(name);
    return typeof payload === "string" ? payload : String(payload);
  }

  /**
   * @description Report whether a provider credential exists
   * @param {string} name - the secret name.
   * @return {Promise<boolean>} true when the secret exists.
   */
  async exists(name: string): Promise<boolean> {
    const service = await this.service();
    return service.exists(name);
  }

  /**
   * @description Delete a provider credential
   * @summary Deletion is forced so a missing secret is not treated as an error.
   * @param {string} name - the secret name.
   * @return {Promise<void>} resolves once the secret is gone.
   */
  async delete(name: string): Promise<void> {
    const service = await this.service();
    try {
      await service.delete(name, { force: true });
    } finally {
      noteSecretWrite();
    }
  }
}

/**
 * @description Credential reference store that prefers encrypted provider
 * secrets and falls back to the process environment
 * @summary Used by the process-wide LLM resolver so a provider credential
 * created through the providers plugin resolves after a restart, while an
 * environment-sourced credential keeps working for operator-managed setups.
 * The environment is consulted only when the encrypted store reports a
 * not-found error and only for a name listed in
 * `HARNESS__PROVIDERS__ENV_CREDENTIALS`; any other store error is re-thrown
 * unchanged, and a not-found name that is not allowlisted fails with a
 * `ConfigurationError` rather than being read from the environment.
 * @param {ProviderSecretStoreLike} secrets - the encrypted secret store consulted first.
 * @param {NodeJS.ProcessEnv} [env] - environment fallback, `process.env` by default.
 * @param {ReadonlySet<string>} [allowlist] - precomputed environment credential
 * allowlist; when omitted, read from `HARNESS__PROVIDERS__ENV_CREDENTIALS`.
 * @class HarnessCredentialStore
 * @implements {CredentialReferenceStore}
 * @category Credentials
 */
export class HarnessCredentialStore implements CredentialReferenceStore {
  constructor(
    private readonly secrets: ProviderSecretStoreLike,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly allowlist?: ReadonlySet<string>
  ) {}

  /**
   * @description Report whether a secret name may fall back to the environment.
   * @summary Uses the explicit allowlist when supplied, otherwise parses the
   * comma-separated `HARNESS__PROVIDERS__ENV_CREDENTIALS` value from `env`.
   * @param {string} name - secret name to check.
   * @returns {boolean} `true` when the name is non-empty and allowlisted.
   * @private
   */
  private envAllowed(name: string): boolean {
    const allowed =
      this.allowlist ??
      new Set(envCredentialNames(this.env));
    return name.length > 0 && allowed.has(name);
  }

  /**
   * @description Resolve a credential reference
   * @summary The encrypted secret store is tried first by name. Only a
   * not-found store error falls through to the environment, and only when the
   * name appears in `HARNESS__PROVIDERS__ENV_CREDENTIALS`; any other store
   * error is re-thrown unchanged. A not-found name that is not allowlisted
   * fails with a `ConfigurationError`, and an allowlisted name with an empty
   * environment value re-throws the original not-found error.
   * @template T The payload type returned to the caller.
   * @param {string | Object} nameOrRef - the name or `{name}` reference.
   * @return {Promise<T>} the resolved credential value.
   * @throws {Error} the store error when neither source resolves the name.
   */
  async retrieve<T extends SecretPayload = SecretPayload>(
    nameOrRef: string | { name?: string }
  ): Promise<T> {
    const name =
      typeof nameOrRef === "string"
        ? nameOrRef.trim()
        : String(nameOrRef?.name ?? "").trim();
    try {
      return (await this.secrets.retrieve(name)) as T;
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw error;
      }
      if (!this.envAllowed(name)) {
        throw new HarnessError(
          `Secret "${name}" was not found and is not an operator-allowlisted environment credential`,
          "ConfigurationError",
          400
        );
      }
      const value = this.env[name];
      if (typeof value === "string" && value.length > 0) {
        return value as T;
      }
      throw error;
    }
  }
}
