/**
 * @module harness-prompt-studio/ui/components/workspace/datasets
 * @description Dataset and data block state of the Prompt Studio workspace: the dataset page
 * (open, create, delete, leave), the dataset views of the data blocks of the open prompt, the
 * edited item texts with their backups, the select dataset window and batch actions.
 * @summary One owner of the dataset state; the workspace supplies callbacks to its own prompt
 * state (save, apply a new data block, reload completions). Edited item texts are saved with the
 * item version as base, so two tabs editing the same item keep both texts; leaving writes a local
 * backup per dataset and replays it when the prompt or dataset opens again.
 */
import { signal } from "@angular/core";
import type { WritableSignal } from "@angular/core";
import type { Router } from "@angular/router";
import type { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioDatasetSummary,
  PromptStudioDatasetView,
  PromptStudioItemView,
  PromptStudioMessage,
} from "../../../shared/contracts";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PromptStudioRequestError } from "../../transport/client";
import type { PromptStudioTransport } from "../../transport/client";
import type { DcfHarnessPromptStudioDatasetComponent } from "../dataset/dataset.component";
import {
  promptStudioStorage,
  readDatasetBackups,
  removeDatasetBackup,
  writeDatasetBackup,
} from "./backup";
import type { IPromptStudioDatasetDraftState } from "./backup";
import type { IPromptDraft } from "./document";

/** Role and place of a data block requested by the editor. */
export interface IPromptStudioDataRequest {
  readonly role: "system" | "user";
  readonly index: number | null;
}

/** Callbacks of the workspace the dataset state depends on. */
export interface IPromptStudioDatasetHost {
  transport: PromptStudioTransport;
  translate: TranslateService;
  router: Router | null;
  writerId: string;
  actionError: WritableSignal<string | null>;
  datasets: WritableSignal<PromptStudioDatasetSummary[]>;
  projectId(): string;
  datasetComponent(): DcfHarnessPromptStudioDatasetComponent | undefined;
  promptId(): string;
  promptDraft(): IPromptDraft | undefined;
  leavePromptForDataset(): Promise<boolean>;
  applyDataBlock(request: IPromptStudioDataRequest, datasetId: string, firstItem: PromptStudioItemView | undefined): Promise<void>;
  syncPrompt(): void;
  savePrompt(): Promise<boolean>;
  loadCompletions(promptId: string, page?: number): Promise<void>;
  setCompletionPage(page: number): void;
}

/** Sorted items of a dataset view (top first). */
export function sortedDatasetItems(view: PromptStudioDatasetView): PromptStudioItemView[] {
  return [...(view.items ?? [])].sort(
    (left, right) => left.order - right.order || left.id.localeCompare(right.id)
  );
}

/** Dataset ids named by the data blocks of a list of messages. */
export function dataDatasetIds(messages: readonly PromptStudioMessage[]): string[] {
  const ids: string[] = [];
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.kind === "data" && block.datasetId && !ids.includes(block.datasetId)) {
        ids.push(block.datasetId);
      }
    }
  }
  return ids;
}

/**
 * @description State of the datasets and data blocks of the Prompt Studio workspace.
 * @class PromptStudioDatasetDesk
 * @category Harness UI
 */
export class PromptStudioDatasetDesk {
  /** Dataset open on its page; empty while a prompt or the list is shown. */
  readonly selectedDatasetId = signal("");
  /** Dataset page view of the open dataset. */
  readonly datasetView = signal<PromptStudioDatasetView | null>(null);
  /** Whether the dataset of the address does not exist. */
  readonly datasetNotFound = signal(false);
  /** Dataset views loaded for the data blocks of the open prompt. */
  readonly views = signal<Record<string, PromptStudioDatasetView>>({});
  /** Item text drafts edited from data blocks, by item id. */
  readonly drafts = signal<Record<string, string>>({});
  /** Pending request of a new data block. */
  readonly request = signal<IPromptStudioDataRequest | null>(null);
  /** Dataset chosen in the select dataset window. */
  readonly choice = signal("");
  /** Refusal shown in the select dataset window. */
  readonly selectError = signal<string | null>(null);

  /** Base versions to send for replayed data item drafts. */
  private readonly replayBaseVersions = new Map<string, number>();

  constructor(private readonly host: IPromptStudioDatasetHost) {}

  /** Dataset views as a list, for the editor and the preview. */
  list(): PromptStudioDatasetView[] {
    return Object.values(this.views());
  }

  /** Item ids whose draft differs from the stored text, for the dirty variants list. */
  dirtyIds(): string[] {
    const ids: string[] = [];
    for (const [itemId, draft] of Object.entries(this.drafts())) {
      const item = this.findItem(itemId);
      if (item && draft !== (item.text ?? "")) ids.push(itemId);
    }
    return ids;
  }

