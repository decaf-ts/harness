import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { digestJson, newMemoryId } from "../helpers/identity";
import { requireSkillName } from "../../shared/defaults";
import { asMemoryError, MemoryValidationError } from "../../shared/errors";
import {
  MemorySkillAlias,
} from "../../shared/models/MemorySkillAlias";
import {
  MemorySkillVersion,
  type MemorySkillVersionReason,
} from "../../shared/models/MemorySkillVersion";

/**
 * @description One recorded version of a skill body
 * @summary A projection of a persisted {@link MemorySkillVersion} row, carrying
 * the body, the revision it came from, why it was recorded and when.
 * @interface MemorySkillVersionEntry
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillVersionEntry {
  /** Row id. */
  id: string;
  /** Skill the version belongs to. */
  skillName: string;
  /** Body captured at this version. */
  content: string;
  /** Revision counter of the captured body. */
  revision: number;
  /** Why the version was recorded. */
  reason: MemorySkillVersionReason;
  /** Optional free-form note (for example the former name or merge source). */
  note?: string;
  /** Capture timestamp in epoch milliseconds. */
  createdAt: number;
}

/**
 * @description One alias mapping a retired skill name to its survivor
 * @interface MemorySkillAliasEntry
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillAliasEntry {
  /** Retired skill name. */
  alias: string;
  /** Current skill name the alias resolves to. */
  name: string;
  /** Creation timestamp in epoch milliseconds. */
  createdAt: number;
}

/**
 * @description Maximum alias hops followed before a cycle is reported
 * @const MAX_ALIAS_DEPTH
 * @type {number}
 * @category Plugins
 * @memberOf module:harness-memory
 */
const MAX_ALIAS_DEPTH = 16;

/**
 * @description Version and alias ledger for memory-backed skills
 * @summary Persists the {@link MemorySkillVersion} and {@link MemorySkillAlias}
 * rows that back the rename/merge lifecycle: it resolves alias chains, records
 * one version row per change reason, migrates versions when a skill is renamed
 * or merged away, and computes the confirmation fingerprints used by the
 * lifecycle service. All writes are serialized through an internal promise
 * queue so concurrent callers cannot interleave ledger mutations.
 * @class MemorySkillLedgerService
 * @extends Service
 * @example
 * ```typescript
 * const ledger = Service.get<MemorySkillLedgerService>(
 *   "harness-memory-skill-ledger"
 * );
 * const current = await ledger.resolveAlias("old-name");
 * await ledger.recordAlias("old-name", current);
 * ```
 */
