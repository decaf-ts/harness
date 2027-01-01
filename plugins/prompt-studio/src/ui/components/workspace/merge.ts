/**
 * @module harness-prompt-studio/ui/components/workspace/merge
 * @description Three-way merge of a Prompt Studio prompt document between the last saved snapshot
 * (base), the local draft and a server view.
 * @summary Blocks merge by identity across both messages (a block moved by one side and edited by
 * the other appears once, in the moved message, with the edit); variants merge by id; texts and
 * variables merge by key. A side that did not change an item takes the other side's add, delete or
 * edit. A move between messages counts as an edit of the block. When both sides changed the same
 * variant text since the base, the local text stays in the variant and the server text is kept as
 * a new non-active variant of the same block, reported as a notice, unless the block already keeps
 * that server text among its variants. A block or variant deleted on one side and edited (or
 * moved) on the other, its variant text included, is kept with the edit in both directions and
 * reported as a notice.
 */
import type {
  PromptStudioBlock,
  PromptStudioMessage,
  PromptStudioPromptView,
  PromptStudioVariant,
} from "../../../shared/contracts";
import { setOwnProperty } from "../../../shared/own";
import { cloneMessages, copyVariables, pruneDocumentTexts, type IPromptDraft } from "./document";

/** Document parts merged three ways. */
export interface PromptStudioDocumentParts {
  messages: PromptStudioMessage[];
  texts: Record<string, string>;
  variables: Record<string, string>;
}

/** What a merge or replay resolved without losing data. */
export type PromptStudioMergeNoticeKind =
  | "variant-conflict"
  | "edit-kept"
  | "delete-reverted"
  | "recovered-variant"
  | "item-conflict"
  | "affix-conflict"
  | "item-deleted"
  | "item-backup-kept";

/** One conflict resolved by a merge or a dataset replay, shown to the person as a notice. */
export interface PromptStudioMergeNotice {
  /** `variant-conflict`: both sides edited the same variant text; `edit-kept`: an edit from
   * this tab beat a delete made elsewhere; `delete-reverted`: a delete made here was reverted by
   * an edit made elsewhere; `recovered-variant`: an unsaved draft was replayed over a server
   * document changed elsewhere and its text was kept as a non-active variant; `item-conflict`:
   * a stale dataset item edit was kept as a new version beside the other tab's text;
   * `affix-conflict`: another tab changed the dataset prefix or suffix meanwhile, so the stored
   * value was kept instead of overwriting it; `item-deleted`: the item was deleted elsewhere, so
   * its unsaved text could not be stored; `item-backup-kept`: a replayed draft met a newer server
   * text or another draft, so the server text stayed current. */
  readonly kind: PromptStudioMergeNoticeKind;
  /** Block whose variant or presence was resolved (prompt document notices). */
  readonly blockId?: string;
  /** Variant edited on both sides or deleted against an edit, when the block itself survived. */
  readonly variantId?: string;
  /** New non-active variant that keeps the server text of a variant text conflict. */
  readonly newVariantId?: string;
  /** Dataset whose item or affix conflicted (dataset notices). */
  readonly datasetId?: string;
  /** Item whose stale text was kept as a new version (dataset notices). */
  readonly itemId?: string;
  /** Text or affix value kept for the person when a draft could not be stored. */
  readonly text?: string;
}

/**
 * @description Translation key of one merge or replay notice
 * @param {PromptStudioMergeNotice} notice - the notice shown on screen.
 * @return {string} the i18n key of its text.
 * @function promptStudioNoticeKey
 */
export function promptStudioNoticeKey(notice: PromptStudioMergeNotice): string {
  if (notice.kind === "variant-conflict") return "harness.promptStudio.merge.variantConflict";
  if (notice.kind === "edit-kept") return "harness.promptStudio.merge.editKept";
  if (notice.kind === "recovered-variant") return "harness.promptStudio.merge.recoveredVariant";
  if (notice.kind === "item-conflict") return "harness.promptStudio.merge.itemConflict";
  if (notice.kind === "affix-conflict") return "harness.promptStudio.merge.affixConflict";
  if (notice.kind === "item-deleted") return "harness.promptStudio.merge.itemDeleted";
  if (notice.kind === "item-backup-kept") return "harness.promptStudio.merge.itemBackupKept";
  return "harness.promptStudio.merge.deleteReverted";
}

