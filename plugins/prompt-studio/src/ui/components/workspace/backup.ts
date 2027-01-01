/**
 * @module harness-prompt-studio/ui/components/workspace/backup
 * @description Local backup of an unsaved Prompt Studio editor document, kept in `localStorage`.
 * @summary Each editor instance (a writer) owns one entry per prompt, under the key
 * `dcf-harness.prompt-studio.backup.<promptId>.<writerId>`: the prompt id, the writer id, the base
 * revision and the document of that revision (base) and the local draft. A writer writes and
 * removes only its own entry in normal operation; a deleted prompt removes every entry of that
 * prompt. Replay on opening a prompt reads every entry of that prompt. The entry holds no secret
 * and no other field.
 */
import type {
  PromptStudioBlock,
  PromptStudioMessage,
} from "../../../shared/contracts";
import { setOwnProperty } from "../../../shared/own";
import { cloneMessages, copyVariables, sameParamValue } from "./document";
import type { PromptStudioDocumentParts, PromptStudioMergeNotice } from "./merge";

/** Key prefix of the per-prompt, per-writer backups in `localStorage`. */
export const PROMPT_STUDIO_BACKUP_PREFIX = "dcf-harness.prompt-studio.backup.";

/** Draft of one prompt kept locally by one writer while the page is left. */
export interface IPromptStudioBackup {
  /** Prompt the backup belongs to; a backup is never applied to another prompt. */
  readonly promptId: string;
  /** Writer (editor instance) that stored the backup; its key ends with this id. */
  readonly writerId: string;
  /** Server revision of the base document. */
  readonly baseRevision: number;
  /** Last document the server confirmed for this writer (merge base). */
  readonly base: PromptStudioDocumentParts;
  /** Local document draft when the page was left. */
  readonly local: PromptStudioDocumentParts;
}

/**
 * @description Browser `localStorage`, or `null` when it is unavailable
 * @summary Reading the global can throw in restricted or sandboxed frames; a missing storage
 * never breaks the editor, it only makes the backup fail.
 * @return {Storage | null} the storage, or `null`.
 * @function promptStudioStorage
 */
export function promptStudioStorage(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @description Key under which one writer's backup of one prompt is stored
 * @param {string} promptId - prompt id.
 * @param {string} writerId - id of the editor instance that owns the entry.
 * @return {string} the `localStorage` key.
 * @function promptBackupKey
 */
export function promptBackupKey(promptId: string, writerId: string): string {
  return `${PROMPT_STUDIO_BACKUP_PREFIX}${promptId}.${writerId}`;
}

/**
 * @description Writes one writer's backup of one prompt synchronously
 * @summary Returns `false` when there is no storage, the entry has no prompt or writer id, or
 * the write fails (quota); the caller blocks an unload in that case so the unsaved text is not
 * lost silently.
 * @param {Storage | null} storage - target storage.
 * @param {IPromptStudioBackup} backup - writer id, base revision, base document and local draft.
 * @return {boolean} whether the backup was stored.
 * @function writePromptBackup
 */
export function writePromptBackup(
  storage: Storage | null,
  backup: IPromptStudioBackup
): boolean {
  if (!storage || !backup?.promptId || !backup.writerId) return false;
  if (typeof backup.baseRevision !== "number" || !Number.isFinite(backup.baseRevision)) {
    return false;
  }
  try {
    storage.setItem(
      promptBackupKey(backup.promptId, backup.writerId),
      JSON.stringify({
        promptId: backup.promptId,
        writerId: backup.writerId,
        baseRevision: backup.baseRevision,
        base: backup.base,
        local: backup.local,
      })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * @description Reads every valid backup entry of one prompt, in storage order
 * @summary A malformed, unreadable or foreign entry (one whose stored prompt id or writer id
 * does not match its key) is ignored and never returned; nothing is removed here.
 * @param {Storage | null} storage - source storage.
 * @param {string} promptId - prompt the backups must belong to.
 * @return {IPromptStudioBackup[]} the valid entries of that prompt.
 * @function readPromptBackups
 */
export function readPromptBackups(
  storage: Storage | null,
  promptId: string
): IPromptStudioBackup[] {
  if (!storage || !promptId) return [];
  const entries: IPromptStudioBackup[] = [];
  const keys: string[] = [];
  try {
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key && key.startsWith(PROMPT_STUDIO_BACKUP_PREFIX)) keys.push(key);
    }
  } catch {
    return [];
  }
  for (const key of keys) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<IPromptStudioBackup> | null;
      if (!parsed || parsed.promptId !== promptId) continue;
      if (typeof parsed.writerId !== "string" || !parsed.writerId) continue;
      if (key !== promptBackupKey(parsed.promptId, parsed.writerId)) continue;
      if (typeof parsed.baseRevision !== "number" || !Number.isFinite(parsed.baseRevision)) {
        continue;
      }
      if (!isDocumentParts(parsed.base) || !isDocumentParts(parsed.local)) continue;
      entries.push({
        promptId,
        writerId: parsed.writerId,
        baseRevision: parsed.baseRevision,
        base: normalizeParts(parsed.base),
        local: normalizeParts(parsed.local),
      });
    } catch {
      // An unreadable entry is ignored; it never blocks opening the prompt.
    }
  }
  return entries;
}

