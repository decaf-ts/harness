/**
 * @module harness-prompt-studio/backend/services/datasets
 * @description Dataset and item operations of Prompt Studio, owned by `PromptStudioService`.
 * @summary One module holds every read and write of the dataset and item tables: dataset
 * creation, view with token statistics and using prompts, rename/affix patch, deletion (refused
 * while a data block uses it), bulk item deletion, item creation and patch under the same version
 * rule as variants, and item deletion (updating the active item of data blocks and refused while
 * a live batch completion holds the item).
 */
import { randomUUID } from "node:crypto";
import { PROMPT_STUDIO_LIMITS } from "../../shared/constants.js";
import type {
  PromptStudioDatasetPromptRef,
  PromptStudioDatasetSummary,
  PromptStudioDatasetView,
  PromptStudioDeletedCount,
  PromptStudioItemView,
} from "../../shared/contracts.js";
import {
  PromptStudioConflictError,
  PromptStudioNotFoundError,
  PromptStudioTooLargeError,
} from "../../shared/errors.js";
import { PromptStudioDataset } from "../../shared/models/PromptStudioDataset.js";
import { PromptStudioItem } from "../../shared/models/PromptStudioItem.js";
import { PromptStudioPrompt } from "../../shared/models/PromptStudioPrompt.js";
import { PromptStudioVersion } from "../../shared/models/PromptStudioVersion.js";
import { promptStudioTokenCount } from "../../shared/tokens.js";
import {
  validateDatasetCreateInput,
  validateDatasetPatchInput,
  validateItemCreateInput,
  validateItemPatchInput,
} from "../validation.js";
import type { PromptStudioService } from "./PromptStudioService.js";

function identifier(): string {
  return randomUUID();
}

function itemsOfDataset(items: PromptStudioItem[], datasetId: string): PromptStudioItem[] {
  return items
    .filter((item) => item.datasetId === datasetId)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
}

function usesDataset(prompt: PromptStudioPrompt, datasetId: string): boolean {
  for (const message of prompt.messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.kind === "data" && block.datasetId === datasetId) return true;
    }
  }
  return false;
}