/** Merged document with the conflicts resolved on the way. */
export interface PromptStudioMergedDocument extends PromptStudioDocumentParts {
  /** Conflicts resolved by keeping both sides' data. */
  readonly notices: readonly PromptStudioMergeNotice[];
}

/** One block inside one of the messages of a role. */
interface IRoledBlock {
  readonly role: PromptStudioMessage["role"];
  readonly block: PromptStudioBlock;
}

/**
 * @description Merge the local draft over a server view using the last saved snapshot as base.
 * @summary A side that did not change an item takes the other side's add, delete or edit; a block
 * is merged by its id across both messages, so a move on one side against an edit on the other
 * keeps one block in the moved message. Both sides changing the same variant text keeps the local
 * text in the variant and appends the server text as a new non-active variant of the same block.
 * A block or variant (or its text) edited on one side and deleted on the other is kept with the
 * edit, in both directions. Every conflict resolved without losing data is reported in `notices`.
 * @param {PromptStudioDocumentParts} base - last document confirmed by the server.
 * @param {PromptStudioDocumentParts} local - current local draft.
 * @param {PromptStudioDocumentParts} server - document received from the server.
 * @return {PromptStudioMergedDocument} merged document with local changes kept and its notices.
 * @function mergePromptDocument
 */
export function mergePromptDocument(
  base: PromptStudioDocumentParts,
  local: PromptStudioDocumentParts,
  server: PromptStudioDocumentParts
): PromptStudioMergedDocument {
  const baseTexts = base.texts ?? {};
  const localTexts = local.texts ?? {};
  const serverTexts = server.texts ?? {};
  const baseMessages = base.messages ?? [];
  const localMessages = local.messages ?? [];
  const serverMessages = server.messages ?? [];
  const notices: PromptStudioMergeNotice[] = [];

  const baseMap = flattenBlocks(baseMessages);
  const localMap = flattenBlocks(localMessages);
  const serverMap = flattenBlocks(serverMessages);

  const roles: PromptStudioMessage["role"][] = [];
  for (const message of [...localMessages, ...serverMessages, ...baseMessages]) {
    if (!roles.includes(message.role)) roles.push(message.role);
  }

  const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...serverMap.keys()]);
  const mergedBlocks = new Map<string, PromptStudioBlock>();
  const roleById = new Map<string, PromptStudioMessage["role"]>();

  for (const id of ids) {
    const baseEntry = baseMap.get(id);
    const localEntry = localMap.get(id);
    const serverEntry = serverMap.get(id);
    const localChanged = entryChanged(localEntry, baseEntry, localTexts, baseTexts);
    const serverChanged = entryChanged(serverEntry, baseEntry, serverTexts, baseTexts);
    const item = mergeBlock(
      baseEntry?.block,
      localEntry?.block,
      serverEntry?.block,
      baseTexts,
      localTexts,
      serverTexts,
      localChanged,
      serverChanged
    );
    if (!item) continue;
    if (baseEntry && localEntry && !serverEntry) {
      if (localChanged) notices.push({ kind: "edit-kept", blockId: id });
    } else if (baseEntry && !localEntry && serverEntry) {
      if (serverChanged) notices.push({ kind: "delete-reverted", blockId: id });
    } else if (baseEntry && localEntry && serverEntry) {
      notices.push(...variantDeleteNotices(id, baseEntry, localEntry, serverEntry, baseTexts, localTexts, serverTexts));
    }
    mergedBlocks.set(id, item);
    roleById.set(id, decideRole(baseEntry?.role, localEntry?.role, serverEntry?.role));
  }

  const variantOwner = new Map<string, string>();
  for (const [blockId, block] of mergedBlocks) {
    for (const variant of block.variants ?? []) variantOwner.set(variant.id, blockId);
  }

  const addedTexts: Array<{ id: string; value: string }> = [];
  const addedById = new Map<string, string>();
  const textsOfBlock = (block: PromptStudioBlock): Set<string> => {
    const values = new Set<string>();
    for (const variant of block.variants ?? []) {
      const value = addedById.has(variant.id)
        ? addedById.get(variant.id)
        : mergedTextValue(baseTexts, localTexts, serverTexts, variant.id);
      if (value !== undefined) values.add(value);
    }
    return values;
  };
  for (const variantId of [...variantOwner.keys()]) {
    if (!hasOwn(localTexts, variantId) || !hasOwn(serverTexts, variantId)) continue;
    const baseValue = hasOwn(baseTexts, variantId) ? baseTexts[variantId] : undefined;
    const localValue = localTexts[variantId];
    const serverValue = serverTexts[variantId];
    const localTextChanged = localValue !== baseValue;
    const serverTextChanged = serverValue !== baseValue;
    if (!localTextChanged || !serverTextChanged || localValue === serverValue) continue;
    const owner = mergedBlocks.get(variantOwner.get(variantId)!);
    if (!owner) continue;
    // The block already keeps the server text in another variant: adding a conflict variant would
    // only duplicate the same wording, so nothing is lost by skipping it.
    if (textsOfBlock(owner).has(serverValue)) continue;
    const taken = new Set<string>([
      ...variantOwner.keys(),
      ...Object.keys(baseTexts),
      ...Object.keys(localTexts),
      ...Object.keys(serverTexts),
      ...addedTexts.map((entry) => entry.id),
    ]);
    const newVariantId = freshVariantId(taken);
    owner.variants = [...(owner.variants ?? []), { id: newVariantId }];
    variantOwner.set(newVariantId, owner.id);
    addedTexts.push({ id: newVariantId, value: serverValue });
    addedById.set(newVariantId, serverValue);
    notices.push({
      kind: "variant-conflict",
      blockId: owner.id,
      variantId,
      newVariantId,
    });
  }

  const messages: PromptStudioMessage[] = roles.map((role) => {
    const present = new Set<string>();
    for (const [id, assigned] of roleById) {
      if (assigned === role && mergedBlocks.has(id)) present.add(id);
    }
    const order = mergeOrder(
      idsOfRole(baseMessages, role),
      idsOfRole(localMessages, role),
      idsOfRole(serverMessages, role),
      present
    );
    return {
      role,
      blocks: order.map((id) => mergedBlocks.get(id)!).filter(Boolean),
    };
  });

  const texts = mergeTexts(baseTexts, localTexts, serverTexts, new Set(variantOwner.keys()));
  for (const entry of addedTexts) setOwnProperty(texts, entry.id, entry.value);
  return {
    messages,
    texts,
    variables: mergeRecord(base.variables ?? {}, local.variables ?? {}, server.variables ?? {}),
    notices,
  };
}

