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
  type HarnessPluginCatalogueEntry,
  type HarnessPluginContributionView,
  type HarnessPluginDetail,
} from "../../services/harness-api.client";
import { asError } from "../../utils/errors";
import { SafeMarkdownComponent } from "./safe-markdown.component";

type DetailTab =
  | "readme"
  | "contributions"
  | "info"
  | "permissions"
  | "changelog"
  | "versions"
  | "logs";

interface ContributionGroup {
  readonly kind: string;
  readonly items: readonly HarnessPluginContributionView[];
}

interface CatalogueGroup {
  readonly surface: string;
  readonly label: string;
  readonly items: readonly HarnessPluginCatalogueEntry[];
}

const SURFACE_LABELS: Record<string, string> = {
  panel: "Panels",
  page: "Pages",
  flow: "Lifecycle steps",
  theme: "Themes",
  locale: "Locales",
  generator: "Generators",
  command: "Commands",
  "settings-tab": "Settings tabs",
  settingsTab: "Settings tabs",
  settingsSection: "Settings sections",
  widget: "Widgets",
  tool: "Tools",
  skill: "Skills",
  "skill-provider": "Skill providers",
  prompt: "Prompts",
  agent: "Agents",
  agentRunner: "Agent runners",
  service: "Services",
  controller: "HTTP controllers",
  route: "HTTP routes",
  model: "Data models",
  "event-handler": "Events",
  "llm-provider": "LLM providers",
};

