/**
 * @module harness-workspaces/ui/components/pinned
 * @description Fixadas section of the side menu of the Workspace.
 * @summary The pinned conversations of the scoped workspace, folded or not: the section header with
 * its chevron and its count-free title, the "no pinned conversation" text when there are none, and
 * the list of pinned rows, each drawn by `ngx-decaf-harness-workspaces-row`. The same component draws
 * the Orchestrations section through its optional inputs. State and actions belong to {@link DcfHarnessWorkspacesListStore};
 * the host element is `contents`.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessApprovalQuestionComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionGroup, IHarnessSessionRow } from "../list/harness-session-list.model";
import { DcfHarnessWorkspacesRowComponent } from "../row/row.component";
import { harnessWorkspacesPinnedTheme } from "./theme";
import type { IHarnessWorkspacesPinnedTheme } from "./theme";

/** Rows of the Agents section shown before "Show more". */
const AGENTS_VISIBLE = 5;

/**
 * @description Fixadas section of the side menu (`ngx-decaf-harness-workspaces-pinned`).
 * @summary Draws the Pinned section and, through its optional inputs, the Orchestrations and
 * Agents sections. With `agents`, it adds the talk button with its menu, the approval question
 * of opening a wide agent, the load failure alert, and the five-row cut of its rows.
 * @class DcfHarnessWorkspacesPinnedComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-pinned",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessMenuComponent,
    DcfHarnessWorkspacesRowComponent,
    DcfIconComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./pinned.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesPinnedComponent {
  /** Theme slots of the Fixadas section. */
  readonly theme: IHarnessWorkspacesPinnedTheme = harnessWorkspacesPinnedTheme;
  /** The scoped workspace group whose pinned conversations are listed. */
  readonly sessionGroup = input.required<IHarnessSessionGroup>();
  /** Rows to draw; absent draws `sessionGroup.pinnedRows`. */
  readonly rows = input<readonly IHarnessSessionRow[] | null>(null);
  /** Translation key of the section title and the list's accessible name. */
  readonly titleKey = input("harness.sessionsList.section.pinned");
  /** Whether the section is folded; absent follows `store.foldedPinned()`. */
  readonly folded = input<boolean | null>(null);
  /** Prefix of the section's test ids. */
  readonly testId = input("sessions-list-pinned");
  /** Draw nothing, not even the heading, when there are no rows. */
  readonly hideEmpty = input(false);
  /** Draw the Agents section additions: the talk menu, the approval question, the failure and the cut. */
  readonly agents = input(false);
  /** Asked to fold or unfold when `folded` is given; the host owns the state. */
  readonly toggleEvent = output<void>();
  /** State and actions of the list the section belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);
  private readonly translate = inject(TranslateService);
  /** Whether the talk menu of the Agents section is open. */
  protected readonly agentsMenuOpen = signal(false);
  /** Whether the Agents section shows every row after "Show more". */
  protected readonly expanded = signal(false);
  /** Workspace whose rows are cut at five; a change of workspace cuts the rows again. */
  private shownWorkspace: string | null | undefined = undefined;
  /** Rows of the Agents section drawn: the first five until "Show more". */
  protected readonly visibleRows = computed<readonly IHarnessSessionRow[]>(() => {
    const rows = this.rows() ?? this.sessionGroup().pinnedRows;
    return this.agents() && !this.expanded() ? rows.slice(0, AGENTS_VISIBLE) : rows;
  });
  /** Whether the Agents section is cut and offers "Show more". */
  protected readonly hasMoreAgents = computed(
    () => this.agents() && !this.expanded() && (this.rows() ?? this.sessionGroup().pinnedRows).length > AGENTS_VISIBLE
  );
  /** Button of the failure alert: reads the agents again. */
  protected readonly agentsRetryButtons = computed(() => [
    {
      text: this.translate.instant("harness.workspace.common.retry"),
      fill: "outline" as const,
      handler: (): boolean => {
        this.store.loadAgents();
        return false;
      },
    },
  ]);

  constructor() {
    effect(() => {
      const workspace = this.sessionGroup().workspaceId ?? null;
      untracked(() => {
        if (this.shownWorkspace === undefined) {
          this.shownWorkspace = workspace;
          return;
        }
        if (workspace === this.shownWorkspace) return;
        this.shownWorkspace = workspace;
        this.expanded.set(false);
      });
    });
  }

  /**
   * @description Fold or unfold the section.
   * @summary Tells the host through `toggleEvent` when the fold is bound, else toggles the store's pinned fold.
   * @return {void}
   * @method
   */
  protected handleToggle(): void {
    if (this.folded() !== null) this.toggleEvent.emit();
    else this.store.handleTogglePinned();
  }

  /** Opens or closes the menu that chooses an agent to talk to. */
  protected handleToggleAgentsMenu(): void {
    this.agentsMenuOpen.update((open) => !open);
  }

  /** Closes the menu that chooses an agent to talk to. */
  protected closeAgentsMenu(): void {
    this.agentsMenuOpen.set(false);
  }

  /** Opens a new room, or the conversation of the chosen agent. */
  protected handleSelectAgent(item: IHarnessMenuItem): void {
    this.agentsMenuOpen.set(false);
    if (item.id === "new-room") this.store.newRoom();
    else this.store.talkTo(item.id);
  }

  /**
   * Shows every row of the Agents section and gives the focus to the last row that was drawn.
   * @return {void}
   * @method
   */
  protected showMoreAgents(): void {
    const last = this.visibleRows().at(-1)?.sessionId;
    this.expanded.set(true);
    if (last) this.store.requestRowFocus(last, null);
  }
}