/** Three-way pick of one value: unchanged sides take the changed side; both changed means local. */
function pick<T>(base: T | undefined, local: T | undefined, server: T | undefined): T | undefined {
  const localChanged = !sameValue(local, base);
  if (!localChanged) return sameValue(server, base) ? base : server;
  return local;
}

/** Blocks of every message by id, with the role of their message. */
function flattenBlocks(messages: readonly PromptStudioMessage[]): Map<string, IRoledBlock> {
  const map = new Map<string, IRoledBlock>();
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (!map.has(block.id)) map.set(block.id, { role: message.role, block });
    }
  }
  return map;
}

/** Ids of the blocks of one message role, in order. */
function idsOfRole(messages: readonly PromptStudioMessage[], role: PromptStudioMessage["role"]): string[] {
  return (messages.find((message) => message.role === role)?.blocks ?? []).map((block) => block.id);
}

/**
 * Message role a surviving block belongs to. A move by one side wins over the other side's
 * untouched role; when both sides moved the same block to different messages the local move wins.
 */
function decideRole(
  baseRole: PromptStudioMessage["role"] | undefined,
  localRole: PromptStudioMessage["role"] | undefined,
  serverRole: PromptStudioMessage["role"] | undefined
): PromptStudioMessage["role"] {
  if (localRole && serverRole) {
    if (localRole === serverRole) return localRole;
    if (baseRole) {
      const localMoved = localRole !== baseRole;
      const serverMoved = serverRole !== baseRole;
      if (localMoved && !serverMoved) return localRole;
      if (serverMoved && !localMoved) return serverRole;
    }
    return localRole;
  }
  return localRole ?? serverRole ?? baseRole ?? "user";
}

