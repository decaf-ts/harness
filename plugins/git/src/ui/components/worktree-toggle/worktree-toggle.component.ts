/**
 * @module harness-git/ui/components/worktree-toggle
 * @description Worktree checkbox of a new conversation.
 * @summary Reads the worktree choice of the open new conversation from {@link HARNESS_WORKSPACE_PAGE} and
 * toggles it; the workspace service decides whether the choice applies to the workspace and creates
 * the worktree when the first message is sent.
 */
import { CommonModule } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import {
  DcfCheckboxComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { harnessGitWorktreeToggleTheme } from "./theme";
import type { IHarnessGitWorktreeToggleTheme } from "./theme";

/**
 * @description Worktree checkbox of a new conversation (`ngx-decaf-harness-git-worktree-toggle`)
 * @class DcfHarnessGitWorktreeToggleComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-worktree-toggle",
  standalone: true,
  imports: [CommonModule, DcfCheckboxComponent, DcfTranslatePipe],
  templateUrl: "./worktree-toggle.component.html",
  styleUrl: "./worktree-toggle.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitWorktreeToggleComponent {
  /** Class slots. */
  protected readonly theme: IHarnessGitWorktreeToggleTheme = harnessGitWorktreeToggleTheme;
  /** Unique id of the checkbox and the description it points at. */
  readonly uid = input(`dcf-harness-git-worktree-toggle-${generateRandomValue()}`);

  private readonly page = inject(HARNESS_WORKSPACE_PAGE);

  /** Whether the worktree choice applies to the open new conversation. */
  protected readonly visible = computed(() => this.page.newSessionIsolationAvailable());
  /** Whether the worktree choice is on. */
  protected readonly checked = computed(() => this.page.newSessionIsolate());
  /** Whether the worktree of the first message is being created. */
  protected readonly busy = computed(() => this.page.newSessionIsolating());
  /** DOM id of the visually hidden description of the checkbox. */
  protected readonly descriptionId = computed(() => `${this.uid()}-description`);
  /** DOM name and id of the checkbox input. */
  protected readonly inputId = computed(() => `${this.uid()}-checkbox`);

  /**
   * Applies a change of the checkbox to the open new conversation.
   * @param {unknown} event - change event of the library checkbox (`{ value: "true" | "false" }`).
   * @return {void}
   */
  protected handleChange(event: unknown): void {
    const source = event as {
      value?: unknown;
      detail?: { value?: unknown };
      target?: { value?: unknown };
    } | null;
    const value = String(source?.value ?? source?.detail?.value ?? source?.target?.value ?? "");
    this.page.setNewSessionIsolate(value === "true");
  }
}
