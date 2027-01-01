/**
 * @module harness-prompt-studio/ui/components/workspace/completions
 * @description Completion list state of the Prompt Studio workspace: rows, filters, paging,
 * rating bars, list mode and format, archive, restore and delete.
 * @summary The server owns filtering and counting; this desk keeps the current page, the matching
 * count and the total count of every completion of the prompt, and calls the transport with the
 * filters in the shape the routes expect. List answers are kept in request order (a late answer
 * of an earlier request is dropped), an emptied last page reloads the last page with rows, and
 * `allArchived` tells the empty active list apart from an empty prompt. Signal aliases in the
 * workspace expose the state to the template.
 */
import { computed, signal } from "@angular/core";
import type { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioCompletionFilters,
  PromptStudioCompletionView,
  PromptStudioCostTotal,
  PromptStudioRating,
  PromptStudioRatingCounts,
} from "../../../shared/contracts";
import type { PromptStudioTransport } from "../../transport/client";
import type { PromptStudioCost } from "../../helpers/format";
import { promptStudioErrorMessage } from "../../helpers/error";
import type {
  PromptStudioCompletionFormat,
  PromptStudioCompletionMode,
} from "../completion-card/theme";

/** Completions read per page. */
export const PROMPT_STUDIO_COMPLETION_PAGE_SIZE = 20;

/** Browser storage key of the completion list mode. */
const COMPLETION_MODE_KEY = "dcf-harness.prompt-studio.completion-mode";

/** Browser storage key of the completion output format. */
const COMPLETION_FORMAT_KEY = "dcf-harness.prompt-studio.completion-format";

/** Stored completion list mode, defaulting to Details. */
function storedCompletionMode(): PromptStudioCompletionMode {
  const stored = readStoredCompletionChoice(COMPLETION_MODE_KEY);
  return stored === "minimal" || stored === "details" || stored === "details-fragments"
    ? stored
    : "details";
}

/** Stored completion output format, defaulting to Text. */
function storedCompletionFormat(): PromptStudioCompletionFormat {
  const stored = readStoredCompletionChoice(COMPLETION_FORMAT_KEY);
  return stored === "text" || stored === "markdown" ? stored : "text";
}

/** Reads a stored choice, `null` when storage is unavailable or empty. */
function readStoredCompletionChoice(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Stores a choice in this browser; storage failures keep the choice for this page only. */
function writeStoredCompletionChoice(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage refused (private mode or quota): the choice still applies to this page.
  }
}

/**
 * @description What the completion desk needs from the workspace that owns it
 * @interface IPromptStudioCompletionDeskDeps
 * @property {PromptStudioTransport} transport - the Prompt Studio transport.
 * @property {TranslateService} translate - the translation service.
 * @property {() => string | null} promptId - the prompt currently selected, or `null`.
 * @property {(message: string | null) => void} setError - shows or clears the workspace error line.
 * @property {(promptId: string, count: number) => void} setCount - keeps the side menu count in step.
 */
export interface IPromptStudioCompletionDeskDeps {
  readonly transport: PromptStudioTransport;
  readonly translate: TranslateService;
  readonly promptId: () => string | null;
  readonly setError: (message: string | null) => void;
  readonly setCount: (promptId: string, count: number) => void;
}

/**
 * @description State and actions of the completions list of the open prompt
 * @class PromptStudioCompletionDesk
 */
export class PromptStudioCompletionDesk {
  /** Rows of the current page. */
  readonly rows = signal<PromptStudioCompletionView[]>([]);
  /** Completions matching the active filters, counted by the server. */
  readonly total = signal(0);
  /** Every completion of the open prompt, archived ones included. */
  readonly allTotal = signal(0);
  /** Finished completions of the open prompt with no known price. */
  readonly unpricedCount = signal(0);
  /** Current page number. */
  readonly page = signal(1);
  /** Cost totals by currency over every completion of the prompt. */
  readonly costTotals = signal<PromptStudioCostTotal[]>([]);
  /** Rating counts by ref id, read from the server after any change. */
  readonly ratings = signal<PromptStudioRatingCounts>({});
  /** List mode and output format of the completions, kept in this browser. */
  readonly mode = signal<PromptStudioCompletionMode>(storedCompletionMode());
  readonly format = signal<PromptStudioCompletionFormat>(storedCompletionFormat());
  /** Completion search text: output must contain it, ignoring case. */
  readonly search = signal("");
  /** Grades the completion list is filtered by (one or more). */
  readonly ratingFilter = signal<PromptStudioRating[]>([]);
  /** Whether the archived completions are listed instead of the active ones. */
  readonly archivedView = signal(false);
  /** Variant or item id the block highlight control selected; empty when none. */
  readonly highlightRef = signal("");
  /** Completion waiting for delete confirmation. */
  readonly deleteCompletionId = signal<string | null>(null);
  /** Whether the delete-all confirmation window is open. */
  readonly deleteAllOpen = signal(false);
  /** Whether a delete request is in flight. */
  readonly deleteBusy = signal(false);