/** Notices of a variant deleted on one side and edited on the other, inside a surviving block. */
function variantDeleteNotices(
  blockId: string,
  baseEntry: IRoledBlock,
  localEntry: IRoledBlock,
  serverEntry: IRoledBlock,
  baseTexts: Readonly<Record<string, string>>,
  localTexts: Readonly<Record<string, string>>,
  serverTexts: Readonly<Record<string, string>>
): PromptStudioMergeNotice[] {
  const baseVariants = mapById(baseEntry.block.variants ?? []);
  const localVariants = mapById(localEntry.block.variants ?? []);
  const serverVariants = mapById(serverEntry.block.variants ?? []);
  const notices: PromptStudioMergeNotice[] = [];
  const ids = new Set([
    ...baseVariants.keys(),
    ...localVariants.keys(),
    ...serverVariants.keys(),
  ]);
  for (const variantId of ids) {
    const base = baseVariants.get(variantId);
    if (!base) continue;
    const local = localVariants.get(variantId);
    const server = serverVariants.get(variantId);
    if (local && !server) {
      if (variantChanged(local, base, localTexts, baseTexts)) {
        notices.push({ kind: "edit-kept", blockId, variantId });
      }
    } else if (!local && server) {
      if (variantChanged(server, base, serverTexts, baseTexts)) {
        notices.push({ kind: "delete-reverted", blockId, variantId });
      }
    }
  }
  return notices;
}

/** Variant id not used by any variant or text of the document. */
function freshVariantId(taken: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const id = `var-${Math.random().toString(36).slice(2, 10)}`;
    if (!taken.has(id)) return id;
  }
  let index = 1;
  while (taken.has(`var-conflict-${index}`)) index++;
  return `var-conflict-${index}`;
}

/** Deep equality for the plain JSON shapes of a prompt document. */
function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length && left.every((entry, index) => sameValue(entry, right[index]))
    );
  }
  if (
    left !== null &&
    right !== null &&
    typeof left === "object" &&
    typeof right === "object" &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = Object.keys(leftRecord);
    return (
      keys.length === Object.keys(rightRecord).length &&
      keys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(rightRecord, key) &&
          sameValue(leftRecord[key], rightRecord[key])
      )
    );
  }
  return false;
}

/** Own-property check for a string-keyed record. */
function hasOwn(target: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** Copy of a keyed string record, keeping own entries such as `__proto__`. */
function mergeRecord(
  base: Readonly<Record<string, string>>,
  local: Readonly<Record<string, string>>,
  server: Readonly<Record<string, string>>
): Record<string, string> {
  const out: Record<string, string> = {};
  const names = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(server)]);
  for (const name of names) {
    const value = pick(
      hasOwn(base, name) ? base[name] : undefined,
      hasOwn(local, name) ? local[name] : undefined,
      hasOwn(server, name) ? server[name] : undefined
    );
    if (value !== undefined) setOwnProperty(out, name, value);
  }
  return out;
}

/**
 * Merge of the variant texts. Only variants present in the merged messages keep a text: a text
 * whose variant or block is gone is dropped, and a text whose side deleted it while the merged
 * document still keeps the variant takes the other side's text (its edit included).
 */
function mergeTexts(
  base: Readonly<Record<string, string>>,
  local: Readonly<Record<string, string>>,
  server: Readonly<Record<string, string>>,
  variantIds: ReadonlySet<string>
): Record<string, string> {
  const out: Record<string, string> = {};
  const names = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(server)]);
  for (const name of names) {
    if (!variantIds.has(name)) continue;
    const value = mergedTextValue(base, local, server, name);
    if (value !== undefined) setOwnProperty(out, name, value);
  }
  return out;
}

