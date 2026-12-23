import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { MemoryEnvironment } from "../../shared/config";
import type {
  MemoryPersistedLayer,
  MemoryRecord,
} from "../../shared/contracts";
import { requireSkillName, requireText } from "../../shared/defaults";
import {
  MemoryNotFoundError,
  MemorySkillConfirmationError,
  MemorySkillEvolutionError,
  MemoryValidationError,
} from "../../shared/errors";
import { LayeredMemoryService } from "./LayeredMemoryService";
import {
  MemorySkillLedgerService,
  type MemorySkillVersionEntry,
} from "./MemorySkillLedgerService";

/**
 * @description Upper bound on the skills one merge call may absorb
 * @summary Guards the confirmation fingerprint and the merged body against an
 * unbounded source list.
 * @const MAX_MERGE_SOURCES
 * @type {number}
 * @category Plugins
 * @memberOf module:harness-memory
 */
const MAX_MERGE_SOURCES = 20;

/**
 * @description One memory-backed skill in the catalog listing
 * @summary A projection of a persisted `skill` entry: its kebab-case name, the
 * persisted layer that holds it, its revision counter and a short description
 * derived from the first non-heading line of the body.
 * @interface MemorySkillSummary
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillSummary {
  /** Kebab-case skill name. */
  name: string;
  /** Layer that holds the skill (`project` or `cross-session`). */
  layer: MemoryPersistedLayer;
  /** Monotonic revision counter of the stored body. */
  revision: number;
  /** First non-heading line of the body, clipped for display. */
  description: string;
}

/**
 * @description Full snapshot of one skill, including its version history
 * @summary Extends {@link MemorySkillSummary} with the stored body and the
 * ordered ledger of {@link MemorySkillVersionEntry} rows, resolving aliases
 * before the read.
 * @interface MemorySkillSnapshot
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillSnapshot extends MemorySkillSummary {
  /** Stored skill body. */
  content: string;
  /** Ledger rows for the skill, oldest first. */
  history: MemorySkillVersionEntry[];
}

/**
 * @description Preview of a rename, holding the confirmation fingerprint
 * @summary Returned by {@link MemorySkillLifecycleService.previewRename}. The
 * caller must echo `token` (or pass `confirmed: true`) to
 * {@link MemorySkillLifecycleService.rename}; the token changes whenever the
 * underlying entry changes, so a stale preview cannot commit.
 * @interface MemorySkillRenamePreview
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillRenamePreview {
  /** Current skill name. */
  from: string;
  /** Requested new name. */
  to: string;
  /** Layer that holds the skill. */
  layer: MemoryPersistedLayer;
  /** Revision the preview was computed from. */
  revision: number;
  /** Leading slice of the current body. */
  contentPreview: string;
  /** Always true; the operation must be confirmed. */
  requiresConfirmation: true;
  /** Fingerprint of the entry state the preview was built from. */
  token: string;
}

/**
 * @description Confirmation input accepted by a rename
 * @summary Supply either the preview `token` or `confirmed: true`; omitting both
 * is rejected with {@link MemorySkillConfirmationError}.
 * @interface MemorySkillRenameInput
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillRenameInput {
  /** Fingerprint returned by the matching preview call. */
  token?: string;
  /** Explicit confirmation when no token is supplied. */
  confirmed?: boolean;
}

/**
 * @description Preview of a merge, holding the combined body and fingerprint
 * @summary Returned by {@link MemorySkillLifecycleService.previewMerge}. The
 * `token` covers the survivor and every absorbed entry, so a merge confirmed
 * from a stale preview fails closed.
 * @interface MemorySkillMergePreview
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillMergePreview {
  /** Skill that survives the merge. */
  target: string;
  /** Skills that are absorbed and removed. */
  sources: string[];
  /** Layer shared by the target and every source. */
  layer: MemoryPersistedLayer;
  /** Body assembled from the target and the distinct source bodies. */
  mergedContent: string;
  /** Always true; the operation must be confirmed. */
  requiresConfirmation: true;
  /** Fingerprint of the target and source states the preview was built from. */
  token: string;
}

/**
 * @description Confirmation input accepted by a merge
 * @summary Supply the preview `token` or `confirmed: true` to commit, and an
 * optional `content` to override the assembled body.
 * @interface MemorySkillMergeInput
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillMergeInput {
  /** Replacement body for the survivor; defaults to the assembled body. */
  content?: string;
  /** Fingerprint returned by the matching preview call. */
  token?: string;
  /** Explicit confirmation when no token is supplied. */
  confirmed?: boolean;
}