async function promptRefsUsing(
  studio: PromptStudioService,
  datasetId: string,
  ...args: any[]
): Promise<PromptStudioDatasetPromptRef[]> {
  const prompts = await studio.select<PromptStudioPrompt>(PromptStudioPrompt, ...args);
  return prompts
    .filter((prompt) => usesDataset(prompt, datasetId))
    .map((prompt) => ({ id: prompt.id, name: prompt.name }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
}

async function itemView(
  studio: PromptStudioService,
  item: PromptStudioItem,
  ...args: any[]
): Promise<PromptStudioItemView> {
  const version = await studio.latestVersion(item.id, ...args);
  return {
    id: item.id,
    datasetId: item.datasetId,
    ...(item.name !== undefined ? { name: item.name } : {}),
    order: item.order,
    text: version?.body ?? "",
    version: version?.number ?? 1,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

async function datasetView(
  studio: PromptStudioService,
  dataset: PromptStudioDataset,
  ...args: any[]
): Promise<PromptStudioDatasetView> {
  const items = itemsOfDataset(
    await studio.select<PromptStudioItem>(PromptStudioItem, ...args),
    dataset.id
  );
  const views: PromptStudioItemView[] = [];
  for (const item of items) views.push(await itemView(studio, item, ...args));
  const tokens = views.map((item) => promptStudioTokenCount(item.text)).sort((a, b) => a - b);
  const sum = tokens.reduce((total, value) => total + value, 0);
  const averageTokenCount = tokens.length ? Math.round(sum / tokens.length) : 0;
  let medianTokenCount = 0;
  if (tokens.length) {
    const middle = Math.floor(tokens.length / 2);
    medianTokenCount =
      tokens.length % 2 === 1
        ? tokens[middle]
        : Math.round((tokens[middle - 1] + tokens[middle]) / 2);
  }
  return {
    id: dataset.id,
    projectId: dataset.projectId,
    name: dataset.name,
    prefix: dataset.prefix ?? "",
    suffix: dataset.suffix ?? "",
    createdAt: dataset.createdAt,
    updatedAt: dataset.updatedAt,
    itemCount: views.length,
    items: views,
    averageTokenCount,
    medianTokenCount,
    prompts: await promptRefsUsing(studio, dataset.id, ...args),
  };
}

async function requireDataset(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<PromptStudioDataset> {
  const row = await studio.readRow<PromptStudioDataset>(PromptStudioDataset, id, ...args);
  if (!row) throw new PromptStudioNotFoundError(`Unknown dataset "${id}"`);
  return row;
}

async function generatedDatasetName(
  studio: PromptStudioService,
  projectId: string,
  ...args: any[]
): Promise<string> {
  const rows = (
    await studio.select<PromptStudioDataset>(PromptStudioDataset, ...args)
  ).filter((row) => row.projectId === projectId);
  const taken = new Set(rows.map((row) => row.name.trim().toLowerCase()));
  for (let n = 1; ; n += 1) {
    const candidate = `Dataset ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * @description List the datasets of a project with their item counts
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} projectId - project id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDatasetSummary[]>} the datasets, oldest first.
 */
export async function listDatasets(
  studio: PromptStudioService,
  projectId: string,
  ...args: any[]
): Promise<PromptStudioDatasetSummary[]> {
  await studio.ensureProject(projectId, ...args);
  const datasets = (await studio.select<PromptStudioDataset>(PromptStudioDataset, ...args))
    .filter((dataset) => dataset.projectId === projectId)
    .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
  const items = await studio.select<PromptStudioItem>(PromptStudioItem, ...args);
  return datasets.map((dataset) => ({
    id: dataset.id,
    projectId: dataset.projectId,
    name: dataset.name,
    prefix: dataset.prefix ?? "",
    suffix: dataset.suffix ?? "",
    createdAt: dataset.createdAt,
    updatedAt: dataset.updatedAt,
    itemCount: items.filter((item) => item.datasetId === dataset.id).length,
  }));
}

/**
 * @description Create a dataset in a project
 * @summary A name absent from the body is generated (`Dataset N`, unique in the project); prefix
 * and suffix start empty when absent.
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} projectId - project id (404 when unknown).
 * @param {unknown} input - body with the optional `name`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDatasetView>} the created dataset.
 */
export async function createDataset(
  studio: PromptStudioService,
  projectId: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioDatasetView> {
  await studio.ensureProject(projectId, ...args);
  const requested = validateDatasetCreateInput(input);
  const name =
    requested.name ?? (await generatedDatasetName(studio, projectId, ...args));
  const now = Date.now();
  const created = await studio.repo(PromptStudioDataset).create(
    new PromptStudioDataset({
      id: `dataset-${identifier()}`,
      projectId,
      name,
      prefix: requested.prefix ?? "",
      suffix: requested.suffix ?? "",
      createdAt: now,
      updatedAt: now,
    }),
    ...(args as [])
  );
  return datasetView(studio, created as PromptStudioDataset, ...args);
}

/**
 * @description Read one dataset with its items, token statistics and using prompts
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} id - dataset id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDatasetView>} the dataset view.
 */
export async function getDataset(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<PromptStudioDatasetView> {
  const dataset = await requireDataset(studio, id, ...args);
  return datasetView(studio, dataset, ...args);
}

/**
 * @description Store the name, prefix and suffix of a dataset
 * @summary A `baseUpdatedAt` naming a dataset `updatedAt` that changed meanwhile answers
 * `409` and stores nothing, so a stale tab never overwrites a newer affix. The stored
 * `updatedAt` always moves forward.
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} id - dataset id.
 * @param {unknown} input - body with `name`, `prefix`, `suffix` and/or `baseUpdatedAt`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDatasetView>} the updated dataset.
 */
export async function patchDataset(
  studio: PromptStudioService,
  id: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioDatasetView> {
  const found = await requireDataset(studio, id, ...args);
  const patch = validateDatasetPatchInput(input);
  return studio.withProjectQueue(found.projectId, async () => {
    const row = await requireDataset(studio, id, ...args);
    if (patch.baseUpdatedAt !== undefined && patch.baseUpdatedAt !== row.updatedAt) {
      throw new PromptStudioConflictError(
        "The dataset changed meanwhile; reload it and try again"
      );
    }
    const next = new PromptStudioDataset({
      ...row,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.prefix !== undefined ? { prefix: patch.prefix } : {}),
      ...(patch.suffix !== undefined ? { suffix: patch.suffix } : {}),
      updatedAt: Math.max(Date.now(), (row.updatedAt ?? 0) + 1),
    });
    const updated = await studio.repo(PromptStudioDataset).update(next, ...(args as []));
    return datasetView(studio, updated as PromptStudioDataset, ...args);
  });
}

/**
 * @description Delete a dataset, its items and their versions
 * @summary Refused with `409` naming the prompts when a data block of any prompt uses it;
 * completions keep their frozen texts.
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} id - dataset id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<void>}
 */
export async function deleteDataset(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<void> {
  const found = await requireDataset(studio, id, ...args);
  await studio.withProjectQueue(found.projectId, async () => {
    const row = await requireDataset(studio, id, ...args);
    const using = await promptRefsUsing(studio, id, ...args);
    if (using.length) {
      throw new PromptStudioConflictError(
        `Dataset "${row.name}" is used by prompts: ${using
          .map((prompt) => `"${prompt.name}"`)
          .join(", ")}`
      );
    }
    const items = itemsOfDataset(
      await studio.select<PromptStudioItem>(PromptStudioItem, ...args),
      id
    );
    const itemIds = new Set(items.map((item) => item.id));
    const versions = (
      await studio.select<PromptStudioVersion>(PromptStudioVersion, ...args)
    ).filter((version) => itemIds.has(version.ownerId));
    for (const version of versions) {
      await studio.deleteRow(PromptStudioVersion, version.id, ...args);
    }
    for (const item of items) {
      await studio.deleteRow(PromptStudioItem, item.id, ...args);
    }
    await studio.deleteRow(PromptStudioDataset, id, ...args);
  });
}

/**
 * @description Delete every item of a dataset and their versions, keeping the dataset
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} id - dataset id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDeletedCount>} how many items were deleted.
 */
export async function deleteDatasetItems(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<PromptStudioDeletedCount> {
  const found = await requireDataset(studio, id, ...args);
  return studio.withProjectQueue(found.projectId, async () => {
    await requireDataset(studio, id, ...args);
    const items = itemsOfDataset(
      await studio.select<PromptStudioItem>(PromptStudioItem, ...args),
      id
    );
    const itemIds = new Set(items.map((item) => item.id));
    const versions = (
      await studio.select<PromptStudioVersion>(PromptStudioVersion, ...args)
    ).filter((version) => itemIds.has(version.ownerId));
    for (const version of versions) {
      await studio.deleteRow(PromptStudioVersion, version.id, ...args);
    }
    for (const item of items) {
      await studio.deleteRow(PromptStudioItem, item.id, ...args);
    }
    return { deleted: items.length };
  });
}

/**
 * @description Create an item of a dataset at the top of its list with its first text version
 * @summary Answers `413` for a text over 200000 characters or when the dataset already has 500
 * items; `400` for a non-string field; `404` for an unknown dataset.
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} datasetId - dataset id.
 * @param {unknown} input - body with the optional `text` and `name`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioItemView>} the created item.
 */
export async function createItem(
  studio: PromptStudioService,
  datasetId: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioItemView> {
  const found = await requireDataset(studio, datasetId, ...args);
  const body = validateItemCreateInput(input);
  if (body.text !== undefined && body.text.length > PROMPT_STUDIO_LIMITS.itemTextMax) {
    throw new PromptStudioTooLargeError(
      `Item text must be at most ${PROMPT_STUDIO_LIMITS.itemTextMax} characters`
    );
  }
  return studio.withProjectQueue(found.projectId, async () => {
    await requireDataset(studio, datasetId, ...args);
    const items = itemsOfDataset(
      await studio.select<PromptStudioItem>(PromptStudioItem, ...args),
      datasetId
    );
    if (items.length >= PROMPT_STUDIO_LIMITS.datasetItemsMax) {
      throw new PromptStudioTooLargeError(
        `A dataset keeps at most ${PROMPT_STUDIO_LIMITS.datasetItemsMax} items`
      );
    }
    const order =
      body.order ?? (items.length ? Math.min(...items.map((item) => item.order)) - 1 : 0);
    const id = `item-${identifier()}`;
    const now = Date.now();
    const created = await studio.repo(PromptStudioItem).create(
      new PromptStudioItem({
        id,
        datasetId,
        ...(body.name !== undefined ? { name: body.name } : {}),
        order,
        createdAt: now,
        updatedAt: now,
      }),
      ...(args as [])
    );
    await studio.saveVersionRow(id, body.text ?? "", ...args);
    return itemView(studio, created as PromptStudioItem, ...args);
  });
}

/**
 * @description Store the text and name of an item
 * @summary Text follows the version rule of variants: an unchanged text reuses the head version,
 * a changed used head creates the next version and a changed unused head is overwritten in place.
 * A stale base (`baseVersion` naming a head version that changed meanwhile, or `baseUpdatedAt`
 * naming an item `updatedAt` that changed meanwhile, with a body differing from the sent text)
 * never overwrites the head: the text is stored as a new version instead, keeping both edits,
 * and the answered item carries `conflict: true`. The stored `updatedAt` always moves forward.
 * `413` for a text over 200000 characters.
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} id - item id.
 * @param {unknown} input - body with `text`, `name`, `baseVersion` and/or `baseUpdatedAt`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioItemView>} the updated item, with `conflict: true` when a stale
 * base created a new version.
 */
export async function patchItem(
  studio: PromptStudioService,
  id: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioItemView> {
  const found = await studio.readRow<PromptStudioItem>(PromptStudioItem, id, ...args);
  if (!found) throw new PromptStudioNotFoundError(`Unknown item "${id}"`);
  const patch = validateItemPatchInput(input);
  if (patch.text !== undefined && patch.text.length > PROMPT_STUDIO_LIMITS.itemTextMax) {
    throw new PromptStudioTooLargeError(
      `Item text must be at most ${PROMPT_STUDIO_LIMITS.itemTextMax} characters`
    );
  }
  const dataset = await requireDataset(studio, found.datasetId, ...args);
  return studio.withProjectQueue(dataset.projectId, async () => {
    const row = await studio.readRow<PromptStudioItem>(PromptStudioItem, id, ...args);
    if (!row) throw new PromptStudioNotFoundError(`Unknown item "${id}"`);
    const updatedAt = Math.max(Date.now(), (row.updatedAt ?? 0) + 1);
    const next = new PromptStudioItem({
      ...row,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      updatedAt,
    });
    const updated = await studio.repo(PromptStudioItem).update(next, ...(args as []));
    let conflict = false;
    if (patch.text !== undefined) {
      const head = await studio.latestVersion(id, ...args);
      const staleByVersion =
        patch.baseVersion !== undefined &&
        head !== undefined &&
        head.number !== patch.baseVersion;
      const staleByRevision =
        patch.baseUpdatedAt !== undefined &&
        head !== undefined &&
        row.updatedAt !== patch.baseUpdatedAt;
      const staleBase =
        (staleByVersion || staleByRevision) &&
        head !== undefined &&
        (head.body ?? "") !== patch.text;
      if (staleBase && head) {
        conflict = true;
        await studio.repo(PromptStudioVersion).create(
          new PromptStudioVersion({
            id: `version-${identifier()}`,
            ownerId: id,
            number: head.number + 1,
            body: patch.text,
            createdAt: updatedAt,
            updatedAt,
          }),
          ...(args as [])
        );
      } else {
        await studio.saveVersionRow(id, patch.text, ...args);
      }
    }
    const view = await itemView(studio, updated as PromptStudioItem, ...args);
    return conflict ? { ...view, conflict: true } : view;
  });
}

/**
 * @description Delete an item and its versions
 * @summary Refused with `409` while a queued or running batch completion holds the item. When a
 * data block had it as its active item, the first remaining item of the dataset becomes active.
 * @param {PromptStudioService} studio - owner of the tables.
 * @param {string} id - item id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<void>}
 */
export async function deleteItem(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<void> {
  const found = await studio.readRow<PromptStudioItem>(PromptStudioItem, id, ...args);
  if (!found) throw new PromptStudioNotFoundError(`Unknown item "${id}"`);
  const dataset = await requireDataset(studio, found.datasetId, ...args);
  const removed = await studio.withProjectQueue(dataset.projectId, async () => {
    const item = await studio.readRow<PromptStudioItem>(PromptStudioItem, id, ...args);
    if (!item) throw new PromptStudioNotFoundError(`Unknown item "${id}"`);
    const completions = await studio.allCompletions(...args);
    const held = completions.some(
      (completion) =>
        !!completion.batchId &&
        (completion.status === "queued" || completion.status === "running") &&
        (completion.fragments ?? []).some((fragment) => fragment.refId === item.id)
    );
    if (held) {
      throw new PromptStudioConflictError(
        "A queued or running batch completion holds this item"
      );
    }
    await studio.deleteRow(PromptStudioItem, item.id, ...args);
    const versions = (
      await studio.select<PromptStudioVersion>(PromptStudioVersion, ...args)
    ).filter((version) => version.ownerId === item.id);
    for (const version of versions) {
      await studio.deleteRow(PromptStudioVersion, version.id, ...args);
    }
    const remaining = itemsOfDataset(
      await studio.select<PromptStudioItem>(PromptStudioItem, ...args),
      item.datasetId
    );
    return { datasetId: item.datasetId, itemId: item.id, firstRemaining: remaining[0]?.id };
  });
  // Prompts that had the deleted item as their data block's active item take the first remaining
  // one. This runs after the dataset queue: a prompt of the same project waits on that same queue.
  if (!removed.firstRemaining) return;
  const prompts = await studio.select<PromptStudioPrompt>(PromptStudioPrompt, ...args);
  for (const prompt of prompts) {
    if (!usesDataset(prompt, removed.datasetId)) continue;
    const holdsActive = (prompt.messages ?? []).some((message) =>
      (message.blocks ?? []).some(
        (block) =>
          block.kind === "data" &&
          block.datasetId === removed.datasetId &&
          block.activeId === removed.itemId
      )
    );
    if (!holdsActive) continue;
    await studio.withProjectQueue(prompt.projectId, async () => {
      const current = await studio.readRow<PromptStudioPrompt>(
        PromptStudioPrompt,
        prompt.id,
        ...args
      );
      if (!current) return;
      let updated = false;
      const nextMessages = (current.messages ?? []).map((message) => ({
        role: message.role,
        blocks: (message.blocks ?? []).map((block) => {
          if (
            block.kind === "data" &&
            block.datasetId === removed.datasetId &&
            block.activeId === removed.itemId
          ) {
            updated = true;
            return { ...block, activeId: removed.firstRemaining as string };
          }
          return block;
        }),
      }));
      if (!updated) return;
      await studio.repo(PromptStudioPrompt).update(
        new PromptStudioPrompt({
          ...current,
          messages: nextMessages,
          revision: current.revision + 1,
          updatedAt: Date.now(),
        }),
        ...(args as [])
      );
    });
  }
}