/** Merged text of one variant id, before conflict variants are appended. */
function mergedTextValue(
  base: Readonly<Record<string, string>>,
  local: Readonly<Record<string, string>>,
  server: Readonly<Record<string, string>>,
  name: string
): string | undefined {
  const localHas = hasOwn(local, name);
  const serverHas = hasOwn(server, name);
  if (!localHas && !serverHas) return undefined;
  if (!localHas) return server[name];
  if (!serverHas) return local[name];
  return pick(hasOwn(base, name) ? base[name] : undefined, local[name], server[name]);
}

/** Text stored for a variant id, or `undefined` when the map has no entry for it. */
function textOf(texts: Readonly<Record<string, string>>, id: string): string | undefined {
  return hasOwn(texts, id) ? texts[id] : undefined;
}

/** Whether a side changed a variant: its fields or the text stored under its id. */
function variantChanged(
  variant: PromptStudioVariant | undefined,
  base: PromptStudioVariant | undefined,
  texts: Readonly<Record<string, string>>,
  baseTexts: Readonly<Record<string, string>>
): boolean {
  if (!sameValue(variant, base)) return true;
  if (!variant) return false;
  return !sameValue(textOf(texts, variant.id), textOf(baseTexts, variant.id));
}

/** Whether a side changed a block: its fields, its variants or the text of any of its variants. */
function blockChanged(
  block: PromptStudioBlock | undefined,
  base: PromptStudioBlock | undefined,
  texts: Readonly<Record<string, string>>,
  baseTexts: Readonly<Record<string, string>>
): boolean {
  if (!sameValue(block, base)) return true;
  if (!block) return false;
  return (block.variants ?? []).some(
    (variant) => !sameValue(textOf(texts, variant.id), textOf(baseTexts, variant.id))
  );
}

/**
 * Whether a side changed a block entry: it moved to another message role, or its block changed.
 * A move counts like an edit, so a move against a delete keeps the block with a notice.
 */
function entryChanged(
  entry: IRoledBlock | undefined,
  baseEntry: IRoledBlock | undefined,
  texts: Readonly<Record<string, string>>,
  baseTexts: Readonly<Record<string, string>>
): boolean {
  if (entry?.role !== baseEntry?.role) return true;
  return blockChanged(entry?.block, baseEntry?.block, texts, baseTexts);
}

/** Merge of two keyed lists with order; the merge callback decides each item's presence and content. */
function mergeList<T extends { id: string }>(
  base: readonly T[],
  local: readonly T[],
  server: readonly T[],
  mergeItem: (b: T | undefined, l: T | undefined, s: T | undefined) => T | undefined
): T[] {
  const baseMap = mapById(base);
  const localMap = mapById(local);
  const serverMap = mapById(server);
  const merged = new Map<string, T>();
  const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...serverMap.keys()]);
  for (const id of ids) {
    const item = mergeItem(baseMap.get(id), localMap.get(id), serverMap.get(id));
    if (item !== undefined) merged.set(id, item);
  }
  const order = mergeOrder(
    base.map((item) => item.id),
    local.map((item) => item.id),
    server.map((item) => item.id),
    new Set(merged.keys())
  );
  return order.map((id) => merged.get(id)!).filter(Boolean);
}

/** Items of a list by id. */
function mapById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items ?? []) map.set(item.id, item);
  return map;
}

/**
 * Order of the merged list. A side that reordered shared items wins when the other side did not;
 * both reordered means local wins. Items added by either side are inserted next to their neighbours
 * in that side's list.
 */
