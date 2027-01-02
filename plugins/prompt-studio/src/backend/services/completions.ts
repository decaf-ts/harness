/**
 * @module harness-prompt-studio/backend/services/completions
 * @description Completion reads, rating, archive, deletion and variant history of Prompt Studio,
 * owned by `PromptStudioService`.
 * @summary One module owns the filtered and paged completion list, the per-ref rating counts, the
 * rating and archive patch, the deletion of one completion or all of a prompt (keeping cost rows
 * and version `usedAt`), and the version list of a variant. Search, rating, ref and archived view
 * run here over every stored completion of the prompt and together; every write announces the
 * prompt on the `PromptStudio` update source.
 */
import { PROMPT_STUDIO_LIMITS } from "../../shared/constants.js";
import {
  PROMPT_STUDIO_RATINGS,
  type PromptStudioCompletionPage,
  type PromptStudioCompletionView,
  type PromptStudioCostTotal,
  type PromptStudioDeletedCount,
  type PromptStudioRating,
  type PromptStudioRatingCount,
  type PromptStudioRatingCounts,
  type PromptStudioVariantVersion,
} from "../../shared/contracts.js";
import {
  PromptStudioConflictError,
  PromptStudioNotFoundError,
  PromptStudioValidationError,
} from "../../shared/errors.js";
import { PromptStudioCompletion } from "../../shared/models/PromptStudioCompletion.js";
import { PromptStudioPrompt } from "../../shared/models/PromptStudioPrompt.js";
import { PromptStudioVersion } from "../../shared/models/PromptStudioVersion.js";
import { emitPromptStudioChanged } from "../updates/PromptStudioSource.js";
import { isPlainObject, messageVariantIds } from "../validation.js";
import type { PromptStudioService } from "./PromptStudioService.js";

/** Raw filter query values, validated by {@link listCompletions}. */
export interface PromptStudioCompletionFilterInput {
  rating?: unknown;
  search?: unknown;
  ref?: unknown;
  archived?: unknown;
}

function zeroCounts(): PromptStudioRatingCount {
  return { great: 0, good: 0, neutral: 0, bad: 0 };
}

function isRating(value: unknown): value is PromptStudioRating {
  return typeof value === "string" && (PROMPT_STUDIO_RATINGS as readonly string[]).includes(value);
}

function isArchived(row: PromptStudioCompletion): boolean {
  return row.archivedAt !== undefined && row.archivedAt !== null;
}

