/**
 * @module harness-prompt-studio/ui/components/workspace
 * @description Workspace of Prompt Studio: project side menu, model bar, editor with tabs and
 * the completions of the open prompt.
 * @summary Owns the page state: loads the projects (opening project `default` when none is
 * chosen), lists the prompts and datasets of the chosen project, creates, opens, saves and
 * deletes prompts, patches model and parameters, starts a completion and follows the update
 * source `PromptStudio` of the open prompt. Saves are serialized and coalesced, so the latest
 * value always wins and text typed while a save is in flight is kept. A `409` stale revision
 * reloads the prompt and keeps the typed text in the field. Opening another prompt flushes
 * pending text first, and the address follows the open prompt (`/studio/prompts/:promptId`).
 * An unknown or deleted prompt shows a not-found state with the default project loaded.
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
import { ActivatedRoute, Router } from "@angular/router";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { PROMPT_STUDIO_UPDATES } from "../../../shared/constants";
import type {
  PromptStudioCompletionView,
  PromptStudioCostTotal,
  PromptStudioDatasetSummary,
  PromptStudioParams,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
} from "../../../shared/contracts";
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
  protected readonly prompt = signal<PromptStudioPromptView | null>(null);
  protected readonly drafts = signal<Record<string, string>>({});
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
  private queued: { patch: Record<string, unknown>; drafts?: Record<string, string> } | null = null;
  private waiters: Array<(ok: boolean) => void> = [];
  private flushing = false;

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
    void this.start(routePrompt || this.promptId());
  }

  /** Text of one variant changed in the editor. */
  protected handleTextChange(change: { id: string; value: string }): void {
    this.drafts.update((current) => ({ ...current, [change.id]: change.value }));
    this.dirty.update((current) => new Set(current).add(change.id));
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
    if (this.selectedId() === id) {
      this.clearSelection();
      this.clearAddress();
    }
  }

  protected async handleModelChange(change: { provider: string; model: string }): Promise<void> {
    await this.patch({ provider: change.provider, model: change.model });
  }

  protected async handleParamsChange(params: PromptStudioParams): Promise<void> {
    await this.patch({ params });
  }

  protected async save(): Promise<boolean> {
    const current = this.prompt();
    if (!current) return false;
    const patch: Record<string, unknown> = { texts: { ...this.drafts() } };
    const systemDraft = this.drafts()[PROMPT_STUDIO_SYSTEM_DRAFT_ID];
    if (systemDraft !== undefined) {
      const hasSystem = hasSystemVariant(current.messages);
      const texts = { ...this.drafts() };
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
        const messages = [...(current.messages ?? [])];
        const index = messages.findIndex((message) => message.role === "system");
        if (index >= 0) {
          messages[index] = { ...messages[index], blocks: [...(messages[index].blocks ?? []), block] };
        } else {
          messages.unshift({ role: "system", blocks: [block] });
        }
        texts[variantId] = systemDraft;
        patch["messages"] = messages;
      }
      patch["texts"] = texts;
    }
    // The system draft is dropped by `applySavedDrafts` once the save went through: a refused
    // save (409 or 422) reloads or reports the error and the typed system text stays in the field.
    return this.patch(patch);
  }

  protected async handleNotes(change: { notes: string }): Promise<void> {
    await this.patch({ notes: change.notes });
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
      this.applyPrompt(view);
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
          this.selectedId.set(id);
          this.prompt.set(null);
          this.drafts.set({});
          this.dirty.set(new Set());
          this.completions.set([]);
          this.totalCompletions.set(0);
          this.unpricedCount.set(0);
          this.costTotals.set([]);
          this.notFound.set(true);
        } else {
          this.selectedId.set(previousId);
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
    if (!current || this.generating()) return;
    this.generating.set(true);
    this.actionError.set(null);
    try {
      if (!(await this.save()) || !this.prompt()) return;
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
      const [prompts, datasets] = await Promise.all([
        this.transport.listPrompts(projectId),
        this.transport.listDatasets(projectId),
      ]);
      if (this.projectId() !== projectId) return;
      this.prompts.set(Array.isArray(prompts) ? prompts : []);
      this.datasets.set(Array.isArray(datasets) ? datasets : []);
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
      const [prompts, datasets] = await Promise.all([
        this.transport.listPrompts(projectId),
        this.transport.listDatasets(projectId),
      ]);
      if (this.projectId() !== projectId) return;
      this.prompts.set(Array.isArray(prompts) ? prompts : []);
      this.datasets.set(Array.isArray(datasets) ? datasets : []);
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

  /**
   * Queues a PATCH. Saves run one at a time with the latest revision, and patches queued
   * meanwhile merge into the next one, so the final typed value is stored and no save races
   * another with a stale revision.
   */
  private patch(patch: Record<string, unknown>): Promise<boolean> {
    if (!this.prompt()) return Promise.resolve(false);
    const incoming = {
      patch,
      drafts: "texts" in patch ? { ...this.drafts() } : undefined,
    };
    this.queued = mergeQueuedPatch(this.queued, incoming);
    return new Promise<boolean>((resolve) => {
      this.waiters.push(resolve);
      void this.flushPatches();
    });
  }

  private async flushPatches(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    this.saving.set(true);
    try {
      while (this.queued) {
        const queued = this.queued;
        const waiters = this.waiters;
        this.queued = null;
        this.waiters = [];
        const current = this.prompt();
        if (!current) {
          waiters.forEach((resolve) => resolve(false));
          continue;
        }
        this.actionError.set(null);
        let ok = false;
        try {
          const updated = await this.transport.patchPrompt(current.id, {
            ...queued.patch,
            revision: current.revision,
          });
          if (this.prompt()?.id === updated.id) {
            this.prompt.set(updated);
            if (queued.drafts) this.applySavedDrafts(updated, queued.drafts);
            this.stale.set(false);
          }
          ok = true;
        } catch (error) {
          if (error instanceof PromptStudioRequestError && error.status === 409) {
            this.stale.set(true);
            await this.reloadPrompt(current.id, true);
          } else {
            this.actionError.set(
              promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.editor.save"))
            );
          }
        }
        waiters.forEach((resolve) => resolve(ok));
      }
    } finally {
      this.flushing = false;
      this.saving.set(false);
    }
  }

  /**
   * Takes the saved texts of the server as the new base and re-applies whatever was typed while
   * the save was in flight, so typing during a save never reverts.
   */
  private applySavedDrafts(
    updated: PromptStudioPromptView,
    snapshot: Record<string, string>
  ): void {
    const current = this.drafts();
    const next: Record<string, string> = { ...(updated.texts ?? {}) };
    const dirty = new Set<string>();
    for (const [id, value] of Object.entries(current)) {
      if (id === PROMPT_STUDIO_SYSTEM_DRAFT_ID) continue;
      if (snapshot[id] === value) continue;
      next[id] = value;
      dirty.add(id);
    }
    const systemDraft = current[PROMPT_STUDIO_SYSTEM_DRAFT_ID];
    if (systemDraft !== undefined) {
      const sentSystem = snapshot[PROMPT_STUDIO_SYSTEM_DRAFT_ID];
      if (sentSystem === undefined) {
        next[PROMPT_STUDIO_SYSTEM_DRAFT_ID] = systemDraft;
        dirty.add(PROMPT_STUDIO_SYSTEM_DRAFT_ID);
      } else if (systemDraft !== sentSystem) {
        const systemId = activeSystemId(updated.messages);
        if (systemId) {
          next[systemId] = systemDraft;
          dirty.add(systemId);
        } else {
          next[PROMPT_STUDIO_SYSTEM_DRAFT_ID] = systemDraft;
          dirty.add(PROMPT_STUDIO_SYSTEM_DRAFT_ID);
        }
      }
    }
    this.drafts.set(next);
    this.dirty.set(dirty);
  }

  /** Saves pending typed text before leaving the open prompt; a refused save keeps it open. */
  private async flushPending(): Promise<boolean> {
    if (!this.prompt()) return true;
    if (!this.dirty().size && !(PROMPT_STUDIO_SYSTEM_DRAFT_ID in this.drafts())) return true;
    return this.save();
  }

  private navigateToPrompt(id: string): void {
    if (!this.router) return;
    if (this.router.url === `/studio/prompts/${id}`) return;
    void this.router.navigate(["/studio/prompts", id]).catch(() => undefined);
  }

  private clearAddress(): void {
    if (!this.router) return;
    if (this.router.url === "/studio/prompts") return;
    void this.router.navigate(["/studio/prompts"]).catch(() => undefined);
  }

  private async reloadPrompt(id: string, keepDrafts = false): Promise<void> {
    try {
      const view = await this.transport.getPrompt(id);
      if (this.prompt()?.id !== id) return;
      const previous = this.drafts();
      this.prompt.set(view);
      if (keepDrafts) {
        const typed = keepIds(
          previous,
          view.texts,
          this.dirty(),
          !hasSystemVariant(view.messages)
        );
        this.drafts.set({ ...(view.texts ?? {}), ...typed });
        this.dirty.set(new Set(Object.keys(typed)));
      } else {
        this.drafts.set({ ...(view.texts ?? {}) });
        this.dirty.set(new Set());
      }
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.loading"))
      );
    }
  }

  private applyPrompt(view: PromptStudioPromptView): void {
    this.prompt.set(view);
    this.drafts.set({ ...(view.texts ?? {}) });
    this.dirty.set(new Set());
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
    this.prompt.set(null);
    this.drafts.set({});
    this.dirty.set(new Set());
    this.completions.set([]);
    this.totalCompletions.set(0);
    this.unpricedCount.set(0);
    this.completionPage.set(1);
    this.costTotals.set([]);
    this.stale.set(false);
    this.notFound.set(false);
  }
}

