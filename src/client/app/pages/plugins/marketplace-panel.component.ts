import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessMarketplaceEntry,
  type HarnessPluginStatus,
} from "../../services/harness-api.client";
import { asError, isNotFound } from "../../utils/errors";

type SurfaceState = "loading" | "ready" | "disabled" | "error";

/**
 * @description Extensions marketplace panel
 * @summary Loads the curated marketplace catalog from `GET /marketplace/catalog`
 * and renders searchable, category-filtered install cards. When the
 * `extensions.marketplace` plugin is disabled the route is unmounted server-side
 * (404), so the panel falls back to the core installed-plugin list rather than
 * failing. Install is approval-gated: the entry's `install` descriptor routes
 * through the creator console, never a raw REST install.
 * @class MarketplacePanelComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-marketplace-panel",
  standalone: true,
  imports: [DecafTranslatePipe, RouterLink],
  styleUrls: ["./plugin-surfaces.scss"],
  template: `
    <section class="plugin-surface" aria-labelledby="marketplace-title">
      <header class="plugin-surface__header">
        <h2 id="marketplace-title" class="plugin-surface__title">
          {{ "harness.marketplace.title" | translate }}
        </h2>
        <p class="plugin-surface__subtitle">
          {{ "harness.marketplace.subtitle" | translate }}
        </p>
      </header>

      @if (state() === "loading") {
        <p class="plugin-surface__state" role="status">
          {{ "harness.marketplace.loading" | translate }}
        </p>
      } @else if (state() === "error") {
        <div class="plugin-surface__state plugin-surface__state--error" role="alert">
          <span>{{ "harness.marketplace.error" | translate }}</span>
          <button type="button" class="plugin-button plugin-button--small" (click)="load()">
            {{ "harness.plugins.retry" | translate }}
          </button>
        </div>
      } @else if (state() === "disabled") {
        <div class="plugin-surface__banner" role="status">
          {{ "harness.marketplace.disabled" | translate }}
        </div>
        <div class="plugin-surface__toolbar">
          <span class="plugin-surface__spacer"></span>
          <a class="plugin-button plugin-button--small" routerLink="/plugins">
            {{ "harness.marketplace.manageInstalled" | translate }}
          </a>
        </div>
        <div class="plugin-surface__grid">
          @for (plugin of installed(); track plugin.name) {
            <article class="plugin-card plugin-card--muted">
              <div class="plugin-card__head">
                <div>
                  <h3 class="plugin-card__name">{{ plugin.name }}</h3>
                  <p class="plugin-card__pkg">{{ plugin.version }}</p>
                </div>
                <span
                  class="plugin-surface__badge"
                  [class.plugin-surface__badge--active]="plugin.enabled && !plugin.error"
                  [class.plugin-surface__badge--error]="!!plugin.error"
                >
                  {{
                    (plugin.error
                      ? "harness.plugins.state.error"
                      : plugin.enabled
                        ? "harness.plugins.state.active"
                        : "harness.plugins.state.inactive") | translate
                  }}
                </span>
              </div>
            </article>
          } @empty {
            <p class="plugin-empty">{{ "harness.plugins.empty" | translate }}</p>
          }
        </div>
      } @else {
        <div class="plugin-surface__toolbar" role="search">
          <input
            type="search"
            class="plugin-surface__search"
            [attr.aria-label]="'harness.marketplace.searchLabel' | translate"
            [attr.placeholder]="'harness.marketplace.searchPlaceholder' | translate"
            [value]="query()"
            (input)="onQuery($event)"
          />
          <select
            class="plugin-surface__select"
            [attr.aria-label]="'harness.marketplace.categoryLabel' | translate"
            [value]="category()"
            (change)="onCategory($event)"
          >
            <option value="">{{ "harness.marketplace.allCategories" | translate }}</option>
            @for (option of categories(); track option) {
              <option [value]="option">{{ option }}</option>
            }
          </select>
          <span class="plugin-surface__spacer"></span>
          <span class="plugin-surface__count" aria-live="polite">
            {{ visible().length }} {{ "harness.marketplace.results" | translate }}
          </span>
          <a class="plugin-button plugin-button--small" routerLink="/plugins">
            {{ "harness.marketplace.manageInstalled" | translate }}
          </a>
        </div>

        @if (notice()) {
          <p class="plugin-surface__banner" role="status" aria-live="polite">
            {{ notice() }}
          </p>
        }

        <div class="plugin-surface__grid">
          @for (entry of visible(); track entry.id) {
            <article class="plugin-card" [class.plugin-card--muted]="!entry.installed">
              <div class="plugin-card__head">
                <div>
                  <h3 class="plugin-card__name">{{ entry.name }}</h3>
                  <p class="plugin-card__pkg">{{ entry.packageName }}</p>
                </div>
                @if (!entry.installed) {
                  <span class="plugin-surface__badge">
                    {{ "harness.marketplace.available" | translate }}
                  </span>
                } @else if (entry.enabled) {
                  <span class="plugin-surface__badge plugin-surface__badge--active">
                    {{ "harness.plugins.state.active" | translate }}
                  </span>
                } @else {
                  <span class="plugin-surface__badge">
                    {{ "harness.plugins.state.inactive" | translate }}
                  </span>
                }
              </div>
              <p class="plugin-card__desc">{{ entry.description }}</p>
              @if (entry.tags?.length) {
                <div class="plugin-card__tags">
                  @for (tag of entry.tags; track tag) {
                    <span class="plugin-card__tag">{{ tag }}</span>
                  }
                </div>
              }
              <div class="plugin-card__actions">
                @if (entry.installed) {
                  <a
                    class="plugin-button plugin-button--small"
                    routerLink="/plugins"
                  >
                    {{ "harness.marketplace.manage" | translate }}
                  </a>
                } @else {
                  <button
                    type="button"
                    class="plugin-button plugin-button--small plugin-button--primary"
                    [disabled]="busy() === entry.id"
                    [attr.aria-busy]="busy() === entry.id"
                    (click)="install(entry)"
                  >
                    {{ "harness.marketplace.install" | translate }}
                  </button>
                }
                @if (entry.homepage) {
                  <a
                    class="plugin-button plugin-button--small plugin-button--ghost"
                    [href]="entry.homepage"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {{ "harness.marketplace.homepage" | translate }}
                  </a>
                }
              </div>
            </article>
          } @empty {
            <p class="plugin-empty">{{ "harness.marketplace.empty" | translate }}</p>
          }
        </div>
      }
    </section>
  `,
})
export class MarketplacePanelComponent implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly log = Logging.for("HarnessMarketplacePanel");

  readonly state = signal<SurfaceState>("loading");
  readonly entries = signal<HarnessMarketplaceEntry[]>([]);
  readonly installed = signal<HarnessPluginStatus[]>([]);
  readonly query = signal("");
  readonly category = signal("");
  readonly busy = signal<string | null>(null);
  readonly notice = signal("");

  readonly categories = computed(() => {
    const values = new Set<string>();
    for (const entry of this.entries()) values.add(entry.category);
    return [...values].sort();
  });

  readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    const category = this.category();
    return this.entries().filter((entry) => {
      if (category && entry.category !== category) return false;
      if (!query) return true;
      return (
        entry.name.toLowerCase().includes(query) ||
        entry.packageName.toLowerCase().includes(query) ||
        entry.description.toLowerCase().includes(query) ||
        (entry.tags ?? []).some((tag) => tag.toLowerCase().includes(query))
      );
    });
  });

  /**
   * @description Load the curated marketplace catalog on mount
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
  }

  /**
   * @description Fetch the curated marketplace catalog
   * @summary A `404` (marketplace plugin unmounted) falls back to the core
   * installed-plugin list in a `disabled` state; any other failure logs and
   * shows `error`.
   * @return {Promise<void>} Resolves once the panel state is settled.
   * @method
   */
  async load(): Promise<void> {
    this.state.set("loading");
    this.notice.set("");
    try {
      const catalog = await this.api.marketplaceCatalog();
      this.entries.set(catalog.entries);
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        await this.loadInstalledFallback();
        return;
      }
      this.log.error("Failed to load the extensions marketplace catalog", asError(error));
      this.state.set("error");
    }
  }

  /**
   * @description Apply the free-text search query to the visible catalog
   * @param {Event} event - the search `<input>` input event.
   * @return {void}
   * @method
   */
  onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  /**
   * @description Apply the selected category filter to the visible catalog
   * @param {Event} event - the category `<select>` change event.
   * @return {void}
   * @method
   */
  onCategory(event: Event): void {
    this.category.set((event.target as HTMLSelectElement).value);
  }

  /**
   * @description Route an install request through the approval-gated creator console
   * @summary Marketplace installs never call a raw REST endpoint; the entry's
   * `packageName` is handed to `/creator` as an `install` request so the
   * plan/approve/apply pipeline governs it.
   * @param {HarnessMarketplaceEntry} entry - the marketplace entry to install.
   * @return {void}
   * @method
   */
  install(entry: HarnessMarketplaceEntry): void {
    this.busy.set(entry.id);
    this.notice.set(
      `Opening the creator console to install ${entry.packageName}…`,
    );
    void this.router
      .navigate(["/creator"], {
        queryParams: {
          prompt: `Install the plugin ${entry.packageName}`,
          target: entry.packageName,
          action: "install",
        },
      })
      .finally(() => this.busy.set(null));
  }

  private async loadInstalledFallback(): Promise<void> {
    try {
      this.installed.set(await this.api.plugins());
      this.state.set("disabled");
    } catch (error) {
      this.log.error("Failed to load the fallback installed plugin list", asError(error));
      this.state.set("error");
    }
  }
}
