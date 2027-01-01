/**
 * @module harness-prompt-studio/ui/components/workspace
 * @description Workspace of Prompt Studio: project side menu, model bar, editor with tabs and
 * the completions of the open prompt.
 * @summary Owns the page state: loads the projects (opening project `default` when none is
 * chosen), lists the prompts and datasets of the chosen project, creates, opens, saves and
 * deletes prompts, patches model and parameters, starts a completion and follows the update
 * source `PromptStudio` of the open prompt. One owner keeps the local draft and the save queue of
 * every prompt id (texts, params, provider/model and notes): edits merge into the draft, the
 * screen reads the draft, one PATCH per prompt runs at a time addressed to that prompt id with
 * its latest revision, and a server answer updates the revision without overwriting a field
 * changed since the request was sent. A `409` stale revision reloads the prompt and keeps the
 * typed text in the field. Opening another prompt flushes pending text first. The workspace
 * follows the address (`/studio/prompts/:promptId`) on every navigation, so what is shown always
 * matches the URL and only one workspace stays mounted. An unknown or deleted prompt shows a
 * not-found state with the default project loaded.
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
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { PROMPT_STUDIO_UPDATES } from "../../../shared/constants";
import type { IPromptStudioVariableChange } from "../variable-popover/variable-popover.component";
import type {
  PromptStudioCompletionView,
  PromptStudioCostTotal,
  PromptStudioDatasetSummary,
  PromptStudioMessage,
  PromptStudioParams,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
  PromptStudioVariablePair,
} from "../../../shared/contracts";
import { resolveVariables } from "../../../shared/compose";
import type { PromptStudioCost } from "../../helpers/format";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PromptStudioRequestError } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioCompletionCardComponent } from "../completion-card/completion-card.component";
import {
  DcfHarnessPromptStudioEditorComponent,
  PROMPT_STUDIO_SYSTEM_DRAFT_ID,
} from "../editor/editor.component";
import { DcfHarnessPromptStudioModelBarComponent } from "../model-bar/model-bar.component";
import type { IPromptStudioParamChange } from "../model-bar/theme";
import { DcfHarnessPromptStudioPreviewComponent } from "../preview/preview.component";
import { DcfHarnessPromptStudioSideMenuComponent } from "../side-menu/side-menu.component";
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
  /** Variants typed since the last save or reload. */
  private readonly dirty = signal<Set<string>>(new Set());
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
  protected readonly notFound = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  private stopUpdates: (() => void) | null = null;
  /** Draft of every prompt id this screen has opened. */
  private readonly stateById = new Map<string, IPromptDraft>();
  /** Save queue of every prompt id with a PATCH in flight or waiting. */
  private readonly queues = new Map<string, IPatchQueue>();

  /** Inference cost per currency, summed by the server over every completion of the prompt. */
  protected readonly costs = computed<PromptStudioCost[]>(() =>
    this.costTotals().map((total) => ({ currency: total.currency, amount: total.cost }))
  );

  /** Number of completion pages. */
  protected readonly completionPages = computed<number>(() =>
    Math.max(1, Math.ceil(this.totalCompletions() / COMPLETION_PAGE_SIZE))
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.stopUpdates?.());
    const routePrompt = this.route?.snapshot?.paramMap?.get("promptId") ?? "";
    const initial =
      routePrompt || promptIdFromAddress(this.router?.url ?? "") || this.promptId();
    void this.start(initial);
    const router = this.router;
    if (router?.events?.pipe) {
      router.events
        .pipe(
          filter((event): event is NavigationEnd => event instanceof NavigationEnd),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((event) => this.followAddress(event.urlAfterRedirects));
    }
  }

  /** Text of one variant changed in the editor. */
  protected handleTextChange(change: { id: string; value: string }): void {
    if (this.switching()) return;
    const state = this.selectedDraft();
    if (!state) return;
    state.texts[change.id] = change.value;
    state.dirtyTexts.add(change.id);
    this.syncSelected();
  }

  /** Messages of the open prompt changed in the editor (block or variant structure). */
  protected handleMessagesChange(messages: PromptStudioMessage[]): void {
    if (this.switching()) return;
    const state = this.selectedDraft();
    if (!state) return;
    state.messages = cloneMessages(messages);
    state.dirtyMessages = true;
    for (const message of state.messages) {
      for (const block of message.blocks) {
        if (block.kind !== "text") continue;
        for (const variant of block.variants) {
          if (!Object.prototype.hasOwnProperty.call(state.texts, variant.id)) {
            state.texts[variant.id] = "";
          }
        }
      }
    }
    this.syncSelected();
  }

  /** A new empty variant was added to a block. */
  protected handleAddVariant(change: { blockId: string; variantId: string }): void {
    if (this.switching()) return;
    const state = this.selectedDraft();
    if (!state) return;
    if (!Object.prototype.hasOwnProperty.call(state.texts, change.variantId)) {
      state.texts[change.variantId] = "";
    }
    state.dirtyTexts.add(change.variantId);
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
      state.texts[change.variantId] ?? state.view.texts?.[change.variantId] ?? "";
    state.dirtyTexts.add(change.newId);
    this.syncSelected();
  }

  /** A variant was cleared: its text becomes empty and is saved under the versioning rule. */
  protected async handleClearVariant(change: { blockId: string; variantId: string }): Promise<void> {
    if (this.switching()) return;
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return;
    state.texts[change.variantId] = "";
    state.dirtyTexts.add(change.variantId);
    this.syncSelected();
    await this.patch(id, { texts: textsForDraft(state) });
  }

  /** A variable value changed in its popover or on the Variables tab. */
  protected async handleVariableChange(change: IPromptStudioVariableChange): Promise<void> {
    if (this.switching()) return;
    if (change.scope === "project") {
      const projectId = this.projectId();
      if (!projectId) return;
      const pairs = Object.entries({
        ...this.projectVariables(),
        [change.name]: change.value,
      }).map(([name, value]) => ({ name, value }));
      try {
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
    state.variables[change.name] = change.value;
    state.dirtyVariables.add(change.name);
    this.syncSelected();
    await this.patch(id, { variables: { ...state.variables } });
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
    if (!(await this.flushPending())) return;
    this.projectId.set(projectId);
    this.clearSelection();
    this.clearAddress();
    await this.loadProject(projectId);
  }

  protected handleChanged(): void {
    void this.refreshProject();
  }

  protected handleDeleted(id: string): void {
    this.prompts.update((rows) => rows.filter((row) => row.id !== id));
    this.stateById.delete(id);
    this.queues.delete(id);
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

  /** Writes the draft of the selected prompt, also used when leaving a prompt mid-load. */
  private async persistDraft(): Promise<boolean> {
    const id = this.selectedId();
    const state = this.selectedDraft();
    if (!id || !state) return false;
    const allTexts: Record<string, string> = { ...state.texts };
    const texts: Record<string, string> = { ...allTexts };
    const patch: Record<string, unknown> = {};
    let messages: PromptStudioPromptView["messages"] | undefined;
    let system: ISentSystem | undefined;
    const systemDraft = texts[PROMPT_STUDIO_SYSTEM_DRAFT_ID];
    if (systemDraft !== undefined) {
      const hasSystem = hasSystemVariant(state.view.messages);
      delete texts[PROMPT_STUDIO_SYSTEM_DRAFT_ID];
      if (!hasSystem && systemDraft.trim().length) {
        const variantId = `var-${generateRandomValue()}`;
        const block = {
          id: `block-${generateRandomValue()}`,
          kind: "text" as const,
          muted: false,
          activeId: variantId,
          variants: [{ id: variantId }],
        };
        const nextMessages = [...(state.view.messages ?? [])];
        const index = nextMessages.findIndex((message) => message.role === "system");
        if (index >= 0) {
          nextMessages[index] = {
            ...nextMessages[index],
            blocks: [...(nextMessages[index].blocks ?? []), block],
          };
        } else {
          nextMessages.unshift({ role: "system", blocks: [block] });
        }
        messages = nextMessages;
        texts[variantId] = systemDraft;
        system = { value: systemDraft, target: variantId };
      } else {
        system = { value: systemDraft, target: null };
      }
    }
    if (state.dirtyMessages) {
      patch["messages"] = cloneMessages(state.messages);
    } else if (messages) {
      patch["messages"] = messages;
    }
    const draftMessages = (patch["messages"] as PromptStudioMessage[] | undefined) ?? state.messages;
    const filteredTexts = textsForDraft({ ...state, messages: draftMessages, texts });
    for (const variantId of Object.keys(texts)) {
      if (variantId === PROMPT_STUDIO_SYSTEM_DRAFT_ID) delete texts[variantId];
    }
    const sentTexts: Record<string, string> = { ...filteredTexts };
    patch["texts"] = sentTexts;
    if (state.dirtyVariables.size) {
      patch["variables"] = { ...state.variables };
    }
    // The system draft is dropped by `applyServerAnswer` once the save went through: a refused
    // save (409 or 422) reloads or reports the error and the typed system text stays in the field.
    return this.patch(id, patch, system);
  }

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
    if (this.selectedId() && this.selectedId() !== id) {
      if (!(await this.flushPending())) return false;
    }
    const previousId = this.selectedId();
    this.selectedId.set(id);
    this.notFound.set(false);
    this.stale.set(false);
    this.actionError.set(null);
    try {
      const view = initial ?? (await this.transport.getPrompt(id));
      if (this.selectedId() !== id) return false;
      const existing = this.stateById.get(id);
      if (existing) {
        this.mergeServerView(existing, view, { keepTexts: true, keepFields: true });
      } else {
        this.stateById.set(id, draftFromView(view));
      }
      this.syncSelected();
      if (!options.fromRoute) this.navigateToPrompt(id);
      if (view.projectId && view.projectId !== this.projectId()) {
        this.projectId.set(view.projectId);
        await this.loadProject(view.projectId);
      }
      this.subscribeUpdates(id);
      this.completionPage.set(1);
      await this.loadCompletions(id, 1);
      return true;
    } catch (error) {
      if (this.selectedId() === id) {
        if (error instanceof PromptStudioRequestError && error.status === 404) {
          this.stopUpdates?.();
          this.stopUpdates = null;
          this.stateById.delete(id);
          this.queues.delete(id);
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
  private followAddress(url: string): void {
    const id = promptIdFromAddress(url);
    if (id === this.selectedId()) return;
    if (!id) {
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

  private async start(routePrompt: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const projects = await this.transport.projects();
      this.projects.set(Array.isArray(projects) ? projects : []);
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
      variables: { ...state.variables },
      texts: { ...state.texts },
      provider: state.provider || view.provider,
      model: state.model || view.model,
      notes: state.notes,
    });
    this.drafts.set({ ...state.texts });
    this.dirty.set(new Set(state.dirtyTexts));
    this.updateSaving();
  }

  /**
   * Queues a PATCH for one prompt id. Saves run one at a time per prompt with that prompt's latest
   * revision; patches queued meanwhile merge into the next one, so the final value is stored and no
   * save races another with a stale revision.
   */
  private patch(id: string, patch: Record<string, unknown>, system?: ISentSystem): Promise<boolean> {
    if (!this.stateById.has(id)) return Promise.resolve(false);
    const queue = this.queueOf(id);
    queue.queued = mergeQueuedPatch(queue.queued, { patch, system });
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
        const state = this.stateById.get(id);
        if (!state) {
          waiters.forEach((resolve) => resolve(false));
          continue;
        }
        if (this.selectedId() === id) this.actionError.set(null);
        const sent: ISentPatch = {
          texts: queued.patch["texts"] as Record<string, string> | undefined,
          messages: queued.patch["messages"] as PromptStudioMessage[] | undefined,
          variables: queued.patch["variables"] as Record<string, string> | undefined,
          params: queued.patch["params"] as Record<string, unknown> | undefined,
          provider: queued.patch["provider"] as string | undefined,
          model: queued.patch["model"] as string | undefined,
          notes: queued.patch["notes"] as string | undefined,
          system: queued.system,
        };
        let ok = false;
        try {
          const updated = await this.transport.patchPrompt(id, {
            ...queued.patch,
            revision: state.revision,
          });
          this.applyServerAnswer(state, updated, sent);
          if (this.selectedId() === id) {
            this.stale.set(false);
            this.syncSelected();
          }
          ok = true;
        } catch (error) {
          if (error instanceof PromptStudioRequestError && error.status === 409) {
            if (this.selectedId() === id) this.stale.set(true);
            await this.reloadPrompt(id, true);
          } else if (this.selectedId() === id) {
            this.actionError.set(
              promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.editor.save"))
            );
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
   * Applies a server answer: the revision always advances, a field confirmed by the request takes
   * the server value, and a field changed since the request was sent keeps the local edit.
   */
  private applyServerAnswer(
    state: IPromptDraft,
    updated: PromptStudioPromptView,
    sent: ISentPatch
  ): void {
    state.view = updated;
    state.revision = updated.revision;

    const serverTexts = { ...(updated.texts ?? {}) };
    const texts: Record<string, string> = { ...serverTexts };
    const dirtyTexts = new Set<string>();
    for (const id of state.dirtyTexts) {
      const local = state.texts[id];
      if (local === undefined) continue;
      if (id === PROMPT_STUDIO_SYSTEM_DRAFT_ID) {
        const system = sent.system;
        if (system && system.value === local) {
          if (system.target) texts[system.target] = local;
          continue;
        }
        if (system && system.target) {
          texts[system.target] = local;
          dirtyTexts.add(system.target);
          continue;
        }
        texts[id] = local;
        dirtyTexts.add(id);
        continue;
      }
      const sentValue =
        sent.texts && Object.prototype.hasOwnProperty.call(sent.texts, id)
          ? sent.texts[id]
          : undefined;
      if (sentValue !== undefined && sentValue === local) continue;
      if (id in serverTexts) {
        texts[id] = local;
        dirtyTexts.add(id);
      }
    }
    state.texts = texts;
    state.dirtyTexts = dirtyTexts;

    const serverMessages = cloneMessages(updated.messages ?? []);
    if (state.dirtyMessages) {
      const confirmed =
        !!sent.messages &&
        JSON.stringify(sent.messages) === JSON.stringify(state.messages);
      if (confirmed) {
        state.messages = serverMessages;
        state.dirtyMessages = false;
      }
    } else {
      state.messages = serverMessages;
    }

    const serverVariables: Record<string, string> = { ...(updated.variables ?? {}) };
    const variables: Record<string, string> = { ...serverVariables };
    const dirtyVariables = new Set<string>();
    for (const name of state.dirtyVariables) {
      if (!Object.prototype.hasOwnProperty.call(state.variables, name)) continue;
      const local = state.variables[name];
      const sentHas = !!sent.variables && Object.prototype.hasOwnProperty.call(sent.variables, name);
      if (sentHas && sent.variables![name] === local) {
        if (!Object.prototype.hasOwnProperty.call(serverVariables, name)) continue;
        continue;
      }
      variables[name] = local;
      dirtyVariables.add(name);
    }
    state.variables = variables;
    state.dirtyVariables = dirtyVariables;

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

  /**
   * Merges a server view into a draft. With `keepTexts` the dirty variant drafts win over the
   * reloaded texts; with `keepFields` the dirty params, provider/model and notes also win.
   */
  private mergeServerView(
    state: IPromptDraft,
    view: PromptStudioPromptView,
    options: { keepTexts: boolean; keepFields: boolean }
  ): void {
    const serverTexts = { ...(view.texts ?? {}) };
    const texts: Record<string, string> = { ...serverTexts };
    const dirtyTexts = new Set<string>();
    if (options.keepTexts) {
      for (const [id, value] of Object.entries(state.texts)) {
        if (!state.dirtyTexts.has(id)) continue;
        if (
          id in serverTexts ||
          (id === PROMPT_STUDIO_SYSTEM_DRAFT_ID && !hasSystemVariant(view.messages))
        ) {
          texts[id] = value;
          dirtyTexts.add(id);
        }
      }
    }
    state.view = view;
    state.revision = view.revision;
    state.texts = texts;
    state.dirtyTexts = dirtyTexts;

    if (!options.keepFields || !state.dirtyMessages) {
      state.messages = cloneMessages(view.messages ?? []);
      state.dirtyMessages = false;
    }
    if (options.keepFields && state.dirtyVariables.size) {
      const variables: Record<string, string> = { ...(view.variables ?? {}) };
      for (const name of state.dirtyVariables) {
        if (Object.prototype.hasOwnProperty.call(state.variables, name)) {
          variables[name] = state.variables[name];
        }
      }
      state.variables = variables;
    } else {
      state.variables = { ...(view.variables ?? {}) };
      state.dirtyVariables = new Set();
    }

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
  }

  /** Saves pending typed text before leaving the open prompt; a refused save keeps it open. */
  private async flushPending(): Promise<boolean> {
    const state = this.selectedDraft();
    if (!state) return true;
    if (
      !state.dirtyTexts.size &&
      !state.dirtyMessages &&
      !state.dirtyVariables.size &&
      !(PROMPT_STUDIO_SYSTEM_DRAFT_ID in state.texts)
    ) {
      return true;
    }
    return this.persistDraft();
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
        this.mergeServerView(state, view, { keepTexts: keepDrafts, keepFields: false });
      }
      if (this.selectedId() === id) this.syncSelected();
    } catch (error) {
      if (this.selectedId() === id) {
        this.actionError.set(
          promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.loading"))
        );
      }
    }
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
    this.updateSaving();
  }
}

/** Completions read per page. */
const COMPLETION_PAGE_SIZE = 20;

/** Local draft of one prompt, keyed by prompt id. */
interface IPromptDraft {
  /** Last prompt view answered by the server. */
  view: PromptStudioPromptView;
  /** Latest revision known for the prompt. */
  revision: number;
  /** Draft message list; the editor's structure edits land here until saved. */
  messages: PromptStudioMessage[];
  /** Whether the messages changed locally and are not saved yet. */
  dirtyMessages: boolean;
  /** Draft prompt variables. */
  variables: Record<string, string>;
  /** Prompt variable names edited locally since the last save that carried them. */
  dirtyVariables: Set<string>;
  /** Draft texts by variant id, including the system draft id. */
  texts: Record<string, string>;
  /** Variant ids typed locally since the last save that carried them. */
  dirtyTexts: Set<string>;
  /** Draft parameters: the stored ones with the local edits merged. */
  params: Record<string, unknown>;
  /** Parameter keys edited locally since the last save that carried them. */
  dirtyParams: Set<string>;
  /** Draft provider. */
  provider: string;
  /** Draft model. */
  model: string;
  /** Whether the provider/model pair changed locally and is not saved yet. */
  dirtyModel: boolean;
  /** Draft notes. */
  notes: string;
  /** Whether the notes changed locally and are not saved yet. */
  dirtyNotes: boolean;
}

/** System draft converted into a new variant by a Save, when one was sent. */
interface ISentSystem {
  /** Text sent in the system field. */
  readonly value: string;
  /** Variant created for it, or `null` when no variant was created. */
  readonly target: string | null;
}

/** Pending patch of one prompt's save queue. */
interface IQueuedPatch {
  /** Fields of the PATCH body, without the revision. */
  patch: Record<string, unknown>;
  /** System draft conversion the save carried, when any. */
  system?: ISentSystem;
}

/** Per-prompt save queue: one PATCH in flight, patches queued meanwhile merged. */
interface IPatchQueue {
  queued: IQueuedPatch | null;
  waiters: Array<(ok: boolean) => void>;
  running: boolean;
}

/** What a PATCH carried when it was sent, to clear only the edits it confirms. */
interface ISentPatch {
  readonly texts?: Record<string, string>;
  readonly messages?: PromptStudioMessage[];
  readonly variables?: Record<string, string>;
  readonly params?: Record<string, unknown>;
  readonly provider?: string;
  readonly model?: string;
  readonly notes?: string;
  readonly system?: ISentSystem;
}

/** Draft of a prompt view received from the server. */
function draftFromView(view: PromptStudioPromptView): IPromptDraft {
  return {
    view,
    revision: view.revision,
    messages: cloneMessages(view.messages ?? []),
    dirtyMessages: false,
    variables: { ...(view.variables ?? {}) },
    dirtyVariables: new Set(),
    texts: { ...(view.texts ?? {}) },
    dirtyTexts: new Set(),
    params: { ...((view.params ?? {}) as Record<string, unknown>) },
    dirtyParams: new Set(),
    provider: view.provider ?? "",
    model: view.model ?? "",
    dirtyModel: false,
    notes: view.notes ?? "",
    dirtyNotes: false,
  };
}

/** Merges a new patch into a queued one: later keys win. */
function mergeQueuedPatch(
  previous: IQueuedPatch | null,
  incoming: IQueuedPatch
): IQueuedPatch {
  if (!previous) return incoming;
  return {
    patch: { ...previous.patch, ...incoming.patch },
    system: incoming.system ?? previous.system,
  };
}

/** Whether two parameter values are the same, comparing arrays and plain objects by content. */
function sameParamValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((entry, index) => sameParamValue(entry, right[index]))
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
          sameParamValue(leftRecord[key], rightRecord[key])
      )
    );
  }
  return false;
}

/** Prompt id named by a `/studio/prompts/:promptId` address, or `""` when it names none. */
function promptIdFromAddress(url: string): string {
  const path = (url || "").split(/[?#]/)[0];
  const match = /^\/studio\/prompts\/([^/]+)\/?$/.exec(path);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Whether a message list holds a system block with an active variant. */
function hasSystemVariant(messages: PromptStudioPromptView["messages"]): boolean {
  return (messages ?? []).some(
    (message) =>
      message.role === "system" &&
      (message.blocks ?? []).some((block) => !!block.activeId)
  );
}

/** Deep copy of a message list, so draft edits never touch the server view. */
function cloneMessages(messages: readonly PromptStudioMessage[]): PromptStudioMessage[] {
  return (messages ?? []).map((message) => ({
    role: message.role,
    blocks: (message.blocks ?? []).map((block) => ({
      ...block,
      variants: (block.variants ?? []).map((variant) => ({ ...variant })),
    })),
  }));
}

/** Texts of the text variants present in the draft messages, by variant id. */
function textsForDraft(state: IPromptDraft): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const message of state.messages) {
    for (const block of message.blocks) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants) {
        texts[variant.id] = state.texts[variant.id] ?? state.view.texts?.[variant.id] ?? "";
      }
    }
  }
  return texts;
}