/** Completions read per page. */
const COMPLETION_PAGE_SIZE = 20;

/** Queued patch of the save queue. */
interface IQueuedPatch {
  patch: Record<string, unknown>;
  /** Drafts at the moment the patch was built, when it carries texts. */
  drafts?: Record<string, string>;
}

/** Merges a new patch into a queued one: later keys win, texts merge key by key. */
function mergeQueuedPatch(
  previous: IQueuedPatch | null,
  incoming: IQueuedPatch
): IQueuedPatch {
  if (!previous) return incoming;
  const patch: Record<string, unknown> = { ...previous.patch, ...incoming.patch };
  if (previous.patch["texts"] && incoming.patch["texts"]) {
    patch["texts"] = {
      ...(previous.patch["texts"] as Record<string, string>),
      ...(incoming.patch["texts"] as Record<string, string>),
    };
  }
  return { patch, drafts: incoming.drafts ?? previous.drafts };
}

/** Active variant id of the system message, when the prompt has one. */
function activeSystemId(messages: PromptStudioPromptView["messages"]): string | null {
  for (const message of messages ?? []) {
    if (message.role !== "system") continue;
    const block = (message.blocks ?? []).find((entry) => !entry.muted) ?? (message.blocks ?? [])[0];
    if (block?.activeId) return block.activeId;
  }
  return null;
}

/** Whether a message list holds a system block with an active variant. */
function hasSystemVariant(messages: PromptStudioPromptView["messages"]): boolean {
  return (messages ?? []).some(
    (message) =>
      message.role === "system" &&
      (message.blocks ?? []).some((block) => !!block.activeId)
  );
}

/** Typed drafts restricted to the variants the reloaded prompt still has. */
function keepIds(
  drafts: Record<string, string>,
  texts: Record<string, string>,
  dirty: ReadonlySet<string>,
  keepSystemDraft = false
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(drafts)) {
    if (!dirty.has(id)) continue;
    if (id in texts || (keepSystemDraft && id === PROMPT_STUDIO_SYSTEM_DRAFT_ID)) {
      out[id] = value;
    }
  }
  return out;
}
