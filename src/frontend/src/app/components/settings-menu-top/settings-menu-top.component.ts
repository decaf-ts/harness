/**
 * @module app/components/settings-menu-top
 * @description Top of the Settings menu: the search of the sections and the Home button.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfSearchbarComponent,
  DcfTooltipDirective,
  NgxMenuService,
} from '@decaf-ts/for-angular';
import { HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { SettingsMenuService } from '../settings-menu/settings-menu.component';
import { DcfHarnessWorkspacesActionsComponent } from '@decaf-ts/harness-workspaces/ui/menu';
import type { ISettingsMenuTopTheme } from './theme';
import { settingsMenuTopTheme } from './theme';

/**
 * @description What the Settings page draws in the menu above the sections.
 * @summary A search box that filters the sections by label (the filtering is done by
 * {@link SettingsMenuService}), then the Home button of the other pages. In the collapsed rail the
 * box is a magnifier button that opens the menu and focuses the box; the typed text is dropped
 * when the menu collapses. The sections themselves stay items of the library menu.
 * @class SettingsMenuTopComponent
 * @memberOf module:app/components/settings-menu-top
 */
@Component({
  selector: 'app-settings-menu-top',
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfIconComponent,
    DcfSearchbarComponent,
    DcfTooltipDirective,
    DcfHarnessWorkspacesActionsComponent,
    TranslatePipe,
  ],
  templateUrl: './settings-menu-top.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsMenuTopComponent {
  /** Theme slots of the component. */
  readonly theme: ISettingsMenuTopTheme = settingsMenuTopTheme;
  /** Whether the menu is the collapsed rail. */
  readonly collapsed = input(false);
  /** Owner of the searched text and of the items it filters. */
  protected readonly settings = inject(SettingsMenuService);
  private readonly menu = inject(NgxMenuService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly searchbar = viewChild(DcfSearchbarComponent);
  /** Set by the magnifier: the box takes the focus as soon as it is drawn. */
  private readonly focusWanted = signal(false);
  /** Whether the line that says no section matches is shown. */
  protected readonly empty = computed(() => !this.collapsed() && this.settings.nothingFound());

  constructor() {
    effect(() => {
      if (this.collapsed()) untracked(() => this.settings.query.set(''));
    });
    effect(() => {
      const bar = this.searchbar();
      if (!this.focusWanted() || !bar?.visibleInput()) return;
      untracked(() => {
        this.focusWanted.set(false);
        bar.setFocus();
      });
    });
  }

  /**
   * @description Opens the collapsed menu and asks for the focus in the search box.
   * @returns {void}
   */
  protected handleOpen(): void {
    this.focusWanted.set(true);
    if (this.preferences.general().sideMenu === 'hover') {
      this.menu.collapsed.set(false);
      return;
    }
    // Stored first, as the shell does: a menu that mounts takes the last choice of the user.
    this.menu.persistMenuState(false, true);
    this.menu.applyChosenMenuState();
  }

  /**
   * @description In the hover mode the focus alone opens the menu and removes the magnifier: the box takes it.
   * @returns {void}
   */
  protected handleRailFocus(): void {
    if (this.preferences.general().sideMenu === 'hover') this.focusWanted.set(true);
  }

  /**
   * @description Clears the search box on Escape, keeping the key from closing what is around it.
   * @param {Event} event - Keyboard event of the box.
   * @returns {void}
   */
  protected handleEscape(event: Event): void {
    if (!this.settings.query()) return;
    event.preventDefault();
    event.stopPropagation();
    this.searchbar()?.handleClear();
  }
}