  /** Sorted items of a view. */
  sorted(view: PromptStudioDatasetView): PromptStudioItemView[] {
    return sortedDatasetItems(view);
  }

  /** Item of any loaded dataset or of the open dataset page, by id. */
  findItem(itemId: string): PromptStudioItemView | undefined {
    for (const view of [...Object.values(this.views()), this.datasetView()]) {
      const item = view?.items?.find((entry) => entry.id === itemId);
      if (item) return item;
    }
    return undefined;
  }

  /** Applies a saved item to every loaded view. */
  private applyItem(itemId: string, updated: PromptStudioItemView): void {
    const replace = (view: PromptStudioDatasetView): PromptStudioDatasetView => ({
      ...view,
      items: (view.items ?? []).map((entry) => (entry.id === itemId ? { ...entry, ...updated } : entry)),
    });
    this.views.update((rows) =>
      Object.fromEntries(Object.entries(rows).map(([id, view]) => [id, replace(view)]))
    );
    const open = this.datasetView();
    if (open) this.datasetView.set(replace(open));
  }

  /** Text of an item changed in the editor. */
  changeText(change: { itemId: string; value: string }): void {
    this.drafts.update((rows) => ({ ...rows, [change.itemId]: change.value }));
  }

  /** Resets the prompt-side data state when no prompt is open. */
  clearPromptData(): void {
    this.drafts.set({});
  }

  /** Opens the select dataset window for a data block request. */
  requestDataset(request: IPromptStudioDataRequest): void {
    this.choice.set("");
    this.selectError.set(null);
    this.request.set(request);
  }

  /** Picks a dataset in the select dataset window. */
  choose(id: string): void {
    this.choice.set(id);
  }

  /** Closes the select dataset window without adding a block. */
  cancelSelect(): void {
    this.request.set(null);
    this.choice.set("");
    this.selectError.set(null);
  }