function humanizeSurface(surface: string): string {
  const spaced = surface
    .replace(/[._:/-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return surface;
  return spaced
    .split(/\s+/)
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}

function surfaceLabel(surface: string): string {
  return SURFACE_LABELS[surface] ?? humanizeSurface(surface);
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
          <button type="button" class="plugin-detail__retry" data-testid="plugin-detail-retry" (click)="reload()">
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
            data-testid="plugin-tab-readme"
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
            data-testid="plugin-tab-contributions"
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
            data-testid="plugin-tab-info"
            (click)="tab.set('info')"
          >
            {{ "harness.plugins.detail.tabs.info" | translate }}
          </button>
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'permissions'"
            [attr.aria-selected]="tab() === 'permissions'"
            data-testid="plugin-tab-permissions"
            (click)="tab.set('permissions')"
          >
            {{ "harness.plugins.detail.tabs.permissions" | translate }}
          </button>
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'changelog'"
            [attr.aria-selected]="tab() === 'changelog'"
            data-testid="plugin-tab-changelog"
            (click)="tab.set('changelog')"
          >
            {{ "harness.plugins.detail.tabs.changelog" | translate }}
          </button>
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'versions'"
            [attr.aria-selected]="tab() === 'versions'"
            data-testid="plugin-tab-versions"
            (click)="tab.set('versions')"
          >
            {{ "harness.plugins.detail.tabs.versions" | translate }}
          </button>
          <button
            type="button"
            role="tab"
            class="plugin-detail__tab"
            [class.is-active]="tab() === 'logs'"
            [attr.aria-selected]="tab() === 'logs'"
            data-testid="plugin-tab-logs"
            (click)="tab.set('logs')"
          >
            {{ "harness.plugins.detail.tabs.logs" | translate }}
          </button>
        </div>

        <div class="plugin-detail__body">
          @switch (tab()) {
            @case ("readme") {
              @if (value.description) {
                <p class="plugin-detail__description">{{ value.description }}</p>
              }
              @if (documentation()) {
                <ngx-safe-markdown [source]="documentation()" />
                @if (value.readmeTruncated) {
                  <p class="plugin-detail__note">{{ "harness.plugins.detail.truncated" | translate }}</p>
                }
              } @else if (catalogue().length === 0) {
                <p class="plugin-detail__state">{{ "harness.plugins.detail.noReadme" | translate }}</p>
              }

              <section
                class="plugin-detail__catalogue"
                data-testid="plugin-readme-catalogue"
                aria-labelledby="plugin-catalogue-title"
              >
                <header class="plugin-detail__catalogue-header">
                  <h3 id="plugin-catalogue-title" class="plugin-detail__catalogue-title">
                    {{ "harness.plugins.detail.catalogue.title" | translate }}
                  </h3>
                  @if (catalogue().length > 0) {
                    <p class="plugin-detail__catalogue-summary" data-testid="plugin-catalogue-summary" aria-live="polite">
                      {{ filteredCatalogue().length }}
                      {{ "harness.plugins.detail.catalogue.contributions" | translate }}
                      <span class="plugin-detail__dot" aria-hidden="true">·</span>
                      {{ catalogueGroups().length }}
                      {{ "harness.plugins.detail.catalogue.surfaces" | translate }}
                    </p>
                    <input
                      type="search"
                      class="plugin-detail__catalogue-search"
                      data-testid="plugin-catalogue-search"
                      [value]="catalogueQuery()"
                      [attr.placeholder]="'harness.plugins.detail.catalogue.search' | translate"
                      [attr.aria-label]="'harness.plugins.detail.catalogue.search' | translate"
                      (input)="setCatalogueQuery($any($event.target).value)"
                    />
                  }
                </header>

                @if (catalogue().length === 0) {
                  <p class="plugin-detail__state" data-testid="plugin-catalogue-empty">
                    {{ "harness.plugins.detail.catalogue.empty" | translate }}
                  </p>
                } @else if (catalogueGroups().length === 0) {
                  <p class="plugin-detail__state" data-testid="plugin-catalogue-no-matches">
                    {{ "harness.plugins.detail.catalogue.noMatches" | translate }}
                  </p>
                } @else {
                  <div
                    class="plugin-detail__catalogue-list"
                    tabindex="0"
                    role="region"
                    [attr.aria-label]="'harness.plugins.detail.catalogue.title' | translate"
                  >
                    @for (group of catalogueGroups(); track group.surface) {
                      <section
                        class="plugin-detail__catalogue-group"
                        data-testid="plugin-catalogue-group"
                        [attr.data-surface]="group.surface"
                      >
                        <h4 class="plugin-detail__catalogue-group-title">
                          {{ group.label }}
                          <span class="plugin-detail__badge">{{ group.items.length }}</span>
                        </h4>
                        <ul class="plugin-detail__catalogue-items">
                          @for (entry of group.items; track entry.surface + ':' + entry.id) {
                            <li
                              class="plugin-detail__catalogue-entry"
                              data-testid="plugin-catalogue-entry"
                              [attr.data-surface]="entry.surface"
                              [attr.data-contribution-id]="entry.id"
                            >
                              <div class="plugin-detail__catalogue-entry-head">
                                <span class="plugin-detail__catalogue-entry-label">{{ entry.label }}</span>
                                <code class="plugin-detail__catalogue-entry-id">{{ entry.id }}</code>
                              </div>
                              <p class="plugin-detail__catalogue-entry-description">{{ entry.description }}</p>
                              @if (entry.location) {
                                <p class="plugin-detail__catalogue-entry-location">
                                  <span>{{ "harness.plugins.detail.catalogue.location" | translate }}</span>
                                  <code>{{ entry.location }}</code>
                                </p>
                              }
                            </li>
                          }
                        </ul>
                      </section>
                    }
                  </div>
                  @if (value.catalogueTruncated) {
                    <p class="plugin-detail__note" data-testid="plugin-catalogue-truncated">
                      {{ "harness.plugins.detail.catalogue.truncated" | translate }}
                    </p>
                  }
                }
              </section>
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
                            @if (item.description) {
                              <span class="plugin-detail__contribution-description">{{ item.description }}</span>
                            }
                            @if (item.location) {
                              <span class="plugin-detail__contribution-meta">{{ item.location }}</span>
                            }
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
            @case ("permissions") {
              <dl class="plugin-detail__info" data-testid="plugin-permissions">
                <dt>{{ "harness.plugins.detail.permissionTrust" | translate }}</dt>
                <dd data-testid="plugin-permission-trust">{{ value.trustModel }}</dd>
                <dt>{{ "harness.plugins.detail.permissionCapabilities" | translate }}</dt>
                <dd>
                  @if (value.capabilities.length > 0) {
                    <ul class="plugin-detail__chips" role="list">
                      @for (capability of value.capabilities; track capability) {
                        <li class="plugin-detail__chip" data-testid="plugin-permission-capability">{{ capability }}</li>
                      }
                    </ul>
                  } @else {
                    <span class="plugin-detail__muted" data-testid="plugin-permission-capabilities-empty">
                      {{ "harness.plugins.detail.noCapabilities" | translate }}
                    </span>
                  }
                </dd>
                <dt>{{ "harness.plugins.detail.permissionSurfaces" | translate }}</dt>
                <dd>
                  @if (groups().length > 0) {
                    <ul class="plugin-detail__chips" role="list">
                      @for (group of groups(); track group.kind) {
                        <li class="plugin-detail__chip" data-testid="plugin-permission-surface">{{ group.kind }}</li>
                      }
                    </ul>
                  } @else {
                    <span class="plugin-detail__muted" data-testid="plugin-permission-surfaces-empty">
                      {{ "harness.plugins.detail.noContributions" | translate }}
                    </span>
                  }
                </dd>
              </dl>
              <p class="plugin-detail__note" data-testid="plugin-permission-note">
                {{ "harness.plugins.detail.permissionNote" | translate }}
              </p>
            }
            @case ("changelog") {
              @if (value.changelog; as changelog) {
                <section data-testid="plugin-changelog">
                  <ngx-safe-markdown [source]="changelog" />
                  @if (value.changelogTruncated) {
                    <p class="plugin-detail__note">{{ "harness.plugins.detail.truncated" | translate }}</p>
                  }
                </section>
              } @else {
                <p class="plugin-detail__state" data-testid="plugin-changelog-empty">
                  {{ "harness.plugins.detail.changelogEmpty" | translate }}
                </p>
              }
            }
            @case ("versions") {
              @if (value.versions.length > 0) {
                <ul class="plugin-detail__versions" role="list" data-testid="plugin-versions">
                  @for (entry of value.versions; track entry.version) {
                    <li
                      class="plugin-detail__version-row"
                      data-testid="plugin-version"
                      [attr.data-current]="entry.current ? 'true' : 'false'"
                    >
                      <span class="plugin-detail__version">{{ entry.version }}</span>
                      @if (entry.current) {
                        <em class="plugin-detail__version-current">{{ "harness.plugins.detail.current" | translate }}</em>
                      }
                    </li>
                  }
                </ul>
                <dl class="plugin-detail__info">
                  <dt>{{ "harness.plugins.detail.permissionTrust" | translate }}</dt>
                  <dd>{{ value.trustModel }}</dd>
                  <dt>{{ "harness.plugins.detail.bundles" | translate }}</dt>
                  <dd>
                    @if (value.bundles.length > 0) {
                      <ul class="plugin-detail__chips" role="list">
                        @for (bundle of value.bundles; track bundle) {
                          <li class="plugin-detail__chip">{{ bundle }}</li>
                        }
                      </ul>
                    } @else {
                      <span class="plugin-detail__muted">—</span>
                    }
                  </dd>
                </dl>
              } @else {
                <p class="plugin-detail__state" data-testid="plugin-versions-empty">
                  {{ "harness.plugins.detail.versionsEmpty" | translate }}
                </p>
              }
            }
            @case ("logs") {
              @if (value.error; as err) {
                <pre class="plugin-detail__log" data-testid="plugin-logs">{{ err }}</pre>
              } @else {
                <p class="plugin-detail__state" data-testid="plugin-logs-empty">
                  {{ "harness.plugins.detail.logsEmpty" | translate }}
                </p>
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
        background: var(--dcf-alias-surface-canvas);
        border-inline-start: 1px solid var(--dcf-alias-border-default);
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
        border: 1px solid var(--dcf-alias-border-default);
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
        border-bottom: 1px solid var(--dcf-alias-border-default);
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
        background: var(--dcf-alias-surface-layer-2);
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
      .plugin-detail__state--error { color: var(--dcf-alias-state-danger-strong); }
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
        background: var(--dcf-alias-surface-layer-1);
        margin-bottom: 0.25rem;
      }
      .plugin-detail__contribution-id { font-size: 0.8125rem; font-weight: 500; }
      .plugin-detail__contribution-description { flex-basis: 100%; font-size: 0.75rem; color: var(--dsw-alias-label-primary, #374151); }
      .plugin-detail__contribution-meta { font-size: 0.75rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__catalogue { margin-top: 1.25rem; }
      .plugin-detail__catalogue-header {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.4rem 0.75rem;
        margin-bottom: 0.5rem;
      }
      .plugin-detail__catalogue-title { margin: 0; font-size: 0.9375rem; font-weight: 600; }
      .plugin-detail__catalogue-summary { margin: 0; font-size: 0.75rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__catalogue-search {
        flex: 1 1 12rem;
        min-width: 8rem;
        padding: 0.35rem 0.5rem;
        border-radius: 6px;
        border: 1px solid var(--dcf-alias-border-default);
        background: var(--dcf-alias-surface-canvas);
        color: inherit;
        font-size: 0.8125rem;
      }
      .plugin-detail__catalogue-list {
        max-height: 28rem;
        overflow-y: auto;
        padding-inline-end: 0.25rem;
        border-radius: 6px;
      }
      .plugin-detail__catalogue-group { margin: 0 0 0.75rem; }
      .plugin-detail__catalogue-group-title {
        display: flex;
        align-items: center;
        gap: 0.35rem;
        margin: 0 0 0.35rem;
        font-size: 0.75rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
      .plugin-detail__catalogue-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
      .plugin-detail__catalogue-entry {
        padding: 0.45rem 0.6rem;
        border-radius: 6px;
        border: 1px solid var(--dcf-alias-border-default);
        background: var(--dcf-alias-surface-layer-1);
      }
      .plugin-detail__catalogue-entry-head {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.4rem;
      }
      .plugin-detail__catalogue-entry-label { font-size: 0.8125rem; font-weight: 600; }
      .plugin-detail__catalogue-entry-id,
      .plugin-detail__catalogue-entry-location code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.6875rem;
        color: var(--dsw-alias-label-secondary, #6b7280);
        overflow-wrap: anywhere;
      }
      .plugin-detail__catalogue-entry-description {
        margin: 0.2rem 0 0;
        font-size: 0.8125rem;
        color: var(--dsw-alias-label-primary, #374151);
      }
      .plugin-detail__catalogue-entry-location {
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
        margin: 0.25rem 0 0;
        font-size: 0.6875rem;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
      .plugin-detail__info { display: grid; grid-template-columns: max-content 1fr; gap: 0.5rem 0.75rem; margin: 0; font-size: 0.8125rem; }
      .plugin-detail__info dt { color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__info dd { margin: 0; }
      .plugin-detail__chips { display: flex; flex-wrap: wrap; gap: 0.25rem; list-style: none; margin: 0; padding: 0; }
      .plugin-detail__chip { padding: 0.1rem 0.4rem; border-radius: 999px; background: var(--dcf-alias-surface-layer-2); font-size: 0.75rem; }
      .plugin-detail__version { margin-inline-end: 0.5rem; }
      .plugin-detail__version em { font-style: normal; font-size: 0.6875rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__versions {
        list-style: none;
        margin: 0 0 0.75rem;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
      }
      .plugin-detail__version-row {
        display: flex;
        align-items: baseline;
        gap: 0.4rem;
        padding: 0.35rem 0.5rem;
        border: 1px solid var(--dcf-alias-border-default);
        border-radius: 6px;
        background: var(--dcf-alias-surface-layer-1);
      }
      .plugin-detail__version-row[data-current="true"] {
        border-color: var(--dsw-alias-brand-primary, #2563eb);
      }
      .plugin-detail__version-current { font-style: normal; font-size: 0.6875rem; color: var(--dsw-alias-label-secondary, #6b7280); }
      .plugin-detail__log {
        margin: 0;
        padding: 0.5rem 0.6rem;
        border: 1px solid var(--dcf-alias-border-default);
        border-radius: 6px;
        background: var(--dcf-alias-surface-layer-1);
        color: var(--dsw-alias-label-primary, #374151);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.75rem;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .plugin-detail__muted { color: var(--dsw-alias-label-secondary, #6b7280); }
      @media (max-width: 768px) {
        .plugin-detail { border-inline-start: 0; border-top: 1px solid var(--dcf-alias-border-default); }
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
  readonly catalogueQuery = signal("");

  readonly catalogue = computed<readonly HarnessPluginCatalogueEntry[]>(
    () => this.detail()?.catalogue ?? [],
  );

  readonly documentation = computed(() => {
    const value = this.detail();
    if (!value) return "";
    if (value.packageReadme) return value.packageReadme;
    const readme = value.readme ?? "";
    const marker = "## What this plugin adds";
    if (this.catalogue().length > 0 && readme.includes(marker)) {
      return readme.slice(0, readme.indexOf(marker)).trim();
    }
    return readme;
  });

  readonly filteredCatalogue = computed<readonly HarnessPluginCatalogueEntry[]>(() => {
    const query = this.catalogueQuery().trim().toLowerCase();
    const entries = this.catalogue();
    if (!query) return entries;
    return entries.filter((entry) =>
      `${entry.label} ${entry.description} ${entry.location} ${entry.id} ${entry.surface}`
        .toLowerCase()
        .includes(query),
    );
  });

  readonly catalogueGroups = computed<CatalogueGroup[]>(() => {
    const map = new Map<string, HarnessPluginCatalogueEntry[]>();
    for (const entry of this.filteredCatalogue()) {
      const bucket = map.get(entry.surface) ?? [];
      bucket.push(entry);
      map.set(entry.surface, bucket);
    }
    return [...map.entries()].map(([surface, items]) => ({
      surface,
      label: surfaceLabel(surface),
      items,
    }));
  });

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
    this.catalogueQuery.set("");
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

  setCatalogueQuery(value: string): void {
    this.catalogueQuery.set(value ?? "");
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
