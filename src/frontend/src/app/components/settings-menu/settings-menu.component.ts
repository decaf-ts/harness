/**
 * @module app/components/settings-menu
 * @description Settings menu of the harness client.
 * @summary Owns the logic of the settings menu shown on the settings page: maps the settings
 * sections, static ones and those of the server catalogue, to the library menu item shape
 * (`IDcfMenuItem`) and publishes it to the sidebar through `MenuService` while the page route is
 * active. Every section is listed, its plugin enabled or not, unless the search of the menu
 * top ({@link SettingsMenuTopComponent}) leaves it out. A change of the catalogue updates the
 * menu and the switch of the open section, never its form. It is also the producer of the content rendered by `main`: on each settings navigation it
 * clears {@link PageService}, publishes the loading state, resolves the selected entry (the first
 * entry of the settings menu on the bare route) and publishes the model instance, the component-backed section, or the not-found or
 * error state with its retry closure. A section whose plugin is off reads nothing: it is published
 * with the `off` state, and it is loaded again when the plugin is switched on. The published `reload` refreshes the values of the model in
 * place after a save, so the form stays mounted.
 * {@link SettingsMenuService} does the work, once for the application; {@link SettingsMenuComponent}
 * is mounted by each settings page and only starts it.
 * @memberOf module:app/components/settings-menu
 */
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injectable, computed, effect, inject, signal, type Type, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { filter } from 'rxjs';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import { Dynamic } from '@decaf-ts/for-angular';
import type { Model } from '@decaf-ts/decorator-validation';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import { isPluginActive } from '@decaf-ts/harness-core/ui/common';
import { pluginIcon } from '@decaf-ts/harness/shared';
import { SETTINGS_REQUEST_LIMIT_MS, settingsFailureReason, withinLimit } from '@decaf-ts/harness-core/ui';
import type { PluginSettingsEntry } from '../../pages/settings/plugin-settings.registry';
import {
  PLUGIN_SETTINGS,
  SETTINGS_ALIASES,
  findPluginSettings,
  settingsEntries,
} from '../../pages/settings/plugin-settings.registry';
import { DcfHarnessNoticesService } from '@decaf-ts/harness-core/ui/shell';
import { HarnessApiClient } from '../../services/harness-api.client';
import type { HarnessPluginStatus } from '../../services/harness-api.client';
import { MenuService } from '../../services/menu.service';
import { PageService } from '../../services/page.service';
import { leavesOf } from '../../utils/settings-values';
import { SettingsMenuTopComponent } from '../settings-menu-top/settings-menu-top.component';

/** Text as the search compares it: without case nor accents. */
const plain = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Whether a layout says it can be drawn while its plugin is off (`static drawnWhileOff`): nothing in it then calls the plugin. */
const drawnWhileOff = (inputs?: Record<string, unknown>): boolean =>
  (inputs?.['model']?.constructor as { drawnWhileOff?: boolean } | undefined)?.drawnWhileOff === true;

/** Page-store properties owned by the settings main slot. */
const MAIN_PROPS = [
  'model',
  'switchable',
  'unread',
  'title',
  'section',
  'plugin',
  'save',
  'reload',
  'state',
  'error',
  'retry',
  'component',
  'componentInputs',
  'above',
  'fields',
  'heading',
  'gate',
  'switches',
  'autosave',
  'below',
  'belowHeading',
  'tabs',
  'activeTab',
  'refreshed',
  'toggled',
  'about',
] as const;

/** Values written into a mounted settings form after a save. */
export interface SettingsRefresh {
  /** Model of the refreshed form. */
  readonly model: Model;
  /** Values of the model before the refresh, by control path: a control that differs was edited by the user. */
  readonly previous: Readonly<Record<string, unknown>>;
  /** Values read after the save. */
  readonly values: Readonly<Record<string, unknown>>;
}

export { SETTINGS_REQUEST_LIMIT_MS, withinLimit };

/** Result of a plugin toggle, shown by the switch of a mounted settings form. */
export interface SettingsToggle {
  /** Model of the form on screen when the toggle ended. */
  readonly model: Model;
  /** Resulting plugin status. */
  readonly enabled: boolean;
}

