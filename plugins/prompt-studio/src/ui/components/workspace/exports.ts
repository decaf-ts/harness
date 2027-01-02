import { signal } from "@angular/core";

/**
 * Dialog and reload state of the export and import actions of the Prompt Studio workspace.
 */
export class PromptStudioExportDesk {
  /** Whether the export prompt dialog is open. */
  readonly promptOpen = signal(false);
  /** Whether the export completions dialog is open. */
  readonly completionsOpen = signal(false);
  /** Completion exported alone, or `null` for the filtered list. */
  readonly completionId = signal<string | null>(null);
  /** Bumped after an import or another project change, so the dashboard reloads its sums. */
  readonly revision = signal(0);

  /**
   * Opens the export completions dialog for the filtered list or for one completion.
   *
   * @param completionId - Completion to export alone, or `null` for the filtered list.
   */
  openCompletions(completionId: string | null = null): void {
    this.completionId.set(completionId);
    this.completionsOpen.set(true);
  }

  /**
   * Keeps the export completions dialog state and drops the single completion id on close.
   *
   * @param open - Whether the dialog is open.
   */
  handleCompletionsOpen(open: boolean): void {
    this.completionsOpen.set(open);
    if (!open) this.completionId.set(null);
  }

  /** Marks the project as changed so the dashboard reloads its sums. */
  bumpRevision(): void {
    this.revision.update((value) => value + 1);
  }
}
