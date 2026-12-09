import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessPluginContributionView,
  type HarnessPluginDetail,
} from "../../services/harness-api.client";
import { asError } from "../../utils/errors";
import { SafeMarkdownComponent } from "./safe-markdown.component";

type DetailTab = "readme" | "contributions" | "info";

interface ContributionGroup {
  readonly kind: string;
  readonly items: readonly HarnessPluginContributionView[];
}

/**
 * @description Per-plugin README, contribution map, and metadata panel
 * @summary Loads `GET /plugins/:id/detail` for the selected installed plugin
 * and renders its README through {@link SafeMarkdownComponent} (safe markdown
 * subset, no raw HTML), a contribution map grouped by kind, and an info tab
 * with capabilities, bundles, versions, trust model, and any load error. The
 * panel owns its own loading/error/empty states and reloads when the input
 * plugin name changes.
 * @class PluginDetailPanelComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-plugin-detail",
  standalone: true,
  imports: [DecafTranslatePipe, SafeMarkdownComponent],
  template: `
    <aside class="plugin-detail" aria-live="polite">
      <header class="plugin-detail__header">
        <div class="plugin-detail__identity">
          <h2 class="plugin-detail__title">{{ pluginName }}</h2>
          @if (detail(); as value) {
            <p class="plugin-detail__meta">
              <span>{{ value.version }}</span>
              <span class="plugin-detail__dot" aria-hidden="true">·</span>
              <span>{{ value.enabled ? ("harness.plugins.state.enabled" | translate) : ("harness.plugins.state.disabled" | translate) }}</span>
              <span class="plugin-detail__dot" aria-hidden="true">·</span>
              <span>{{ value.trustModel }}</span>
            </p>
          }
        </div>
        <button
          type="button"
          class="plugin-detail__close"
          (click)="close()"
          [attr.aria-label]="('harness.plugins.detail.close' | translate)"
        >
          ✕
        </button>
      </header>

      @if (status() === "loading") {
        <p class="plugin-detail__state" role="status">
          {{ "harness.plugins.detail.loading" | translate }}
        </p>
      } @else if (status() === "error") {
        <div class="plugin-detail__state plugin-detail__state--error" role="alert">
          <span>{{ "harness.plugins.detail.error" | translate }}</span>
          <button type="button" class="plugin-detail__retry" (click)="reload()">
            {{ "harness.plugins.retry" | translate }}
          </button>
        </div>
      } @else if (detail(); as value) {
        <div class="plugin-detail__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'readme'"
            [attr.aria-selected]="tab() === 'readme'"
            (click)="tab.set('readme')"
          >
            {{ "harness.plugins.detail.tabs.readme" | translate }}
          </button>
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'contributions'"
            [attr.aria-selected]="tab() === 'contributions'"
            (click)="tab.set('contributions')"
          >
            {{ "harness.plugins.detail.tabs.contributions" | translate }}
            <span class="plugin-detail__badge">{{ value.contributions.length }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'info'"
            [attr.aria-selected]="tab() === 'info'"
            (click)="tab.set('info')"
          >
            {{ "harness.plugins.detail.tabs.info" | translate }}
          </button>
        </div>

        <div class="plugin-detail__body">
          @switch (tab()) {
            @case ("readme") {
              @if (value.description) {
                <p class="plugin-detail__description">{{ value.description }}</p>
              }
              @if (value.readme) {
                <ngx-safe-markdown [source]="value.readme" />
                @if (value.readmeTruncated) {
                  <p class="plugin-detail__note">{{ "harness.plugins.detail.truncated" | translate }}</p>
                }
              } @else {
                <p class="plugin-detail__state">{{ "harness.plugins.detail.noReadme" | translate }}</p>
              }
            }
            @case ("contributions") {
              @if (groups().length > 0) {
                <ul class="plugin-detail__tree">
                  @for (group of groups(); track group.kind) {
                    <li class="plugin-detail__group">
                      <span class="plugin-detail__group-kind">{{ group.kind }}</span>
                      <ul class="plugin-detail__group-items">
                        @for (item of group.items; track item.kind + ':' + item.id) {
                          <li class="plugin-detail__contribution">
                            <span class="plugin-detail__contribution-id">{{ item.label ?? item.id }}</span>
                            @if (item.path) {
                              <span class="plugin-detail__contribution-meta">{{ item.path }}</span>
                            }
                            @if (item.slot) {
                              <span class="plugin-detail__contribution-meta">{{ item.slot }}</span>
                            }
                          </li>
                        }
                      </ul>
                    </li>
                  }
                </ul>
              } @else {
                <p class="plugin-detail__state">{{ "harness.plugins.detail.noContributions" | translate }}</p>
              }
            }
            @default {
              <dl class="plugin-detail__info">
                @if (value.capabilities.length > 0) {
                  <dt>{{ "harness.plugins.detail.capabilities" | translate }}</dt>
                  <dd>
                    <ul class="plugin-detail__chips">
                      @for (capability of value.capabilities; track capability) {
                        <li class="plugin-detail__chip">{{ capability }}</li>
                      }
                    </ul>
                  </dd>
                }
                <dt>{{ "harness.plugins.detail.bundles" | translate }}</dt>
                <dd>
                  @if (value.bundles.length > 0) {
                    <ul class="plugin-detail__chips">
                      @for (bundle of value.bundles; track bundle) {
                        <li class="plugin-detail__chip">{{ bundle }}</li>
                      }
                    </ul>
                  } @else {
                    <span class="plugin-detail__muted">—</span>
                  }
                </dd>
                <dt>{{ "harness.plugins.detail.versions" | translate }}</dt>
                <dd>
                  @for (entry of value.versions; track entry.version) {
                    <span class="plugin-detail__version">
                      {{ entry.version }}
                      @if (entry.current) {
                        <em>{{ "harness.plugins.detail.current" | translate }}</em>
                      }
                    </span>
                  }
                </dd>
                @if (value.changelog) {
                  <dt>{{ "harness.plugins.detail.changelog" | translate }}</dt>
                  <dd><ngx-safe-markdown [source]="value.changelog" /></dd>
                  @if (value.changelogTruncated) {
                    <dd class="plugin-detail__note">{{ "harness.plugins.detail.truncated" | translate }}</dd>
                  }
                }
                @if (value.error) {
                  <dt>{{ "harness.plugins.detail.errorLabel" | translate }}</dt>
                  <dd class="plugin-detail__state--error">{{ value.error }}</dd>
                }
              </dl>
            }
          }
        </div>
      }
    </aside>
  `,
  styles: [
    `
      .plugin-detail {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        height: 100%;
        min-width: 0;
        padding: 1rem;
        background: var(--dsw-alias-bg-primary, #ffffff);
        border-inline-start: 1px solid var(--dsw-alias-border-secondary, #e2e8f0);
      }
      .plugin-detail__header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.5rem;
      }
      .plugin-detail__title {
        margin: 0;
        font-size: 1rem;
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .plugin-detail__meta {
        margin: 0.25rem 0 0;
        font-size: 0.75rem;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
      .plugin-detail__dot { margin: 0 0.35rem; }
      .plugin-detail__close,
      .plugin-detail__retry {
        border: 1px solid var(--dsw-alias-border-secondary, #cbd5e1);
        background: transparent;
        border-radius: 6px;
        min-width: 32px;
        min-height: 32px;
        cursor: pointer;
        color: inherit;
      }
      .plugin-detail__tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 0.25rem;
        border-bottom: 1px solid var(--dsw-alias-border-secondary, #e2e8f0);
      }
      .plugin-detail__tab {
        border: 0;
        background: transparent;
        padding: 0.5rem 0.6rem;
        font-size: 0.8125rem;
        cursor: pointer;
        color: var(--dsw-alias-label-secondary, #6b7280);
        border-bottom: 2px solid transparent;
      }
      .plugin-detail__tab.is-active {
        color: var(--dsw-alias-label-primary, #1f2937);
        border-bottom-color: var(--dsw-alias-brand-primary, #2563eb);
      }
      .plugin-detail__badge {
        margin-inline-start: 0.35rem;
        padding: 0 0.35rem;
        border-radius: 999px;
        background: var(--dsw-alias-bg-secondary, #f1f5f9);
        font-size: 0.6875rem;
      }
      .plugin-detail__body {
        overflow-y: auto;
        flex: 1 1 auto;
        min-height: 0;
      }
      .plugin-detail__description { margin-top: 0; font-size: 0.875rem; }
      .plugin-detail__state,
      .plugin-detail__note { font-size: 0.8125rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__state--error { color: var(--dsw-alias-label-danger, #b91c1c); }
      .plugin-detail__tree,
      .plugin-detail__group-items { list-style: none; margin: 0; padding: 0; }
      .plugin-detail__group { margin: 0 0 0.75rem; }
      .plugin-detail__group-kind {
        display: inline-block;
        font-size: 0.6875rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--dsw-alias-label-secondary, #6b7280);
        margin-bottom: 0.25rem;
      }
      .plugin-detail__contribution {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        align-items: baseline;
        padding: 0.3rem 0.5rem;
        border-radius: 6px;
        background: var(--dsw-alias-bg-secondary, #f8fafc);
        margin-bottom: 0.25rem;
      }
      .plugin-detail__contribution-id { font-size: 0.8125rem; font-weight: 500; }
      .plugin-detail__contribution-meta { font-size: 0.75rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__info { display: grid; grid-template-columns: max-content 1fr; gap: 0.5rem 0.75rem; margin: 0; font-size: 0.8125rem; }
      .plugin-detail__info dt { color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__info dd { margin: 0; }
      .plugin-detail__chips { display: flex; flex-wrap: wrap; gap: 0.25rem; list-style: none; margin: 0; padding: 0; }
      .plugin-detail__chip { padding: 0.1rem 0.4rem; border-radius: 999px; background: var(--dsw-alias-bg-secondary, #f1f5f9); font-size: 0.75rem; }
      .plugin-detail__version { margin-inline-end: 0.5rem; }
      .plugin-detail__version em { font-style: normal; font-size: 0.6875rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__muted { color: var(--dsw-alias-label-secondary, #6b7280); }
      @media (max-width: 768px) {
        .plugin-detail { border-inline-start: 0; border-top: 1px solid var(--dsw-alias-border-secondary, #e2e8f0); }
      }
    `,
  ],
})
export class PluginDetailPanelComponent implements OnChanges {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessPluginDetailPanel");

  @Input({ required: true }) pluginName = "";
  @Output() readonly closed = new EventEmitter<void>();

  readonly tab = signal<DetailTab>("readme");
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly detail = signal<HarnessPluginDetail | null>(null);

  readonly groups = computed<ContributionGroup[]>(() => {
    const value = this.detail();
    if (!value) return [];
    const map = new Map<string, HarnessPluginContributionView[]>();
    for (const item of value.contributions) {
      const bucket = map.get(item.kind) ?? [];
      bucket.push(item);
      map.set(item.kind, bucket);
    }
    return [...map.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([kind, items]) => ({
        kind,
        items: [...items].sort((left, right) => left.id.localeCompare(right.id)),
      }));
  });

  /**
   * @description Reload the detail whenever the selected plugin name changes
   * @param {SimpleChanges} changes - the Angular input changes.
   * @return {void}
   * @method
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes["pluginName"] && this.pluginName) {
      this.reload();
    }
  }

  /**
   * @description Load `GET /plugins/:id/detail` for the current plugin
   * @summary Resets to the README tab and ignores a response that arrives after
   * the selection changed, so a fast plugin switch cannot overwrite the newer
   * detail.
   * @return {void}
   * @method
   */
  reload(): void {
    if (!this.pluginName) return;
    const target = this.pluginName;
    this.tab.set("readme");
    this.status.set("loading");
    this.detail.set(null);
    this.api
      .pluginDetail(target)
      .then((detail) => {
        if (this.pluginName !== target) return;
        this.detail.set(detail);
        this.status.set("ready");
      })
      .catch((error: unknown) => {
        if (this.pluginName !== target) return;
        this.log.error(
          `Failed to load detail for plugin "${target}"`,
          asError(error),
        );
        this.status.set("error");
      });
  }

  /**
   * @description Emit `closed` so the parent can hide the detail panel
   * @return {void}
   * @method
   */
  close(): void {
    this.closed.emit();
  }
}