/**
 * @description Result of a committed merge
 * @summary Pairs the saved survivor record with the preview that authorized it,
 * so the caller can report exactly what was merged.
 * @interface MemorySkillMergeResult
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySkillMergeResult {
  /** Saved survivor skill record. */
  record: MemoryRecord;
  /** Preview, including its fingerprint, that authorized the merge. */
  preview: MemorySkillMergePreview;
}

function describe(record: MemoryRecord): string {
  const first = record.content
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => line !== "" && !line.startsWith("#"));
  return first === undefined ? "" : first.slice(0, 240);
}

function asLayer(record: MemoryRecord): MemoryPersistedLayer {
  if (record.layer !== "project" && record.layer !== "cross-session") {
    throw new MemoryValidationError(
      `Skills live in the project or cross-session layer, not "${record.layer}"`
    );
  }
  return record.layer;
}

function mergedContent(target: MemoryRecord, sources: MemoryRecord[]): string {
  const blocks: string[] = [target.content];
  const seen = new Set<string>([target.content.trim()]);
  for (const source of sources) {
    const text = source.content.trim();
    if (text === "" || seen.has(text)) continue;
    seen.add(text);
    blocks.push(source.content);
  }
  return blocks.join("\n\n§\n\n");
}

/**
 * @description Rename and merge lifecycle for memory-backed skills
 * @summary Composes {@link LayeredMemoryService} (the persisted `skill` entries)
 * with {@link MemorySkillLedgerService} (the version and alias ledgers) to offer
 * a preview-then-confirm evolution surface. Rename is only allowed when the
 * skill exists in exactly one persisted layer; merge is only allowed within one
 * layer, absorbs at most {@link MAX_MERGE_SOURCES} skills, records aliases for
 * every removed name and defaults to appending the distinct source bodies.
 * Every mutation requires a matching preview fingerprint and is rejected with
 * {@link MemorySkillEvolutionError} when `memory.skills.evolution` is off.
 * @class MemorySkillLifecycleService
 * @extends Service
 * @example
 * ```typescript
 * const lifecycle = Service.get<MemorySkillLifecycleService>(
 *   "harness-memory-skill-lifecycle"
 * );
 * const preview = await lifecycle.previewRename("old-name", "new-name");
 * await lifecycle.rename("old-name", "new-name", { token: preview.token });
 * ```
 */
@service("harness-memory-skill-lifecycle")
export class MemorySkillLifecycleService extends Service {
  @service("harness-memory")
  protected memory!: LayeredMemoryService;

  @service("harness-memory-skill-ledger")
  protected ledger!: MemorySkillLedgerService;

  private evolution?: boolean;

  constructor() {
    super();
  }

  /**
   * @description Allows or refuses rename and merge, over the environment
   * @param {boolean} evolution - value in force.
   * @return {void}
   */
  configure(evolution: boolean): void {
    this.evolution = evolution;
  }