/**
 * @description Removes one writer's backup entry of one prompt; a missing entry is ignored
 * @param {Storage | null} storage - target storage.
 * @param {string} promptId - prompt id.
 * @param {string} writerId - id of the writer that owns the entry.
 * @return {void}
 * @function removePromptBackup
 */
export function removePromptBackup(
  storage: Storage | null,
  promptId: string,
  writerId: string
): void {
  if (!storage || !promptId || !writerId) return;
  try {
    storage.removeItem(promptBackupKey(promptId, writerId));
  } catch {
    // A failed removal leaves a backup that a later open replays again.
  }
}

/**
 * @description Removes every backup entry of a prompt (used when the prompt is deleted)
 * @param {Storage | null} storage - target storage.
 * @param {string} promptId - id of the deleted prompt.
 * @return {void}
 * @function removePromptBackups
 */
export function removePromptBackups(storage: Storage | null, promptId: string): void {
  if (!storage || !promptId) return;
  for (const entry of readPromptBackups(storage, promptId)) {
    removePromptBackup(storage, promptId, entry.writerId);
  }
}

/**
 * @description Whether two prompt documents hold the same messages, texts and variables
 * @param {PromptStudioDocumentParts} left - first document.
 * @param {PromptStudioDocumentParts} right - second document.
 * @return {boolean} `true` when both hold identical content.
 * @function sameDocumentParts
 */
export function sameDocumentParts(
  left: PromptStudioDocumentParts,
  right: PromptStudioDocumentParts
): boolean {
  return (
    sameParamValue(left.messages ?? [], right.messages ?? []) &&
    sameParamValue(left.texts ?? {}, right.texts ?? {}) &&
    sameParamValue(left.variables ?? {}, right.variables ?? {})
  );
}

/** How a replayed backup entry was recovered over a changed server document. */
type RecoveryOutcome = "added" | "present" | "none";

/**
 * Recovers one backup entry over a working server document whose revision differs from the
 * entry's base revision. The active server text is never replaced: each text changed in the
 * draft (relative to the entry's base) becomes a new non-active variant of its block (the block
 * is re-added when the server no longer has it), skipping a text already present among the
 * block's variants. Returns `added` when at least one variant was kept, `present` when every
 * changed text already existed, `none` when the draft changed no text.
 */
export function recoverBackupEntry(
  entry: IPromptStudioBackup,
  working: PromptStudioDocumentParts,
  notices: PromptStudioMergeNotice[]
): RecoveryOutcome {
  const baseTexts = entry.base.texts ?? {};
  const localTexts = entry.local.texts ?? {};
  const changed: Array<{ variantId: string; value: string }> = [];
  const ids = new Set([...Object.keys(baseTexts), ...Object.keys(localTexts)]);
  for (const variantId of ids) {
    if (!hasOwn(localTexts, variantId)) continue;
    const localValue = localTexts[variantId];
    const baseHas = hasOwn(baseTexts, variantId);
    if (!baseHas || localValue !== baseTexts[variantId]) {
      changed.push({ variantId, value: localValue });
    }
  }
  if (!changed.length) return "none";
  let added = false;
  for (const text of changed) {
    const source =
      findVariantBlock(entry.local.messages, text.variantId) ??
      findVariantBlock(entry.base.messages, text.variantId);
    if (!source) continue;
    const block =
      findBlockById(working.messages, source.block.id) ??
      reAddBackupBlock(entry, source, working);
    if (!block) continue;
    if (blockHasText(block, working.texts, text.value)) continue;
    const newVariantId = freshRecoveryVariantId(working);
    block.variants = [...(block.variants ?? []), { id: newVariantId }];
    setOwnProperty(working.texts, newVariantId, text.value);
    notices.push({
      kind: "recovered-variant",
      blockId: block.id,
      variantId: text.variantId,
      newVariantId,
    });
    added = true;
  }
  return added ? "added" : "present";
}

