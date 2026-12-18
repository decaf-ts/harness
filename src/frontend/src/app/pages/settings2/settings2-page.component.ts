/**
 * @module app/pages/settings2/settings2-page.component
 * @description Settings2 page of the harness client.
 * @summary Shows the settings panels of the plugin selected by the `:plugin` route param from the
 * contribution catalog (`GET /plugins/ui-contributions`). Each panel's class is loaded from the
 * plugin UI module (`/plugins/<id>/ui/index.js`), instantiated as a decaf model and rendered
 * through the library model renderer. The sidebar plugin list is swapped by
 * `app/services/settings2-menu.ts`.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type Type,
  computed,
  effect,
  inject,
  input,
  model,
  reflectComponentType,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Model } from '@decaf-ts/decorator-validation';
import {
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfEmptyStateComponent,
  DcfRendererComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { HarnessError } from '@decaf-ts/harness/shared';
import type { PanelContribution } from '@decaf-ts/ui-decorators/plugin';
import { map } from 'rxjs';
import { HarnessApiClient } from '../../services/harness-api.client';
import type {
  HarnessContributionCatalog,
  HarnessFilesSettings,
  HarnessPluginStatus,
} from '../../services/harness-api.client';
import { settingsPanelsForPlugin } from '../../services/settings2-catalog';
import { asError } from '../../utils/errors';
import type { PluginClass } from './plugin-module-loader';
import { Settings2PluginModuleLoader } from './plugin-module-loader';
import type { ISettings2PageTheme } from './theme';
import { settings2PageTheme } from './theme';

/** Render state of one settings panel of the selected plugin. */
interface PanelRenderView {
  readonly panel: PanelContribution;
  readonly status: 'loading' | 'ready' | 'failed';
  readonly error?: string;
  readonly model?: Model;
  readonly component?: Type<unknown>;
  readonly props?: Record<string, unknown>;
}

/**
 * @description Settings2 page rendering plugin settings panels from the `@panel` catalog.
 * @class Settings2PageComponent
 * @memberOf module:app/pages/settings2/settings2-page.component
 */