  /** Inference cost per currency, summed by the server over every completion of the prompt. */
  readonly costs = computed<PromptStudioCost[]>(() =>
    this.costTotals().map((total) => ({ currency: total.currency, amount: total.cost }))
  );

  /** Number of completion pages. */
  readonly pages = computed<number>(() =>
    Math.max(1, Math.ceil(this.total() / PROMPT_STUDIO_COMPLETION_PAGE_SIZE))
  );

  /** Whether any completion filter or the archive view is active. */
  readonly hasFilter = computed<boolean>(
    () =>
      !!this.search().trim() ||
      this.ratingFilter().length > 0 ||
      !!this.highlightRef() ||
      this.archivedView()
  );

  /** Whether the prompt has no completion at all (labels, search and highlight aside). */
  readonly noCompletionsAtAll = computed<boolean>(
    () =>
      this.allTotal() === 0 &&
      !this.search().trim() &&
      !this.ratingFilter().length &&
      !this.highlightRef()
  );

  /** Whether the active list is empty only because every completion is archived. */
  readonly allArchived = computed<boolean>(
    () =>
      !this.archivedView() &&
      this.allTotal() > 0 &&
      !this.search().trim() &&
      !this.ratingFilter().length &&
      !this.highlightRef()
  );

  /** Completion of the open prompt waiting for delete confirmation. */
  readonly deleteTarget = computed<PromptStudioCompletionView | null>(() => {
    const id = this.deleteCompletionId();
    return id ? this.rows().find((row) => row.id === id) ?? null : null;
  });

  constructor(private readonly deps: IPromptStudioCompletionDeskDeps) {}

  /** Sequence of the newest list request; older answers are dropped when they arrive. */
  private loadSequence = 0;

  /** Filters of the completion list as the server expects them, or `undefined` when none is set. */
  filters(): PromptStudioCompletionFilters | undefined {
    if (!this.hasFilter()) return undefined;
    const search = this.search().trim();
    return {
      ...(this.ratingFilter().length ? { rating: [...this.ratingFilter()] } : {}),
      ...(search ? { search } : {}),
      ...(this.highlightRef() ? { ref: this.highlightRef() } : {}),
      ...(this.archivedView() ? { archived: true } : {}),
    };
  }

  /** Resets search, grades, highlight and archive view (used when another prompt opens). */
  resetFilters(): void {
    this.search.set("");
    this.ratingFilter.set([]);
    this.highlightRef.set("");
    this.archivedView.set(false);
  }

  /** Clears every completion state when no prompt is open. */
  clear(): void {
    this.rows.set([]);
    this.total.set(0);
    this.allTotal.set(0);
    this.unpricedCount.set(0);
    this.page.set(1);
    this.costTotals.set([]);
    this.ratings.set({});
    this.resetFilters();
    this.deleteCompletionId.set(null);
    this.deleteAllOpen.set(false);
  }

  /**
   * Loads a page of completions with the active filters. Answers are kept in request order: a
   * late answer of an earlier request or of another prompt is dropped. When the requested page is
   * now past the last page of the matching rows (its last rows were archived, deleted or rated
   * out of the filter), the last page is loaded instead so the person never stays on an empty
   * page with no pager.
   */
  async load(promptId: string, page: number = this.page()): Promise<void> {
    const sequence = ++this.loadSequence;
    const { transport, translate, setError, setCount } = this.deps;
    try {
      const filters = this.filters();
      const result = filters
        ? await transport.listCompletions(promptId, page, PROMPT_STUDIO_COMPLETION_PAGE_SIZE, filters)
        : await transport.listCompletions(promptId, page, PROMPT_STUDIO_COMPLETION_PAGE_SIZE);
      if (sequence !== this.loadSequence || this.deps.promptId() !== promptId) return;
      const total = typeof result?.total === "number" ? result.total : 0;
      const rows = Array.isArray(result?.rows) ? result.rows : [];
      const pages = Math.max(1, Math.ceil(total / PROMPT_STUDIO_COMPLETION_PAGE_SIZE));
      if (!rows.length && page > pages) {
        await this.load(promptId, pages);
        return;
      }
      const allTotal = typeof result?.allTotal === "number" ? result.allTotal : total;
      this.page.set(page);
      this.rows.set(rows);
      this.total.set(total);
      this.allTotal.set(allTotal);
      this.unpricedCount.set(typeof result?.unpricedCount === "number" ? result.unpricedCount : 0);
      this.costTotals.set(Array.isArray(result?.costs) ? result.costs : []);
      // The server count of completions of a prompt is `allTotal`, kept in step so the side
      // menu never shows a stale count after Generate, Cancel or any other change of the list.
      setCount(promptId, allTotal);
    } catch (error) {
      if (sequence === this.loadSequence && this.deps.promptId() === promptId) {
        setError(promptStudioErrorMessage(error, translate.instant("harness.promptStudio.completions")));
      }
    }
  }