@service("harness-memory-skill-ledger")
export class MemorySkillLedgerService extends Service {
  private versionPersistence?: ModelService<MemorySkillVersion>;
  private aliasPersistence?: ModelService<MemorySkillAlias>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Follow an alias chain to the current skill name
   * @summary Reads aliases up to {@link MAX_ALIAS_DEPTH} hops and fails closed
   * on a cycle.
   * @param {string} name - skill name or alias.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<string>} the resolved current name (or the input when it is not an alias).
   * @throws {MemoryValidationError} when an alias cycle is detected.
   */
  async resolveAlias(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const { log } = (await this.logCtx(args, "resolveAlias", true)).for(
      this.resolveAlias
    );
    let current = requireSkillName(name);
    const seen = new Set<string>([current]);
    for (let depth = 0; depth < MAX_ALIAS_DEPTH; depth += 1) {
      const row = await this.readAlias(current, ...args);
      if (!row) break;
      const next = requireSkillName(row.name);
      if (seen.has(next)) {
        throw new MemoryValidationError(
          `Skill alias cycle detected at "${current}"`
        );
      }
      seen.add(next);
      current = next;
    }
    if (current !== name) {
      log.debug(`Resolved skill alias "${name}" to "${current}"`);
    }
    return current;
  }

  /**
   * @description Read every alias as a plain name map
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<Record<string, string>>} alias to current-name pairs.
   */
  async aliases(
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, string>> {
    const rows = await this.listAliases(...args);
    return Object.fromEntries(rows.map((row) => [row.alias, row.name]));
  }

  /**
   * @description List every alias row, oldest ordering preserved
   * @summary Returns an empty list when no alias table rows exist yet; other
   * read failures are wrapped as memory errors.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillAliasEntry[]>} the alias rows.
   * @throws {MemoryError} when the ledger cannot be read.
   */
  async listAliases(
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillAliasEntry[]> {
    try {
      const rows = (await this.aliasRepo()
        .select()
        .execute(...args)) as MemorySkillAlias[];
      return rows
        .filter((row) => typeof row?.alias === "string" && row.alias !== "")
        .map((row) => ({
          alias: row.alias,
          name: row.name,
          createdAt: row.createdAt,
        }));
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return [];
      throw asMemoryError(
        error,
        "Failed to read the memory skill alias ledger",
        "MemorySkillLedgerReadError"
      );
    }
  }

  /**
   * @description Record (or update) an alias from a retired name to its survivor
   * @summary A no-op when both names are equal. Serialized with other ledger
   * writes and idempotent: an existing alias keeps its original creation time.
   * @param {string} from - retired skill name.
   * @param {string} to - current skill name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<void>} completion.
   */
  async recordAlias(
    from: string,
    to: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const alias = requireSkillName(from);
    const name = requireSkillName(to);
    if (alias === name) return;
    await this.serialize(async () => {
      const existing = await this.readAlias(alias, ...args);
      const row = new MemorySkillAlias({
        alias,
        name,
        createdAt: existing?.createdAt ?? Date.now(),
      });
      if (existing) {
        await this.aliasRepo().update(row, ...args);
      } else {
        await this.aliasRepo().create(row, ...args);
      }
    });
  }

  /**
   * @description Delete an alias if it exists
   * @param {string} name - alias name to clear.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<void>} completion.
   */
  async clearAlias(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const alias = requireSkillName(name);
    await this.serialize(async () => {
      const existing = await this.readAlias(alias, ...args);
      if (!existing) return;
      await this.aliasRepo().delete(alias, ...args);
    });
  }

  /**
   * @description Append one version row for a skill body
   * @summary Serialized with other ledger writes; a non-finite revision is
   * recorded as `0` so the row stays well formed.
   * @param {string} skillName - skill the version belongs to.
   * @param {string} content - body captured at this version.
   * @param {number} revision - revision counter of the captured body.
   * @param {MemorySkillVersionReason} reason - why the version is recorded.
   * @param {string} [note] - optional note (former name or merge source).
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillVersionEntry>} the created version row.
   * @throws {MemoryValidationError} when `content` is not a string.
   */
  async recordVersion(
    skillName: string,
    content: string,
    revision: number,
    reason: MemorySkillVersionReason,
    note?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillVersionEntry> {
    const name = requireSkillName(skillName);
    if (typeof content !== "string") {
      throw new MemoryValidationError(
        `Skill "${name}" version content must be a string`
      );
    }
    return this.serialize(async () => {
      const created = await this.versionRepo().create(
        new MemorySkillVersion({
          id: newMemoryId(),
          skillName: name,
          content,
          revision: Number.isFinite(revision) ? revision : 0,
          reason,
          ...(note ? { note } : {}),
          createdAt: Date.now(),
        }),
        ...args
      );
      return this.toVersion(created);
    });
  }

  /**
   * @description List the version history of one skill, oldest first
   * @summary Returns an empty list when the skill has no rows; other read
   * failures are wrapped as memory errors.
   * @param {string} skillName - skill to read.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillVersionEntry[]>} the ordered versions.
   * @throws {MemoryError} when the ledger cannot be read.
   */
  async versions(
    skillName: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillVersionEntry[]> {
    const name = requireSkillName(skillName);
    try {
      const rows = (await this.versionRepo().findBy(
        "skillName",
        name,
        ...args
      )) as MemorySkillVersion[];
      return rows
        .map((row) => this.toVersion(row))
        .sort((left, right) => left.createdAt - right.createdAt);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return [];
      throw asMemoryError(
        error,
        `Failed to read the versions of skill "${name}"`,
        "MemorySkillLedgerReadError"
      );
    }
  }

  /**
   * @description Move every version row from one skill name to another
   * @summary Serialized with other ledger writes. Each moved row records the
   * former name in its note. A no-op when both names are equal.
   * @param {string} from - source skill name.
   * @param {string} to - target skill name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<number>} the number of rows migrated.
   */
  async migrateVersions(
    from: string,
    to: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    const source = requireSkillName(from);
    const target = requireSkillName(to);
    if (source === target) return 0;
    const versions = await this.versions(source, ...args);
    await this.serialize(async () => {
      for (const version of versions) {
        await this.versionRepo().update(
          new MemorySkillVersion({
            ...version,
            skillName: target,
            note: version.note
              ? `${source}: ${version.note}`
              : `migrated from ${source}`,
          }),
          ...args
        );
      }
    });
    return versions.length;
  }

  /**
   * @description Compute a stable confirmation fingerprint over arbitrary values
   * @param {unknown[]} values - the state to fingerprint.
   * @returns {string} the JSON-digested fingerprint.
   */
  fingerprint(values: unknown[]): string {
    return digestJson(values);
  }

  private toVersion(row: MemorySkillVersion): MemorySkillVersionEntry {
    return {
      id: row.id,
      skillName: row.skillName,
      content: row.content,
      revision: row.revision,
      reason: row.reason,
      ...(row.note ? { note: row.note } : {}),
      createdAt: row.createdAt,
    };
  }

  private async readAlias(
    alias: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillAlias | undefined> {
    try {
      return await this.aliasRepo().read(alias, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw asMemoryError(
        error,
        `Failed to read the skill alias "${alias}"`,
        "MemorySkillLedgerReadError"
      );
    }
  }

  private versionRepo(): ModelService<MemorySkillVersion> {
    if (!this.versionPersistence) {
      this.versionPersistence = ModelService.forModel<
        MemorySkillVersion,
        ModelService<MemorySkillVersion>
      >(MemorySkillVersion);
    }
    return this.versionPersistence;
  }

  private aliasRepo(): ModelService<MemorySkillAlias> {
    if (!this.aliasPersistence) {
      this.aliasPersistence = ModelService.forModel<
        MemorySkillAlias,
        ModelService<MemorySkillAlias>
      >(MemorySkillAlias);
    }
    return this.aliasPersistence;
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.queue.then(operation, operation);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}
