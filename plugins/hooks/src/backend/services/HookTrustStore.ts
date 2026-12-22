/**
 * @module harness-hooks/backend/services/HookTrustStore
 * @description Project-scope hook file trust records (door 3).
 * @summary Stores `HookTrust { workspace, sourceId, sha256, trustedAt }` in a
 * JSON file under the harness home. A project file runs only while its current
 * sha256 equals the trusted one; a changed or unreadable file fails closed.
 */
import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { HooksError } from "../../shared/errors.js";

/** One durable trust record. */
export interface HookTrustRecord {
  readonly workspace: string;
  readonly sourceId: string;
  readonly sha256: string;
  readonly trustedAt: number;
}

/** Options for {@link HookTrustStore}. */
export interface HookTrustStoreOptions {
  /** Trust JSON file path; defaults under the harness home. */
  file?: string;
  /** Clock used for `trustedAt`. */
  now?: () => number;
}

/**
 * @description Default trust store file under the harness home
 * @param {NodeJS.ProcessEnv} [env] - environment to inspect.
 * @return {string} the absolute trust file path.
 * @function defaultHookTrustFile
 * @category Hooks
 */
export function defaultHookTrustFile(
  env: NodeJS.ProcessEnv = process.env
): string {
  const home = env["HARNESS__HOME"]?.trim() || join(homedir(), ".decaf-harness");
  return join(home, "hooks-trust.json");
}

function recordKey(workspace: string, sourceId: string): string {
  return `${workspace}\u0000${sourceId}`;
}

/**
 * @description Trust records for project-scope hook source files
 * @class HookTrustStore
 * @extends Service
 * @category Plugins
 */
@service("harness-hooks-trust")
export class HookTrustStore extends Service {
  private file: string;
  private now: () => number;
  private records = new Map<string, HookTrustRecord>();
  private loaded = false;
  private loading?: Promise<void>;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: HookTrustStoreOptions = {}) {
    super();
    this.file = options.file ?? defaultHookTrustFile();
    this.now = options.now ?? Date.now;
  }

  /**
   * @description Replace the store file and reset cached records
   * @param {HookTrustStoreOptions} options - file and clock overrides.
   * @return {HookTrustStore} this store for chaining.
   * @method configure
   */
  configure(options: HookTrustStoreOptions = {}): HookTrustStore {
    if (options.file !== undefined) this.file = options.file;
    if (options.now !== undefined) this.now = options.now;
    this.records.clear();
    this.loaded = false;
    this.loading = undefined;
    return this;
  }

  /**
   * @description Whether a project source sha256 is trusted for a workspace
   * @param {string} workspace - absolute workspace directory.
   * @param {string} sourceId - configured source id.
   * @param {string} sha256 - current file sha256.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<boolean>} true only when a record matches the exact sha256.
   * @method isTrusted
   */
  async isTrusted(
    workspace: string,
    sourceId: string,
    sha256: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    void args;
    await this.ensureLoaded();
    if (!workspace || !sourceId || !sha256) return false;
    const record = this.records.get(recordKey(workspace, sourceId));
    return record?.sha256 === sha256;
  }

  /**
   * @description Record trust for one source file at its current sha256
   * @param {string} workspace - absolute workspace directory.
   * @param {string} sourceId - configured source id.
   * @param {string} sha256 - trusted file sha256.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookTrustRecord>} the persisted record.
   * @method trust
   */
  async trust(
    workspace: string,
    sourceId: string,
    sha256: string,
    ...args: MaybeContextualArg<any>
  ): Promise<HookTrustRecord> {
    void args;
    await this.ensureLoaded();
    if (!workspace || !sourceId || !sha256) {
      throw new HooksError(
        "A trust record requires a workspace, source id and sha256",
        "HooksValidationError",
        400
      );
    }
    const record: HookTrustRecord = {
      workspace,
      sourceId,
      sha256,
      trustedAt: this.now(),
    };
    this.records.set(recordKey(workspace, sourceId), record);
    await this.persist();
    return record;
  }

  /**
   * @description Remove the trust record of one project source
   * @param {string} workspace - absolute workspace directory.
   * @param {string} sourceId - configured source id.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<boolean>} true when a record existed and was removed.
   * @method untrust
   */
  async untrust(
    workspace: string,
    sourceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    void args;
    await this.ensureLoaded();
    const key = recordKey(workspace, sourceId);
    const existed = this.records.delete(key);
    if (existed) await this.persist();
    return existed;
  }

  /**
   * @description List trust records, optionally filtered by workspace
   * @param {string} [workspace] - workspace filter.
   * @return {Promise<HookTrustRecord[]>} records in insertion order.
   * @method list
   */
  async list(workspace?: string): Promise<HookTrustRecord[]> {
    await this.ensureLoaded();
    const all = [...this.records.values()];
    return workspace ? all.filter((record) => record.workspace === workspace) : all;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (!this.loading) {
      this.loading = (async () => {
        try {
          const raw = await readFile(this.file, "utf8");
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              const candidate = entry as Partial<HookTrustRecord>;
              if (
                typeof candidate?.workspace === "string" &&
                typeof candidate?.sourceId === "string" &&
                typeof candidate?.sha256 === "string" &&
                typeof candidate?.trustedAt === "number"
              ) {
                this.records.set(
                  recordKey(candidate.workspace, candidate.sourceId),
                  candidate as HookTrustRecord
                );
              }
            }
          }
        } catch {
          // A missing or unreadable trust file starts empty (fail closed).
        } finally {
          this.loaded = true;
          this.loading = undefined;
        }
      })();
    }
    await this.loading;
  }

  private persist(): Promise<void> {
    const snapshot = [...this.records.values()];
    const run = async (): Promise<void> => {
      await mkdir(dirname(this.file), { recursive: true });
      const temp = `${this.file}.${randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(snapshot, null, 2), "utf8");
      await rename(temp, this.file);
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }
}
