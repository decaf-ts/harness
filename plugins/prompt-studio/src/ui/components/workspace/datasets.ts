/**
 * @module harness-prompt-studio/ui/components/workspace/datasets
 * @description Dataset and data block state of the Prompt Studio workspace: the dataset page
 * (open, create, delete, leave), the dataset views of the data blocks of the open prompt, the
 * select dataset window and batch actions.
 * @summary One owner of the dataset state; the workspace supplies callbacks to its own prompt
 * state (save, apply a new data block, reload completions). All dataset text drafts (item texts
 * and affix) live in `PromptStudioDatasetDrafts`, shared with the dataset page component: item
 * saves carry the head version and `updatedAt` as base, affix saves carry the dataset `updatedAt`,
 * leaving flushes until no draft differs, and views are always re-read when a prompt opens or
 * another tab may have changed a dataset. Opening a dataset of another project loads that project's
 * lists, so an address opened directly keeps the side menu and the New buttons working.
 */
import { computed, signal } from "@angular/core";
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
import { removeDatasetBackup, promptStudioStorage } from "./backup";
import { PromptStudioDatasetDrafts } from "./dataset-drafts";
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
  /** Loads a project's lists when an opened dataset belongs to another project. */
  openProject(projectId: string): Promise<void>;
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
  /** One draft and save owner of dataset item texts and affixes, shared with the dataset page. */
  readonly draftStore: PromptStudioDatasetDrafts;
  /** Dataset open on its page; empty while a prompt or the list is shown. */
  readonly selectedDatasetId = signal("");
  /** Dataset page view of the open dataset, read from the shared draft store. */
  readonly datasetView = computed<PromptStudioDatasetView | null>(() => {
    const id = this.selectedDatasetId();
    return id ? this.draftStore.views()[id] ?? null : null;
  });
  /** Whether the dataset of the address does not exist. */
  readonly datasetNotFound = signal(false);
  /** Whether the dataset page is leaving (its fields are locked while it flushes). */
  readonly leaving = signal(false);
  /** Pending request of a new data block. */
  readonly request = signal<IPromptStudioDataRequest | null>(null);
  /** Dataset chosen in the select dataset window. */
  readonly choice = signal("");
  /** Refusal shown in the select dataset window. */
  readonly selectError = signal<string | null>(null);

  /** Shared draft store. */
  constructor(private readonly host: IPromptStudioDatasetHost) {
    this.draftStore = new PromptStudioDatasetDrafts({
      transport: host.transport,
      translate: host.translate,
      writerId: () => host.writerId,
    });
  }

  /** Dataset views as a map, for the workspace (item texts and affix of data blocks). */
  get views() {
    return this.draftStore.views;
  }

  /** Item text drafts edited from data blocks, by item id. */
  get drafts() {
    return this.draftStore.drafts;
  }

  /** Last dataset save error. */
  get saveError() {
    return this.draftStore.error;
  }

  /** Whether a dataset text save is in flight. */
  get saving() {
    return this.draftStore.saving;
  }

  /** Dataset views as a list, for the editor and the preview. */
  list(): PromptStudioDatasetView[] {
    return Object.values(this.draftStore.views());
  }

  /** Item ids whose draft differs from the stored text, for the dirty variants list. */
  dirtyIds(): string[] {
    return this.draftStore.dirtyItemIds();
  }

  /** Whether any dataset text draft differs from the server. */
  hasDirty(): boolean {
    return this.draftStore.hasDirty();
  }

  /** Sorted items of a view. */
  sorted(view: PromptStudioDatasetView): PromptStudioItemView[] {
    return sortedDatasetItems(view);
  }

  /** Item of any loaded dataset or of the open dataset page, by id. */
  findItem(itemId: string): PromptStudioItemView | undefined {
    return this.draftStore.item(itemId);
  }

  /** Text of an item changed in the editor. */
  changeText(change: { itemId: string; value: string }): void {
    this.draftStore.changeItem(change.itemId, change.value);
  }

  /** Clears the prompt-side data state when no prompt is open, keeping dirty drafts. */
  clearPromptData(): void {
    for (const id of Object.keys(this.draftStore.views())) {
      this.draftStore.normalizeDrafts(id);
    }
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
      let view = this.draftStore.view(datasetId);
      if (!view) {
        view = await this.host.transport.getDataset(datasetId);
        this.draftStore.setView(view as PromptStudioDatasetView);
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
   * Reads the datasets of the data blocks of a draft from the server (never reusing a cached
   * view, so edits made on the dataset page or in another tab are shown) and replays their
   * backup entries through the shared draft owner.
   */
  async ensureViews(messages: readonly PromptStudioMessage[]): Promise<void> {
    const ids = dataDatasetIds(messages);
    for (const id of ids) {
      try {
        const view = await this.host.transport.getDataset(id);
        this.draftStore.attach(view as PromptStudioDatasetView);
      } catch {
        // A dataset removed meanwhile stays out of the cache; the block renders without it.
      }
    }
  }

  /** Saves every dirty dataset text draft, looping until no draft differs from the server. */
  async saveDrafts(): Promise<boolean> {
    return this.draftStore.flush();
  }

  /** Writes the local backups of the dirty dataset drafts; `false` when storage refused. */
  backupDrafts(): boolean {
    return this.draftStore.backup();
  }

  /** Sends pending dataset drafts with keepalive requests when the page unloads. */
  sendOnLeave(): void {
    this.draftStore.sendKeepalive();
  }

  /** Rewrites or removes this writer's dataset backups once the drafts are saved. */
  clearReplayedBackups(): void {
    this.draftStore.syncOwnBackups();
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
    this.draftStore.error.set(null);
    if (!options.fromRoute) this.navigate(id);
    try {
      const view = initial ?? (await this.host.transport.getDataset(id));
      if (this.selectedDatasetId() !== id) return false;
      this.draftStore.attach(view as PromptStudioDatasetView);
      if (view.projectId && view.projectId !== this.host.projectId()) {
        await this.host.openProject(view.projectId);
        if (this.selectedDatasetId() !== id) return false;
      }
      return true;
    } catch (error) {
      if (this.selectedDatasetId() !== id) return false;
      if (error instanceof PromptStudioRequestError && error.status === 404) {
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
    return component ? component.flushPending() : this.draftStore.flush([this.selectedDatasetId()]);
  }

  /** Backs up and flushes the open dataset component, then clears the dataset page state. */
  async leave(): Promise<boolean> {
    if (!this.selectedDatasetId()) return true;
    const component = this.host.datasetComponent();
    const previous = this.selectedDatasetId();
    this.leaving.set(true);
    try {
      if (component) {
        component.backupDraft();
        if (!(await component.flushPending())) {
          this.navigate(previous, true);
          return false;
        }
      } else if (!(await this.draftStore.flush([previous]))) {
        this.navigate(previous, true);
        return false;
      }
      this.clear();
      return true;
    } finally {
      this.leaving.set(false);
    }
  }

  /** Clears the dataset page state. */
  clear(): void {
    this.selectedDatasetId.set("");
    this.datasetNotFound.set(false);
  }

  /** The dataset page stored a name or item change: refresh the list and the loaded views. */
  changed(): void {
    void this.refresh();
    void this.refreshViews();
  }

  /** Re-reads every loaded dataset so data blocks show names and affix stored elsewhere. */
  async refreshViews(): Promise<void> {
    const ids = Object.keys(this.draftStore.views());
    for (const id of ids) {
      try {
        const view = await this.host.transport.getDataset(id);
        if (!this.draftStore.view(id)) continue;
        this.draftStore.setView(view as PromptStudioDatasetView);
      } catch {
        // A dataset removed meanwhile is handled by its delete event.
      }
    }
  }

  /** The dataset of the open page was deleted. */
  deleted(id: string): void {
    this.host.datasets.update((rows) => rows.filter((row) => row.id !== id));
    removeDatasetBackup(promptStudioStorage(), id, this.host.writerId);
    this.draftStore.forgetDataset(id);
    this.draftStore.views.update((rows) => {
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
