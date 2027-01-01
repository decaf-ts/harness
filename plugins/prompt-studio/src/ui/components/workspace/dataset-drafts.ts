/**
 * @module harness-prompt-studio/ui/components/workspace/dataset-drafts
 * @description One owner of the dataset text drafts and their saves: dataset item texts edited
 * from the dataset page or from a data block, and the dataset prefix and suffix.
 * @summary The same pattern as the prompt workspace: dirty state is keyed by item id and dataset
 * id, every save is serialized in one queue, and the local backup per writer (`backup.ts`) is
 * written synchronously before any request (only the dirty entities). Item saves carry the head
 * `baseVersion` and the item `updatedAt` they were based on, so a stale tab never overwrites a
 * newer item: the server stores the local text as a new version keeping both edits and reports
 * `conflict: true`, shown as a merge notice. Affix saves carry the dataset `updatedAt`; a stale
 * base answers `409`, the store reloads the dataset and keeps the newer stored value with an
 * affix-conflict notice. Leaving flushes until no draft differs from the server. Opening a
 * dataset replays every backup entry of it: the server at the entry's base takes the draft, a
 * server that moved past the base keeps its text and shows the old draft text in a notice
 * (`item-backup-kept` / `affix-conflict` with `text`), another writer's different value never
 * replaces the adopted one, and an entry is removed only after it is used and accepted. Drafts
 * compare with the value being saved while its request is in flight, so a revert to the last
 * stored text stays dirty; an item answered `404` (deleted elsewhere) drops its draft with an
 * `item-deleted` notice carrying the text.
 */
import { signal } from "@angular/core";
import type { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioDatasetView,
  PromptStudioItemView,
} from "../../../shared/contracts";
import { setOwnProperty } from "../../../shared/own";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PromptStudioRequestError, type PromptStudioTransport } from "../../transport/client";
import {
  promptStudioStorage,
  readDatasetBackups,
  removeDatasetBackup,
  writeDatasetBackup,
  type IPromptStudioDatasetBackup,
  type IPromptStudioDatasetBackupItem,
} from "./backup";
import type { PromptStudioMergeNotice } from "./merge";

/** Dependencies the draft owner reads and reports through. */
export interface IPromptStudioDatasetDraftHost {
  /** Plugin transport the saves travel through. */
  transport: PromptStudioTransport;
  /** Translator of the error messages. */
  translate: TranslateService;
  /** Writer id of this editor instance; it owns one backup entry per dataset. */
  writerId(): string;
}

/** One merge notice row shown on screen until dismissed. */
export interface IPromptStudioDatasetNoticeRow {
  readonly id: number;
  readonly notice: PromptStudioMergeNotice;
}

/** Base metadata of one item draft: the head text, version and `updatedAt` it was based on. */
interface IItemBase {
  text: string;
  version: number;
  updatedAt: number;
}

/** Largest request body attempted with `keepalive` (the browser caps it at 64 KiB). */
const KEEPALIVE_BODY_LIMIT = 60 * 1024;

/** Result of saving one entity. */
type SaveOutcome = "saved" | "skipped" | "failed";

