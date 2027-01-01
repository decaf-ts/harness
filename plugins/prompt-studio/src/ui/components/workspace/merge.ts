/**
 * @module harness-prompt-studio/ui/components/workspace/merge
 * @description Three-way merge of a Prompt Studio prompt document between the last saved snapshot
 * (base), the local draft and a server view.
 * @summary Blocks and variants merge by id; texts and variables merge by key. A side that did
 * not change an item takes the other side's add, delete or edit. When both sides changed the same
 * item the local side wins, so typed text (AC 11) is never lost, and an item another client added
 * is never deleted by a tab that never saw it.
 */
import type {
  PromptStudioBlock,
  PromptStudioMessage,
  PromptStudioVariant,
} from "../../../shared/contracts";
import { setOwnProperty } from "../../../shared/own";

/** Document parts merged three ways. */
export interface PromptStudioDocumentParts {
  messages: PromptStudioMessage[];
  texts: Record<string, string>;
  variables: Record<string, string>;
}

/**
 * @description Merge the local draft over a server view using the last saved snapshot as base.
 * @summary A side that did not change an item takes the other side's add, delete or edit; both
 * changed the same item means the local side wins.
 * @param {PromptStudioDocumentParts} base - last document confirmed by the server.
 * @param {PromptStudioDocumentParts} local - current local draft.
 * @param {PromptStudioDocumentParts} server - document received from the server.
 * @return {PromptStudioDocumentParts} merged document with local changes kept.
 * @function mergePromptDocument
 */
export function mergePromptDocument(
  base: PromptStudioDocumentParts,
  local: PromptStudioDocumentParts,
  server: PromptStudioDocumentParts
): PromptStudioDocumentParts {
  return {
    messages: mergeMessages(base.messages ?? [], local.messages ?? [], server.messages ?? []),
    texts: mergeRecord(base.texts ?? {}, local.texts ?? {}, server.texts ?? {}),
    variables: mergeRecord(base.variables ?? {}, local.variables ?? {}, server.variables ?? {}),
  };
}

/** Three-way pick of one value: unchanged sides take the changed side; both changed means local. */
function pick<T>(base: T | undefined, local: T | undefined, server: T | undefined): T | undefined {
  const localChanged = !sameValue(local, base);
  if (!localChanged) return sameValue(server, base) ? base : server;
  return local;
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

/** Messages of a role in one message list. */
function blocksOf(messages: readonly PromptStudioMessage[], role: string): PromptStudioBlock[] {
  return messages.find((message) => message.role === role)?.blocks ?? [];
}

/** Merge of the message lists, role by role. */
function mergeMessages(
  base: readonly PromptStudioMessage[],
  local: readonly PromptStudioMessage[],
  server: readonly PromptStudioMessage[]
): PromptStudioMessage[] {
  const roles: PromptStudioMessage["role"][] = [];
  for (const message of [...local, ...server, ...base]) {
    if (!roles.includes(message.role)) roles.push(message.role);
  }
  return roles.map((role) => ({
    role,
    blocks: mergeList(blocksOf(base, role), blocksOf(local, role), blocksOf(server, role), mergeBlock),
  }));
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

/** Merge of one block: presence, fields and nested variants. */
function mergeBlock(
  base: PromptStudioBlock | undefined,
  local: PromptStudioBlock | undefined,
  server: PromptStudioBlock | undefined
): PromptStudioBlock | undefined {
  const localChanged = !sameValue(local, base);
  const serverChanged = !sameValue(server, base);
  if (!localChanged && !serverChanged) return base ? cloneBlock(base) : undefined;
  if (localChanged && !serverChanged) return local ? cloneBlock(local) : undefined;
  if (!localChanged && serverChanged) return server ? cloneBlock(server) : undefined;
  if (!local) return undefined;
  if (!server || !base) return cloneBlock(local);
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
  const variants = mergeList(base.variants ?? [], local.variants ?? [], server.variants ?? [], mergeVariant);
  merged["variants"] = variants;
  const currentActive = merged["activeId"];
  const activeId =
    typeof currentActive === "string" && variants.some((variant) => variant.id === currentActive)
      ? currentActive
      : (variants[0]?.id ?? "");
  merged["activeId"] = activeId;
  return merged as unknown as PromptStudioBlock;
}

/** Merge of one variant: presence and fields. */
function mergeVariant(
  base: PromptStudioVariant | undefined,
  local: PromptStudioVariant | undefined,
  server: PromptStudioVariant | undefined
): PromptStudioVariant | undefined {
  const localChanged = !sameValue(local, base);
  const serverChanged = !sameValue(server, base);
  if (!localChanged && !serverChanged) return base ? { ...base } : undefined;
  if (localChanged && !serverChanged) return local ? { ...local } : undefined;
  if (!localChanged && serverChanged) return server ? { ...server } : undefined;
  if (!local) return undefined;
  if (!server || !base) return { ...local };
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
