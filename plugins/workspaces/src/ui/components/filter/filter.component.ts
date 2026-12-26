/**
 * @module harness-workspaces/ui/components/filter
 * @description Filtering controls of the side menu of the Workspace.
 * @summary Two parts of the same controls, by `part`: `actions` draws the view options button and
 * menu (which archived rows the list shows) and the search toggle when `showSearch` is set; `box`
 * draws the search box (label, input and clear button) and focuses its input when it opens. State
 * and actions belong to {@link DcfHarnessWorkspacesListStore}. The host element is `contents`, so
 * the header and the box keep the layout they had inside the list.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  input,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import { HarnessInnerAriaDirective } from "@harness/ui";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import { harnessWorkspacesFilterTheme } from "./theme";
import type { IHarnessWorkspacesFilterTheme } from "./theme";

/** Which part of the filter controls a `ngx-decaf-harness-workspaces-filter` draws. */
export type WorkspacesFilterPart = "actions" | "box";

/**
 * @description Filtering controls of the side menu (`ngx-decaf-harness-workspaces-filter`).
 * @class DcfHarnessWorkspacesFilterComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-filter",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./filter.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesFilterComponent {
  /** Theme slots of the filter controls. */
  readonly theme: IHarnessWorkspacesFilterTheme = harnessWorkspacesFilterTheme;
  /** The part drawn: the header actions or the search box. */
  readonly part = input<WorkspacesFilterPart>("actions");
  /** Whether the search toggle is drawn with the actions. */
  readonly showSearch = input(true);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** State and actions of the list the controls belong to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);

  constructor() {
    afterNextRender(() => {
      if (this.part() === "box") this.focusInput();
    });
  }

  /**
   * @description Toggle the inline search box; collapsing clears the query.
   * @return {void}
   */
  protected handleToggleSearch(): void {
    if (this.store.searchExpanded()) {
      this.store.closeSearch();
      this.store.searchExpanded.set(false);
      return;
    }
    this.store.searchExpanded.set(true);
  }

  /**
   * @description Clear the search query and refocus the input.
   * @return {void}
   */
  protected handleSearchClear(): void {
    this.store.clearSearch();
    this.focusInput();
  }

  /** Puts the focus on the input of the search box. */
  private focusInput(): void {
    const host = this.host.nativeElement.querySelector<HTMLElement>(
      '[data-testid="sessions-list-search-input"]'
    );
    const input =
      host?.querySelector<HTMLInputElement>("input") ??
      (host as HTMLInputElement | null);
    input?.focus();
  }
}