function mergeOrder(
  baseIds: readonly string[],
  localIds: readonly string[],
  serverIds: readonly string[],
  present: ReadonlySet<string>
): string[] {
  const baseSet = new Set(baseIds);
  const localSet = new Set(localIds);
  const serverSet = new Set(serverIds);
  const localReordered = !sameValue(
    localIds.filter((id) => baseSet.has(id)),
    baseIds.filter((id) => localSet.has(id))
  );
  const serverReordered = !sameValue(
    serverIds.filter((id) => baseSet.has(id)),
    baseIds.filter((id) => serverSet.has(id))
  );
  const reference = localReordered ? localIds : serverReordered ? serverIds : baseIds;
  const order: string[] = [];
  for (const id of reference) {
    if (present.has(id) && !order.includes(id)) order.push(id);
  }
  const inserted = new Set<string>();
  const insertFrom = (sideIds: readonly string[]): void => {
    const sideSet = new Set(sideIds);
    for (let index = 0; index < sideIds.length; index++) {
      const id = sideIds[index];
      if (!present.has(id) || order.includes(id)) continue;
      let placed = false;
      for (let previous = index - 1; previous >= 0 && !placed; previous--) {
        const at = order.indexOf(sideIds[previous]);
        if (at >= 0) {
          let position = at + 1;
          while (
            position < order.length &&
            inserted.has(order[position]) &&
            !sideSet.has(order[position])
          ) {
            position++;
          }
          order.splice(position, 0, id);
          placed = true;
        }
      }
      for (let next = index + 1; next < sideIds.length && !placed; next++) {
        const at = order.indexOf(sideIds[next]);
        if (at >= 0) {
          let position = at;
          while (
            position > 0 &&
            inserted.has(order[position - 1]) &&
            !sideSet.has(order[position - 1])
          ) {
            position--;
          }
          order.splice(position, 0, id);
          placed = true;
        }
      }
      if (!placed) order.push(id);
      inserted.add(id);
    }
  };
  insertFrom(localIds);
  insertFrom(serverIds);
  return order;
}

/**
 * Merge of one block: presence, fields and nested variants. Its variants' texts count as part of
 * the block, so an edit to a text against a delete of the block on the other side keeps the block
 * and the edit, in both directions.
 */
function mergeBlock(
  base: PromptStudioBlock | undefined,
  local: PromptStudioBlock | undefined,
  server: PromptStudioBlock | undefined,
  baseTexts: Readonly<Record<string, string>>,
  localTexts: Readonly<Record<string, string>>,
  serverTexts: Readonly<Record<string, string>>,
  localChanged: boolean,
  serverChanged: boolean
): PromptStudioBlock | undefined {
  if (!localChanged && !serverChanged) return base ? cloneBlock(base) : undefined;
  if (localChanged && !serverChanged) return local ? cloneBlock(local) : undefined;
  if (!localChanged && serverChanged) return server ? cloneBlock(server) : undefined;
  if (!local && !server) return undefined;
  if (!local) return cloneBlock(server!);
  if (!server) return cloneBlock(local);
  if (!base) return cloneBlock(local);
  const merged: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(server)]);
  for (const key of keys) {
    if (key === "variants") continue;
    const value = pick(
      (base as unknown as Record<string, unknown>)[key],
      (local as unknown as Record<string, unknown>)[key],
      (server as unknown as Record<string, unknown>)[key]
    );
    if (value !== undefined) merged[key] = value;
  }
  const variants = mergeList(base.variants ?? [], local.variants ?? [], server.variants ?? [], (b, l, s) =>
    mergeVariant(b, l, s, baseTexts, localTexts, serverTexts)
  );
  merged["variants"] = variants;
  const currentActive = merged["activeId"];
  const activeId =
    typeof currentActive === "string" && variants.some((variant) => variant.id === currentActive)
      ? currentActive
      : (variants[0]?.id ?? "");
  merged["activeId"] = activeId;
  return merged as unknown as PromptStudioBlock;
}

/**
 * Merge of one variant: presence and fields. The text stored under its id counts as part of it,
 * so an edited text against a delete of the variant on the other side keeps the variant with the
 * edit, in both directions.
 */
