/**
 * @module app/pages/settings2/settings2-card
 * @description Main card of the Settings2 page.
 * @summary Shows the plugin selected by the `:plugin` route parameter. The page stays mounted
 * across navigation in the Ionic outlet, so the selection is re-read on every `NavigationEnd`
 * instead of only on init.
 */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import {
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfEmptyStateComponent,
  DcfTranslatePipe,
  Dynamic,
} from '@decaf-ts/for-angular';
import { filter } from 'rxjs';
import type { ISettings2CardTheme } from './settings2-card.theme';
import { settings2CardTheme } from './settings2-card.theme';

/**
 * @description Turns a route key such as `gen-ui` into `Gen Ui`.
 * @summary Same rule as the sidebar menu in `SettingsMenuComponent`.
 * @param {string} value - Raw route key.
 * @returns {string} Title-cased words.
 */
function humanize(value: string): string {
  const spaced = value
    .replace(/[._:/-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  if (!spaced) return value;
  return spaced
    .split(/\s+/)
    .map((word) => (word.length ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

/** Extracts the `:plugin` segment from a `/settings2/<plugin>` URL, or `null` when absent. */
function pluginFromUrl(url: string): string | null {
  const path = url.split(/[?#]/)[0];
  const match = /^\/settings2\/([^/]+)/.exec(path);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/**
 * @description Card tied to the sidebar plugin selection.
 * @class Settings2CardComponent
 * @memberOf module:app/pages/settings2/settings2-card
 */
@Dynamic()
@Component({
  selector: 'app-settings2-card',
  standalone: true,
  imports: [DcfCardComponent, DcfCardTitleComponent, DcfEmptyStateComponent, DcfTranslatePipe],
  templateUrl: './settings2-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings2CardComponent {
  /** Theme slots of the settings2 card. */
  protected readonly theme: ISettings2CardTheme = settings2CardTheme;
  private readonly router = inject(Router);

  /** Route key of the selected plugin, or `null` on bare `settings2`. */
  readonly selectedId = signal<string | null>(pluginFromUrl(this.router.url));

  /** Humanized label of the selected plugin. */
  readonly selectedLabel = computed<string>(() => {
    const id = this.selectedId();
    return id ? humanize(id) : '';
  });

  constructor() {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.selectedId.set(pluginFromUrl(this.router.url)));
  }
}