@Dynamic()
@Component({
  selector: 'app-settings2-page',
  standalone: true,
  imports: [
    CommonModule,
    DcfTranslatePipe,
    DcfSpinnerComponent,
    DcfEmptyStateComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCardTitleComponent,
    DcfRendererComponent,
  ],
  templateUrl: './settings2-page.component.html',
  styleUrl: './settings2-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings2PageComponent implements IDecafComponent {
  /** Theme slots of the settings2 page. */
  protected readonly theme: ISettings2PageTheme = settings2PageTheme;
  private readonly api = inject(HarnessApiClient);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly loader: Settings2PluginModuleLoader;
  private destroyed = false;
  private catalogRequest = 0;
  private loadToken = 0;

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`app-settings2-page-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);

  /** Contribution catalog returned by `GET /plugins/ui-contributions`. */
  readonly catalog = signal<HarnessContributionCatalog | null>(null);
  /** Whether the catalog request is in flight. */
  readonly catalogLoading = signal(true);
  /** Catalog load failure, if any. */
  readonly catalogError = signal<string | null>(null);
  /** Installed plugins used to distinguish "no settings" from "not found". */
  readonly installedPlugins = signal<HarnessPluginStatus[]>([]);
  /** Render state of each settings panel of the selected plugin. */
  readonly panelViews = signal<PanelRenderView[]>([]);

  /** Render globals passed to the library model renderer. */
  readonly renderGlobals: Record<string, unknown> = { operation: 'update' };

  /** Plugin route key read from `:plugin`, or `null` on bare `settings2`. */
  readonly selectedId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('plugin'))),
    { initialValue: this.route.snapshot.paramMap.get('plugin') },
  );

  /** Settings panels of the selected plugin. */
  readonly selectedPanels = computed<PanelContribution[]>(() =>
    settingsPanelsForPlugin(this.catalog(), this.selectedId()),
  );

  /** Whether the selected id matches an installed plugin even without a settings panel. */
  readonly selectedPluginInstalled = computed<boolean>(() => {
    const id = this.selectedId();
    if (!id) return false;
    return this.installedPlugins().some((plugin) => this.pluginKey(plugin) === id);
  });

  /** Root class string: theme slot plus caller classes. */
  get elementClass(): string {
    return [this.theme.root, this.className()].filter(Boolean).join(' ');
  }

  constructor() {
    this.loader = new Settings2PluginModuleLoader(this.api);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.loadToken++;
    });
    effect(() => {
      const catalog = this.catalog();
      const pluginId = this.selectedId();
      const revision = catalog?.catalogRevision ?? 0;
      if (!catalog || !pluginId) {
        untracked(() => {
          this.loadToken++;
          this.panelViews.set([]);
        });
        return;
      }
      const panels = settingsPanelsForPlugin(catalog, pluginId);
      if (panels.length === 0) {
        untracked(() => {
          this.loadToken++;
          this.panelViews.set([]);
        });
        return;
      }
      untracked(() => {
        void this.loadPanels(pluginId, panels, revision);
      });
    });
    void this.loadCatalog();
  }

  /** Load the contribution catalog (and installed plugins for the not-found states). */
  async loadCatalog(): Promise<void> {
    const token = ++this.catalogRequest;
    this.catalogLoading.set(true);
    this.catalogError.set(null);
    try {
      const [catalog, plugins] = await Promise.all([
        this.api.uiContributions(),
        this.api.plugins().catch((): HarnessPluginStatus[] => []),
      ]);
      if (this.destroyed || token !== this.catalogRequest) return;
      if (!catalog) {
        throw new HarnessError(
          'The plugin contribution catalog could not be loaded.',
          'HarnessContributionCatalogError',
          502,
        );
      }
      this.installedPlugins.set(Array.isArray(plugins) ? plugins : []);
      this.catalog.set(catalog);
    } catch (err) {
      if (this.destroyed || token !== this.catalogRequest) return;
      this.catalog.set(null);
      this.installedPlugins.set([]);
      this.panelViews.set([]);
      this.catalogError.set(asError(err).message);
    } finally {
      if (!this.destroyed && token === this.catalogRequest) this.catalogLoading.set(false);
    }
  }

  /** Load and instantiate every panel of a plugin. */
  private async loadPanels(
    pluginId: string,
    panels: PanelContribution[],
    revision: number,
  ): Promise<void> {
    const token = ++this.loadToken;
    this.panelViews.set(panels.map((panel) => ({ panel, status: 'loading' as const })));
    const views = await Promise.all(
      panels.map((panel) => this.buildPanelView(pluginId, panel, revision)),
    );
    if (this.destroyed || token !== this.loadToken) return;
    this.panelViews.set(views);
  }

  /** Resolve, load and build one panel instance. */
  private async buildPanelView(
    pluginId: string,
    panel: PanelContribution,
    revision: number,
  ): Promise<PanelRenderView> {
    try {
      const module = await this.loader.load(pluginId, revision);
      const className = panel.component ?? '';
      const constructor = this.loader.resolve(pluginId, className);
      if (!constructor) {
        const reason = module
          ? `Contribution class "${className}" was not found in the plugin module.`
          : this.loader.failure(pluginId)?.message ?? 'The plugin UI module could not be loaded.';
        return { panel, status: 'failed', error: reason };
      }
      if (isModelConstructor(constructor)) {
        const props = await this.initialValues(pluginId, panel);
        const instance = new (constructor as new (props?: Record<string, unknown>) => unknown)(props);
        if (!(instance instanceof Model)) {
          throw new HarnessError(
            `Contribution class "${className}" is not a decaf model instance.`,
            'Settings2RenderError',
            500,
          );
        }
        return { panel, status: 'ready', model: instance };
      }
      const component = constructor as Type<unknown>;
      if (!reflectComponentType(component)) {
        return {
          panel,
          status: 'failed',
          error: `Contribution class "${className}" is not an Angular component or decaf model.`,
        };
      }
      return { panel, status: 'ready', component, props: { ...(panel.props ?? {}) } };
    } catch (err) {
      return { panel, status: 'failed', error: asError(err).message };
    }
  }

  /**
   * @description Builds the initial model values for a panel.
   * @summary The files plugin exposes its singleton settings through `GET /files/settings`; the
   * values are merged over the panel props so the rendered model starts with the persisted data.
   */
  private async initialValues(
    pluginId: string,
    panel: PanelContribution,
  ): Promise<Record<string, unknown>> {
    const raw = panel.props ?? {};
    if (pluginId !== 'files') return { ...raw };
    const rawId = raw['modelId'];
    const id = typeof rawId === 'string' && rawId.length > 0 ? rawId : pluginId;
    const base: Record<string, unknown> = { ...raw, id };
    delete base['modelId'];
    try {
      const files: HarnessFilesSettings = await this.api.filesSettings();
      return {
        ...base,
        enabled: files.enabled,
        ignoreFiles: Array.isArray(files.ignoreFiles) ? [...files.ignoreFiles] : [],
        ignoreFilesConfigured: files.ignoreFilesConfigured === true,
        workspaceIgnoreFiles: Array.isArray(files.workspaceIgnoreFiles)
          ? [...files.workspaceIgnoreFiles]
          : [],
        ignorePastedMentions: files.ignorePastedMentions !== false,
      };
    } catch {
      return base;
    }
  }

  /** Retry handler for the catalog error and panel failure states. */
  handleRetry(): void {
    if (this.catalogLoading()) return;
    const catalog = this.catalog();
    if (!catalog) {
      void this.loadCatalog();
      return;
    }
    const id = this.selectedId();
    if (!id) return;
    this.loader.unload(id);
    const panels = settingsPanelsForPlugin(catalog, id);
    if (panels.length === 0) return;
    void this.loadPanels(id, panels, catalog.catalogRevision);
  }

  /** Localized/fallback title shown in a panel card. */
  panelTitle(panel: PanelContribution): string {
    return panel.title || panel.label || panel.id;
  }

  /** Route key of a plugin: its manifest id, falling back to the package name. */
  pluginKey(plugin: HarnessPluginStatus): string {
    return plugin.id ? plugin.id : plugin.name;
  }
}

/** Whether a resolved class is a decaf model constructor. */
function isModelConstructor(constructor: PluginClass): boolean {
  return (
    typeof constructor === 'function' &&
    (constructor as { prototype?: object }).prototype instanceof Model
  );
}