/** Own-property check for a string-keyed record. */
function hasOwn(target: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** UTF-8 byte size of a JSON body, for the keepalive limit. */
function bodyByteLength(body: unknown): number {
  const json = JSON.stringify(body);
  try {
    return new TextEncoder().encode(json).length;
  } catch {
    return json.length * 2;
  }
}

/**
 * @description Single draft and save owner of dataset texts (item texts, prefix and suffix).
 * @class PromptStudioDatasetDrafts
 * @category Harness UI
 */
export class PromptStudioDatasetDrafts {
  /** Canonical last server-confirmed dataset views, by dataset id. */
  readonly views = signal<Record<string, PromptStudioDatasetView>>({});
  /** Text drafts of items that differ from the stored text, by item id. */
  readonly drafts = signal<Record<string, string>>({});
  /** Prefix and suffix drafts that differ from the stored affix, by dataset id. */
  readonly affix = signal<Record<string, { prefix?: string; suffix?: string }>>({});
  /** Last save error shown above the page or editor. */
  readonly error = signal<string | null>(null);
  /** Whether a save queue is running. */
  readonly saving = signal(false);
  /** Merge notices of stale item or affix saves and replays. */
  readonly notices = signal<readonly IPromptStudioDatasetNoticeRow[]>([]);

  /** Base metadata of dirty item drafts (captured when the draft starts, or replayed). */
  private readonly bases = new Map<string, IItemBase>();
  /** Text of an item currently being saved, by item id: the draft is compared with it. */
  private readonly sentItems = new Map<string, string>();
  /** Affix values currently being saved, by dataset id: drafts are compared with them. */
  private readonly sentAffix = new Map<string, { prefix?: string; suffix?: string }>();
  /** Sequence of notice rows, so their ids are stable. */
  private noticeSeq = 0;
  /** Serialized chain of save runs. */
  private chain: Promise<boolean> = Promise.resolve(true);

  constructor(private readonly host: IPromptStudioDatasetDraftHost) {}

  /** Canonical view of one dataset, when loaded. */
  view(datasetId: string): PromptStudioDatasetView | undefined {
    return this.views()[datasetId];
  }

  /** Canonical item of any loaded dataset, by id. */
  item(itemId: string): PromptStudioItemView | undefined {
    for (const view of Object.values(this.views())) {
      const found = (view.items ?? []).find((entry) => entry.id === itemId);
      if (found) return found;
    }
    return undefined;
  }

  /** Dataset id holding an item, or `""`. */
  datasetIdOfItem(itemId: string): string {
    for (const view of Object.values(this.views())) {
      if ((view.items ?? []).some((entry) => entry.id === itemId)) return view.id;
    }
    return "";
  }

  /** Text an item draft is compared with: the text being saved while a save is in flight, else the stored one. */
  private storedItemText(item: PromptStudioItemView): string {
    const sent = this.sentItems.get(item.id);
    return sent !== undefined ? sent : item.text ?? "";
  }

  /** Affix value a draft is compared with: the value being saved while in flight, else the stored one. */
  private storedAffixValue(
    datasetId: string,
    kind: "prefix" | "suffix",
    view: PromptStudioDatasetView
  ): string {
    const sent = this.sentAffix.get(datasetId);
    if (sent && hasOwn(sent, kind)) return sent[kind] ?? "";
    return view[kind] ?? "";
  }

  /** Own draft text of an item, or `undefined` when it has none. */
  itemDraft(itemId: string): string | undefined {
    const drafts = this.drafts();
    return hasOwn(drafts, itemId) ? drafts[itemId] : undefined;
  }

  /** Text shown for an item: its draft, else its stored text. */
  textOf(item: PromptStudioItemView): string {
    const draft = this.itemDraft(item.id);
    return draft !== undefined ? draft : item.text ?? "";
  }

  /** Affix value shown for a dataset: its draft, else the stored value. */
  affixValue(datasetId: string, kind: "prefix" | "suffix", stored: string): string {
    const draft = this.affix()[datasetId];
    return draft && hasOwn(draft, kind) ? draft[kind] ?? "" : stored;
  }

  /** Item ids whose draft differs from the stored text. */
  dirtyItemIds(): string[] {
    const ids: string[] = [];
    for (const [itemId, draft] of Object.entries(this.drafts())) {
      const item = this.item(itemId);
      if (item && draft !== this.storedItemText(item)) ids.push(itemId);
    }
    return ids;
  }

  /** Whether any draft of one dataset (or of the given datasets) differs from the server. */
  hasDirty(datasetIds?: readonly string[]): boolean {
    const scope = datasetIds && datasetIds.length ? new Set(datasetIds) : null;
    for (const itemId of Object.keys(this.drafts())) {
      const item = this.item(itemId);
      if (!item || this.drafts()[itemId] === this.storedItemText(item)) continue;
      if (!scope || scope.has(item.datasetId)) return true;
    }
    for (const [datasetId, draft] of Object.entries(this.affix())) {
      if (scope && !scope.has(datasetId)) continue;
      const view = this.view(datasetId);
      if (!view) continue;
      if (hasOwn(draft, "prefix") && draft.prefix !== this.storedAffixValue(datasetId, "prefix", view)) {
        return true;
      }
      if (hasOwn(draft, "suffix") && draft.suffix !== this.storedAffixValue(datasetId, "suffix", view)) {
        return true;
      }
    }
    return false;
  }

  /** Whether one dataset holds a dirty item or affix draft. */
  dirtyFor(datasetId: string): boolean {
    return this.hasDirty([datasetId]);
  }

  /** Stores a canonical server view and drops drafts the server now covers. */
  setView(view: PromptStudioDatasetView): void {
    this.views.update((rows) => ({ ...rows, [view.id]: view }));
    this.normalizeDrafts(view.id);
  }

  /**
   * Attaches a fresh server view of a dataset and replays the backup entries of it. Returns
   * whether replay restored a draft (which is then flushed, removing the entries after
   * acceptance).
   */
  attach(view: PromptStudioDatasetView): boolean {
    this.views.update((rows) => ({ ...rows, [view.id]: view }));
    const applied = this.replayBackups(view);
    this.normalizeDrafts(view.id);
    if (applied) {
      void this.flush([view.id]);
    }
    return applied;
  }

  /** Drops drafts (items and affix) equal to the stored values and of items no longer present. */
  normalizeDrafts(datasetId: string): void {
    const view = this.view(datasetId);
    if (!view) return;
    const drafts = this.drafts();
    let changed = false;
    const nextDrafts: Record<string, string> = {};
    for (const [itemId, draft] of Object.entries(drafts)) {
      const item = this.item(itemId);
      if (!item) {
        changed = true;
        continue;
      }
      if (item.datasetId === datasetId && draft === this.storedItemText(item)) {
        changed = true;
        continue;
      }
      setOwnProperty(nextDrafts, itemId, draft);
    }
    if (changed) this.drafts.set(nextDrafts);
    for (const itemId of [...this.bases.keys()]) {
      if (!hasOwn(nextDrafts, itemId) && !this.sentItems.has(itemId)) this.bases.delete(itemId);
    }
    const affix = this.affix()[datasetId];
    if (affix) {
      const next: { prefix?: string; suffix?: string } = {};
      if (
        hasOwn(affix, "prefix") &&
        affix.prefix !== this.storedAffixValue(datasetId, "prefix", view)
      ) {
        next.prefix = affix.prefix;
      }
      if (
        hasOwn(affix, "suffix") &&
        affix.suffix !== this.storedAffixValue(datasetId, "suffix", view)
      ) {
        next.suffix = affix.suffix;
      }
      if (!hasOwn(next, "prefix") && !hasOwn(next, "suffix")) {
        const rows = { ...this.affix() };
        delete rows[datasetId];
        this.affix.set(rows);
      } else if (next.prefix !== affix.prefix || next.suffix !== affix.suffix) {
        this.affix.update((rows) => ({ ...rows, [datasetId]: next }));
      }
    }
  }

  /** Text of an item changed in any of the editors. */
  changeItem(itemId: string, value: string): void {
    const item = this.item(itemId);
    if (!item) return;
    if (value === this.storedItemText(item)) {
      this.drafts.update((rows) => {
        if (!hasOwn(rows, itemId)) return rows;
        const next = { ...rows };
        delete next[itemId];
        return next;
      });
      if (!this.sentItems.has(itemId)) this.bases.delete(itemId);
      return;
    }
    if (!hasOwn(this.drafts(), itemId) && !this.bases.has(itemId)) {
      this.bases.set(itemId, {
        text: item.text ?? "",
        version: item.version,
        updatedAt: item.updatedAt,
      });
    }
    this.drafts.update((rows) => ({ ...rows, [itemId]: value }));
  }

  /** Prefix or suffix changed in the dataset page. */
  changeAffix(datasetId: string, kind: "prefix" | "suffix", value: string): void {
    const view = this.view(datasetId);
    if (!view) return;
    const stored = this.storedAffixValue(datasetId, kind, view);
    this.affix.update((rows) => {
      const current = rows[datasetId] ? { ...rows[datasetId] } : {};
      if (value === stored) delete current[kind];
      else current[kind] = value;
      const next = { ...rows };
      if (hasOwn(current, "prefix") || hasOwn(current, "suffix")) next[datasetId] = current;
      else delete next[datasetId];
      return next;
    });
  }

  /** Drops the view, drafts and this writer's backup of a deleted dataset. */
  forgetDataset(datasetId: string): void {
    const removed = new Set(
      (this.view(datasetId)?.items ?? []).map((item) => item.id)
    );
    this.views.update((rows) => {
      const next = { ...rows };
      delete next[datasetId];
      return next;
    });
    this.drafts.update((rows) => {
      const next: Record<string, string> = {};
      for (const [itemId, draft] of Object.entries(rows)) {
        if (!removed.has(itemId)) setOwnProperty(next, itemId, draft);
      }
      return next;
    });
    for (const itemId of removed) this.bases.delete(itemId);
    this.affix.update((rows) => {
      const next = { ...rows };
      delete next[datasetId];
      return next;
    });
    removeDatasetBackup(promptStudioStorage(), datasetId, this.host.writerId());
  }

  /** Removes an item from the canonical view and drops its draft. */
  removeItem(itemId: string): void {
    this.views.update((rows) =>
      Object.fromEntries(
        Object.entries(rows).map(([id, view]) => [
          id,
          { ...view, items: (view.items ?? []).filter((item) => item.id !== itemId) },
        ])
      )
    );
    this.drafts.update((rows) => {
      const next = { ...rows };
      delete next[itemId];
      return next;
    });
    this.bases.delete(itemId);
  }

  /** Merges a saved item view into the canonical view, clearing only the draft it covers. */
  applyItemUpdate(updated: PromptStudioItemView): void {
    const stored: PromptStudioItemView = { ...updated };
    delete stored.conflict;
    const datasetId = this.datasetIdOfItem(updated.id);
    if (!datasetId) return;
    this.views.update((rows) => {
      const view = rows[datasetId];
      if (!view) return rows;
      return {
        ...rows,
        [datasetId]: {
          ...view,
          items: (view.items ?? []).map((item) =>
            item.id === updated.id ? { ...item, ...stored } : item
          ),
        },
      };
    });
  }

  /** Merge notices pushed by saves and replays; duplicates are skipped. */
  private pushNotice(notice: PromptStudioMergeNotice): void {
    const key = `${notice.kind}:${notice.datasetId ?? ""}:${notice.itemId ?? ""}:${notice.text ?? ""}`;
    this.notices.update((rows) => {
      if (
        rows.some(
          (row) =>
            `${row.notice.kind}:${row.notice.datasetId ?? ""}:${row.notice.itemId ?? ""}:${row.notice.text ?? ""}` ===
            key
        )
      ) {
        return rows;
      }
      return [...rows, { id: ++this.noticeSeq, notice }];
    });
  }

  /** Dismisses one notice. */
  dismissNotice(id: number): void {
    this.notices.update((rows) => rows.filter((row) => row.id !== id));
  }

  /**
   * Writes the local backup of the given datasets (default: every loaded dataset). Only the
   * dirty items and dirty affix are stored, so a large dataset stays within the storage quota.
   * A clean dataset removes this writer's entry. Returns `false` when storage refused a write.
   */
  backup(datasetIds?: readonly string[]): boolean {
    const storage = promptStudioStorage();
    const ids = datasetIds && datasetIds.length ? [...datasetIds] : Object.keys(this.views());
    const writerId = this.host.writerId();
    let ok = true;
    const drafts = this.drafts();
    const affixRows = this.affix();
    for (const id of ids) {
      const view = this.view(id);
      if (!view) continue;
      const dirtyItems: string[] = [];
      for (const item of view.items ?? []) {
        if (hasOwn(drafts, item.id) && drafts[item.id] !== this.storedItemText(item)) {
          dirtyItems.push(item.id);
        }
      }
      const draft = affixRows[id] ?? {};
      const prefixDirty =
        hasOwn(draft, "prefix") && draft.prefix !== this.storedAffixValue(id, "prefix", view);
      const suffixDirty =
        hasOwn(draft, "suffix") && draft.suffix !== this.storedAffixValue(id, "suffix", view);
      if (!dirtyItems.length && !prefixDirty && !suffixDirty) {
        removeDatasetBackup(storage, id, writerId);
        continue;
      }
      const baseItems: Record<string, IPromptStudioDatasetBackupItem> = {};
      const localItems: Record<string, IPromptStudioDatasetBackupItem> = {};
      for (const itemId of dirtyItems) {
        const item = (view.items ?? []).find((entry) => entry.id === itemId);
        if (!item) continue;
        const baseItem = this.bases.get(itemId) ?? {
          text: item.text ?? "",
          version: item.version,
          updatedAt: item.updatedAt,
        };
        setOwnProperty(baseItems, itemId, {
          text: baseItem.text,
          version: baseItem.version,
          updatedAt: baseItem.updatedAt,
        });
        setOwnProperty(localItems, itemId, {
          text: drafts[itemId],
          version: item.version,
          updatedAt: item.updatedAt,
        });
      }
      const base = {
        name: view.name,
        prefix: view.prefix ?? "",
        suffix: view.suffix ?? "",
        items: baseItems,
      };
      const local = {
        name: view.name,
        prefix: prefixDirty ? draft.prefix ?? "" : view.prefix ?? "",
        suffix: suffixDirty ? draft.suffix ?? "" : view.suffix ?? "",
        items: localItems,
      };
      if (!writeDatasetBackup(storage, { datasetId: id, writerId, base, local })) ok = false;
    }
    return ok;
  }

  /** Rewrites or removes this writer's backups of the clean or dirty datasets alike. */
  syncOwnBackups(): void {
    this.backup();
  }

  /**
   * Sends dirty drafts with `keepalive` requests when the page unloads. A body over the
   * keepalive limit (64 KiB, e.g. a very large item text) is not sent; its backup in storage
   * restores it when the page opens again.
   */
  sendKeepalive(datasetIds?: readonly string[]): void {
    const scope = datasetIds && datasetIds.length ? new Set(datasetIds) : null;
    const drafts = this.drafts();
    for (const [itemId, draft] of Object.entries(drafts)) {
      const item = this.item(itemId);
      if (!item || (scope && !scope.has(item.datasetId))) continue;
      if (draft === this.storedItemText(item)) continue;
      const base = this.bases.get(itemId) ?? {
        text: item.text ?? "",
        version: item.version,
        updatedAt: item.updatedAt,
      };
      const body = { text: draft, baseVersion: base.version, baseUpdatedAt: base.updatedAt };
      if (bodyByteLength(body) > KEEPALIVE_BODY_LIMIT) continue;
      try {
        void this.host.transport
          .patchItem(itemId, body, { keepalive: true })
          .catch(() => undefined);
      } catch {
        // A failed leave save must not stop the page from unloading.
      }
    }
    for (const [datasetId, draft] of Object.entries(this.affix())) {
      if (scope && !scope.has(datasetId)) continue;
      const view = this.view(datasetId);
      if (!view) continue;
      const patch: {
        prefix?: string;
        suffix?: string;
        baseUpdatedAt: number;
      } = { baseUpdatedAt: view.updatedAt };
      if (hasOwn(draft, "prefix") && draft.prefix !== this.storedAffixValue(datasetId, "prefix", view)) {
        patch.prefix = draft.prefix;
      }
      if (hasOwn(draft, "suffix") && draft.suffix !== this.storedAffixValue(datasetId, "suffix", view)) {
        patch.suffix = draft.suffix;
      }
      if (patch.prefix === undefined && patch.suffix === undefined) continue;
      if (bodyByteLength(patch) > KEEPALIVE_BODY_LIMIT) continue;
      try {
        void this.host.transport
          .patchDataset(datasetId, patch, { keepalive: true })
          .catch(() => undefined);
      } catch {
        // A failed leave save must not stop the page from unloading.
      }
    }
  }

  /** Saves one item text, looping while newer typing keeps the draft dirty. */
  saveItem(itemId: string): Promise<boolean> {
    return this.enqueue(async () => {
      this.saving.set(true);
      this.error.set(null);
      try {
        for (let pass = 0; pass < 100; pass++) {
          const draft = this.itemDraft(itemId);
          const item = this.item(itemId);
          if (!item || draft === undefined || draft === this.storedItemText(item)) return true;
          const outcome = await this.saveItemOnce(itemId);
          if (outcome === "failed") return false;
          if (outcome === "skipped") {
            this.normalizeDrafts(item.datasetId);
            if (this.itemDraft(itemId) !== undefined) return false;
            return true;
          }
        }
        return false;
      } finally {
        this.saving.set(false);
      }
    });
  }

  /** Saves one affix field of a dataset. */
  saveAffix(datasetId: string, kind: "prefix" | "suffix"): Promise<boolean> {
    return this.enqueue(async () => {
      this.saving.set(true);
      this.error.set(null);
      try {
        for (let pass = 0; pass < 100; pass++) {
          const view = this.view(datasetId);
          const draft = this.affix()[datasetId];
          if (!view || !draft || !hasOwn(draft, kind)) return true;
          if (draft[kind] === this.storedAffixValue(datasetId, kind, view)) return true;
          const outcome = await this.saveAffixOnce(datasetId, kind);
          if (outcome === "failed") return false;
          if (outcome === "skipped") {
            const current = this.affix()[datasetId];
            const fresh = this.view(datasetId);
            if (!current || !hasOwn(current, kind) || !fresh) return true;
            if (current[kind] === this.storedAffixValue(datasetId, kind, fresh)) return true;
            return false;
          }
        }
        return false;
      } finally {
        this.saving.set(false);
      }
    });
  }

  /**
   * Saves every dirty draft (optionally only the given datasets), looping until no draft
   * differs from the server. Returns `false` on a failed request, keeping the dirty drafts.
   */
  flush(datasetIds?: readonly string[]): Promise<boolean> {
    return this.enqueue(() => this.drain(datasetIds));
  }

  /** Drains the dirty drafts of the scope until the server covers them all. */
  private async drain(datasetIds?: readonly string[]): Promise<boolean> {
    this.saving.set(true);
    this.error.set(null);
    try {
      const scope = datasetIds && datasetIds.length ? new Set(datasetIds) : null;
      const inScope = (datasetId: string): boolean => !scope || scope.has(datasetId);
      for (let pass = 0; pass < 100; pass++) {
        const itemIds = Object.keys(this.drafts()).filter((itemId) => {
          const item = this.item(itemId);
          if (!item || !inScope(item.datasetId)) return false;
          return this.drafts()[itemId] !== this.storedItemText(item);
        });
        const affixTargets: Array<{ datasetId: string; kind: "prefix" | "suffix" }> = [];
        for (const [datasetId, draft] of Object.entries(this.affix())) {
          if (!inScope(datasetId)) continue;
          const view = this.view(datasetId);
          if (!view) continue;
          for (const kind of ["prefix", "suffix"] as const) {
            if (hasOwn(draft, kind) && draft[kind] !== this.storedAffixValue(datasetId, kind, view)) {
              affixTargets.push({ datasetId, kind });
            }
          }
        }
        if (!itemIds.length && !affixTargets.length) return true;
        let progress = false;
        for (const itemId of itemIds) {
          const outcome = await this.saveItemOnce(itemId);
          if (outcome === "failed") return false;
          if (outcome === "saved") progress = true;
        }
        for (const target of affixTargets) {
          const outcome = await this.saveAffixOnce(target.datasetId, target.kind);
          if (outcome === "failed") return false;
          if (outcome === "saved") progress = true;
        }
        if (!this.hasDirty(scope ? [...scope] : undefined)) return true;
        if (!progress) return false;
      }
      return !this.hasDirty(scope ? [...scope] : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  /** Runs one save pass on the serialized chain. */
  private enqueue(work: () => Promise<boolean>): Promise<boolean> {
    const run = this.chain.then(work, work);
    this.chain = run.then(
      () => true,
      () => true
    );
    return run;
  }

  /** Saves the current draft of one item once. */
  private async saveItemOnce(itemId: string): Promise<SaveOutcome> {
    const draft = this.itemDraft(itemId);
    const item = this.item(itemId);
    if (!item || draft === undefined) return "skipped";
    if (draft === (item.text ?? "")) {
      this.normalizeDrafts(item.datasetId);
      return "skipped";
    }
    const datasetId = this.datasetIdOfItem(itemId);
    this.backup([datasetId]);
    const base = this.bases.get(itemId) ?? {
      text: item.text ?? "",
      version: item.version,
      updatedAt: item.updatedAt,
    };
    const sent = draft;
    this.sentItems.set(itemId, sent);
    let updated: PromptStudioItemView;
    try {
      updated = await this.host.transport.patchItem(itemId, {
        text: sent,
        baseVersion: base.version,
        baseUpdatedAt: base.updatedAt,
      });
    } catch (error) {
      this.sentItems.delete(itemId);
      if (error instanceof PromptStudioRequestError && error.status === 404) {
        this.dropDeletedItem(itemId, datasetId, sent);
        return "saved";
      }
      this.restoreItemDraft(itemId, sent);
      this.error.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
      return "failed";
    }
    this.sentItems.delete(itemId);
    const currentDraft = this.itemDraft(itemId);
    this.applyItemUpdate(updated);
    if (currentDraft === undefined || currentDraft === sent || currentDraft === (updated.text ?? "")) {
      this.bases.delete(itemId);
      this.drafts.update((rows) => {
        if (!hasOwn(rows, itemId)) return rows;
        const next = { ...rows };
        delete next[itemId];
        return next;
      });
    } else {
      // Newer local typing remains dirty; its base is the text just stored.
      this.bases.set(itemId, {
        text: updated.text ?? "",
        version: updated.version,
        updatedAt: updated.updatedAt,
      });
    }
    if (updated.conflict) {
      this.pushNotice({ kind: "item-conflict", datasetId, itemId });
    }
    this.backup([datasetId]);
    return "saved";
  }

  /**
   * Drops the draft of an item the server answered `404` for (deleted elsewhere), removing it from
   * the view, and keeps its unsaved text in a notice so nothing is lost silently.
   */
  private dropDeletedItem(itemId: string, datasetId: string, text: string): void {
    this.removeItem(itemId);
    this.pushNotice({ kind: "item-deleted", datasetId, itemId, text });
    this.backup([datasetId]);
  }

  /** Keeps the text being saved as a draft again when its request failed and the typing had matched it. */
  private restoreItemDraft(itemId: string, sent: string): void {
    const item = this.item(itemId);
    if (!item || (item.text ?? "") === sent) return;
    if (this.itemDraft(itemId) !== undefined) return;
    if (!this.bases.has(itemId)) {
      this.bases.set(itemId, {
        text: item.text ?? "",
        version: item.version,
        updatedAt: item.updatedAt,
      });
    }
    this.drafts.update((rows) => ({ ...rows, [itemId]: sent }));
  }

  /** Saves one affix field once; a stale `409` reloads the dataset and keeps the stored value. */
  private async saveAffixOnce(
    datasetId: string,
    kind: "prefix" | "suffix"
  ): Promise<SaveOutcome> {
    const view = this.view(datasetId);
    const draft = this.affix()[datasetId];
    if (!view || !draft || !hasOwn(draft, kind)) return "skipped";
    const sent = draft[kind] ?? "";
    if (sent === (view[kind] ?? "")) return "skipped";
    this.backup([datasetId]);
    this.setSentAffix(datasetId, kind, sent);
    let updated: PromptStudioDatasetView;
    try {
      updated = await this.host.transport.patchDataset(datasetId, {
        [kind]: sent,
        baseUpdatedAt: view.updatedAt,
      });
    } catch (error) {
      this.clearSentAffix(datasetId, kind);
      this.restoreAffixDraft(datasetId, kind, sent);
      if (error instanceof PromptStudioRequestError && error.status === 409) {
        return this.resolveAffixConflict(datasetId, view);
      }
      this.error.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
      return "failed";
    }
    this.clearSentAffix(datasetId, kind);
    this.setView(updated);
    this.affix.update((rows) => {
      const current = rows[datasetId];
      if (!current || !hasOwn(current, kind)) return rows;
      if (current[kind] !== sent) return rows;
      const next = { ...current };
      delete next[kind];
      const all = { ...rows };
      if (hasOwn(next, "prefix") || hasOwn(next, "suffix")) all[datasetId] = next;
      else delete all[datasetId];
      return all;
    });
    this.backup([datasetId]);
    return "saved";
  }

  /** Marks one affix field as being saved, so a draft is compared with its sent value. */
  private setSentAffix(datasetId: string, kind: "prefix" | "suffix", value: string): void {
    const current = { ...(this.sentAffix.get(datasetId) ?? {}) };
    current[kind] = value;
    this.sentAffix.set(datasetId, current);
  }

  /** Clears the in-flight mark of one affix field. */
  private clearSentAffix(datasetId: string, kind: "prefix" | "suffix"): void {
    const current = this.sentAffix.get(datasetId);
    if (!current) return;
    const next = { ...current };
    delete next[kind];
    if (hasOwn(next, "prefix") || hasOwn(next, "suffix")) this.sentAffix.set(datasetId, next);
    else this.sentAffix.delete(datasetId);
  }

  /** Keeps the value being saved as a draft again when its request failed and the field had matched it. */
  private restoreAffixDraft(datasetId: string, kind: "prefix" | "suffix", sent: string): void {
    const view = this.view(datasetId);
    if (!view || (view[kind] ?? "") === sent) return;
    const draft = this.affix()[datasetId];
    if (draft && hasOwn(draft, kind)) return;
    this.affix.update((rows) => {
      const current = { ...(rows[datasetId] ?? {}) };
      current[kind] = sent;
      return { ...rows, [datasetId]: current };
    });
  }

  /**
   * Reloads a dataset after a `409` stale affix save. Fields the other tab did not change keep
   * their local draft (retried with the fresh base); a field both sides changed keeps the stored
   * value and reports an affix-conflict notice, never overwriting the newer server text.
   */
  private async resolveAffixConflict(
    datasetId: string,
    previous: PromptStudioDatasetView
  ): Promise<SaveOutcome> {
    let fresh: PromptStudioDatasetView;
    try {
      fresh = await this.host.transport.getDataset(datasetId);
    } catch (error) {
      this.error.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
      return "failed";
    }
    const draft = this.affix()[datasetId] ?? {};
    const drop: Array<"prefix" | "suffix"> = [];
    for (const kind of ["prefix", "suffix"] as const) {
      if (!hasOwn(draft, kind)) continue;
      const local = draft[kind] ?? "";
      const serverValue = fresh[kind] ?? "";
      if (local === serverValue) {
        drop.push(kind);
        continue;
      }
      const baseValue = previous[kind] ?? "";
      if (serverValue !== baseValue) {
        // Both sides changed the field: keep the newer stored value and tell the person.
        drop.push(kind);
        this.pushNotice({ kind: "affix-conflict", datasetId, text: local });
      }
    }
    this.setView(fresh);
    if (drop.length) {
      this.affix.update((rows) => {
        const current = rows[datasetId];
        if (!current) return rows;
        const next = { ...current };
        for (const kind of drop) delete next[kind];
        const all = { ...rows };
        if (hasOwn(next, "prefix") || hasOwn(next, "suffix")) all[datasetId] = next;
        else delete all[datasetId];
        return all;
      });
    }
    this.backup([datasetId]);
    return "saved";
  }

  /**
   * Replays every backup entry of a dataset over its fresh server view. Server content equal to
   * the entry's draft removes the entry; a server still at the entry's base takes the draft (saved,
   * then the entry is removed after acceptance); a server moved past the base keeps its text, and
   * another writer's different value never replaces the adopted one: both are shown in a notice
   * carrying the discarded text. An entry with a change that was not adopted is never removed.
   */
  private replayBackups(view: PromptStudioDatasetView): boolean {
    const storage = promptStudioStorage();
    const entries = readDatasetBackups(storage, view.id);
    if (!entries.length) return false;
    let applied = false;
    let touchedAffix = false;
    const drafts = { ...this.drafts() };
    const affix = { ...(this.affix()[view.id] ?? {}) };
    const accepted: IPromptStudioDatasetBackup[] = [];
    for (const entry of entries) {
      let differs = false;
      let unused = false;
      for (const [itemId, localItem] of Object.entries(entry.local.items)) {
        const baseItem = entry.base.items[itemId];
        if (!baseItem || localItem.text === baseItem.text) continue;
        const serverItem = (view.items ?? []).find((item) => item.id === itemId);
        differs = true;
        if (!serverItem) {
          // The item was deleted elsewhere: the draft cannot be stored, keep its text visible.
          this.pushNotice({ kind: "item-deleted", datasetId: view.id, itemId, text: localItem.text });
          unused = true;
          continue;
        }
        const serverText = serverItem.text ?? "";
        if (localItem.text === serverText) continue;
        const serverMoved =
          serverText !== baseItem.text ||
          serverItem.version !== baseItem.version ||
          (baseItem.updatedAt !== undefined && serverItem.updatedAt !== baseItem.updatedAt);
        if (serverMoved) {
          // The server moved past the backup's base: its newer text stays current.
          this.pushNotice({ kind: "item-backup-kept", datasetId: view.id, itemId, text: localItem.text });
          unused = true;
          continue;
        }
        const existing = hasOwn(drafts, itemId) ? drafts[itemId] : undefined;
        if (existing !== undefined && existing !== localItem.text) {
          // Another writer's draft was already adopted: this text stays visible in a notice.
          this.pushNotice({ kind: "item-backup-kept", datasetId: view.id, itemId, text: localItem.text });
          unused = true;
          continue;
        }
        setOwnProperty(drafts, itemId, localItem.text);
        this.bases.set(itemId, {
          text: baseItem.text,
          version: baseItem.version,
          updatedAt: baseItem.updatedAt ?? 0,
        });
        applied = true;
      }
      for (const kind of ["prefix", "suffix"] as const) {
        const baseValue = entry.base[kind] ?? "";
        const localValue = entry.local[kind] ?? "";
        if (localValue === baseValue) continue;
        differs = true;
        const serverValue = view[kind] ?? "";
        if (localValue === serverValue) continue;
        if (serverValue !== baseValue) {
          // Another tab changed the affix meanwhile: never replace the newer server text.
          this.pushNotice({ kind: "affix-conflict", datasetId: view.id, text: localValue });
          unused = true;
          continue;
        }
        if (hasOwn(affix, kind) && affix[kind] !== localValue) {
          // Another writer's value was already adopted: keep this one visible in a notice.
          this.pushNotice({ kind: "affix-conflict", datasetId: view.id, text: localValue });
          unused = true;
          continue;
        }
        affix[kind] = localValue;
        touchedAffix = true;
        applied = true;
      }
      if (!differs) removeDatasetBackup(storage, view.id, entry.writerId);
      else if (!unused) accepted.push(entry);
    }
    if (applied) {
      this.drafts.set(drafts);
      if (touchedAffix) {
        const rows = { ...this.affix() };
        const current = { ...(rows[view.id] ?? {}), ...affix };
        rows[view.id] = current;
        this.affix.set(rows);
      }
      void this.flush([view.id]).then((ok) => {
        if (!ok) return;
        for (const entry of accepted) {
          removeDatasetBackup(promptStudioStorage(), view.id, entry.writerId);
        }
      });
    } else {
      for (const entry of accepted) {
        removeDatasetBackup(storage, view.id, entry.writerId);
      }
    }
    return applied;
  }
}
