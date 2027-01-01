/**
 * @module harness-prompt-studio/ui/components/workspace
 * @description Workspace of Prompt Studio: project side menu, model bar, editor with tabs and
 * the completions of the open prompt.
 * @summary Owns the page state: loads the projects (opening project `default` when none is
 * chosen), lists the prompts and datasets of the chosen project, creates, opens, saves and
 * deletes prompts, patches model and parameters, starts a completion and follows the update
 * source `PromptStudio` of the open prompt. A `409` stale revision reloads the prompt and keeps
 * the typed text in the field.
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
import { ActivatedRoute } from "@angular/router";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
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

/** Message of a refusal: the detail of the error, else its text. */
function messageOf(error: unknown, fallback: string): string {
  const detail = (error as { detail?: string })?.detail;
  if (typeof detail === "string" && detail.trim().length) return detail;
  if (error instanceof Error && error.message.trim().length) return error.message;
  return fallback;
}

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
  private readonly route = inject(ActivatedRoute, { optional: true });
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
  protected readonly completionPage = signal(1);
  protected readonly costTotals = signal<PromptStudioCostTotal[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly generating = signal(false);
  protected readonly stale = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  private stopUpdates: (() => void) | null = null;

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
    const routePrompt = this.route?.snapshot?.paramMap?.get("promptId");
    if (routePrompt) void this.openPrompt(routePrompt);
    void this.start(routePrompt || this.promptId());
  }

  /** Text of one variant changed in the editor. */
  protected handleTextChange(change: { id: string; value: string }): void {
    this.drafts.update((current) => ({ ...current, [change.id]: change.value }));
    this.dirty.update((current) => new Set(current).add(change.id));
  }

  protected handleProjectChange(projectId: string): void {
    if (!projectId || projectId === this.projectId()) return;
    this.projectId.set(projectId);
    this.clearSelection();
    void this.loadProject(projectId);
  }

  protected handleChanged(): void {
    void this.refreshProject();
  }

  protected handleDeleted(id: string): void {
    this.prompts.update((rows) => rows.filter((row) => row.id !== id));
    if (this.selectedId() === id) this.clearSelection();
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
    const saved = await this.patch(patch);
    // The system draft is dropped only once the save went through: a refused save (409 or
    // 422) reloads or reports the error and the typed system text stays in the field.
    if (saved) {
      this.drafts.update((value) => {
        if (!(PROMPT_STUDIO_SYSTEM_DRAFT_ID in value)) return value;
        const next = { ...value };
        delete next[PROMPT_STUDIO_SYSTEM_DRAFT_ID];
        return next;
      });
    }
    return saved;
  }

  protected async handleNotes(change: { notes: string }): Promise<void> {
    await this.patch({ notes: change.notes });
  }

  protected async newPrompt(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    this.actionError.set(null);
    try {
      const created = await this.transport.createPrompt(projectId);
      await this.refreshProject();
      await this.openPrompt(created.id, created);
    } catch (error) {
      this.actionError.set(messageOf(error, "harness.promptStudio.newPrompt"));
    }
  }

  protected async openPrompt(
    id: string,
    initial?: PromptStudioPromptView
  ): Promise<void> {
    if (!id) return;
    this.selectedId.set(id);
    this.stale.set(false);
    this.actionError.set(null);
    try {
      const view = initial ?? (await this.transport.getPrompt(id));
      if (this.selectedId() !== id) return;
      this.applyPrompt(view);
      if (view.projectId && view.projectId !== this.projectId()) {
        this.projectId.set(view.projectId);
        await this.loadProject(view.projectId);
      }
      this.subscribeUpdates(id);
      this.completionPage.set(1);
      await this.loadCompletions(id, 1);
    } catch (error) {
      if (this.selectedId() === id) {
        this.actionError.set(messageOf(error, "harness.promptStudio.loading"));
      }
    }
  }

  protected async generate(): Promise<void> {
    const current = this.prompt();
    if (!current || this.generating()) return;
    this.generating.set(true);
    this.actionError.set(null);
    try {
      if (!(await this.save())) return;
      await this.transport.generate(current.id);
      this.completionPage.set(1);
      await this.loadCompletions(current.id, 1);
    } catch (error) {
      this.actionError.set(messageOf(error, "harness.promptStudio.generate"));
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
      this.actionError.set(messageOf(error, "harness.promptStudio.completion.cancel"));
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
        await this.openPrompt(routePrompt);
        return;
      }
      const chosen =
        this.projects().find((project) => project.id === "default") ??
        this.projects()[0] ??
        null;
      if (!chosen) return;
      this.projectId.set(chosen.id);
      await this.loadProject(chosen.id);
    } catch (error) {
      this.error.set(messageOf(error, "harness.promptStudio.title"));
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
        this.error.set(messageOf(error, "harness.promptStudio.title"));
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
      this.error.set(messageOf(error, "harness.promptStudio.title"));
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
      this.completionPage.set(page);
      this.completions.set(Array.isArray(result?.rows) ? result.rows : []);
      this.totalCompletions.set(typeof result?.total === "number" ? result.total : 0);
      this.costTotals.set(Array.isArray(result?.costs) ? result.costs : []);
    } catch (error) {
      if (this.selectedId() === promptId) {
        this.actionError.set(messageOf(error, "harness.promptStudio.completions"));
      }
    }
  }

  private async patch(patch: Record<string, unknown>): Promise<boolean> {
    const current = this.prompt();
    if (!current) return false;
    this.saving.set(true);
    this.actionError.set(null);
    try {
      const updated = await this.transport.patchPrompt(current.id, {
        ...patch,
        revision: current.revision,
      });
      if (this.prompt()?.id === updated.id) {
        this.prompt.set(updated);
        if ("texts" in patch) {
          this.drafts.set({ ...(updated.texts ?? {}) });
          this.dirty.set(new Set());
        }
        this.stale.set(false);
      }
      return true;
    } catch (error) {
      if (
        error instanceof PromptStudioRequestError &&
        error.status === 409
      ) {
        this.stale.set(true);
        await this.reloadPrompt(current.id, true);
      } else {
        this.actionError.set(messageOf(error, "harness.promptStudio.editor.save"));
      }
      return false;
    } finally {
      this.saving.set(false);
    }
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
      this.actionError.set(messageOf(error, "harness.promptStudio.loading"));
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
    this.completionPage.set(1);
    this.costTotals.set([]);
    this.stale.set(false);
  }
}

/** Completions read per page. */
const COMPLETION_PAGE_SIZE = 20;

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