  /** Adds a data block over the chosen dataset and saves the prompt document. */
  async confirmSelect(): Promise<void> {
    const request = this.request();
    const datasetId = this.choice();
    const promptId = this.host.promptId();
    if (!request || !datasetId || !promptId || !this.host.promptDraft()) return;
    this.selectError.set(null);
    try {
      let view = this.views()[datasetId];
      if (!view) {
        view = await this.host.transport.getDataset(datasetId);
        this.views.update((rows) => ({ ...rows, [datasetId]: view as PromptStudioDatasetView }));
      }
      if (this.host.promptId() !== promptId) return;
      this.request.set(null);
      this.choice.set("");
      await this.host.applyDataBlock(request, datasetId, sortedDatasetItems(view)[0]);
    } catch (error) {
      this.selectError.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /**
   * Loads the datasets of the data blocks of a draft and replays their backup entries: a local
   * item text that differs from its base becomes a draft saved with the base version. Entries
   * equal to the server are removed.
   */
  async ensureViews(messages: readonly PromptStudioMessage[]): Promise<void> {
    const ids = dataDatasetIds(messages);
    const loaded: PromptStudioDatasetView[] = [];
    for (const id of ids) {
      let view = this.views()[id];
      if (!view) {
        try {
          view = await this.host.transport.getDataset(id);
          this.views.update((rows) => ({ ...rows, [id]: view as PromptStudioDatasetView }));
        } catch {
          continue;
        }
      }
      loaded.push(view);
    }
    if (!loaded.length) return;
    const storage = promptStudioStorage();
    const drafts: Record<string, string> = {};
    const accepted: Array<{ datasetId: string; writerId: string }> = [];
    let applied = false;
    for (const view of loaded) {
      const entries = readDatasetBackups(storage, view.id);
      for (const entry of entries) {
        let differs = false;
        for (const [itemId, localItem] of Object.entries(entry.local.items)) {
          const baseItem = entry.base.items[itemId];
          const serverItem = view.items.find((item) => item.id === itemId);
          if (!baseItem || !serverItem) continue;
          if (localItem.text === baseItem.text) continue;
          if (localItem.text === serverItem.text) continue;
          drafts[itemId] = localItem.text;
          this.replayBaseVersions.set(itemId, baseItem.version);
          applied = true;
          differs = true;
        }
        if (!differs) {
          const localTexts = entry.local.items;
          const sameItems = view.items.every(
            (item) => localTexts[item.id]?.text === (item.text ?? "")
          );
          const sameAffix =
            entry.local.prefix === (view.prefix ?? "") && entry.local.suffix === (view.suffix ?? "");
          if (sameItems && sameAffix) {
            removeDatasetBackup(storage, view.id, entry.writerId);
            continue;
          }
        }
        accepted.push({ datasetId: view.id, writerId: entry.writerId });
      }
    }
    if (applied) {
      this.drafts.update((rows) => ({ ...rows, ...drafts }));
      const ok = await this.saveDrafts();
      if (ok) {
        for (const entry of accepted) {
          removeDatasetBackup(promptStudioStorage(), entry.datasetId, entry.writerId);
        }
      }
    } else {
      for (const entry of accepted) {
        removeDatasetBackup(storage, entry.datasetId, entry.writerId);
      }
    }
  }

  /** Saves edited item texts of data blocks under the versioning rule. */
  async saveDrafts(): Promise<boolean> {
    for (const [itemId, draft] of Object.entries(this.drafts())) {
      const item = this.findItem(itemId);
      if (!item || draft === (item.text ?? "")) continue;
      const sent = draft;
      const baseVersion = this.replayBaseVersions.get(itemId) ?? item.version;
      try {
        const updated = await this.host.transport.patchItem(itemId, { text: sent, baseVersion });
        this.replayBaseVersions.delete(itemId);
        this.applyItem(itemId, updated);
        this.drafts.update((rows) => {
          const next = { ...rows };
          if (next[itemId] === sent) delete next[itemId];
          return next;
        });
        this.host.syncPrompt();
      } catch (error) {
        this.host.actionError.set(
          promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
        );
        return false;
      }
    }
    return true;
  }

  /** Writes the local backups of the edited data item drafts (one entry per dataset). */
  backupDrafts(): void {
    const byDataset = new Map<string, Array<[string, string]>>();
    for (const [itemId, draft] of Object.entries(this.drafts())) {
      const item = this.findItem(itemId);
      if (!item || draft === (item.text ?? "")) continue;
      const list = byDataset.get(item.datasetId) ?? [];
      list.push([itemId, draft]);
      byDataset.set(item.datasetId, list);
    }
    for (const [datasetId, entries] of byDataset) {
      const view = [...Object.values(this.views()), this.datasetView()].find(
        (row): row is PromptStudioDatasetView => !!row && row.id === datasetId
      );
      if (!view) continue;
      const baseItems: IPromptStudioDatasetDraftState["items"] = {};
      const localItems: IPromptStudioDatasetDraftState["items"] = {};
      for (const item of view.items) {
        for (const target of [baseItems, localItems]) {
          Object.defineProperty(target, item.id, {
            value: { text: item.text ?? "", version: item.version },
            enumerable: true,
            configurable: true,
            writable: true,
          });
        }
      }
      for (const [itemId, draft] of entries) {
        const base = baseItems[itemId];
        if (base) localItems[itemId] = { text: draft, version: base.version };
      }
      writeDatasetBackup(promptStudioStorage(), {
        datasetId,
        writerId: this.host.writerId,
        base: { name: view.name, prefix: view.prefix ?? "", suffix: view.suffix ?? "", items: baseItems },
        local: { name: view.name, prefix: view.prefix ?? "", suffix: view.suffix ?? "", items: localItems },
      });
    }
  }

  /** Sends pending data item drafts with keepalive requests when the page unloads. */
  sendOnLeave(): void {
    for (const [itemId, draft] of Object.entries(this.drafts())) {
      const item = this.findItem(itemId);
      if (!item || draft === (item.text ?? "")) continue;
      try {
        void this.host.transport
          .patchItem(itemId, { text: draft, baseVersion: item.version }, { keepalive: true })
          .catch(() => undefined);
      } catch {
        // A failed leave save must not stop the page from unloading.
      }
    }
  }

  /** Removes this writer's dataset backup entries once the data drafts were saved. */
  clearReplayedBackups(): void {
    if (this.replayBaseVersions.size) return;
    for (const datasetId of Object.keys(this.views())) {
      removeDatasetBackup(promptStudioStorage(), datasetId, this.host.writerId);
    }
  }

  // ------------------------------------------------------------------ dataset page

  /** Reloads the dataset list of the project. */
  async refresh(): Promise<void> {
    const projectId = this.host.projectId();
    if (!projectId) return;
    try {
      const datasets = await this.host.transport.listDatasets(projectId);
      if (this.host.projectId() !== projectId) return;
      this.host.datasets.set(Array.isArray(datasets) ? datasets : []);
    } catch (error) {
      this.host.actionError.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Creates a dataset with a generated name and opens its page. */
  async newDataset(): Promise<void> {
    const projectId = this.host.projectId();
    if (!projectId) return;
    if (this.selectedDatasetId()) {
      if (!(await this.leave())) return;
    } else if (this.host.promptId()) {
      if (!(await this.host.leavePromptForDataset())) return;
    }
    this.host.actionError.set(null);
    try {
      const created = await this.host.transport.createDataset(projectId);
      await this.refresh();
      await this.open(created.id, created);
    } catch (error) {
      this.host.actionError.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Opens a dataset page, saving and backing up the prompt or dataset open before it. */
  async open(
    id: string,
    initial?: PromptStudioDatasetView,
    options: { fromRoute?: boolean } = {}
  ): Promise<boolean> {
    if (!id) return false;
    if (this.selectedDatasetId() === id && this.datasetView()) return true;
    if (this.host.promptId()) {
      if (!(await this.host.leavePromptForDataset())) return false;
    }
    if (!(await this.leave())) return false;
    if (this.selectedDatasetId() === id) return true;
    this.selectedDatasetId.set(id);
    this.datasetNotFound.set(false);
    this.host.actionError.set(null);
    if (!options.fromRoute) this.navigate(id);
    try {
      const view = initial ?? (await this.host.transport.getDataset(id));
      if (this.selectedDatasetId() !== id) return false;
      this.datasetView.set(view);
      this.views.update((rows) => ({ ...rows, [id]: view }));
      return true;
    } catch (error) {
      if (this.selectedDatasetId() !== id) return false;
      if (error instanceof PromptStudioRequestError && error.status === 404) {
        this.datasetView.set(null);
        this.datasetNotFound.set(true);
        return false;
      }
      this.host.actionError.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.loading"))
      );
      return false;
    }
  }

  /** Flushes the dataset component before leaving its page; false keeps it open. */
  async flush(): Promise<boolean> {
    if (!this.selectedDatasetId()) return true;
    const component = this.host.datasetComponent();
    return component ? component.flushPending() : true;
  }

  /** Backs up and flushes the open dataset component, then clears the dataset page state. */
  async leave(): Promise<boolean> {
    if (!this.selectedDatasetId()) return true;
    const component = this.host.datasetComponent();
    const previous = this.selectedDatasetId();
    if (component) {
      component.backupDraft();
      if (!(await component.flushPending())) {
        this.navigate(previous, true);
        return false;
      }
    }
    this.clear();
    return true;
  }

  /** Clears the dataset page state. */
  clear(): void {
    this.selectedDatasetId.set("");
    this.datasetView.set(null);
    this.datasetNotFound.set(false);
  }

  /** The dataset page stored a name or item change: refresh the list and the loaded views. */
  changed(): void {
    void this.refresh();
    void this.refreshOpen();
  }

  /** Re-reads the open dataset so the cached view (data blocks, menu) shows the stored name. */
  private async refreshOpen(): Promise<void> {
    const id = this.selectedDatasetId();
    if (!id) return;
    try {
      const view = await this.host.transport.getDataset(id);
      if (this.selectedDatasetId() !== id) return;
      this.views.update((rows) => ({ ...rows, [id]: view }));
      const open = this.datasetView();
      if (open && open.id === id) this.datasetView.set(view);
    } catch {
      // A dataset removed meanwhile is handled by its delete event.
    }
  }

  /** The dataset of the open page was deleted. */
  deleted(id: string): void {
    this.host.datasets.update((rows) => rows.filter((row) => row.id !== id));
    this.views.update((rows) => {
      const next = { ...rows };
      delete next[id];
      return next;
    });
    if (this.selectedDatasetId() === id) {
      this.clear();
      if (!this.host.router || !/^\/studio\/prompts\/datasets\//.test(this.host.router.url)) return;
      void this.host.router.navigate(["/studio/prompts"]).catch(() => undefined);
    }
  }

  /** Navigates to the dataset page, optionally restoring the address. */
  navigate(id: string, restore = false): void {
    if (!this.host.router) return;
    const target = `/studio/prompts/datasets/${id}`;
    if (!restore && this.host.router.url === target) return;
    void this.host.router
      .navigate(["/studio/prompts/datasets", id], { replaceUrl: restore })
      .catch(() => undefined);
  }

  /** Runs every variant or item of a block through the run service. */
  async executeAll(blockId: string): Promise<void> {
    const promptId = this.host.promptId();
    if (!promptId) return;
    this.host.actionError.set(null);
    try {
      if (!(await this.host.savePrompt())) return;
      if (this.host.promptId() !== promptId) return;
      await this.host.transport.createBatch(promptId, blockId);
      this.host.setCompletionPage(1);
      await this.host.loadCompletions(promptId, 1);
    } catch (error) {
      this.host.actionError.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.generate"))
      );
    }
  }

  /** Cancels every live completion of a batch. */
  async cancelBatch(batchId: string): Promise<void> {
    const promptId = this.host.promptId();
    if (!promptId) return;
    this.host.actionError.set(null);
    try {
      await this.host.transport.cancelBatch(batchId);
      await this.host.loadCompletions(promptId);
    } catch (error) {
      this.host.actionError.set(
        promptStudioErrorMessage(error, this.host.translate.instant("harness.promptStudio.error"))
      );
    }
  }
}
