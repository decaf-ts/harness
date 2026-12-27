import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type {
  MemoryImportance,
  MemoryLayer,
  MemoryPersistedLayer,
  MemoryRecallInput,
  MemoryRecord,
  MemorySnapshot,
  MemoryTarget,
  MemoryWriteInput,
} from "../../shared/contracts";
import { digestJson, newMemoryId } from "../helpers/identity";
import {
  isMemoryImportance,
  isMemoryLayer,
  isMemoryTarget,
  isPersistedLayer,
  optionalText,
  requireBranches,
  requireSkillName,
  requireText,
} from "../../shared/defaults";
import {
  asMemoryError,
  MemoryConflictError,
  MemoryNotFoundError,
  MemoryValidationError,
} from "../../shared/errors";
import { MemoryEntry } from "../../shared/models/MemoryEntry";

/**
 * @description Ranking weight applied when ordering recalled records
 * @type {Record<MemoryImportance, number>}
 */
const IMPORTANCE_RANK: Record<MemoryImportance, number> = {
  critical: 0,
  normal: 1,
  low: 2,
};

/**
 * @description Leave out the stored skills the agent of a conversation was not given
 * @summary A skill kept in memory is still a skill: a conversation reads it only
 * when its agent has it, as the skill catalogue and the `skill` tool decide
 * (`harness-agent-profiles`). With no conversation, no agent or none chosen every
 * record stays; an agent that cannot be read has no skill.
 * @param {MemoryRecord[]} records - records about to be shown.
 * @param {string} [sessionId] - conversation that reads them.
 * @param {...MaybeContextualArg<any>} args - contextual arguments.
 * @returns {Promise<MemoryRecord[]>} the records the conversation may read.
 */
async function withChosenSkills(
  records: MemoryRecord[],
  sessionId: string | undefined,
  ...args: MaybeContextualArg<any>
): Promise<MemoryRecord[]> {
  if (!sessionId || !records.some((entry) => entry.kind === "skill")) {
    return records;
  }
  let profiles: {
    skillsForSession(
      sessionId: string,
      ...args: MaybeContextualArg<any>
    ): Promise<readonly string[] | undefined>;
  };
  try {
    profiles = Service.get<any>("harness-agent-profiles") as typeof profiles;
  } catch {
    return records;
  }
  let chosen: readonly string[] | undefined;
  try {
    chosen = await profiles.skillsForSession(sessionId, ...args);
  } catch {
    chosen = [];
  }
  return chosen
    ? records.filter(
        (entry) => entry.kind !== "skill" || chosen.includes(entry.name)
      )
    : records;
}

/**
 * @description Detach a persisted entry into a plain {@link MemoryRecord}
 * @param {MemoryEntry} entry - persisted entry.
 * @returns {MemoryRecord} the detached record.
 */
