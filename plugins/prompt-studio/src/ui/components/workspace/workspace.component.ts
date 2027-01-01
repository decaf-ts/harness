/**
 * @module harness-prompt-studio/ui/components/workspace
 * @description Workspace of Prompt Studio: project side menu, model bar, editor with tabs and
 * the completions of the open prompt.
 * @summary Owns the page state: loads the projects (opening project `default` when none is
 * chosen), lists the prompts and datasets of the chosen project, creates, opens, saves and
 * deletes prompts, patches model and parameters, starts a completion and follows the update
 * source `PromptStudio` of the open prompt. One owner keeps the local draft and the save queue of
 * every prompt id: the draft owns the WHOLE document (messages, blocks, variants, texts and
 * variables), every structural change goes through it and autosaves in the same serialized queue,
 * and a server answer or reload never drops a local change. The draft also remembers the last
 * server-confirmed document, so the dirty variants it publishes are local edits, never a copy of
 * the same value on both sides. One PATCH per prompt runs at a time addressed to that prompt id
 * with its latest revision; a document save reads the current draft when the request is sent, so a
 * save queued behind a `409` reload carries the merged document. A `409` stale revision reloads the
 * prompt and keeps the local changes, then retries a document save once at the merged revision.
 * Opening another prompt flushes pending text first, and the last open wins: an earlier open still
 * waiting for a pending save or a slow answer drops its late result. Duplicating a prompt waits for
 * the pending saves of the open prompt first, so the copy carries what the screen shows. The
 * workspace follows the address (`/studio/prompts/:promptId`) on every navigation, so what is shown
 * always matches the URL and only one workspace stays mounted. An unknown or deleted prompt shows a
 * not-found state with the default project loaded. Leaves always save the dirty draft and first
 * write a synchronous local backup of the unsaved document in `localStorage`: going back to the
 * list, switching prompt or project, destroying the component and a page unload write this
 * instance's own entry before any request; a page unload also sends the pending draft with a
 * keepalive request, and blocks with `beforeunload` while a save is in flight or when the backup
 * cannot be stored (quota). Every editor instance is its own writer (key prefix, prompt id and
 * writer id) and removes only its own entry; a successful save removes the entry when the saved
 * content covers the draft, else rewrites it. Opening a prompt replays every entry of that prompt:
 * server content equal to the entry's draft removes the entry; the same base revision applies the
 * draft, saves and removes the entry after acceptance; another revision never replaces the active
 * server text and adds only the draft's changed texts as non-active recovery variants (with a
 * notice), saving before removing the entry. A failed replay save keeps the entry, and only a
 * deleted prompt removes every entry of that prompt. A server view older than the known revision
 * is ignored, and conflicts resolved by keeping both sides (the same variant text edited on both
 * tabs, an edit or move against a delete) show a notice that stays until dismissed.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  model,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, NavigationEnd, Router } from "@angular/router";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { filter } from "rxjs";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { PROMPT_STUDIO_UPDATES } from "../../../shared/constants";
import type { IPromptStudioVariableChange } from "../variable-popover/variable-popover.component";
import type {
  PromptStudioCompletionView,
  PromptStudioCostTotal,
  PromptStudioDatasetSummary,
  PromptStudioDatasetView,
  PromptStudioItemView,
  PromptStudioMessage,
  PromptStudioParams,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
  PromptStudioVariablePair,
} from "../../../shared/contracts";
import { resolveVariables } from "../../../shared/compose";
import { setOwnProperty } from "../../../shared/own";
import type { PromptStudioCost } from "../../helpers/format";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PromptStudioRequestError } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioCompletionCardComponent } from "../completion-card/completion-card.component";
import { DcfHarnessPromptStudioDatasetComponent } from "../dataset/dataset.component";
import { DcfHarnessPromptStudioEditorComponent } from "../editor/editor.component";
import { DcfHarnessPromptStudioModelBarComponent } from "../model-bar/model-bar.component";
import type { IPromptStudioParamChange } from "../model-bar/theme";
import { DcfHarnessPromptStudioPreviewComponent } from "../preview/preview.component";
import { DcfHarnessPromptStudioSideMenuComponent } from "../side-menu/side-menu.component";
import {
  applyServerView,
  type PromptStudioMergeNotice,
} from "./merge";
import {
  promptStudioStorage,
  replayPromptBackups,
  writePromptDraftBackup,
  removePromptBackup,
  removePromptBackups,
} from "./backup";
import {
  PromptStudioDatasetDesk,
  type IPromptStudioDataRequest,
} from "./datasets";
import {
  cloneMessages,
  copyVariables,
  dirtyTextIds,
  documentDiffers,
  draftFromView,
  hasUnsavedDocument,
  mergeQueuedPatch,
  pendingPatchOf,
  pruneDocumentTexts,
  datasetIdFromAddress,
  promptDocumentPatch,
  promptIdFromAddress,
  sameParamValue,
  type IPromptDraft,
  type IPatchQueue,
  type ISentPatch,
} from "./document";
import {
  harnessPromptStudioWorkspaceTheme,
  type IHarnessPromptStudioWorkspaceTheme,
} from "./theme";

/**
 * @description Workspace of Prompt Studio (`ngx-decaf-harness-prompt-studio-workspace`)
 * @class DcfHarnessPromptStudioWorkspaceComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-workspace",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
      DcfTranslatePipe,
    DcfHarnessPromptStudioSideMenuComponent,
    DcfHarnessPromptStudioModelBarComponent,
    DcfHarnessPromptStudioEditorComponent,
    DcfHarnessPromptStudioCompletionCardComponent,
    DcfHarnessModalComponent,
    DcfHarnessPromptStudioDatasetComponent,
    DcfHarnessPromptStudioPreviewComponent,
  ],
  templateUrl: "./workspace.component.html",
  styleUrl: "./workspace.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioWorkspaceComponent
  implements IDecafComponent, OnInit
{
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioWorkspaceTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioWorkspaceTheme>(
    () =>
      mergeTheme<IHarnessPromptStudioWorkspaceTheme>(
        harnessPromptStudioWorkspaceTheme,
        this.theme()
      )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(
    `dcf-harness-prompt-studio-workspace-${generateRandomValue()}`
  );
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Prompt to open, when the route carries it. */
  readonly promptId = input<string>("");

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  protected readonly projects = signal<ProjectView[]>([]);
  protected readonly projectId = signal("");
  protected readonly prompts = signal<PromptStudioPromptSummary[]>([]);
  protected readonly datasets = signal<PromptStudioDatasetSummary[]>([]);
  protected readonly selectedId = signal("");
  /** Dataset page component, to flush and back up its drafts when leaving it. */
  protected readonly datasetComponent = viewChild(DcfHarnessPromptStudioDatasetComponent);
  /** Prompt id whose draft is on screen; empty while no prompt is shown. */
  private readonly loadedId = signal("");
  /** Open prompt as the screen shows it: the server view with the local draft merged in. */
  protected readonly prompt = signal<PromptStudioPromptView | null>(null);
  /**
   * Whether the prompt in the address (`selectedId`) is not the one loaded on screen: while a
   * prompt is loading or another one is still shown, the editor, model bar, Save and Generate are
   * disabled and drop edits, so nothing typed or generated lands on the wrong prompt.
   */
  protected readonly switching = computed<boolean>(
    () => !!this.selectedId() && this.loadedId() !== this.selectedId()
  );
  /** Draft texts of the open prompt by variant id. */
  protected readonly drafts = signal<Record<string, string>>({});
  /** Stored variables of the chosen project, read from the project variables route. */
  protected readonly projectVariables = signal<Record<string, string>>({});
  /** Whether the Preview dialog is open. */
  protected readonly previewOpen = signal(false);
  /** Whether the project panel is open. */
  protected readonly projectPanelOpen = signal(false);
  /** Resolved values of the project and prompt variables: the prompt scope wins. */
  protected readonly resolvedVariables = computed<Record<string, string>>(() =>
    resolveVariables(this.projectVariables(), this.prompt()?.variables ?? {}).values
  );
  /** Variants whose draft text differs from the last saved text. */
  private readonly dirty = signal<Set<string>>(new Set());
  /** Dirty variant and item ids, published to the editor so a block can ask to save when left. */
  protected readonly dirtyVariants = computed<readonly string[]>(() => [
    ...new Set<string>([...this.dirty(), ...this.datasetDesk.dirtyIds()]),
  ]);
  /** Dataset views as a list, for the editor and the preview. */
  protected readonly datasetViewList = computed<PromptStudioDatasetView[]>(() =>
    this.datasetDesk.list()
  );
  /** Variant and data item texts for the model bar estimate. */
  protected readonly modelBarTexts = computed<Record<string, string>>(() => ({ ...this.drafts(), ...this.datasetDesk.drafts() }));
  /** Batch ids of the open prompt that still have live completions. */
  protected readonly liveBatches = computed<string[]>(() => {
    const ids: string[] = [];
    for (const row of this.completions()) {
      if (!row.batchId) continue;
      if (row.status !== "queued" && row.status !== "running") continue;
      if (!ids.includes(row.batchId)) ids.push(row.batchId);
    }
    return ids;
  });
  protected readonly completions = signal<PromptStudioCompletionView[]>([]);
  protected readonly totalCompletions = signal(0);
  /** Finished completions of the open prompt with no known price, counted by the server. */
  protected readonly unpricedCount = signal(0);
  protected readonly completionPage = signal(1);
  protected readonly costTotals = signal<PromptStudioCostTotal[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly generating = signal(false);
  protected readonly stale = signal(false);
  /** Notices of merge conflicts resolved by keeping both sides; each stays until dismissed. */
  protected readonly mergeNotices = signal<readonly IMergeNoticeRow[]>([]);
  protected readonly notFound = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  private stopUpdates: (() => void) | null = null;
  /** Draft of every prompt id this screen has opened. */
  private readonly stateById = new Map<string, IPromptDraft>();
  /** Save queue of every prompt id with a PATCH in flight or waiting. */
  private readonly queues = new Map<string, IPatchQueue>();
  /** Ticket of the last open request: a stale open drops its late result so the last click wins. */
  private openToken = 0;
  /** Sequence of merge notice rows, so their ids are stable. */
  private noticeSeq = 0;
  /** Id of this editor instance; it owns one backup entry per prompt. */
  protected readonly writerId = generateRandomValue(12);
  /** Dataset page and data-block state of the workspace. */
  protected readonly datasetDesk = new PromptStudioDatasetDesk({
    transport: this.transport,
    translate: this.translate,
    router: this.router,
    writerId: this.writerId,
    actionError: this.actionError,
    datasets: this.datasets,
    projectId: () => this.projectId(),
    datasetComponent: () => this.datasetComponent(),
    promptId: () => this.selectedId(),
    promptDraft: () => this.selectedDraft(),
    leavePromptForDataset: () => this.leavePromptForDataset(),
    applyDataBlock: (request, datasetId, firstItem) =>
      this.applyDataBlock(request, datasetId, firstItem),
    syncPrompt: () => this.syncSelected(),
    savePrompt: () => this.save(),
    loadCompletions: (promptId, page) => this.loadCompletions(promptId, page),
    setCompletionPage: (page) => this.completionPage.set(page),
  });
  /** Dataset open on its page; empty while a prompt or the list is shown. */
  protected readonly selectedDatasetId = this.datasetDesk.selectedDatasetId;
  /** Dataset page view of the open dataset. */
  protected readonly datasetView = this.datasetDesk.datasetView;
  /** Whether the dataset of the address does not exist. */
  protected readonly datasetNotFound = this.datasetDesk.datasetNotFound;
  /** Item text drafts edited from data blocks, by item id. */
  protected readonly dataDrafts = this.datasetDesk.drafts;
  /** Pending request of a new data block: the message role and its place. */
  protected readonly dataRequest = this.datasetDesk.request;
  /** Dataset chosen in the select dataset window. */
  protected readonly selectDatasetChoice = this.datasetDesk.choice;
  /** Refusal shown in the select dataset window. */
  protected readonly selectDatasetError = this.datasetDesk.selectError;
  /**
   * Leaves the page: writes the local backup of the unsaved document synchronously first, then
   * blocks while a save is in flight or when the backup could not be stored (quota), else sends
   * the pending edits with a keepalive request.
   */
  private readonly beforeUnload = (event: Event): void => {
    if (this.selectedDatasetId()) {
      const component = this.datasetComponent();
      if (!component) return;
      component.backupDraft();
      component.sendOnLeave();
      return;
    }
    if (!this.selectedDraft()) return;
    this.datasetDesk.backupDrafts();
    const backedUp = this.backupOpenDraft();
    if (!backedUp || this.saving()) {
      event.preventDefault();
      (event as BeforeUnloadEvent).returnValue = "";
      return;
    }
    this.sendOnLeave();
    this.datasetDesk.sendOnLeave();
  };

  /** Inference cost per currency, summed by the server over every completion of the prompt. */
  protected readonly costs = computed<PromptStudioCost[]>(() =>
    this.costTotals().map((total) => ({ currency: total.currency, amount: total.cost }))
  );

  /** Number of completion pages. */
  protected readonly completionPages = computed<number>(() =>
    Math.max(1, Math.ceil(this.totalCompletions() / COMPLETION_PAGE_SIZE))
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.stopUpdates?.();
      window.removeEventListener("beforeunload", this.beforeUnload);
      if (this.selectedDatasetId()) {
        this.datasetComponent()?.backupDraft();
        void this.datasetComponent()?.flushPending();
        return;
      }
      const id = this.selectedId();
      if (!id || !this.selectedDraft()) return;
      this.datasetDesk.backupDrafts();
      this.backupOpenDraft();
      void this.flushPending().then((ok) => {
        if (ok) {
          removePromptBackup(promptStudioStorage(), id, this.writerId);
          this.datasetDesk.clearReplayedBackups();
        }
      });
    });
    window.addEventListener("beforeunload", this.beforeUnload);
    const routePrompt = this.route?.snapshot?.paramMap?.get("promptId") ?? "";
    const routeDataset = this.route?.snapshot?.paramMap?.get("datasetId") ?? "";
    const initial =
      routePrompt || promptIdFromAddress(this.router?.url ?? "") || this.promptId();
    void this.start(initial, routeDataset || datasetIdFromAddress(this.router?.url ?? ""));
    const router = this.router;
    if (router?.events?.pipe) {
      router.events
        .pipe(
          filter((event): event is NavigationEnd => event instanceof NavigationEnd),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((event) => void this.followAddress(event.urlAfterRedirects));
    }
  }

  /** Text of one variant changed in the editor. */
  protected handleTextChange(change: { id: string; value: string }): void {
    if (this.switching()) return;
    const state = this.selectedDraft();
    if (!state) return;
    state.texts[change.id] = change.value;
    this.syncSelected();
  }

  /** Messages of the open prompt changed in the editor (block or variant structure). */
  protected handleMessagesChange(messages: PromptStudioMessage[]): void {
    if (this.switching()) return;
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    state.messages = cloneMessages(messages);
    pruneDocumentTexts(state);
    this.syncSelected();
    void this.datasetDesk.ensureViews(state.messages);
    // Every structural edit (add, mute, delete, rename, drag, variant change) saves by itself,
    // in the same serialized queue as the text saves, and is retried once after a stale 409 reload.
    void this.patch(id, null, { document: true, structural: true });
  }

  /** A new empty variant was added to a block. */
  /** A data block asked for a dataset: opens the select dataset window. */
  protected handleAddDataRequest(request: IPromptStudioDataRequest): void {
    if (!this.switching()) this.datasetDesk.requestDataset(request);
  }

  protected handleAddVariant(change: { blockId: string; variantId: string }): void {
    if (this.switching()) return;
    const state = this.selectedDraft();
    if (!state) return;
    if (!Object.prototype.hasOwnProperty.call(state.texts, change.variantId)) {
      state.texts[change.variantId] = "";
    }
    this.syncSelected();
  }

  /** A variant was duplicated: the new variant starts with the same latest text. */
  protected handleDuplicateVariant(change: {
    blockId: string;
    variantId: string;
    newId: string;
  }): void {
    if (this.switching()) return;
    const state = this.selectedDraft();
    if (!state) return;
    state.texts[change.newId] =
      state.texts[change.variantId] ?? state.savedTexts[change.variantId] ?? "";
    this.syncSelected();
  }

  /** A variant was cleared: its text becomes empty and is saved under the versioning rule. */
  protected async handleClearVariant(change: { blockId: string; variantId: string }): Promise<void> {
    if (this.switching()) return;
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    state.texts[change.variantId] = "";
    this.syncSelected();
    // The document save carries the messages too, so a variant added locally and not yet on the
    // server is accepted by the text rule instead of refused with 400 "Unknown variant".
    await this.patch(id, null, { document: true });
  }

  /** A variable value changed in its popover or on the Variables tab. */
  protected async handleVariableChange(change: IPromptStudioVariableChange): Promise<void> {
    if (this.switching()) return;
    if (change.scope === "project") {
      const projectId = this.projectId();
      if (!projectId) return;
      try {
        // The PUT replaces the whole list: read the current server list and apply only this
        // change on top of it, so a variable another tab added meanwhile is never deleted.
        const current = await this.transport.getProjectVariables(projectId);
        const merged = new Map<string, string>();
        for (const pair of Array.isArray(current) ? current : []) {
          merged.set(pair.name, pair.value);
        }
        merged.set(change.name, change.value);
        const pairs = [...merged.entries()].map(([name, value]) => ({ name, value }));
        const saved = await this.transport.putProjectVariables(projectId, pairs);
        if (this.projectId() === projectId) {
          this.setProjectVariables(Array.isArray(saved) ? saved : pairs);
        }
      } catch (error) {
        this.actionError.set(
          promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
        );
      }
      return;
    }
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    setOwnProperty(state.variables, change.name, change.value);
    this.syncSelected();
    await this.patch(id, null, { document: true });
  }

  /** The project panel stored the project name or its variables. */
  protected handleProjectSaved(payload: {
    project?: ProjectView;
    variables?: PromptStudioVariablePair[];
  }): void {
    if (payload.project) {
      this.projects.update((rows) =>
        rows.map((row) => (row.id === payload.project!.id ? payload.project! : row))
      );
    }
    if (payload.variables) this.setProjectVariables(payload.variables);
  }

  protected async handleProjectChange(projectId: string): Promise<void> {
    if (!projectId || projectId === this.projectId()) return;
    if (this.selectedDatasetId() && !(await this.datasetDesk.leave())) return;
    const previous = this.selectedId();
    this.datasetDesk.backupDrafts();
    this.backupOpenDraft();
    if (!(await this.flushPending())) return;
    if (previous) removePromptBackup(promptStudioStorage(), previous, this.writerId);
    this.projectId.set(projectId);
    this.clearSelection();
    this.clearAddress();
    await this.loadProject(projectId);
  }

  protected handleChanged(): void {
    void this.refreshProject();
  }

  /**
   * Duplicates a prompt after the pending saves of the open prompt settle, so the copy carries
   * what the screen shows instead of the server state from before those saves.
   */
  protected async handleDuplicate(id: string): Promise<void> {
    if (!(await this.flushPending())) return;
    this.actionError.set(null);
    try {
      await this.transport.duplicatePrompt(id);
      await this.refreshProject();
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  protected handleDeleted(id: string): void {
    this.prompts.update((rows) => rows.filter((row) => row.id !== id));
    this.stateById.delete(id);
    this.queues.delete(id);
    removePromptBackups(promptStudioStorage(), id);
    if (this.selectedId() === id) {
      this.clearSelection();
      this.clearAddress();
    }
  }

  protected async handleModelChange(change: { provider: string; model: string }): Promise<void> {
    if (this.switching()) return;
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    state.provider = change.provider;
    state.model = change.model;
    state.dirtyModel = true;
    this.syncSelected();
    await this.patch(id, { provider: change.provider, model: change.model });
  }

  protected async handleParamsChange(change: IPromptStudioParamChange): Promise<void> {
    if (this.switching()) return;
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    if (change.value === undefined || change.value === null || change.value === "") {
      delete state.params[change.key];
    } else {
      state.params[change.key] = change.value;
    }
    state.dirtyParams.add(change.key);
    this.syncSelected();
    await this.patch(id, { params: { ...state.params } });
  }

  /** Saves the open prompt; refused while the prompt in the address is not the one loaded. */
  protected async save(): Promise<boolean> {
    if (this.switching()) return false;
    return this.persistDraft();
  }

  /** Writes the draft of the selected prompt and the edited data item texts. */
  private async persistDraft(): Promise<boolean> {
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return false;
    if (!(await this.datasetDesk.saveDrafts())) return false;
    return this.patch(id, null, { document: true });
  }

  /**
   * PATCH body of the whole local document: messages, the texts of their text variants and the
   * prompt variables. One shape for every document save, so a variant or a text added locally
   * is always sent with the messages that hold it.
   */
  protected async handleNotes(change: { notes: string }): Promise<void> {
    if (this.switching()) return;
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    state.notes = change.notes;
    state.dirtyNotes = true;
    this.syncSelected();
    await this.patch(id, { notes: change.notes });
  }

  protected async newPrompt(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    if (!(await this.datasetDesk.leave())) return;
    if (!(await this.flushPending())) return;
    this.actionError.set(null);
    try {
      const created = await this.transport.createPrompt(projectId);
      await this.refreshProject();
      await this.openPrompt(created.id, created);
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  protected async openPrompt(
    id: string,
    initial?: PromptStudioPromptView,
    options: { fromRoute?: boolean } = {}
  ): Promise<boolean> {
    if (!id) return false;
    // Every open takes a ticket: while an earlier open waits for a pending save or a slow answer,
    // a newer click (Alpha, Beta, Alpha) is the one that stays on screen.
    const ticket = ++this.openToken;
    if (this.selectedDatasetId()) {
      const previousDataset = this.selectedDatasetId();
      if (!(await this.datasetDesk.leave())) {
        if (ticket === this.openToken) this.datasetDesk.navigate(previousDataset, true);
        return false;
      }
      if (ticket !== this.openToken) return false;
    }
    if (this.selectedId() && this.selectedId() !== id) {
      const previous = this.selectedId();
      this.backupOpenDraft();
      if (!(await this.flushPending())) return false;
      removePromptBackup(promptStudioStorage(), previous, this.writerId);
      if (ticket !== this.openToken) return false;
    }
    if (ticket !== this.openToken) return false;
    const previousId = this.selectedId();
    this.selectedId.set(id);
    this.notFound.set(false);
    this.stale.set(false);
    this.actionError.set(null);
    try {
      const view = initial ?? (await this.transport.getPrompt(id));
      if (ticket !== this.openToken || this.selectedId() !== id) return false;
      const existing = this.stateById.get(id);
      if (existing) {
        this.mergeServerView(existing, view, { keepDrafts: true, keepFields: true });
      } else {
        this.stateById.set(id, draftFromView(view));
      }
      this.applyBackups(id, view);
      this.syncSelected();
      void this.datasetDesk.ensureViews(this.stateById.get(id)?.messages ?? view.messages ?? []);
      if (!options.fromRoute) this.navigateToPrompt(id);
      if (view.projectId && view.projectId !== this.projectId()) {
        this.projectId.set(view.projectId);
        await this.loadProject(view.projectId);
        if (ticket !== this.openToken) return false;
      }
      this.subscribeUpdates(id);
      this.completionPage.set(1);
      await this.loadCompletions(id, 1);
      return true;
    } catch (error) {
      if (ticket !== this.openToken) return false;
      if (this.selectedId() === id) {
        if (error instanceof PromptStudioRequestError && error.status === 404) {
          this.stopUpdates?.();
          this.stopUpdates = null;
          this.stateById.delete(id);
          this.queues.delete(id);
          removePromptBackups(promptStudioStorage(), id);
          this.selectedId.set(id);
          this.loadedId.set("");
          this.prompt.set(null);
          this.drafts.set({});
          this.dirty.set(new Set());
          this.completions.set([]);
          this.totalCompletions.set(0);
          this.unpricedCount.set(0);
          this.costTotals.set([]);
          this.notFound.set(true);
          this.updateSaving();
        } else {
          this.selectedId.set(previousId);
          this.syncSelected();
          this.actionError.set(
            promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.loading"))
          );
        }
      }
      return false;
    }
  }

  protected async generate(): Promise<void> {
    const current = this.prompt();
    if (!current || this.generating() || this.switching()) return;
    this.generating.set(true);
    this.actionError.set(null);
    try {
      if (!(await this.save()) || !this.prompt()) return;
      if (this.selectedId() !== current.id || this.prompt()?.id !== current.id) return;
      await this.transport.generate(current.id);
      this.completionPage.set(1);
      await this.loadCompletions(current.id, 1);
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.generate"))
      );
    } finally {
      this.generating.set(false);
    }
  }

  protected async cancelCompletion(id: string): Promise<void> {
    const promptId = this.selectedId();
    if (!promptId) return;
    this.actionError.set(null);
    try {
      await this.transport.cancelCompletion(id);
      await this.loadCompletions(promptId);
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Loads the next page of older completions. */
  protected async loadOlder(): Promise<void> {
    const promptId = this.selectedId();
    if (!promptId || this.completionPage() >= this.completionPages()) return;
    await this.loadCompletions(promptId, this.completionPage() + 1);
  }

  /** Loads the previous page of newer completions. */
  protected async loadNewer(): Promise<void> {
    const promptId = this.selectedId();
    if (!promptId || this.completionPage() <= 1) return;
    await this.loadCompletions(promptId, this.completionPage() - 1);
  }

  /** Follows a change of the address: the open prompt always matches the URL. */
  private async followAddress(url: string): Promise<void> {
    const datasetId = datasetIdFromAddress(url);
    if (datasetId) {
      if (datasetId === this.selectedDatasetId()) return;
      void this.datasetDesk.open(datasetId, undefined, { fromRoute: true });
      return;
    }
    if (this.selectedDatasetId()) {
      const promptId = promptIdFromAddress(url);
      if (promptId) {
        void this.openPrompt(promptId, undefined, { fromRoute: true });
        return;
      }
      void this.datasetDesk.leave();
      return;
    }
    const id = promptIdFromAddress(url);
    if (id === this.selectedId()) return;
    if (!id) {
      // Going back to the list saves the dirty editor before the prompt leaves the screen.
      const previous = this.selectedId();
      const state = this.selectedDraft();
      if (state && pendingPatchOf(state)) {
        this.backupOpenDraft();
        void this.saveThenClear(previous);
        return;
      }
      this.clearSelection();
      return;
    }
    const previous = this.selectedId();
    void this.openPrompt(id, undefined, { fromRoute: true }).then((ok) => {
      if (!ok && previous && this.selectedId() === previous) {
        this.navigateToPrompt(previous, true);
      }
    });
  }

  /** Saves the dirty draft before returning to the prompt list; a refused save keeps it open. */
  private async saveThenClear(previous: string): Promise<void> {
    this.backupOpenDraft();
    if (!(await this.flushPending())) {
      if (previous && this.selectedId() === previous) {
        this.navigateToPrompt(previous, true);
      }
      return;
    }
    if (previous) removePromptBackup(promptStudioStorage(), previous, this.writerId);
    if (this.selectedId() === previous) this.clearSelection();
  }

  private async start(routePrompt: string, routeDataset = ""): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const projects = await this.transport.projects();
      this.projects.set(Array.isArray(projects) ? projects : []);
      if (routeDataset) {
        // Opened from the address: the default project loads under the not-found message.
        if (await this.datasetDesk.open(routeDataset, undefined, { fromRoute: true })) return;
      }
      if (routePrompt) {
        // Opened from the address: keep it as it is. When the prompt does not exist the
        // default project still loads under the not-found message.
        if (await this.openPrompt(routePrompt, undefined, { fromRoute: true })) return;
      }
      const chosen =
        this.projects().find((project) => project.id === "default") ??
        this.projects()[0] ??
        null;
      if (!chosen) return;
      this.projectId.set(chosen.id);
      await this.loadProject(chosen.id);
    } catch (error) {
      this.error.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.loading.set(false);
    }
  }

  private async loadProject(projectId: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [prompts, datasets, variables] = await Promise.all([
        this.transport.listPrompts(projectId),
        this.transport.listDatasets(projectId),
        this.transport.getProjectVariables(projectId).catch(() => []),
      ]);
      if (this.projectId() !== projectId) return;
      this.prompts.set(Array.isArray(prompts) ? prompts : []);
      this.datasets.set(Array.isArray(datasets) ? datasets : []);
      this.setProjectVariables(Array.isArray(variables) ? variables : []);
    } catch (error) {
      if (this.projectId() === projectId) {
        this.error.set(
          promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
        );
      }
    } finally {
      this.loading.set(false);
    }
  }

  private async refreshProject(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    try {
      const [prompts, datasets, variables] = await Promise.all([
        this.transport.listPrompts(projectId),
        this.transport.listDatasets(projectId),
        this.transport.getProjectVariables(projectId).catch(() => []),
      ]);
      if (this.projectId() !== projectId) return;
      this.prompts.set(Array.isArray(prompts) ? prompts : []);
      this.datasets.set(Array.isArray(datasets) ? datasets : []);
      this.setProjectVariables(Array.isArray(variables) ? variables : []);
    } catch (error) {
      this.error.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
    const selected = this.selectedId();
    if (selected && this.prompts().some((row) => row.id === selected)) {
      await this.reloadPrompt(selected, true);
    }
  }

  private async loadCompletions(
    promptId: string,
    page: number = this.completionPage()
  ): Promise<void> {
    try {
      const result = await this.transport.listCompletions(
        promptId,
        page,
        COMPLETION_PAGE_SIZE
      );
      if (this.selectedId() !== promptId) return;
      const total = typeof result?.total === "number" ? result.total : 0;
      this.completionPage.set(page);
      this.completions.set(Array.isArray(result?.rows) ? result.rows : []);
      this.totalCompletions.set(total);
      this.unpricedCount.set(typeof result?.unpricedCount === "number" ? result.unpricedCount : 0);
      this.costTotals.set(Array.isArray(result?.costs) ? result.costs : []);
      // The server count of completions of a prompt is `total`, kept in step so the side menu
      // never shows a stale count after Generate, Cancel or any other change of the list.
      this.prompts.update((rows) =>
        rows.map((row) =>
          row.id === promptId && row.completionCount !== total ? { ...row, completionCount: total } : row
        )
      );
    } catch (error) {
      if (this.selectedId() === promptId) {
        this.actionError.set(
          promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.completions"))
        );
      }
    }
  }

  /** Replaces the project variables from the stored name and value pairs. */
  private setProjectVariables(pairs: PromptStudioVariablePair[]): void {
    this.projectVariables.set(
      Object.fromEntries((pairs ?? []).map((pair) => [pair.name, pair.value]))
    );
  }

  /** Draft of the prompt open on screen. */
  private selectedDraft(): IPromptDraft | undefined {
    return this.stateById.get(this.selectedId());
  }

  /** Queue of one prompt id, created on first use. */
  private queueOf(id: string): IPatchQueue {
    let queue = this.queues.get(id);
    if (!queue) {
      queue = { queued: null, waiters: [], running: false };
      this.queues.set(id, queue);
    }
    return queue;
  }

  /** Keeps the saving flag of the screen in step with the open prompt's queue. */
  private updateSaving(): void {
    const queue = this.selectedId() ? this.queues.get(this.selectedId()) : undefined;
    this.saving.set(!!queue && (queue.running || queue.queued !== null));
  }

  /** Rebuilds the view shown on screen from the open prompt's draft. */
  private syncSelected(): void {
    const state = this.selectedDraft();
    if (!state) {
      this.loadedId.set("");
      this.prompt.set(null);
      this.drafts.set({});
      this.dirty.set(new Set());
      this.updateSaving();
      return;
    }
    this.loadedId.set(this.selectedId());
    const view = state.view;
    this.prompt.set({
      ...view,
      revision: state.revision,
      params: { ...state.params } as PromptStudioParams,
      messages: cloneMessages(state.messages),
      variables: copyVariables(state.variables),
      texts: { ...state.texts },
      provider: state.provider || view.provider,
      model: state.model || view.model,
      notes: state.notes,
    });
    this.drafts.set({ ...state.texts });
    this.dirty.set(new Set(dirtyTextIds(state)));
    this.updateSaving();
  }

  /**
   * Queues a PATCH for one prompt id. Saves run one at a time per prompt with that prompt's latest
   * revision; patches queued meanwhile merge into the next one, so the final value is stored and no
   * save races another with a stale revision. A document save (`document: true`) carries no
   * snapshot: its messages, texts and variables are built from the current draft when the request
   * is sent, so a save queued behind a 409 reload sends the merged document, never the pre-merge
   * one.
   */
  private patch(
    id: string,
    patch: Record<string, unknown> | null,
    options: { structural?: boolean; document?: boolean } = {}
  ): Promise<boolean> {
    if (!this.stateById.has(id)) return Promise.resolve(false);
    const queue = this.queueOf(id);
    queue.queued = mergeQueuedPatch(queue.queued, {
      patch: patch ?? {},
      document: !!options.document,
      structural: !!options.structural,
    });
    this.updateSaving();
    return new Promise<boolean>((resolve) => {
      queue.waiters.push(resolve);
      void this.flushQueue(id);
    });
  }

  private async flushQueue(id: string): Promise<void> {
    const queue = this.queueOf(id);
    if (queue.running) return;
    queue.running = true;
    this.updateSaving();
    try {
      while (queue.queued) {
        const queued = queue.queued;
        const waiters = queue.waiters;
        queue.queued = null;
        queue.waiters = [];
        let ok = false;
        let retried = false;
        for (;;) {
          const state = this.stateById.get(id);
          if (!state) {
            ok = false;
            break;
          }
          if (this.selectedId() === id) this.actionError.set(null);
          // A document save is read from the current draft at send time, so it carries every
          // merge made by a reload (another tab's blocks) and the newest revision.
          const patch = queued.document
            ? { ...queued.patch, ...promptDocumentPatch(state) }
            : queued.patch;
          const sent: ISentPatch = {
            texts: patch["texts"] as Record<string, string> | undefined,
            messages: patch["messages"] as PromptStudioMessage[] | undefined,
            variables: patch["variables"] as Record<string, string> | undefined,
            params: patch["params"] as Record<string, unknown> | undefined,
            provider: patch["provider"] as string | undefined,
            model: patch["model"] as string | undefined,
            notes: patch["notes"] as string | undefined,
          };
          try {
            const updated = await this.transport.patchPrompt(id, {
              ...patch,
              revision: state.revision,
            });
            this.applyServerAnswer(state, updated, sent);
            this.syncOwnBackup(id, state);
            if (this.selectedId() === id) {
              this.stale.set(false);
              this.syncSelected();
            }
            ok = true;
            break;
          } catch (error) {
            if (error instanceof PromptStudioRequestError && error.status === 409) {
              if (this.selectedId() === id) this.stale.set(true);
              await this.reloadPrompt(id, true);
              // A document save refused as stale (a structural edit, typed text or prompt
              // variables) is sent once more with the merged document, rebuilt from the draft, so
              // the edit the screen already shows is stored without a second Save press.
              if (!retried && (queued.structural || queued.document)) {
                retried = true;
                if (this.selectedId() === id) this.syncSelected();
                continue;
              }
              // The conflict notice follows the real state: it clears when the reload merged
              // everything (nothing left to save) and says plainly that the retry failed while
              // local changes remain unsaved.
              if (this.selectedId() === id) {
                this.syncSelected();
                if (hasUnsavedDocument(state)) {
                  this.stale.set(true);
                  this.actionError.set(
                    this.translate.instant("harness.promptStudio.editor.saveConflict")
                  );
                } else {
                  this.stale.set(false);
                }
              }
            } else if (this.selectedId() === id) {
              this.actionError.set(
                promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.editor.save"))
              );
            }
            break;
          }
        }
        waiters.forEach((resolve) => resolve(ok));
      }
    } finally {
      queue.running = false;
      this.updateSaving();
    }
  }

  /**
   * Applies a server answer. The revision always advances. The last server-confirmed document
   * (`savedMessages`, `savedTexts`, `savedVariables`) takes what the answer holds, and the local
   * document keeps every value that differs from what the request carried: a local change made
   * while the request was in flight, or a local draft the request did not carry, is never dropped.
   */
  private applyServerAnswer(
    state: IPromptDraft,
    updated: PromptStudioPromptView,
    sent: ISentPatch
  ): void {
    const savedMessagesBefore = state.savedMessages;
    const savedTextsBefore = state.savedTexts;
    const savedVariablesBefore = state.savedVariables;
    state.view = updated;
    state.revision = updated.revision;

    const serverMessages = cloneMessages(updated.messages ?? []);
    if (sent.messages !== undefined) {
      if (sameParamValue(state.messages, sent.messages)) state.messages = serverMessages;
    } else if (sameParamValue(state.messages, savedMessagesBefore)) {
      state.messages = serverMessages;
    }
    state.savedMessages = serverMessages;

    const serverTexts = copyVariables(updated.texts ?? {});
    const texts: Record<string, string> = {};
    const textIds = new Set([...Object.keys(state.texts), ...Object.keys(serverTexts)]);
    for (const id of textIds) {
      const localHas = Object.prototype.hasOwnProperty.call(state.texts, id);
      const local = localHas ? state.texts[id] : undefined;
      const sentHas = !!sent.texts && Object.prototype.hasOwnProperty.call(sent.texts, id);
      const sentValue = sentHas ? sent.texts![id] : undefined;
      const serverHas = Object.prototype.hasOwnProperty.call(serverTexts, id);
      if (sentHas) {
        if (localHas && local !== sentValue) {
          setOwnProperty(texts, id, local!);
          continue;
        }
        if (serverHas) setOwnProperty(texts, id, serverTexts[id]);
        continue;
      }
      const saved =
        Object.prototype.hasOwnProperty.call(savedTextsBefore, id) ? savedTextsBefore[id] : "";
      if (localHas && (local ?? "") !== saved) {
        setOwnProperty(texts, id, local!);
        continue;
      }
      if (serverHas) setOwnProperty(texts, id, serverTexts[id]);
    }
    state.savedTexts = serverTexts;
    state.texts = texts;

    const serverVariables = copyVariables(updated.variables ?? {});
    const variables: Record<string, string> = {};
    const variableNames = new Set([
      ...Object.keys(state.variables),
      ...Object.keys(serverVariables),
    ]);
    for (const name of variableNames) {
      const localHas = Object.prototype.hasOwnProperty.call(state.variables, name);
      const local = localHas ? state.variables[name] : undefined;
      const sentHas =
        !!sent.variables && Object.prototype.hasOwnProperty.call(sent.variables, name);
      const sentValue = sentHas ? sent.variables![name] : undefined;
      const serverHas = Object.prototype.hasOwnProperty.call(serverVariables, name);
      if (sentHas) {
        if (localHas && local !== sentValue) {
          setOwnProperty(variables, name, local!);
          continue;
        }
        if (serverHas) setOwnProperty(variables, name, serverVariables[name]);
        continue;
      }
      const localDirty =
        localHas &&
        (!Object.prototype.hasOwnProperty.call(savedVariablesBefore, name) ||
          savedVariablesBefore[name] !== local);
      if (localDirty) {
        setOwnProperty(variables, name, local!);
        continue;
      }
      if (serverHas) setOwnProperty(variables, name, serverVariables[name]);
    }
    state.savedVariables = serverVariables;
    state.variables = variables;
    pruneDocumentTexts(state);

    const serverParams = { ...((updated.params ?? {}) as Record<string, unknown>) };
    const params: Record<string, unknown> = { ...serverParams };
    const dirtyParams = new Set<string>();
    for (const key of state.dirtyParams) {
      const localHas = Object.prototype.hasOwnProperty.call(state.params, key);
      const local = localHas ? state.params[key] : undefined;
      const sentHas =
        !!sent.params && Object.prototype.hasOwnProperty.call(sent.params, key);
      const sentValue = sentHas ? sent.params![key] : undefined;
      if (sent.params && sameParamValue(sentValue, local)) continue;
      if (localHas) params[key] = local;
      else delete params[key];
      dirtyParams.add(key);
    }
    state.params = params;
    state.dirtyParams = dirtyParams;

    if (state.dirtyModel) {
      const confirmed =
        sent.provider !== undefined &&
        sent.model !== undefined &&
        sent.provider === state.provider &&
        sent.model === state.model;
      if (confirmed) {
        state.dirtyModel = false;
        state.provider = updated.provider ?? state.provider;
        state.model = updated.model ?? state.model;
      }
    } else {
      state.provider = updated.provider ?? "";
      state.model = updated.model ?? "";
    }

    if (state.dirtyNotes) {
      if (sent.notes !== undefined && sent.notes === state.notes) {
        state.dirtyNotes = false;
        state.notes = updated.notes ?? state.notes;
      }
    } else {
      state.notes = updated.notes ?? "";
    }
  }

  /** Merges a server view into a draft and shows the conflicts resolved by keeping both sides. */
  private mergeServerView(
    state: IPromptDraft,
    view: PromptStudioPromptView,
    options: { keepDrafts: boolean; keepFields: boolean }
  ): void {
    this.pushNotices(applyServerView(state, view, options));
  }

  /**
   * Saves pending local changes (document parts, notes, provider/model and params) before leaving
   * the open prompt; a refused save keeps it open.
   */
  private async flushPending(): Promise<boolean> {
    if (this.selectedDatasetId()) return this.datasetDesk.flush();
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return true;
    if (!(await this.datasetDesk.saveDrafts())) return false;
    const pending = pendingPatchOf(state);
    if (!pending) return true;
    return this.patch(
      id,
      Object.keys(pending.patch).length ? pending.patch : null,
      { document: pending.document }
    );
  }

  /** Writes this writer's backup entry of one prompt; returns `false` only when storage refuses. */
  private writeOwnBackup(id: string, state: IPromptDraft): boolean {
    return writePromptDraftBackup(id, this.writerId, state);
  }

  /**
   * A successful save of that prompt by this instance removes this instance's entry when the
   * saved content covers the draft; while newer unsaved text remains, the entry is rewritten.
   */
  private syncOwnBackup(id: string, state: IPromptDraft): void {
    if (!documentDiffers(state)) {
      removePromptBackup(promptStudioStorage(), id, this.writerId);
      return;
    }
    this.writeOwnBackup(id, state);
  }

  /**
   * Writes the local backup of the open prompt's unsaved document synchronously. Returns `false`
   * only when the local storage refused the write (quota); a clean draft writes nothing and
   * returns `true`.
   */
  private backupOpenDraft(): boolean {
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return true;
    if (!documentDiffers(state)) return true;
    return this.writeOwnBackup(id, state);
  }

  /** Replays the backup entries of the prompt being opened over the fresh server view. */
  private applyBackups(id: string, view: PromptStudioPromptView): boolean {
    const state = this.stateById.get(id);
    if (!state) return false;
    return replayPromptBackups({
      id,
      state,
      view,
      pushNotices: (notices) => this.pushNotices(notices),
      patch: () => this.patch(id, null, { document: true, structural: true }),
    });
  }

  /**
   * Sends the pending draft of the open prompt with a keepalive request, so the text typed before
   * a reload or tab close reaches the server after the page is gone.
   */
  private sendOnLeave(): void {
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    const pending = pendingPatchOf(state);
    if (!pending) return;
    const body: Record<string, unknown> = {
      ...pending.patch,
      ...(pending.document ? promptDocumentPatch(state) : {}),
      revision: state.revision,
    };
    try {
      void this.transport.patchPrompt(id, body as never, { keepalive: true }).catch(() => undefined);
    } catch {
      // A failed leave save must not stop the page from unloading.
    }
  }

  private navigateToPrompt(id: string, replace = false): void {
    if (!this.router) return;
    if (this.router.url === `/studio/prompts/${id}`) return;
    const navigation = replace
      ? this.router.navigate(["/studio/prompts", id], { replaceUrl: true })
      : this.router.navigate(["/studio/prompts", id]);
    void navigation.catch(() => undefined);
  }

  private clearAddress(): void {
    if (!this.router) return;
    if (this.router.url === "/studio/prompts") return;
    void this.router.navigate(["/studio/prompts"]).catch(() => undefined);
  }

  private async reloadPrompt(id: string, keepDrafts = false): Promise<void> {
    try {
      const view = await this.transport.getPrompt(id);
      const state = this.stateById.get(id);
      if (!state) {
        this.stateById.set(id, draftFromView(view));
      } else {
        this.mergeServerView(state, view, { keepDrafts, keepFields: false });
      }
      if (this.selectedId() === id) {
        this.syncSelected();
        void this.datasetDesk.ensureViews(this.stateById.get(id)?.messages ?? view.messages ?? []);
        this.refreshStale(id);
      }
    } catch (error) {
      if (this.selectedId() === id) {
        this.actionError.set(
          promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.loading"))
        );
      }
    }
  }

  /** Adds merge conflict notices, skipping one already shown for the same conflict. */
  private pushNotices(notices: readonly PromptStudioMergeNotice[] | undefined): void {
    if (!notices || !notices.length) return;
    this.mergeNotices.update((rows) => {
      const next = [...rows];
      for (const notice of notices) {
        const key = `${notice.kind}:${notice.blockId}:${notice.variantId ?? ""}:${notice.newVariantId ?? ""}`;
        if (next.some((row) => row.key === key)) continue;
        next.push({ id: ++this.noticeSeq, key, notice });
      }
      return next;
    });
  }

  /** Dismisses one merge notice. */
  protected dismissNotice(id: number): void {
    this.mergeNotices.update((rows) => rows.filter((row) => row.id !== id));
  }

  /** Translation key of a merge notice. */
  protected noticeKey(notice: PromptStudioMergeNotice): string {
    if (notice.kind === "variant-conflict") return "harness.promptStudio.merge.variantConflict";
    if (notice.kind === "edit-kept") return "harness.promptStudio.merge.editKept";
    if (notice.kind === "recovered-variant") return "harness.promptStudio.merge.recoveredVariant";
    return "harness.promptStudio.merge.deleteReverted";
  }

  /** Clears the stale notice once no local change is left to save. */
  private refreshStale(id: string): void {
    if (this.selectedId() !== id) return;
    const state = this.stateById.get(id);
    if (!state || !hasUnsavedDocument(state)) this.stale.set(false);
  }

  private subscribeUpdates(promptId: string): void {
    this.stopUpdates?.();
    this.stopUpdates = this.updates.observe(
      PROMPT_STUDIO_UPDATES,
      promptId,
      () => void this.loadCompletions(promptId)
    );
  }

  private clearSelection(): void {
    this.openToken += 1;
    this.stopUpdates?.();
    this.stopUpdates = null;
    this.selectedId.set("");
    this.loadedId.set("");
    this.prompt.set(null);
    this.drafts.set({});
    this.dirty.set(new Set());
    this.previewOpen.set(false);
    this.completions.set([]);
    this.totalCompletions.set(0);
    this.unpricedCount.set(0);
    this.completionPage.set(1);
    this.costTotals.set([]);
    this.stale.set(false);
    this.notFound.set(false);
    this.datasetDesk.clearPromptData();
    this.updateSaving();
  }

  /** Backs up, flushes and clears the open prompt before a dataset page opens. */
  private async leavePromptForDataset(): Promise<boolean> {
    const previous = this.selectedId();
    if (!previous) return true;
    this.datasetDesk.backupDrafts();
    this.backupOpenDraft();
    if (!(await this.flushPending())) return false;
    removePromptBackup(promptStudioStorage(), previous, this.writerId);
    if (this.selectedId() === previous) this.clearSelection();
    return true;
  }

  /** Adds the block a data block request asked for to the open draft and saves it. */
  private async applyDataBlock(
    request: IPromptStudioDataRequest,
    datasetId: string,
    firstItem: PromptStudioItemView | undefined
  ): Promise<void> {
    const promptId = this.selectedId();
    const state = this.selectedDraft();
    if (!promptId || !state) return;
    const block = {
      id: `block-${generateRandomValue()}`,
      kind: "data" as const,
      datasetId,
      muted: false,
      activeId: firstItem?.id ?? "item-unset",
      variants: [],
    };
    const messages = cloneMessages(state.messages);
    const target =
      messages.find((message) => message.role === request.role) ??
      (messages.push({ role: request.role, blocks: [] }), messages[messages.length - 1]);
    if (request.index === null) target.blocks.push(block);
    else target.blocks.splice(Math.max(0, Math.min(request.index, target.blocks.length)), 0, block);
    state.messages = messages;
    pruneDocumentTexts(state);
    this.syncSelected();
    void this.datasetDesk.ensureViews(messages);
    await this.patch(promptId, null, { document: true, structural: true });
  }
}


/** Completions read per page. */
const COMPLETION_PAGE_SIZE = 20;

/** One merge conflict notice shown on screen until dismissed. */
interface IMergeNoticeRow {
  readonly id: number;
  readonly key: string;
  readonly notice: PromptStudioMergeNotice;
}
