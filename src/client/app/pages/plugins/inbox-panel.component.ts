import { Component, OnInit, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessInboxBadge,
  type HarnessInboxItem,
  type HarnessInboxStatus,
} from "../../services/harness-api.client";
import { asError, isNotFound } from "../../utils/errors";

type SurfaceState = "loading" | "ready" | "disabled" | "error";

const CATEGORIES = [
  "session",
  "interaction",
  "workflow",
  "task",
  "ai",
  "plugin",
  "workspace",
  "other",
] as const;

/**
 * @description Inbox panel
 * @summary Reads projected inbox items from `GET /inbox`, shows the unread
 * badge, filters by read state and category, and performs the reversible
 * mark-read/mark-unread/mark-all-read actions. When the inbox plugin is
 * disabled the controller is unmounted server-side (`404`), so the panel
 * degrades to a disabled state instead of failing.
 * @class InboxPanelComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-inbox-panel",
  standalone: true,
  imports: [DatePipe, DecafTranslatePipe],
  styleUrls: ["./plugin-surfaces.scss"],
  template: `
    <section class="plugin-surface" aria-labelledby="inbox-title">
      <header class="plugin-surface__header">
        <h2 id="inbox-title" class="plugin-surface__title">
          {{ "harness.inbox.title" | translate }}
        </h2>
        <p class="plugin-surface__subtitle">{{ "harness.inbox.subtitle" | translate }}</p>
      </header>

      @if (state() === "loading") {
        <p class="plugin-surface__state" role="status">{{ "harness.inbox.loading" | translate }}</p>
      } @else if (state() === "disabled") {
        <div class="plugin-surface__banner" role="status">{{ "harness.inbox.disabled" | translate }}</div>
      } @else if (state() === "error") {
        <div class="plugin-surface__state plugin-surface__state--error" role="alert">
          <span>{{ "harness.inbox.error" | translate }}</span>
          <button type="button" class="plugin-button plugin-button--small" (click)="load()">
            {{ "harness.plugins.retry" | translate }}
          </button>
        </div>
      } @else {
        <div class="plugin-surface__toolbar">
          <span class="plugin-surface__count" aria-live="polite">
            {{ badge().unread || 0 }} {{ "harness.inbox.unread" | translate }}
          </span>
          <label class="plugin-form__label" for="inbox-status">{{ "harness.inbox.filter.status" | translate }}</label>
          <select
            id="inbox-status"
            class="plugin-surface__select"
            [value]="statusFilter()"
            (change)="onStatus($event)"
          >
            <option value="">{{ "harness.inbox.filter.all" | translate }}</option>
            <option value="unread">{{ "harness.inbox.status.unread" | translate }}</option>
            <option value="read">{{ "harness.inbox.status.read" | translate }}</option>
          </select>
          <label class="plugin-form__label" for="inbox-category">{{ "harness.inbox.filter.category" | translate }}</label>
          <select
            id="inbox-category"
            class="plugin-surface__select"
            [value]="categoryFilter()"
            (change)="onCategory($event)"
          >
            <option value="">{{ "harness.inbox.filter.all" | translate }}</option>
            @for (category of categories; track category) {
              <option [value]="category">{{ category }}</option>
            }
          </select>
          <span class="plugin-surface__spacer"></span>
          <button
            type="button"
            class="plugin-button plugin-button--small"
            [disabled]="busy() === 'all' || (badge().unread || 0) === 0"
            (click)="markAllRead()"
          >
            {{ "harness.inbox.markAllRead" | translate }}
          </button>
          <button type="button" class="plugin-button plugin-button--small" (click)="load()">
            {{ "harness.inbox.refresh" | translate }}
          </button>
        </div>

        <div class="plugin-list" [attr.role]="items().length ? 'list' : null">
          @for (item of items(); track item.id) {
            <div
              class="plugin-list__item"
              [class.plugin-list__item--unread]="item.status === 'unread'"
              role="listitem"
            >
              <div class="plugin-list__body">
                <h3 class="plugin-list__title">{{ item.title }}</h3>
                <p class="plugin-list__meta">
                  <span class="plugin-surface__badge" [class.plugin-surface__badge--error]="item.severity === 'error'" [class.plugin-surface__badge--active]="item.severity === 'success'" [class.plugin-surface__badge--warning]="item.severity === 'warning'">
                    {{ item.severity }}
                  </span>
                  <span>{{ item.category }}</span>
                  <span>{{ item.occurredAt | date: "short" }}</span>
                  @if (item.status === "unread") {
                    <span class="plugin-surface__badge">{{ "harness.inbox.status.unread" | translate }}</span>
                  }
                </p>
                @if (item.body) {
                  <p class="plugin-list__text">{{ item.body }}</p>
                }
              </div>
              <div class="plugin-list__actions">
                @if (item.status === "unread") {
                  <button type="button" class="plugin-button plugin-button--small" [disabled]="busy() === item.id" (click)="markRead(item)">
                    {{ "harness.inbox.markRead" | translate }}
                  </button>
                } @else {
                  <button type="button" class="plugin-button plugin-button--small" [disabled]="busy() === item.id" (click)="markUnread(item)">
                    {{ "harness.inbox.markUnread" | translate }}
                  </button>
                }
              </div>
            </div>
          } @empty {
            <p class="plugin-empty">{{ "harness.inbox.empty" | translate }}</p>
          }
        </div>
      }
    </section>
  `,
})
export class InboxPanelComponent implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessInboxPanel");

  readonly categories = CATEGORIES;
  readonly state = signal<SurfaceState>("loading");
  readonly items = signal<HarnessInboxItem[]>([]);
  readonly badge = signal<HarnessInboxBadge>({ unread: 0 });
  readonly statusFilter = signal<"" | HarnessInboxStatus>("");
  readonly categoryFilter = signal("");
  readonly busy = signal<string | null>(null);

  /**
   * @description Load the first page of inbox items on mount
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
  }

  /**
   * @description Fetch inbox items and the unread badge for the active filter
   * @summary Loads the projected items and the unread badge together. A `404`
   * (inbox plugin unmounted) moves the panel to its `disabled` state; any other
   * failure logs and shows `error`.
   * @return {Promise<void>} Resolves once the panel state is settled.
   * @method
   */
  async load(): Promise<void> {
    this.state.set("loading");
    try {
      const [items, badge] = await Promise.all([
        this.api.inboxItems(this.filter()),
        this.api.inboxBadge().catch(() => ({ unread: 0 })),
      ]);
      this.items.set(items);
      this.badge.set(badge);
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        this.state.set("disabled");
        return;
      }
      this.log.error("Failed to load inbox items", asError(error));
      this.state.set("error");
    }
  }

  /**
   * @description Apply the selected read-status filter and reload the list
   * @param {Event} event - the status `<select>` change event.
   * @return {void}
   * @method
   */
  onStatus(event: Event): void {
    this.statusFilter.set((event.target as HTMLSelectElement).value as "" | HarnessInboxStatus);
    void this.load();
  }

  /**
   * @description Apply the selected category filter and reload the list
   * @param {Event} event - the category `<select>` change event.
   * @return {void}
   * @method
   */
  onCategory(event: Event): void {
    this.categoryFilter.set((event.target as HTMLSelectElement).value);
    void this.load();
  }

  /**
   * @description Mark one inbox item read
   * @param {HarnessInboxItem} item - the item to mark read.
   * @return {Promise<void>} Resolves once the item and badge are updated.
   * @method
   */
  async markRead(item: HarnessInboxItem): Promise<void> {
    await this.toggle(item, true);
  }

  /**
   * @description Mark one inbox item unread
   * @param {HarnessInboxItem} item - the item to mark unread.
   * @return {Promise<void>} Resolves once the item and badge are updated.
   * @method
   */
  async markUnread(item: HarnessInboxItem): Promise<void> {
    await this.toggle(item, false);
  }

  /**
   * @description Mark every inbox item read and reload the list
   * @return {Promise<void>} Resolves once the batch update and reload finish.
   * @method
   */
  async markAllRead(): Promise<void> {
    this.busy.set("all");
    try {
      await this.api.markAllInboxRead();
      await this.load();
    } catch (error) {
      this.log.error("Failed to mark all inbox items read", asError(error));
    } finally {
      this.busy.set(null);
    }
  }

  private async toggle(item: HarnessInboxItem, read: boolean): Promise<void> {
    this.busy.set(item.id);
    try {
      const updated = read
        ? await this.api.markInboxRead(item.id)
        : await this.api.markInboxUnread(item.id);
      this.items.update((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      this.badge.update((current) => ({
        ...current,
        unread: Math.max(0, (current.unread || 0) + (read ? -1 : 1)),
      }));
    } catch (error) {
      this.log.error("Failed to update an inbox item", asError(error));
    } finally {
      this.busy.set(null);
    }
  }

  private filter(): { status?: HarnessInboxStatus; category?: string; limit: number } {
    const filter: { status?: HarnessInboxStatus; category?: string; limit: number } = {
      limit: 200,
    };
    if (this.statusFilter()) filter.status = this.statusFilter() as HarnessInboxStatus;
    if (this.categoryFilter()) filter.category = this.categoryFilter();
    return filter;
  }
}