/** Finds the block holding a variant id, with the role of its message. */
function findVariantBlock(
  messages: readonly PromptStudioMessage[],
  variantId: string
): { role: PromptStudioMessage["role"]; block: PromptStudioBlock } | null {
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if ((block.variants ?? []).some((variant) => variant.id === variantId)) {
        return { role: message.role, block };
      }
    }
  }
  return null;
}

/** Finds a block by id in a list of messages. */
function findBlockById(
  messages: readonly PromptStudioMessage[],
  blockId: string
): PromptStudioBlock | null {
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.id === blockId) return block;
    }
  }
  return null;
}

/**
 * Re-adds a block the server no longer has, from its base copy when the base had it (with the
 * base texts of its variants), else from the draft block, in its message role.
 */
function reAddBackupBlock(
  entry: IPromptStudioBackup,
  source: { role: PromptStudioMessage["role"]; block: PromptStudioBlock },
  working: PromptStudioDocumentParts
): PromptStudioBlock | null {
  const baseBlock = findBlockById(entry.base.messages, source.block.id);
  const template = baseBlock ?? source.block;
  const texts = baseBlock ? entry.base.texts : entry.local.texts;
  const clone: PromptStudioBlock = {
    ...template,
    variants: (template.variants ?? []).map((variant) => ({ ...variant })),
  };
  for (const variant of clone.variants ?? []) {
    if (hasOwn(working.texts, variant.id)) continue;
    if (texts && hasOwn(texts, variant.id)) {
      setOwnProperty(working.texts, variant.id, texts[variant.id]);
    }
  }
  let message = working.messages.find((row) => row.role === source.role);
  if (!message) {
    message = { role: source.role, blocks: [] };
    working.messages.push(message);
  }
  message.blocks = [...(message.blocks ?? []), clone];
  return clone;
}

/** Whether a block already keeps a text among its variants. */
function blockHasText(
  block: PromptStudioBlock,
  texts: Readonly<Record<string, string>>,
  value: string
): boolean {
  return (block.variants ?? []).some((variant) => {
    const current = hasOwn(texts, variant.id) ? texts[variant.id] : "";
    return current === value;
  });
}

/** Variant id not used by any variant or text of the working document. */
function freshRecoveryVariantId(working: PromptStudioDocumentParts): string {
  const taken = new Set<string>(Object.keys(working.texts));
  for (const message of working.messages) {
    for (const block of message.blocks ?? []) {
      for (const variant of block.variants ?? []) taken.add(variant.id);
    }
  }
  for (let attempt = 0; attempt < 100; attempt++) {
    const id = `var-recovered-${Math.random().toString(36).slice(2, 10)}`;
    if (!taken.has(id)) return id;
  }
  let index = 1;
  while (taken.has(`var-recovered-${index}`)) index++;
  return `var-recovered-${index}`;
}

/** Own-property check for a string-keyed record. */
function hasOwn(target: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** Whether a parsed value has the document parts shape. */
function isDocumentParts(value: unknown): value is PromptStudioDocumentParts {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const parts = value as Partial<PromptStudioDocumentParts>;
  return (
    Array.isArray(parts.messages) &&
    isStringRecord(parts.texts) &&
    isStringRecord(parts.variables)
  );
}

/** Whether a parsed value is a plain object (not a list or null). */
function isStringRecord(value: unknown): value is Record<string, string> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Deep copy of the document parts read from storage. */
function normalizeParts(parts: PromptStudioDocumentParts): PromptStudioDocumentParts {
  return {
    messages: cloneMessages(parts.messages as PromptStudioMessage[]),
    texts: copyVariables(parts.texts),
    variables: copyVariables(parts.variables),
  };
}
