/**
 * @module app/pages/settings/settings-page.component
 * @description Settings page of the harness client.
 * @summary Shows the selected plugin, read from the `:plugin` route param, as a placeholder
 * detail. The plugin list lives in the root shell sidebar: on the settings routes the shared
 * menu build handler (`app/services/settings-menu.ts`) swaps the sidebar items to the plugin
 * list, so this page renders only the detail column.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfEmptyStateComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { map } from 'rxjs';
import { HarnessApiClient } from '../../services/harness-api.client';
import type { HarnessPluginStatus } from '../../services/harness-api.client';
import { asError } from '../../utils/errors';
import type { ISettingsPageTheme } from './theme';
import { settingsPageTheme } from './theme';

/**
 * @description Settings page hosting the per-plugin placeholder detail.
 * @summary The sidebar carries the plugin menu (swap handled by the shared menu build handler);
 * this page renders the plugin chosen by the `:plugin` route param as a placeholder card and
 * keeps the plugin list fresh for the sidebar swap.
 * @class SettingsPageComponent
 * @memberOf module:app/pages/settings/settings-page.component
 */
@Dynamic()
@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [
    CommonModule,
    DcfTranslatePipe,
    DcfSpinnerComponent,
    DcfEmptyStateComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCardTitleComponent,
  ],
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPageComponent implements IDecafComponent {
  /** Theme slots of the settings page. */
  protected readonly theme: ISettingsPageTheme = settingsPageTheme;
  private readonly api = inject(HarnessApiClient);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`app-settings-page-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);

  /** Installed plugins returned by `GET /plugins`. */
  readonly plugins = signal<HarnessPluginStatus[]>([]);
  /** Whether the plugin list is loading. */
  readonly loading = signal(true);
  /** Plugin list load failure, if any. */
  readonly error = signal<string | null>(null);

  /** Plugin route key read from `:plugin`, or `null` on bare `settings`. */
  readonly selectedId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('plugin'))),
    { initialValue: this.route.snapshot.paramMap.get('plugin') },
  );

  /** Plugin matching {@link selectedId}, or `null` when none matches. */
  readonly selectedPlugin = computed<HarnessPluginStatus | null>(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.plugins().find((plugin) => this.pluginKey(plugin) === id) ?? null;
  });

  /** Root class string: theme slot plus caller classes. */
  get elementClass(): string {
    return [this.theme.root, this.className()].filter(Boolean).join(' ');
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
    void this.loadPlugins();
  }

  /** Load the installed plugin list; retry reuses the same method. */
  async loadPlugins(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await this.api.plugins();
      if (this.destroyed) return;
      this.plugins.set(Array.isArray(list) ? list : []);
    } catch (err) {
      if (this.destroyed) return;
      this.plugins.set([]);
      this.error.set(asError(err).message);
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  /** Retry handler for the load-error state. */
  handleRetry(): void {
    void this.loadPlugins();
  }

  /** Route key of a plugin: its manifest id, falling back to the package name. */
  pluginKey(plugin: HarnessPluginStatus): string {
    return plugin.id ? plugin.id : plugin.name;
  }
}
