/**
 * @module harness-workspaces/ui/components/folder
 * @description Folder header of the side menu of the Workspace.
 * @summary In one workspace it draws the folder selector (button, dropdown menu with the workspace
 * search field and choices) or, with one choice only, the folder icon and its name; in all
 * workspaces it draws the fold button of one group with the folder icon, the chevron and the name.
 * The dropdown focus, the Enter key picking the first match and ArrowUp returning to the field
 * need the element, so they live here; state and actions belong to
 * {@link DcfHarnessWorkspacesListStore}. The host element is `contents`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
} from "@angular/core";
import { NgClass } from "@angular/common";
import {
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionGroup } from "../list/harness-session-list.model";
import { harnessWorkspacesFolderTheme } from "./theme";
import type { IHarnessWorkspacesFolderTheme } from "./theme";

/**
 * @description Folder header of the side menu (`ngx-decaf-harness-workspaces-folder`).
 * @class DcfHarnessWorkspacesFolderComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-folder",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    NgClass,
  ],
  templateUrl: "./folder.component.html",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesFolderComponent {
  /** Theme slots of the folder header. */
  readonly theme: IHarnessWorkspacesFolderTheme = harnessWorkspacesFolderTheme;
  /** The group whose folder is shown: the scoped workspace, or one group in all-workspaces mode. */
  readonly sessionGroup = input.required<IHarnessSessionGroup>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** State and actions of the list the folder belongs to. */
  protected readonly store = inject(DcfHarnessWorkspacesListStore);

  /**
   * @description Open or close the scoped header workspace selector menu.
   * @summary Every opening starts with an empty search field that holds the focus.
   * @return {void}
   * @method
   */
  protected handleToggleWorkspaceMenu(): void {
    this.store.workspaceMenuOpen.update((open) => !open);
    if (!this.store.workspaceMenuOpen()) return;
    this.store.workspaceSearch.set("");
    // The dropdown focuses its first item in the default phase of the same render; `read` runs after it.
    afterNextRender(
      { read: () => this.workspaceSearchInput()?.focus() },
      { injector: this.injector }
    );
  }

  /**
   * @description Handle the keys of the workspace search field that the dropdown does not cover.
   * @summary Enter picks the first match of a typed search. Home and End stay in the field, where
   * they move the text cursor; the other keys go on to the dropdown.
   * @param {KeyboardEvent} event - keydown event.
   * @return {void}
   * @method
   */
  protected handleWorkspaceSearchKeydown(event: KeyboardEvent): void {
    if (event.key === "Home" || event.key === "End") event.stopPropagation();
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    if (this.store.workspaceSearch().trim()) this.firstWorkspaceItem()?.click();
  }

  /**
   * @description Return from the first workspace of the list to the search field on ArrowUp.
   * @param {KeyboardEvent} event - keydown event.
   * @return {void}
   * @method
   */
  protected handleWorkspaceListKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowUp" || event.target !== this.firstWorkspaceItem())
      return;
    event.preventDefault();
    event.stopPropagation();
    this.workspaceSearchInput()?.focus();
  }

  private workspaceSearchInput(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector<HTMLInputElement>(
      '[data-testid="sessions-list-workspace-search"] input'
    );
  }

  private firstWorkspaceItem(): HTMLButtonElement | null {
    return this.host.nativeElement.querySelector<HTMLButtonElement>(
      '[data-testid="sessions-list-workspace-menu"] [role="menuitemradio"]'
    );
  }
}