  /** Reads the rating counts of a prompt for the bars under every variant and item chip. */
  async loadRatings(promptId: string): Promise<void> {
    try {
      const result = await this.deps.transport.getRatings(promptId);
      if (this.deps.promptId() !== promptId) return;
      this.ratings.set(result && typeof result === "object" ? result : {});
    } catch {
      // The completion list stays usable without the rating bars.
    }
  }

  /** Search text of the completions changed. */
  handleSearch(event: unknown): void {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.search.set(value === null || value === undefined ? "" : String(value));
    void this.reloadFirst();
  }

  /** Whether a grade is part of the grade filter. */
  gradeSelected(grade: PromptStudioRating): boolean {
    return this.ratingFilter().includes(grade);
  }

  /** Adds or removes a grade from the filter. */
  toggleGrade(grade: PromptStudioRating): void {
    const current = this.ratingFilter();
    this.ratingFilter.set(
      current.includes(grade) ? current.filter((entry) => entry !== grade) : [...current, grade]
    );
    void this.reloadFirst();
  }

  /** Switches between the active list and the archive view. */
  toggleArchiveView(): void {
    this.archivedView.set(!this.archivedView());
    void this.reloadFirst();
  }

  /** Clears search, grades, highlight and archive view and lists every completion again. */
  clearFilters(): void {
    this.resetFilters();
    void this.reloadFirst();
  }

  /** Chooses the list mode of the completions and keeps it in this browser. */
  setMode(mode: PromptStudioCompletionMode): void {
    this.mode.set(mode);
    writeStoredCompletionChoice(COMPLETION_MODE_KEY, mode);
  }

  /** Chooses the output format of the completions and keeps it in this browser. */
  setFormat(format: PromptStudioCompletionFormat): void {
    this.format.set(format);
    writeStoredCompletionChoice(COMPLETION_FORMAT_KEY, format);
  }

  /** Pressing the highlight control of a block: filters by its active ref until pressed again. */
  toggleHighlight(refId: string): void {
    if (!refId) return;
    this.highlightRef.set(this.highlightRef() === refId ? "" : refId);
    void this.reloadFirst();
  }

  /** A rating or a clear was stored on a completion: re-reads completions and rating bars. */
  async handleRated(): Promise<void> {
    const promptId = this.deps.promptId();
    if (!promptId) return;
    await this.load(promptId);
    await this.loadRatings(promptId);
  }

  /** Puts a completion into the archive. */
  async archive(id: string): Promise<void> {
    const promptId = this.deps.promptId();
    if (!promptId) return;
    this.deps.setError(null);
    try {
      await this.deps.transport.patchCompletion(id, { archived: true });
      await this.load(promptId);
    } catch (error) {
      this.deps.setError(
        promptStudioErrorMessage(error, this.deps.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Restores an archived completion to the active list. */
  async restore(id: string): Promise<void> {
    const promptId = this.deps.promptId();
    if (!promptId) return;
    this.deps.setError(null);
    try {
      await this.deps.transport.patchCompletion(id, { archived: false });
      await this.load(promptId);
    } catch (error) {
      this.deps.setError(
        promptStudioErrorMessage(error, this.deps.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Opens the delete confirmation of one completion. */
  requestDelete(id: string): void {
    this.deps.setError(null);
    this.deleteCompletionId.set(id);
  }

  /** Closes the delete confirmation of one completion without deleting. */
  cancelDelete(): void {
    this.deleteCompletionId.set(null);
  }

  /** Confirms the delete of one completion; a refused delete keeps it and shows the error. */
  async confirmDelete(): Promise<void> {
    const id = this.deleteCompletionId();
    const promptId = this.deps.promptId();
    if (!id || !promptId || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    this.deps.setError(null);
    try {
      await this.deps.transport.deleteCompletion(id);
      this.deleteCompletionId.set(null);
      await this.load(promptId);
      await this.loadRatings(promptId);
    } catch (error) {
      this.deps.setError(
        promptStudioErrorMessage(error, this.deps.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.deleteBusy.set(false);
    }
  }

  /** Opens the confirmation to delete every completion of the prompt. */
  requestDeleteAll(): void {
    this.deps.setError(null);
    this.deleteAllOpen.set(true);
  }

  /** Closes the delete-all confirmation without deleting. */
  cancelDeleteAll(): void {
    this.deleteAllOpen.set(false);
  }

  /** Confirms deleting every completion; a refused delete keeps them and shows the error. */
  async confirmDeleteAll(): Promise<void> {
    const promptId = this.deps.promptId();
    if (!promptId || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    this.deps.setError(null);
    try {
      await this.deps.transport.deletePromptCompletions(promptId);
      this.deleteAllOpen.set(false);
      await this.load(promptId, 1);
      await this.loadRatings(promptId);
    } catch (error) {
      this.deps.setError(
        promptStudioErrorMessage(error, this.deps.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.deleteBusy.set(false);
    }
  }

  private async reloadFirst(): Promise<void> {
    const promptId = this.deps.promptId();
    if (promptId) await this.load(promptId, 1);
  }
}