/** Positive integer query value; absent or empty falls back, anything else answers `400`. */
export function parsePositive(value: unknown, name: string, fallback: number, max?: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    throw new PromptStudioValidationError(`${name} must be a positive integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || (max !== undefined && parsed > max)) {
    throw new PromptStudioValidationError(
      max !== undefined
        ? `${name} must be a positive integer up to ${max}`
        : `${name} must be a positive integer`
    );
  }
  return parsed;
}

/** One or more grades from the `rating` query; every value must be one of the four grades. */
export function parseRatings(value: unknown): PromptStudioRating[] {
  if (value === undefined || value === null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const ratings: PromptStudioRating[] = [];
  for (const entry of raw) {
    if (!isRating(entry)) {
      throw new PromptStudioValidationError(
        "rating must be one of great, good, neutral or bad"
      );
    }
    if (!ratings.includes(entry)) ratings.push(entry);
  }
  return ratings;
}

/** `archived` view switch: only `true` or `false`; absent selects the active list. */
export function parseArchived(value: unknown): boolean {
  if (value === undefined) return false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new PromptStudioValidationError("archived must be true or false");
}

/** Optional text query (`search`, `ref`); absent or empty disables the filter. */
export function parseText(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new PromptStudioValidationError(`${name} must be a string`);
  }
  return value.length ? value : undefined;
}

/** Refs of a completion: the variant or dataset item id of every frozen fragment. */
function refIdsOf(row: PromptStudioCompletion): string[] {
  const ids: string[] = [];
  for (const fragment of row.fragments ?? []) {
    if (typeof fragment?.refId === "string" && fragment.refId.length && !ids.includes(fragment.refId)) {
      ids.push(fragment.refId);
    }
  }
  return ids;
}

/**
 * @description List the completions of a prompt with search, grades, ref and archive view
 * @summary All filters apply together over every stored completion of the prompt; the page holds
 * `limit` newest rows, ordered by creation time and id. `total` counts every matching row, while
 * `allTotal`, `costs` and `unpricedCount` cover every completion of the prompt, archived ones
 * included and filters ignored.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} promptId - the prompt.
 * @param {unknown} pageQuery - `page` query value.
 * @param {unknown} limitQuery - `limit` query value (at most 100).
 * @param {PromptStudioCompletionFilterInput} filters - `rating`, `search`, `ref` and `archived`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioCompletionPage>} rows, totals and cost sums.
 */
export async function listCompletions(
  studio: PromptStudioService,
  promptId: string,
  pageQuery: unknown,
  limitQuery: unknown,
  filters: PromptStudioCompletionFilterInput = {},
  ...args: any[]
): Promise<PromptStudioCompletionPage> {
  await studio.requirePromptRow(promptId, ...args);
  const page = parsePositive(pageQuery, "page", 1);
  const limit = parsePositive(
    limitQuery,
    "limit",
    PROMPT_STUDIO_LIMITS.completionsPage,
    PROMPT_STUDIO_LIMITS.completionsPageMax
  );
  const ratings = parseRatings(filters?.rating);
  const archived = parseArchived(filters?.archived);
  const search = parseText(filters?.search, "search");
  const ref = parseText(filters?.ref, "ref");
  const all = (await studio.completionsForPrompt(promptId, ...args)).sort(
    (left, right) => right.createdAt - left.createdAt || right.id.localeCompare(left.id)
  );
  const costsByCurrency = new Map<string, number>();
  for (const row of all) {
    if (
      row.priceKnown !== true ||
      typeof row.cost !== "number" ||
      !Number.isFinite(row.cost) ||
      typeof row.currency !== "string" ||
      !row.currency.length
    ) {
      continue;
    }
    costsByCurrency.set(row.currency, (costsByCurrency.get(row.currency) ?? 0) + row.cost);
  }
  const costs: PromptStudioCostTotal[] = [...costsByCurrency.entries()]
    .map(([currency, cost]) => ({ currency, cost }))
    .sort((left, right) => left.currency.localeCompare(right.currency));
  const unpricedCount = all.filter(
    (row) => row.status === "done" && row.priceKnown !== true
  ).length;
  const needle = search?.toLowerCase();
  const matching = all.filter((row) => {
    if (isArchived(row) !== archived) return false;
    if (ratings.length && (!row.rating || !ratings.includes(row.rating))) return false;
    if (needle !== undefined && !(row.output ?? "").toLowerCase().includes(needle)) return false;
    if (ref !== undefined && !String(row.refs ?? "").split("|").includes(ref)) return false;
    return true;
  });
  const start = (page - 1) * limit;
  return {
    rows: matching.slice(start, start + limit).map((row) => studio.completionView(row)),
    total: matching.length,
    allTotal: all.length,
    costs,
    unpricedCount,
  };
}

/**
 * @description Rating counts of every ref id of a prompt's completions
 * @summary One entry per variant or dataset item id used by any completion of the prompt
 * (archived ones included), with the count of rated completions per grade; unrated completions
 * count nowhere, so a ref with only unrated completions carries zeroes.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} promptId - the prompt.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioRatingCounts>} counts by ref id.
 */
export async function ratingsForPrompt(
  studio: PromptStudioService,
  promptId: string,
  ...args: any[]
): Promise<PromptStudioRatingCounts> {
  await studio.requirePromptRow(promptId, ...args);
  const rows = await studio.completionsForPrompt(promptId, ...args);
  const counts: PromptStudioRatingCounts = {};
  for (const row of rows) {
    for (const refId of refIdsOf(row)) {
      if (!Object.prototype.hasOwnProperty.call(counts, refId)) counts[refId] = zeroCounts();
      if (row.rating && isRating(row.rating)) counts[refId][row.rating] += 1;
    }
  }
  return counts;
}

/**
 * @description Read one completion with its frozen fields
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} id - the completion id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioCompletionView>} the stored completion; `404` when unknown.
 */
export async function getCompletion(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<PromptStudioCompletionView> {
  const row = await studio.readCompletion(id, ...args);
  if (!row) throw new PromptStudioNotFoundError(`Unknown completion "${id}"`);
  return studio.completionView(row);
}

/**
 * @description Store a rating (`null` clears) or the archive state of one completion
 * @summary Runs in the per-completion queue shared with the run writes, so a rating or archive
 * pressed on a running completion never overwrites the run's final write and the run never drops
 * the person's patch. `rating` must be one of the four grades or `null`; `archived` must be a
 * boolean (`true` sets `archivedAt`, `false` clears it). Any other value answers `400` and stores
 * nothing. Only the fields this patch owns (`rating`, `archivedAt`, `updatedAt`) change on the
 * row read inside the queue. A stored change announces the prompt on the `PromptStudio` update
 * source.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} id - the completion id.
 * @param {unknown} input - patch body with `rating` and/or `archived`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioCompletionView>} the stored completion.
 */
export async function patchCompletion(
  studio: PromptStudioService,
  id: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioCompletionView> {
  return studio.withCompletionQueue(id, async () => {
    const row = await studio.readCompletion(id, ...args);
    if (!row) throw new PromptStudioNotFoundError(`Unknown completion "${id}"`);
    if (!isPlainObject(input)) {
      throw new PromptStudioValidationError("The request body must be an object");
    }
    const requested = input as Record<string, unknown>;
    const hasRating = Object.prototype.hasOwnProperty.call(requested, "rating");
    const hasArchived = Object.prototype.hasOwnProperty.call(requested, "archived");
    let nextRating: PromptStudioRating | null | undefined;
    if (hasRating) {
      if (requested.rating === null) {
        nextRating = null;
      } else if (isRating(requested.rating)) {
        nextRating = requested.rating;
      } else {
        throw new PromptStudioValidationError(
          "rating must be one of great, good, neutral or bad, or null"
        );
      }
    }
    let nextArchivedAt: number | null | undefined;
    if (hasArchived) {
      if (typeof requested.archived !== "boolean") {
        throw new PromptStudioValidationError("archived must be a boolean");
      }
      nextArchivedAt = requested.archived ? (row.archivedAt ?? Date.now()) : null;
    }
    if (!hasRating && !hasArchived) return studio.completionView(row);
    const next = new PromptStudioCompletion({
      ...row,
      ...(hasRating ? { rating: nextRating as PromptStudioRating } : {}),
      ...(hasArchived ? { archivedAt: nextArchivedAt as number } : {}),
      updatedAt: Date.now(),
    });
    const updated = await studio.updateCompletion(next, ...args);
    emitPromptStudioChanged(updated.promptId);
    return studio.completionView(updated);
  });
}

/**
 * @description Delete one finished completion, keeping its cost row and version `usedAt`
 * @summary Runs in the per-completion queue shared with the run writes. A queued or running
 * completion answers `409` and is kept; an unknown id answers `404`.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} id - the completion id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<void>}
 */
export async function deleteCompletion(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<void> {
  await studio.withCompletionQueue(id, async () => {
    const row = await studio.readCompletion(id, ...args);
    if (!row) throw new PromptStudioNotFoundError(`Unknown completion "${id}"`);
    if (row.status === "queued" || row.status === "running") {
      throw new PromptStudioConflictError(
        `Completion "${id}" is ${row.status} and cannot be deleted`
      );
    }
    await studio.deleteRow(PromptStudioCompletion, id, ...args);
    emitPromptStudioChanged(row.promptId);
  });
}

/**
 * @description Delete every completion of a prompt
 * @summary Refused whole with `409` (nothing deleted) while any completion of the prompt is
 * queued or running; cost rows and the versions' `usedAt` stay. Every deletion runs in the
 * per-completion queue shared with the run writes. An unknown prompt answers `404`.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} promptId - the prompt.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDeletedCount>} how many completions were deleted.
 */
export async function deletePromptCompletions(
  studio: PromptStudioService,
  promptId: string,
  ...args: any[]
): Promise<PromptStudioDeletedCount> {
  await studio.requirePromptRow(promptId, ...args);
  const rows = await studio.completionsForPrompt(promptId, ...args);
  if (rows.some((row) => row.status === "queued" || row.status === "running")) {
    throw new PromptStudioConflictError(
      "The prompt has a queued or running completion"
    );
  }
  let deleted = 0;
  for (const row of rows) {
    await studio.withCompletionQueue(row.id, async () => {
      const current = await studio.readCompletion(row.id, ...args);
      if (!current) return;
      await studio.deleteRow(PromptStudioCompletion, row.id, ...args);
      deleted += 1;
    });
  }
  if (deleted) emitPromptStudioChanged(promptId);
  return { deleted };
}

/**
 * @description List every version of a variant, newest first
 * @summary Each version carries its `number`, `body` and `usedAt`; an id that is neither a
 * variant of a stored prompt nor the owner of a stored version answers `404`.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} variantId - the variant id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioVariantVersion[]>} versions, newest first.
 */
export async function variantVersions(
  studio: PromptStudioService,
  variantId: string,
  ...args: any[]
): Promise<PromptStudioVariantVersion[]> {
  const stored = (await studio.select<PromptStudioVersion>(PromptStudioVersion, ...args))
    .filter((version) => version.ownerId === variantId)
    .sort((left, right) => right.number - left.number || left.id.localeCompare(right.id));
  if (!stored.length) {
    const prompts = await studio.select<PromptStudioPrompt>(PromptStudioPrompt, ...args);
    const known = prompts.some((prompt) =>
      messageVariantIds(prompt.messages ?? []).includes(variantId)
    );
    if (!known) throw new PromptStudioNotFoundError(`Unknown variant "${variantId}"`);
  }
  return stored.map((version) => ({
    id: version.id,
    number: version.number,
    body: version.body ?? "",
    ...(version.usedAt !== undefined && version.usedAt !== null
      ? { usedAt: version.usedAt }
      : {}),
  }));
}