function toRecord(entry: MemoryEntry): MemoryRecord {
  return {
    id: entry.id,
    layer: entry.layer,
    target: entry.target,
    kind: entry.kind,
    name: entry.name ?? "",
    content: entry.content,
    importance: entry.importance,
    branches: [...(entry.branches ?? [])],
    revision: entry.revision,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

/**
 * @description Join records into projected text
 * @param {MemoryRecord[]} entries - records to join.
 * @returns {string} contents joined by a section separator.
 */
function projectText(entries: readonly MemoryRecord[]): string {
  return entries.map((entry) => entry.content).join("\n§\n");
}

/**
 * @description Test whether an entry matches `oldText`
 * @summary An exact match or a substring match counts.
 * @param {MemoryRecord} entry - entry to test.
 * @param {string} oldText - text to match.
 * @returns {boolean} `true` when the entry matches.
 */
function matchesOldText(entry: MemoryRecord, oldText: string): boolean {
  return entry.content === oldText || entry.content.includes(oldText);
}

/**
 * @description Layered working, project and cross-session memory service
 * @summary Registered as `harness-memory`. Working memory is an in-process map
 * keyed by session; project and cross-session memory persist as
 * {@link MemoryEntry} rows through a decaf `ModelService`. Reads are ordered by
 * most-recent update, writes are serialized through an internal queue,
 * revisions are SHA-256 digests of the visible records, and every failure is a
 * `MemoryError` subclass. The service performs no network calls in the default
 * configuration.
 * @class LayeredMemoryService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { LayeredMemoryService } from "@decaf-ts/harness-memory";
 *
 * const memory = Service.get<LayeredMemoryService>("harness-memory");
 * await memory.remember(
 *   { action: "add", layer: "working", content: "Prefer pnpm." },
 *   "session-1"
 * );
 * const records = await memory.records("working", "session-1");
 * ```
 */
@service("harness-memory")
export class LayeredMemoryService extends Service {
  /** In-process working-layer records keyed by session id. */
  private readonly working = new Map<string, MemoryRecord[]>();
  /** Working-layer revision counters keyed by session id. */
  private readonly revisions = new Map<string, number>();
  /** Lazily created persistence service for {@link MemoryEntry}. */
  private persistence?: ModelService<MemoryEntry>;
  /** Tail of the serialized write queue. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description List the records of one layer, newest first
   * @summary Working records are read from the in-process map; persisted
   * records are read through the model service. A stored skill is shown to a
   * conversation only when its agent has it. An unknown layer is rejected.
   * @param {MemoryLayer} layer - layer to read.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord[]>} records ordered by most recent update.
   * @throws {MemoryValidationError} when the layer is unknown.
   * @throws {MemoryError} when persistence fails.
   */
  async records(
    layer: MemoryLayer,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord[]> {
    const { log } = (await this.logCtx(args, "records", true)).for(
      this.records
    );
    if (!isMemoryLayer(layer)) {
      throw new MemoryValidationError(`Unknown memory layer "${String(layer)}"`);
    }
    const records =
      layer === "working"
        ? [...(this.working.get(sessionId ?? "") ?? [])]
        : await withChosenSkills(
            (await this.persisted(layer, ...args)).map(toRecord),
            sessionId,
            ...args
          );
    log.debug(`Read ${records.length} ${layer} memory record(s)`);
    return records.sort((left, right) => right.updatedAt - left.updatedAt);
  }

  /**
   * @description Compute a revision token for one layer
   * @summary Digests the stable identity and content fields of every record,
   * sorted by id, so the token changes exactly when visible memory changes. It
   * is the value View composition pins and receipts report.
   * @param {MemoryLayer} layer - layer to digest.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<string>} the hex revision digest.
   * @throws {MemoryValidationError} when the layer is unknown.
   */
  async revision(
    layer: MemoryLayer,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const { log } = (await this.logCtx(args, "revision", true)).for(
      this.revision
    );
    const records = await this.records(layer, sessionId, ...args);
    const revision = digestJson(
      records
        .map((entry) => [
          entry.id,
          entry.target,
          entry.kind,
          entry.name,
          entry.content,
          entry.importance,
          entry.branches,
          entry.revision,
        ])
        .sort((left, right) =>
          String(left[0]).localeCompare(String(right[0]))
        )
    );
    log.debug(`Computed ${layer} memory revision`, { revision });
    return revision;
  }

  /**
   * @description Search memory across layers
   * @summary Performs a literal, case-insensitive substring match, optionally
   * filtered by target and layers, then orders critical before normal before
   * low and newest first within a rank. Results are capped by `limit`.
   * @param {MemoryRecallInput} input - query, layer and target filters, and limit.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord[]>} matching records in rank order.
   * @throws {MemoryValidationError} when a filter or limit is invalid.
   * @throws {MemoryError} when persistence fails.
   */
  async recall(
    input: MemoryRecallInput,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord[]> {
    const { log } = (await this.logCtx(args, "recall", true)).for(
      this.recall
    );
    const query = (input.query ?? "").trim().toLowerCase();
    if (input.layers !== undefined) {
      if (
        !Array.isArray(input.layers) ||
        !input.layers.every((layer) => isMemoryLayer(layer))
      ) {
        throw new MemoryValidationError("layers must be memory layer names");
      }
    }
    if (input.target !== undefined && !isMemoryTarget(input.target)) {
      throw new MemoryValidationError("target must be user or memory");
    }
    if (
      input.limit !== undefined &&
      (!Number.isInteger(input.limit) || input.limit < 1)
    ) {
      throw new MemoryValidationError("limit must be a positive integer");
    }
    const layers = input.layers ?? [
      "working",
      "project",
      "cross-session",
    ];
    const collected: MemoryRecord[] = [];
    for (const layer of layers) {
      collected.push(...(await this.records(layer, sessionId, ...args)));
    }
    const matched = collected.filter(
      (entry) =>
        (input.target === undefined || entry.target === input.target) &&
        (query === "" || entry.content.toLowerCase().includes(query))
    );
    matched.sort((left, right) => {
      const importance =
        IMPORTANCE_RANK[left.importance] - IMPORTANCE_RANK[right.importance];
      return importance !== 0 ? importance : right.updatedAt - left.updatedAt;
    });
    const limit = input.limit ?? matched.length;
    log.info(`Recalled ${matched.length} memory record(s)`, {
      query,
      layers,
      returned: Math.min(limit, matched.length),
    });
    return matched.slice(0, limit);
  }

  /**
   * @description Apply one exact memory write
   * @summary Serialized with other writes. `add` creates a `fact` entry;
   * `replace` and `remove` locate exactly one entry by `oldText` (exact match
   * preferred, substring otherwise) and fail when none or several match. Working
   * writes require a session id; persisted writes go through the model service.
   * @param {MemoryWriteInput} input - action, layer, target and payload.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the created, updated, or removed record.
   * @throws {MemoryValidationError} when the action, layer, target, importance, content, or match is invalid.
   * @throws {MemoryNotFoundError} when no entry matches `oldText`.
   */
  async remember(
    input: MemoryWriteInput,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    const { log } = (await this.logCtx(args, "remember", true)).for(
      this.remember
    );
    return this.serialize(async () => {
      const layer = input.layer ?? "working";
      if (!isMemoryLayer(layer)) {
        throw new MemoryValidationError(
          `Unknown memory layer "${String(layer)}"`
        );
      }
      const target = input.target ?? "memory";
      if (!isMemoryTarget(target)) {
        throw new MemoryValidationError("target must be user or memory");
      }
      const action = input.action;
      if (action !== "add" && action !== "replace" && action !== "remove") {
        throw new MemoryValidationError(
          "action must be add, replace or remove"
        );
      }
      const importance =
        input.importance === undefined
          ? "normal"
          : input.importance;
      if (!isMemoryImportance(importance)) {
        throw new MemoryValidationError(
          "importance must be critical, normal or low"
        );
      }
      const branches =
        input.branches === undefined ? undefined : requireBranches(input.branches);
      if (action === "add") {
        const content = requireText(input.content, "content");
        const record = await this.createRecord(
          {
            layer,
            target,
            kind: "fact",
            name: "",
            content,
            importance,
            branches: branches ?? [],
          },
          sessionId,
          ...args
        );
        log.info(`Added ${layer} memory record`, { id: record.id });
        return record;
      }
      const oldText = requireText(input.oldText, "oldText");
      const match = await this.findUnique(layer, target, oldText, sessionId, ...args);
      if (action === "remove") {
        await this.removeRecord(match, sessionId, ...args);
        log.info(`Removed ${layer} memory record`, { id: match.id });
        return { ...match, revision: match.revision + 1, updatedAt: Date.now() };
      }
      const content =
        optionalText(input.content, "content", 8 * 1024) ?? match.content;
      const updated = await this.updateRecord(
        match,
        {
          content,
          importance: input.importance ?? match.importance,
          branches: branches ?? match.branches,
        },
        sessionId,
        ...args
      );
      log.info(`Replaced ${layer} memory record`, { id: updated.id });
      return updated;
    });
  }

  /**
   * @description Delete a record by its exact id
   * @summary Serialized with other writes. Fails when the id is not present in
   * the layer, so a caller cannot silently forget nothing.
   * @param {string} id - exact record id.
   * @param {MemoryLayer} layer - layer holding the record.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the removed record.
   * @throws {MemoryValidationError} when the layer is unknown.
   * @throws {MemoryNotFoundError} when the record does not exist.
   */
  async forget(
    id: string,
    layer: MemoryLayer,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    const { log } = (await this.logCtx(args, "forget", true)).for(
      this.forget
    );
    if (!isMemoryLayer(layer)) {
      throw new MemoryValidationError(`Unknown memory layer "${String(layer)}"`);
    }
    return this.serialize(async () => {
      const records = await this.records(layer, sessionId, ...args);
      const match = records.find((entry) => entry.id === id);
      if (!match) {
        throw new MemoryNotFoundError(`Unknown memory record "${id}"`);
      }
      await this.removeRecord(match, sessionId, ...args);
      log.info(`Forgot ${layer} memory record`, { id });
      return match;
    });
  }

  /**
   * @description Build a complete snapshot of all three layers for a session
   * @summary Working entries are ordered by creation time and split by target;
   * project and cross-session entries are read from persistence. The snapshot
   * carries a digest of every entry's id, content and revision.
   * @param {string} sessionId - session to snapshot.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySnapshot>} the snapshot.
   * @throws {MemoryValidationError} when no session id is supplied.
   * @throws {MemoryError} when persistence fails.
   */
  async snapshot(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySnapshot> {
    const { log } = (await this.logCtx(args, "snapshot", true)).for(
      this.snapshot
    );
    if (!sessionId) {
      throw new MemoryValidationError("A memory snapshot requires a session id");
    }
    const working = [...(this.working.get(sessionId) ?? [])].sort(
      (left, right) => left.createdAt - right.createdAt
    );
    const user = working.filter((entry) => entry.target === "user");
    const memory = working.filter((entry) => entry.target === "memory");
    const project = await withChosenSkills(
      (await this.persisted("project", ...args)).map(toRecord),
      sessionId,
      ...args
    );
    const crossSession = await withChosenSkills(
      (await this.persisted("cross-session", ...args)).map(toRecord),
      sessionId,
      ...args
    );
    const snapshot: MemorySnapshot = {
      sessionId,
      revision: digestJson({
        working: working.map((entry) => [entry.id, entry.content, entry.revision]),
        project: project.map((entry) => [entry.id, entry.content, entry.revision]),
        crossSession: crossSession.map((entry) => [
          entry.id,
          entry.content,
          entry.revision,
        ]),
      }),
      generatedAt: new Date().toISOString(),
      working: {
        user,
        memory,
        userText: projectText(user),
        memoryText: projectText(memory),
      },
      project: { entries: project, text: projectText(project) },
      crossSession: {
        entries: crossSession,
        text: projectText(crossSession),
      },
    };
    log.debug("Built memory snapshot", {
      sessionId,
      working: working.length,
      project: project.length,
      crossSession: crossSession.length,
    });
    return snapshot;
  }

  /**
   * @description List the skill records of a persisted layer
   * @summary Skills live only in `project` or `cross-session`; working memory
   * cannot hold them.
   * @param {MemoryPersistedLayer} layer - persisted layer to read.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord[]>} skill records.
   * @throws {MemoryValidationError} when the layer is not persisted.
   */
  async skillEntries(
    layer: MemoryPersistedLayer,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord[]> {
    const { log } = (await this.logCtx(args, "skillEntries", true)).for(
      this.skillEntries
    );
    if (!isPersistedLayer(layer)) {
      throw new MemoryValidationError(
        `Skills live in the project or cross-session layer, not "${String(layer)}"`
      );
    }
    const records = (await this.records(layer, undefined, ...args)).filter(
      (entry) => entry.kind === "skill"
    );
    log.debug(`Read ${records.length} skill record(s) from ${layer}`);
    return records;
  }

  /**
   * @description Create or update a skill record in a persisted layer
   * @summary Names must be kebab-case and bodies at most 64 KiB. An existing
   * skill with the same name is updated in place with an incremented revision;
   * otherwise a new `skill` entry is created. Serialized with other writes.
   * @param {string} name - kebab-case skill name.
   * @param {string} content - skill body.
   * @param {MemoryPersistedLayer} layer - persisted layer to write.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the saved skill record.
   * @throws {MemoryValidationError} when the name, body, or layer is invalid.
   */
  async saveSkill(
    name: string,
    content: string,
    layer: MemoryPersistedLayer,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    const { log } = (await this.logCtx(args, "saveSkill", true)).for(
      this.saveSkill
    );
    const skillName = requireSkillName(name);
    const body = requireText(content, "content", 64 * 1024);
    if (!isPersistedLayer(layer)) {
      throw new MemoryValidationError(
        `Skills live in the project or cross-session layer, not "${String(layer)}"`
      );
    }
    return this.serialize(async () => {
      const existing = (await this.persisted(layer, ...args)).find(
        (entry) => entry.kind === "skill" && entry.name === skillName
      );
      if (existing) {
        const updated = await this.repo().update(
          new MemoryEntry({
            ...existing,
            content: body,
            revision: existing.revision + 1,
            updatedAt: Date.now(),
          }),
          ...args
        );
        log.info(`Updated ${layer} skill "${skillName}"`, {
          id: updated.id,
        });
        return toRecord(updated);
      }
      const created = await this.repo().create(
        new MemoryEntry({
          id: newMemoryId(),
          layer,
          target: "memory",
          kind: "skill",
          name: skillName,
          content: body,
          importance: "normal",
          branches: [],
          revision: 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
        ...args
      );
      log.info(`Created ${layer} skill "${skillName}"`, { id: created.id });
      return toRecord(created);
    });
  }

  /**
   * @description Find a skill by name across the persisted layers
   * @summary Checks `project` first, then `cross-session`, and returns the first
   * match. A name that exists in both layers resolves to the project copy; the
   * lifecycle service still rejects cross-layer duplicates before renaming.
   * @param {string} name - kebab-case skill name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord | undefined>} the matching skill, or `undefined`.
   */
  async skillEntry(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord | undefined> {
    const skillName = requireSkillName(name);
    for (const layer of ["project", "cross-session"] as const) {
      const entry = (await this.skillEntries(layer, ...args)).find(
        (candidate) => candidate.name === skillName
      );
      if (entry) return entry;
    }
    return undefined;
  }

  /**
   * @description Rename an existing skill in place within one persisted layer
   * @summary Serialized with other writes. Locates the skill in `project` first,
   * then `cross-session`, rejects a name collision in that layer, and bumps the
   * revision. Does not touch the version ledger; callers pair it with
   * {@link MemorySkillLedgerService} to migrate history and aliases.
   * @param {string} name - current skill name.
   * @param {string} newName - requested new name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<{previous: MemoryRecord, record: MemoryRecord}>} the pre- and post-rename records.
   * @throws {MemoryValidationError} when the names are equal or invalid.
   * @throws {MemoryConflictError} when the new name already exists in the layer.
   * @throws {MemoryNotFoundError} when the skill does not exist in either layer.
   */
  async renameSkillEntry(
    name: string,
    newName: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ previous: MemoryRecord; record: MemoryRecord }> {
    const { log } = (await this.logCtx(args, "renameSkillEntry", true)).for(
      this.renameSkillEntry
    );
    const skillName = requireSkillName(name);
    const nextName = requireSkillName(newName);
    if (skillName === nextName) {
      throw new MemoryValidationError(
        `Skill "${skillName}" already has that name`
      );
    }
    return this.serialize(async () => {
      for (const layer of ["project", "cross-session"] as const) {
        const rows = await this.persisted(layer, ...args);
        const existing = rows.find(
          (entry) => entry.kind === "skill" && entry.name === skillName
        );
        if (!existing) continue;
        if (
          rows.some(
            (entry) => entry.kind === "skill" && entry.name === nextName
          )
        ) {
          throw new MemoryConflictError(
            `A ${layer} skill named "${nextName}" already exists`
          );
        }
        const updated = await this.repo().update(
          new MemoryEntry({
            ...existing,
            name: nextName,
            revision: existing.revision + 1,
            updatedAt: Date.now(),
          }),
          ...args
        );
        log.info(`Renamed ${layer} skill "${skillName}" to "${nextName}"`, {
          id: updated.id,
        });
        return { previous: toRecord(existing), record: toRecord(updated) };
      }
      throw new MemoryNotFoundError(`Unknown skill "${skillName}"`);
    });
  }

  /**
   * @description Remove a skill from its persisted layer
   * @summary Serialized with other writes. Searches `project` then
   * `cross-session` and deletes the first match. Returns `undefined` when the
   * skill does not exist, so removal is idempotent for the merge path.
   * @param {string} name - kebab-case skill name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord | undefined>} the removed record, or `undefined`.
   */
  async removeSkillEntry(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord | undefined> {
    const { log } = (await this.logCtx(args, "removeSkillEntry", true)).for(
      this.removeSkillEntry
    );
    const skillName = requireSkillName(name);
    return this.serialize(async () => {
      for (const layer of ["project", "cross-session"] as const) {
        const existing = (await this.persisted(layer, ...args)).find(
          (entry) => entry.kind === "skill" && entry.name === skillName
        );
        if (!existing) continue;
        await this.repo().delete(existing.id, ...args);
        log.info(`Removed ${layer} skill "${skillName}"`, { id: existing.id });
        return toRecord(existing);
      }
      return undefined;
    });
  }

  /**
   * @description Drop all working-memory records for a session
   * @param {string} sessionId - session whose working memory is cleared.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {Promise<void>} completion.
   */
  async clearWorking(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "clearWorking", true)).for(
      this.clearWorking
    );
    this.working.delete(sessionId);
    log.debug("Cleared working memory", { sessionId });
  }

  /**
   * @description Run a write after every previously queued write settles
   * @summary Keeps the queue moving whether the operation succeeds or fails;
   * the returned promise reflects this operation only.
   * @template T Result type of the operation.
   * @param {function(): Promise<T>} operation - write to serialize.
   * @returns {Promise<T>} the operation result.
   */
  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.queue.then(operation, operation);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * @description Lazily resolve the persistence service for {@link MemoryEntry}
   * @returns {ModelService<MemoryEntry>} the model service.
   */
  private repo(): ModelService<MemoryEntry> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        MemoryEntry,
        ModelService<MemoryEntry>
      >(MemoryEntry);
    }
    return this.persistence;
  }

  /**
   * @description Read persisted entries of one layer
   * @summary Maps a missing table to an empty list and wraps other failures in
   * a `MemoryReadError`.
   * @param {MemoryPersistedLayer} layer - layer to read.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryEntry[]>} persisted entries.
   * @throws {MemoryError} when persistence fails for any reason other than not-found.
   */
  private async persisted(
    layer: MemoryPersistedLayer,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryEntry[]> {
    try {
      const rows = await this.repo().findBy("layer", layer, ...args);
      return rows;
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return [];
      throw asMemoryError(
        error,
        `Failed to read ${layer} memory`,
        "MemoryReadError"
      );
    }
  }

  /**
   * @description Locate exactly one entry matching `oldText`
   * @summary Prefers exact content matches over substring matches and fails on
   * ambiguity, so a replace or remove can never hit the wrong entry.
   * @param {MemoryLayer} layer - layer to search.
   * @param {MemoryTarget} target - target file to match.
   * @param {string} oldText - text to match.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the unique match.
   * @throws {MemoryNotFoundError} when no entry matches.
   * @throws {MemoryValidationError} when several entries match.
   */
  private async findUnique(
    layer: MemoryLayer,
    target: MemoryTarget,
    oldText: string,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    const records = (await this.records(layer, sessionId, ...args)).filter(
      (entry) => entry.target === target && matchesOldText(entry, oldText)
    );
    const exact = records.filter((entry) => entry.content === oldText);
    const candidates = exact.length > 0 ? exact : records;
    if (candidates.length === 0) {
      throw new MemoryNotFoundError(
        `No ${layer} ${target} entry matches the supplied oldText`
      );
    }
    if (candidates.length > 1) {
      throw new MemoryValidationError(
        `oldText matches ${candidates.length} ${layer} entries; supply a unique value`
      );
    }
    return candidates[0] as MemoryRecord;
  }

  /**
   * @description Create one entry in the requested layer
   * @summary Working entries are stored in process and get a per-session
   * revision; a working write without a session id is rejected. Persisted
   * entries are created through the model service with revision 1.
   * @param {{ layer: MemoryLayer, target: MemoryTarget, kind: "fact" | "skill", name: string, content: string, importance: MemoryImportance, branches: string[] }} input - entry fields.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the created record.
   * @throws {MemoryValidationError} when a working write has no session id.
   */
  private async createRecord(
    input: {
      layer: MemoryLayer;
      target: MemoryTarget;
      kind: "fact" | "skill";
      name: string;
      content: string;
      importance: MemoryImportance;
      branches: string[];
    },
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    if (input.layer === "working") {
      if (!sessionId) {
        throw new MemoryValidationError(
          "Working memory writes require a session id"
        );
      }
      const entries = this.working.get(sessionId) ?? [];
      const revision = (this.revisions.get(sessionId) ?? 0) + 1;
      this.revisions.set(sessionId, revision);
      const record: MemoryRecord = {
        id: newMemoryId(),
        layer: "working",
        target: input.target,
        kind: input.kind,
        name: input.name,
        content: input.content,
        importance: input.importance,
        branches: input.branches,
        revision,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      entries.push(record);
      this.working.set(sessionId, entries);
      return record;
    }
    const created = await this.repo().create(
      new MemoryEntry({
        id: newMemoryId(),
        layer: input.layer,
        target: input.target,
        kind: input.kind,
        name: input.name,
        content: input.content,
        importance: input.importance,
        branches: input.branches,
        revision: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
      ...args
    );
    return toRecord(created);
  }

  /**
   * @description Update one existing record
   * @summary Working records are patched in process with a new per-session
   * revision; persisted records are updated through the model service with an
   * incremented revision. Unspecified patch fields are preserved.
   * @param {MemoryRecord} record - record to update.
   * @param {Object} patch - the fields to change (content, importance, branches).
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the updated record.
   * @throws {MemoryNotFoundError} when a working record disappeared mid-update.
   */
  private async updateRecord(
    record: MemoryRecord,
    patch: {
      content?: string;
      importance?: MemoryImportance;
      branches?: string[];
    },
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    if (record.layer === "working") {
      const entries = this.working.get(sessionId ?? "") ?? [];
      const index = entries.findIndex((entry) => entry.id === record.id);
      if (index < 0) {
        throw new MemoryNotFoundError(`Unknown memory record "${record.id}"`);
      }
      const revision = (this.revisions.get(sessionId ?? "") ?? 0) + 1;
      this.revisions.set(sessionId ?? "", revision);
      const next: MemoryRecord = {
        ...record,
        ...(patch.content === undefined ? {} : { content: patch.content }),
        ...(patch.importance === undefined
          ? {}
          : { importance: patch.importance }),
        ...(patch.branches === undefined ? {} : { branches: patch.branches }),
        revision,
        updatedAt: Date.now(),
      };
      entries[index] = next;
      this.working.set(sessionId ?? "", entries);
      return next;
    }
    const updated = await this.repo().update(
      new MemoryEntry({
        id: record.id,
        layer: record.layer,
        target: record.target,
        kind: record.kind,
        name: record.name,
        content: patch.content ?? record.content,
        importance: patch.importance ?? record.importance,
        branches: patch.branches ?? record.branches,
        revision: record.revision + 1,
        createdAt: record.createdAt,
        updatedAt: Date.now(),
      }),
      ...args
    );
    return toRecord(updated);
  }

  /**
   * @description Delete one record
   * @summary Working records are removed from the in-process map; persisted
   * records are deleted through the model service.
   * @param {MemoryRecord} record - record to delete.
   * @param {string} [sessionId] - session id required for working memory.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<void>} completion.
   */
  private async removeRecord(
    record: MemoryRecord,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (record.layer === "working") {
      const entries = this.working.get(sessionId ?? "") ?? [];
      this.working.set(
        sessionId ?? "",
        entries.filter((entry) => entry.id !== record.id)
      );
      return;
    }
    await this.repo().delete(record.id, ...args);
  }
}