/** Page name used to publish the settings model. */
const PAGE = 'settings';

/** Page-store key of one tab of a section. */
const tabPage = (key: string): string => `${PAGE}/${key}`;

/** A tab and the sections drawn under it. */
const sectionsOf = (tab: PluginSettingsEntry): PluginSettingsEntry[] => [tab, ...(tab.blocks ?? [])];

/** Plugin key of `/settings/<plugin>`, or `null` on the bare route or outside settings. */
function pluginFromUrl(url: string): string | null | undefined {
  const path = url.split(/[?#]/)[0];
  const match = /^\/settings(?:\/([^/]+))?\/?$/.exec(path);
  if (!match) return undefined;
  if (!match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Title from the catalogue, or from the `@panel` of the model, falling back to the registry label. */
function pluginTitle(entry: PluginSettingsEntry): string {
  if (entry.title) return entry.title;
  const panel = entry.model
    ? getPluginContributions(entry.model, 'panel')[0]
    : undefined;
  const title = panel?.title?.trim();
  return title ? title : entry.label;
}

/** Whether a plugin status is the one of the plugin that serves a section. */
function statusOfPlugin(status: HarnessPluginStatus, plugin: string): boolean {
  return status.id === plugin || status.name === `@decaf-ts/harness-${plugin}`;
}

/**
 * Producer of the settings menu and of the section shown by `main`. There is one for the application
 * because what it writes, the sidebar items and the page store, is shared: the router outlet keeps the
 * page left behind mounted, so with one producer per page every navigation loaded the section twice,
 * in no order, and a destroyed page removed the menu of the page on screen.
 */
@Injectable({ providedIn: 'root' })
export class SettingsMenuService {
  private readonly menuService = inject(MenuService);
  private readonly pageService = inject(PageService);
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly notices = inject(DcfHarnessNoticesService);
  /** Route base of the settings page. */
  private readonly base = '/settings';
  /** Every section: the static ones and those the server catalogue lists. */
  private readonly entries = computed(() => settingsEntries(this.notices.settingsSections()));
  private readonly translate = inject(TranslateService);
  /** Language changes: the labels searched are the translated ones. */
  private readonly language = toSignal(this.translate.onLangChange);
  /** Text of the search box of the menu; empty outside the settings page. */
  readonly query = signal('');
  /** Sections whose label has the searched text. */
  private readonly found = computed(() => {
    const wanted = plain(this.query().trim());
    if (!wanted) return this.entries();
    this.language();
    return this.entries().filter((entry) => plain(String(this.translate.instant(entry.label))).includes(wanted));
  });
  /** Whether the search left no section. */
  readonly nothingFound = computed(() => !!this.query().trim() && this.found().length === 0);
  /** Menu items of the sections, with a heading item before the sections of each group. */
  private readonly items = computed<IDcfMenuItem[]>(() => {
    const items: IDcfMenuItem[] = [];
    let group: string | undefined;
    for (const entry of this.found()) {
      const next = entry.group ?? "tools";
      if (next !== group) {
        // A heading: the library menu draws a separator with no children as a section subheading.
        items.push({ label: `settings.groups.${next}`, separator: true });
        group = next;
      }
      items.push({
        label: entry.label,
        title: entry.description ?? entry.label,
        url: `${this.base}/${encodeURIComponent(entry.key)}`,
        icon: entry.icon ?? pluginIcon(entry.plugin ?? entry.key),
      });
    }
    return items;
  });
  /** Whether the sidebar currently shows the settings items. */
  private owns = false;
  /** Sequence guard for asynchronous plugin settings loads. */
  private mainSeq = 0;
  /** Section shown last: a move to another one starts its content at the top. */
  private lastSection: string | null = null;
  /** Last load of each page-store key: a newer load of the same key replaces the one in flight. */
  private readonly loads = new Map<string, number>();
  /** Read under way of a form drawn while its plugin was off, by page-store key. */
  private readonly unreadLoads = new Map<string, { load: number; seq: number; done: Promise<void> }>();

  constructor() {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        this.syncMenu();
        this.syncMain();
      });
    this.syncMenu();
    this.syncMain();
    // The catalogue may arrive, or change the sections, while the page is open.
    effect(() => {
      this.items();
      untracked(() => this.syncMenu());
    });
    effect(() => {
      for (const { plugin } of this.entries()) isPluginActive(plugin);
      untracked(() => this.followPlugin());
    });
  }

  /**
   * Shows in the open section of the catalogue that its plugin was turned on or off elsewhere. A form
   * on screen only moves its switch, so what was typed stays.
   */
  private followPlugin(): void {
    const key = pluginFromUrl(this.router.url);
    const entry = findPluginSettings(key ?? null, this.entries());
    if (!entry?.plugin) return;
    const layout = !!this.pageService.select<Type<unknown>>(PAGE, 'component')();
    if (!layout && !this.notices.settingsSections().some(({ pluginId }) => pluginId === key)) return;
    const enabled = isPluginActive(entry.plugin);
    // With tabs, the form of the section is the one of its own tab.
    const page = entry.tabs ? tabPage(entry.key) : PAGE;
    if (this.pageService.select<string>(page, 'state')() === 'off') {
      if (enabled) void this.loadSection(entry, page, this.mainSeq);
      return;
    }
    if (enabled && this.pageService.select<boolean>(page, 'unread')()) {
      void this.loadUnread(entry, page);
      return;
    }
    const model = this.pageService.select<Model>(page, 'model')();
    const plugin = this.pageService.select<HarnessPluginStatus>(page, 'plugin')();
    if (!plugin || plugin.enabled === enabled) return;
    // A layout drawn while off too follows in place; another one stays as it is.
    if (layout && this.pageService.select<boolean>(page, 'switchable')())
      this.pageService.set(page, { plugin: { ...plugin, enabled } });
    if (!model) return;
    this.pageService.set(page, {
      plugin: { ...plugin, enabled },
      toggled: { model, enabled } satisfies SettingsToggle,
    });
  }

  /** Pushes the plugin menu while on this page's route; releases it elsewhere. */
  private syncMenu(): void {
    const path = this.router.url.split(/[?#]/)[0];
    const mine = path === this.base || path.startsWith(`${this.base}/`);
    if (mine) {
      this.menuService.set(this.items());
      this.menuService.setTop(SettingsMenuTopComponent);
      this.owns = true;
      return;
    }
    if (this.owns) {
      this.menuService.clear();
      this.menuService.setTop(null);
      this.query.set('');
      this.owns = false;
    }
  }

  /** Resolves the plugin selected by the route and publishes a new model to `main`. */
  private syncMain(): void {
    const plugin = pluginFromUrl(this.router.url);
    if (plugin === undefined) {
      this.mainSeq++;
      this.lastSection = null;
      this.clearPages();
      return;
    }
    // The usage tab of the providers settings is a section of its own: an old address with that tab goes there.
    const hash = this.router.url.split("#")[1];
    if (plugin === "providers" && (hash === "usage" || hash === "usage.providers")) {
      void this.router.navigateByUrl(`${this.base}/usage`, { replaceUrl: true });
      return;
    }
    const tab = plugin ? SETTINGS_ALIASES[plugin] : undefined;
    if (tab) {
      void this.router.navigateByUrl(`${this.base}/${tab}`, { replaceUrl: true });
      return;
    }
    void this.loadMain(plugin);
  }

  /** Puts the settings content at its top when the section changes; a `#tab` change keeps the position. */
  private scrollTop(): void {
    // The settings page scrolls inside the `ion-content` of `DcfPageComponent`, which Ionic keeps
    // mounted across sections; the shell `<main>` never overflows. The settings page is the one
    // that hosts `app-main`; Ionic keeps a cached page `.ion-page-hidden` until its transition
    // reveals it, after `NavigationEnd`, so the hidden class is not a filter. Without that marker
    // (a bare chain in tests), every page scroller found is reset.
    const contents = Array.from(
      this.document.querySelectorAll?.<HTMLElement>('[data-testid="root-shell-main"] .ion-page ion-content') ?? []
    );
    const owned = contents.filter((content) => !!content.querySelector('app-main'));
    for (const content of owned.length ? owned : contents) this.resetContentScroll(content);
  }

  /** Sets the scroll element of one `ion-content` to its top, as `DcfHarnessSettingsRowsComponent` resolves it. */
  private resetContentScroll(content: HTMLElement): void {
    const get = (content as unknown as { getScrollElement?: () => Promise<HTMLElement> }).getScrollElement;
    if (typeof get === 'function') {
      void Promise.resolve(get.call(content))
        .then((element) => {
          if (element) element.scrollTop = 0;
        })
        .catch(() => {
          content.scrollTop = 0;
        });
      return;
    }
    const scroller = content.shadowRoot?.querySelector<HTMLElement>('.inner-scroll') ?? content;
    scroller.scrollTop = 0;
  }

  /** Drops what the section on screen published. */
  private clearPages(): void {
    // `untracked`: this also runs while the service is being created.
    const tabs = untracked(this.entries).flatMap((entry) => entry.tabs ?? []).flatMap(sectionsOf);
    for (const page of [PAGE, ...tabs.map(({ key }) => tabPage(key))]) this.pageService.clear(page, ...MAIN_PROPS);
  }

  /**
   * Clears `main`, publishes the loading state, loads the plugin settings and publishes the
   * model, the component-backed section, or the not-found/error state with its retry closure.
   * @param {string|null} key - Plugin settings key from the route; `null` on the bare route,
   * which opens the first entry of the settings menu.
   * @returns {Promise<void>} Resolves when the publication for this sequence finishes.
   */
  private async loadMain(key: string | null): Promise<void> {
    const seq = ++this.mainSeq;
    this.clearPages();
    if (key === null) {
      // The menu entries may come from the server catalogue and not be loaded yet: read it
      // before choosing the first entry, which is the one the menu lists first.
      if (this.entries().length === 0) {
        try {
          await this.notices.readSettingsSections();
        } catch (error) {
          if (seq === this.mainSeq)
            this.pageService.set(PAGE, { state: 'error', error: settingsFailureReason(error), retry: this.retryMain(null) });
          return;
        }
        if (seq !== this.mainSeq) return;
      }
      const first = this.entries()[0];
      if (!first) {
        this.pageService.set(PAGE, { state: 'notFound' });
        return;
      }
      key = first.key;
    }
    if (key !== this.lastSection) {
      this.lastSection = key;
      this.scrollTop();
    }
    let entry = findPluginSettings(key, this.entries());
    if (!entry) {
      // The catalogue may not have been read yet, or its last read failed.
      this.pageService.set(PAGE, { state: 'loading' });
      try {
        await this.notices.readSettingsSections();
      } catch (error) {
        if (seq === this.mainSeq)
          this.pageService.set(PAGE, { state: 'error', error: settingsFailureReason(error), retry: this.retryMain(key) });
        return;
      }
      if (seq !== this.mainSeq) return;
      entry = findPluginSettings(key, this.entries());
    }
    if (!entry?.tabs) return this.loadSection(entry, PAGE, seq);
    const wanted = this.router.url.split('#')[1];
    const activeTab = Math.max(0, entry.tabs.findIndex((tab) => tab.key === wanted));
    this.pageService.set(PAGE, {
      title: entry.label,
      tabs: entry.tabs.map((tab) => ({ title: tab.label, pages: sectionsOf(tab).map(({ key: section }) => tabPage(section)) })),
      activeTab,
    });
    await Promise.all(
      entry.tabs.flatMap(sectionsOf).map((section) => this.loadSection(section, tabPage(section.key), seq))
    );
  }

  /**
   * Reads the values of a form drawn while its plugin was off. The toggle and the new list of active plugins
   * both ask for it: they share one read, so the switch stays locked until that read ends. One that does not
   * end within {@link SETTINGS_REQUEST_LIMIT_MS} fails like any other: what it answers later is left out.
   */
  private loadUnread(entry: PluginSettingsEntry, page: string): Promise<void> {
    const running = this.unreadLoads.get(page);
    if (running && running.seq === this.mainSeq && running.load === this.loads.get(page)) return running.done;
    const seq = this.mainSeq;
    const reading = this.loadSection(entry, page, seq, true);
    const load = this.loads.get(page)!;
    const done = withinLimit(reading)
      .catch((error: unknown) => {
        if (seq !== this.mainSeq || load !== this.loads.get(page)) return;
        this.loads.set(page, load + 1);
        this.failSection(entry, page, seq, true, error);
      })
      .finally(() => {
        if (this.unreadLoads.get(page)?.done === done) this.unreadLoads.delete(page);
      });
    this.unreadLoads.set(page, { load, seq, done });
    return done;
  }

  /**
   * Loads one section, or one part of a tab, into its page-store key. A failed load is tried again only
   * there, so the others keep what was typed. A `quiet` load leaves on screen what is there until it ends; when
   * it fails, the error takes the place of the form, which says that the plugin is off.
   * A section that belongs to a plugin waits for its status before calling `load`, so a plugin that is
   * off is asked nothing; a section without a plugin starts its values without waiting for the statuses.
   */
  private async loadSection(
    entry: PluginSettingsEntry | undefined,
    page: string,
    seq: number,
    quiet = false
  ): Promise<void> {
    const load = (this.loads.get(page) ?? 0) + 1;
    this.loads.set(page, load);
    const stale = (): boolean => seq !== this.mainSeq || load !== this.loads.get(page);
    if (!quiet) this.pageService.set(page, { state: 'loading' });
    if (!entry) {
      this.pageService.set(page, { state: 'notFound' });
      return;
    }
    // Published while loading too: a save or a plugin toggle that ends now must restart this load,
    // which may have read the settings or the plugin status before it landed.
    this.pageService.set(page, {
      section: entry.key,
      title: pluginTitle(entry),
      heading: entry.heading,
      save: entry.save,
      reload: (saved: Record<string, unknown>) => this.refreshModel(entry, saved, page),
    });
    try {
      const id = entry.plugin ?? entry.switches;
      // The status comes first only for a section of a plugin: one that is off serves none of the
      // routes `load` reads. A section with no plugin starts its values before the statuses answer.
      const statusRead = id
        ? this.notices.pluginStatuses().catch((): HarnessPluginStatus[] => [])
        : Promise.resolve<HarnessPluginStatus[]>([]);
      let plugin: HarnessPluginStatus | undefined;
      let off = false;
      if (entry.plugin) {
        const statuses = await statusRead;
        if (stale()) return;
        plugin = statuses.find((status) => statusOfPlugin(status, id!));
        off = !!plugin && !plugin.enabled;
      }
      // A layout is code of the browser: loading it asks nothing to the server.
      const layout = off && entry.component ? await entry.load?.(this.api) : undefined;
      if (stale()) return;
      const drawn = !!entry.model || drawnWhileOff(layout);
      if (off && !drawn) {
        this.pageService.set(page, {
          state: 'off',
          about: `settings.off.about.${id}`,
          plugin,
        });
        return;
      }
      // The routes of a plugin that is off do not exist: its form shows the defaults of the model.
      const valuesRead: Promise<Record<string, unknown>> = off
        ? Promise.resolve(layout ?? {})
        : entry.load
          ? Promise.resolve().then(() => entry.load!(this.api))
          : Promise.resolve({ id: entry.key });
      // A read that fails while the statuses are still pending is reported when awaited below.
      valuesRead.catch(() => undefined);
      if (!plugin && id) {
        const statuses = await statusRead;
        if (stale()) return;
        plugin = statuses.find((status) => statusOfPlugin(status, id));
      }
      const values = await valuesRead;
      if (stale()) return;
      this.pageService.clear(page, 'state', 'error', 'retry');
      if (entry.component) {
        this.pageService.set(page, {
          component: entry.component,
          componentInputs: values,
          switchable: drawnWhileOff(values),
          plugin,
        });
        return;
      }
      if (!entry.model) {
        this.pageService.set(page, { state: 'notFound' });
        return;
      }
      const model = new entry.model(values);
      Object.assign(model, values);
      this.pageService.set(page, {
        model,
        above: entry.above,
        fields: entry.fields,
        gate: entry.gate,
        switches: !!entry.switches,
        switchable: !!entry.plugin,
        unread: off,
        autosave: entry.autosave === true,
        below: entry.below,
        belowHeading: entry.belowHeading,
        plugin,
      });
    } catch (error) {
      if (stale()) return;
      this.failSection(entry, page, seq, quiet, error);
    }
  }

  /**
   * Retry closure of a page that failed to load. The read ends within
   * {@link SETTINGS_REQUEST_LIMIT_MS}; a read over the limit is left out and the failure is
   * shown again with a new Retry, so the screen never stays loading for ever.
   */
  private retryMain(key: string | null): () => Promise<void> {
    return () => {
      const seq = this.mainSeq + 1;
      return withinLimit(this.loadMain(key)).catch((error: unknown) => {
        if (this.mainSeq !== seq) return;
        this.mainSeq += 1;
        this.pageService.set(PAGE, { state: 'error', error: settingsFailureReason(error), retry: this.retryMain(key) });
      });
    };
  }

  /** Retry closure of a section that failed to load; its read also ends within {@link SETTINGS_REQUEST_LIMIT_MS}. */
  private retrySection(entry: PluginSettingsEntry, page: string, seq: number): () => Promise<void> {
    return () => {
      const load = (this.loads.get(page) ?? 0) + 1;
      return withinLimit(this.loadSection(entry, page, seq)).catch((error: unknown) => {
        if (seq !== this.mainSeq || this.loads.get(page) !== load) return;
        this.loads.set(page, load + 1);
        this.failSection(entry, page, seq, false, error);
      });
    };
  }

  /** Shows why a section could not be read, with how to read it again, in the place of the form of a `quiet` load. */
  private failSection(entry: PluginSettingsEntry, page: string, seq: number, quiet: boolean, error: unknown): void {
    if (quiet) this.pageService.clear(page, 'model', 'unread', 'switchable');
    this.pageService.set(page, {
      state: 'error',
      error: settingsFailureReason(error),
      retry: this.retrySection(entry, page, seq),
    });
  }

  /**
   * Refreshes the published section after a save. The model is updated in place, because a new
   * model or plugin reference makes the renderer destroy and rebuild the form, and `refreshed` tells
   * `main` which values to write into the mounted form. A section still loading is loaded again.
   * @param {PluginSettingsEntry} entry - Section whose settings are read.
   * @param {Record<string, unknown>} saved - Values just saved, used when the read fails.
   * @returns {Promise<void>} Resolves when the refresh is published, at most
   * {@link SETTINGS_REQUEST_LIMIT_MS} later; a read that takes longer counts as failed.
   */
  private async refreshModel(
    entry: PluginSettingsEntry,
    saved: Record<string, unknown>,
    page: string
  ): Promise<void> {
    const model = this.pageService.select<Model>(page, 'model')();
    if (this.pageService.select<boolean>(page, 'unread')()) return this.loadUnread(entry, page);
    if (!model) {
      void this.loadSection(entry, page, this.mainSeq);
      // The other tab of the same plugin was off too.
      for (const tab of PLUGIN_SETTINGS.flatMap(({ tabs }) => tabs ?? []))
        if (tab !== entry && this.pageService.select<string>(tabPage(tab.key), 'state')() === 'off')
          void this.loadSection(tab, tabPage(tab.key), this.mainSeq);
      return;
    }
    const read = await (entry.load && withinLimit(entry.load(this.api)).catch(() => undefined));
    const values = { ...saved, ...read };
    // Read before the write below: the nested models are updated in place.
    const previous = leavesOf(model as unknown as Record<string, unknown>);
    Object.assign(model, values);
    // A save and a plugin toggle can both refresh before `main` reads the first one: keep them in order.
    const earlier = this.pageService.select<readonly SettingsRefresh[]>(page, 'refreshed')() ?? [];
    this.pageService.set(page, {
      refreshed: [...earlier.slice(-4), { model, previous, values }] satisfies SettingsRefresh[],
    });
  }
}

/** Starts {@link SettingsMenuService} when a settings page is first mounted; it renders nothing. */
@Dynamic()
@Component({
  selector: 'app-settings-menu',
  standalone: true,
  templateUrl: './settings-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsMenuComponent {
  constructor() {
    inject(SettingsMenuService);
  }
}