  /**
   * @description List every project and cross-session skill summary
   * @summary Reads both persisted layers and returns one
   * {@link MemorySkillSummary} per skill, sorted by name. A non-persisted layer
   * is rejected by {@link LayeredMemoryService.skillEntries}.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillSummary[]>} the sorted skill summaries.
   * @throws {MemoryValidationError} when a skill lives in a non-persisted layer.
   */
  async catalog(
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillSummary[]> {
    const { log } = (await this.logCtx(args, "catalog", true)).for(
      this.catalog
    );
    const entries = [
      ...(await this.memory.skillEntries("project", ...args)),
      ...(await this.memory.skillEntries("cross-session", ...args)),
    ];
    const summaries = entries
      .map((entry) => ({
        name: entry.name,
        layer: asLayer(entry),
        revision: entry.revision,
        description: describe(entry),
      }))
      .sort((left, right) => left.name.localeCompare(right.name));
    log.debug(`Read ${summaries.length} memory skill(s)`);
    return summaries;
  }

  /**
   * @description Read one skill with its full version history
   * @summary Resolves an alias before reading, so a renamed or merged-away name
   * still returns the surviving skill.
   * @param {string} name - skill name or alias.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillSnapshot>} the skill body and its ordered history.
   * @throws {MemoryNotFoundError} when neither the name nor its alias resolves.
   */
  async snapshot(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillSnapshot> {
    const resolved = await this.ledger.resolveAlias(
      requireSkillName(name),
      ...args
    );
    const entry = await this.requiredEntry(resolved, ...args);
    return {
      name: entry.name,
      layer: asLayer(entry),
      revision: entry.revision,
      description: describe(entry),
      content: entry.content,
      history: await this.ledger.versions(resolved, ...args),
    };
  }

  /**
   * @description Read every recorded alias as a name map
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<Record<string, string>>} alias to current-name pairs.
   */
  async aliases(
    ...args: MaybeContextualArg<any>
  ): Promise<Record<string, string>> {
    return this.ledger.aliases(...args);
  }

  /**
   * @description Describe a pending rename and issue its confirmation token
   * @summary Validates both names, rejects a no-op rename, confirms the skill
   * lives in exactly one persisted layer and that the target name is unused,
   * then fingerprints the entry state. Does not mutate anything.
   * @param {string} from - current skill name.
   * @param {string} to - requested new name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillRenamePreview>} the preview and its token.
   * @throws {MemorySkillEvolutionError} when evolution is disabled by configuration.
   * @throws {MemoryValidationError} when the names are equal, the target exists, or the skill spans layers.
   * @throws {MemoryNotFoundError} when the source skill does not exist.
   */
  async previewRename(
    from: string,
    to: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillRenamePreview> {
    this.assertEvolution();
    const source = requireSkillName(from);
    const target = requireSkillName(to);
    if (source === target) {
      throw new MemoryValidationError(
        `Skill "${source}" already has that name`
      );
    }
    const entry = await this.requiredEntry(source, ...args);
    const layer = asLayer(entry);
    await this.assertSingleLayer(entry.name, ...args);
    const shadow = await this.memory.skillEntry(target, ...args);
    if (shadow) {
      throw new MemoryValidationError(
        `A skill named "${target}" already exists in the ${shadow.layer} layer`
      );
    }
    return {
      from: source,
      to: target,
      layer,
      revision: entry.revision,
      contentPreview: entry.content.slice(0, 240),
      requiresConfirmation: true,
      token: this.ledger.fingerprint([
        entry.id,
        entry.layer,
        entry.name,
        entry.revision,
        entry.content,
      ]),
    };
  }

  /**
   * @description Rename a skill after confirming a matching preview
   * @summary Re-runs the preview to obtain the current token, verifies the
   * caller's confirmation, renames the persisted entry, migrates its versions,
   * records the previous body as a `rename` version and writes the old name as
   * an alias to the new one.
   * @param {string} from - current skill name.
   * @param {string} to - requested new name.
   * @param {MemorySkillRenameInput} [input={}] - confirmation token or flag.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemoryRecord>} the renamed skill record.
   * @throws {MemorySkillConfirmationError} when the token is stale or confirmation is missing.
   * @throws {MemoryValidationError} when the rename cannot be previewed.
   * @throws {MemoryNotFoundError} when the source skill does not exist.
   */
  async rename(
    from: string,
    to: string,
    input: MemorySkillRenameInput = {},
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    const { log } = (await this.logCtx(args, "rename", true)).for(this.rename);
    const preview = await this.previewRename(from, to, ...args);
    this.assertConfirmation(preview.token, input);
    const { previous, record } = await this.memory.renameSkillEntry(
      preview.from,
      preview.to,
      ...args
    );
    await this.ledger.migrateVersions(preview.from, preview.to, ...args);
    await this.ledger.recordVersion(
      preview.to,
      previous.content,
      previous.revision,
      "rename",
      preview.from,
      ...args
    );
    await this.ledger.recordAlias(preview.from, preview.to, ...args);
    log.info(`Renamed memory skill "${preview.from}" to "${preview.to}"`);
    return record;
  }

  /**
   * @description Describe a pending merge and issue its confirmation token
   * @summary Deduplicates and validates the source names, enforces the
   * {@link MAX_MERGE_SOURCES} bound, rejects a source that is also the target,
   * requires the target and every source to share one persisted layer, and
   * fingerprints all involved entries. Does not mutate anything.
   * @param {string} target - skill that survives the merge.
   * @param {string[]} sources - the read-only list of skills to absorb and remove.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillMergePreview>} the preview, assembled body and token.
   * @throws {MemorySkillEvolutionError} when evolution is disabled by configuration.
   * @throws {MemoryValidationError} when the source list is empty, too large, overlaps the target, or mixes layers.
   * @throws {MemoryNotFoundError} when the target or a source skill does not exist.
   */
  async previewMerge(
    target: string,
    sources: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillMergePreview> {
    this.assertEvolution();
    const targetName = requireSkillName(target);
    const names = [...new Set(sources.map((name) => requireSkillName(name)))];
    if (names.length === 0) {
      throw new MemoryValidationError("select at least one skill to merge");
    }
    if (names.length > MAX_MERGE_SOURCES) {
      throw new MemoryValidationError(
        `at most ${MAX_MERGE_SOURCES} skills can be merged at once`
      );
    }
    if (names.includes(targetName)) {
      throw new MemoryValidationError(
        "the survivor skill cannot also be in the absorbed list"
      );
    }
    const targetEntry = await this.requiredEntry(targetName, ...args);
    const layer = asLayer(targetEntry);
    const sourceEntries: MemoryRecord[] = [];
    for (const name of names) {
      const entry = await this.requiredEntry(name, ...args);
      if (asLayer(entry) !== layer) {
        throw new MemoryValidationError(
          `Cannot merge the ${entry.layer} skill "${name}" into the ${layer} skill "${targetName}"; merge within one layer`
        );
      }
      sourceEntries.push(entry);
    }
    return {
      target: targetName,
      sources: names,
      layer,
      mergedContent: mergedContent(targetEntry, sourceEntries),
      requiresConfirmation: true,
      token: this.ledger.fingerprint([
        targetEntry.id,
        targetEntry.layer,
        targetEntry.revision,
        targetEntry.content,
        ...sourceEntries
          .map((entry) => [
            entry.id,
            entry.layer,
            entry.revision,
            entry.content,
          ])
          .sort((left, right) =>
            String(left[0]).localeCompare(String(right[0]))
          ),
      ]),
    };
  }

  /**
   * @description Merge skills into a survivor after confirming a matching preview
   * @summary Re-runs the preview, verifies confirmation, records the target and
   * each source body in the version ledger, migrates the sources' versions,
   * removes each source entry, writes aliases from every removed name to the
   * target, and saves the assembled (or caller-supplied) body on the survivor.
   * @param {string} target - skill that survives the merge.
   * @param {string[]} sources - the read-only list of skills to absorb and remove.
   * @param {MemorySkillMergeInput} [input={}] - confirmation token or flag and optional body override.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to persistence.
   * @returns {Promise<MemorySkillMergeResult>} the saved survivor and the authorizing preview.
   * @throws {MemorySkillConfirmationError} when the token is stale or confirmation is missing.
   * @throws {MemoryValidationError} when the content override is invalid or the merge cannot be previewed.
   * @throws {MemoryNotFoundError} when the target or a source skill does not exist.
   */
  async merge(
    target: string,
    sources: readonly string[],
    input: MemorySkillMergeInput = {},
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySkillMergeResult> {
    const { log } = (await this.logCtx(args, "merge", true)).for(this.merge);
    const preview = await this.previewMerge(target, sources, ...args);
    this.assertConfirmation(preview.token, input);
    const content =
      input.content === undefined
        ? preview.mergedContent
        : requireText(input.content, "content", 64 * 1024);
    const targetEntry = await this.requiredEntry(preview.target, ...args);
    await this.ledger.recordVersion(
      preview.target,
      targetEntry.content,
      targetEntry.revision,
      "merge",
      preview.sources.join(", "),
      ...args
    );
    for (const name of preview.sources) {
      const source = await this.requiredEntry(name, ...args);
      await this.ledger.migrateVersions(name, preview.target, ...args);
      await this.ledger.recordVersion(
        preview.target,
        source.content,
        source.revision,
        "merge",
        `merged from ${name}`,
        ...args
      );
      await this.memory.removeSkillEntry(name, ...args);
      await this.ledger.recordAlias(name, preview.target, ...args);
    }
    const record = await this.memory.saveSkill(
      preview.target,
      content,
      preview.layer,
      ...args
    );
    log.info(
      `Merged memory skills ${preview.sources.join(", ")} into "${preview.target}"`
    );
    return { record, preview };
  }

  private assertEvolution(): void {
    if (!(this.evolution ?? MemoryEnvironment.memory.skills.evolution)) {
      throw new MemorySkillEvolutionError(
        "Memory skill evolution is disabled by configuration"
      );
    }
  }

  private assertConfirmation(
    expectedToken: string,
    input: { token?: string; confirmed?: boolean }
  ): void {
    if (input.token !== undefined) {
      if (input.token !== expectedToken) {
        throw new MemorySkillConfirmationError(
          "The skill changed since the preview; preview again before confirming"
        );
      }
      return;
    }
    if (input.confirmed === true) return;
    throw new MemorySkillConfirmationError(
      "Skill evolution requires a preview confirmation token; call the preview endpoint first"
    );
  }

  private async requiredEntry(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemoryRecord> {
    const entry = await this.memory.skillEntry(name, ...args);
    if (!entry) throw new MemoryNotFoundError(`Unknown skill "${name}"`);
    return entry;
  }

  private async assertSingleLayer(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const layers: MemoryPersistedLayer[] = [];
    for (const layer of ["project", "cross-session"] as const) {
      const found = (await this.memory.skillEntries(layer, ...args)).some(
        (entry) => entry.name === name
      );
      if (found) layers.push(layer);
    }
    if (layers.length > 1) {
      throw new MemoryValidationError(
        `Skill "${name}" exists in more than one layer (${layers.join(", ")}); resolve the duplicate before renaming`
      );
    }
  }
}