function mergeVariant(
  base: PromptStudioVariant | undefined,
  local: PromptStudioVariant | undefined,
  server: PromptStudioVariant | undefined,
  baseTexts: Readonly<Record<string, string>>,
  localTexts: Readonly<Record<string, string>>,
  serverTexts: Readonly<Record<string, string>>
): PromptStudioVariant | undefined {
  const localChanged = variantChanged(local, base, localTexts, baseTexts);
  const serverChanged = variantChanged(server, base, serverTexts, baseTexts);
  if (!localChanged && !serverChanged) return base ? { ...base } : undefined;
  if (localChanged && !serverChanged) return local ? { ...local } : undefined;
  if (!localChanged && serverChanged) return server ? { ...server } : undefined;
  if (!local && !server) return undefined;
  if (!local) return { ...server! };
  if (!server) return { ...local };
  if (!base) return { ...local };
  const name = pick(base.name, local.name, server.name);
  const merged: PromptStudioVariant = { ...local };
  if (name === undefined) delete merged.name;
  else merged.name = name;
  return merged;
}

/** Deep copy of one block. */
function cloneBlock(block: PromptStudioBlock): PromptStudioBlock {
  return {
    ...block,
    variants: (block.variants ?? []).map((variant) => ({ ...variant })),
  };
}

/**
 * @description Merges a server view into a draft. With `keepDrafts` the messages, texts and
 * prompt variables merge three ways between the last server-confirmed snapshot (base), the local
 * draft and the reloaded view: a side that did not change an item takes the other side's add,
 * delete or edit, and both changed means local wins. With `keepFields` the dirty params,
 * provider/model and notes also win. A view carrying an older revision than the one already
 * known is ignored.
 * @param {IPromptDraft} state - draft to update in place.
 * @param {PromptStudioPromptView} view - reloaded server view.
 * @param {{ keepDrafts: boolean; keepFields: boolean }} options - what keeps the local changes.
 * @return {readonly PromptStudioMergeNotice[]} conflicts resolved by keeping both sides.
 * @function applyServerView
 */
export function applyServerView(
  state: IPromptDraft,
  view: PromptStudioPromptView,
  options: { keepDrafts: boolean; keepFields: boolean }
): readonly PromptStudioMergeNotice[] {
  if (
    typeof view.revision === "number" &&
    typeof state.revision === "number" &&
    view.revision < state.revision
  ) {
    return [];
  }
  const savedMessagesBefore = state.savedMessages;
  const savedTextsBefore = state.savedTexts;
  const savedVariablesBefore = state.savedVariables;
  const serverMessages = cloneMessages(view.messages ?? []);
  const serverTexts = copyVariables(view.texts ?? {});
  const serverVariables = copyVariables(view.variables ?? {});
  state.view = view;
  state.revision = view.revision;
  let notices: readonly PromptStudioMergeNotice[] = [];
  if (!options.keepDrafts) {
    state.messages = serverMessages;
    state.texts = serverTexts;
    state.variables = serverVariables;
  } else {
    const merged = mergePromptDocument(
      {
        messages: savedMessagesBefore,
        texts: savedTextsBefore,
        variables: savedVariablesBefore,
      },
      { messages: state.messages, texts: state.texts, variables: state.variables },
      { messages: serverMessages, texts: serverTexts, variables: serverVariables }
    );
    state.messages = merged.messages;
    state.texts = merged.texts;
    state.variables = merged.variables;
    notices = merged.notices;
  }
  state.savedMessages = serverMessages;
  state.savedTexts = serverTexts;
  state.savedVariables = serverVariables;
  pruneDocumentTexts(state);
  if (options.keepFields) {
    const params: Record<string, unknown> = { ...((view.params ?? {}) as Record<string, unknown>) };
    const dirtyParams = new Set<string>();
    for (const key of state.dirtyParams) {
      if (Object.prototype.hasOwnProperty.call(state.params, key)) params[key] = state.params[key];
      else delete params[key];
      dirtyParams.add(key);
    }
    state.params = params;
    state.dirtyParams = dirtyParams;
  } else {
    state.params = { ...((view.params ?? {}) as Record<string, unknown>) };
    state.dirtyParams = new Set();
  }
  if (!options.keepFields || !state.dirtyModel) {
    state.provider = view.provider ?? "";
    state.model = view.model ?? "";
    state.dirtyModel = false;
  }
  if (!options.keepFields || !state.dirtyNotes) {
    state.notes = view.notes ?? "";
    state.dirtyNotes = false;
  }
  return notices;
}
