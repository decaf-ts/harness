import { Component, OnInit, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessAuditCount,
  type HarnessAuditEntry,
} from "../../services/harness-api.client";
import { asError, isNotFound } from "../../utils/errors";

type SurfaceState = "loading" | "ready" | "disabled" | "error";

const CATEGORIES = [
  "session",
  "interaction",
  "workflow",
  "task",
  "plugin",
  "workspace",
  "ai",
  "permission",
  "skills",
  "prompt",
  "goal",
  "other",
] as const;

/**
 * @description Audit panel
 * @summary Reads the append-only audit trail from `GET /audit`, shows the
 * total count, filters by category, and renders each entry with severity,
 * actor, and timestamp. When the audit plugin is disabled the controller is
 * unmounted server-side (`404`), so the panel degrades to a disabled state.
 * @class AuditPanelComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-audit-panel",
  standalone: true,
  imports: [DatePipe, DecafTranslatePipe],
  styleUrls: ["./plugin-surfaces.scss"],
  template: `
    <section class="plugin-surface" aria-labelledby="audit-title">
      <header class="plugin-surface__header">
        <h2 id="audit-title" class="plugin-surface__title">
          {{ "harness.audit.title" | translate }}
        </h2>
        <p class="plugin-surface__subtitle">{{ "harness.audit.subtitle" | translate }}</p>
      </header>

      @if (state() === "loading") {
        <p class="plugin-surface__state" role="status">{{ "harness.audit.loading" | translate }}</p>
      } @else if (state() === "disabled") {
        <div class="plugin-surface__banner" role="status">{{ "harness.audit.disabled" | translate }}</div>
      } @else if (state() === "error") {
        <div class="plugin-surface__state plugin-surface__state--error" role="alert">
          <span>{{ "harness.audit.error" | translate }}</span>
          <button type="button" class="plugin-button plugin-button--small" (click)="load()">
            {{ "harness.plugins.retry" | translate }}
          </button>
        </div>
      } @else {
        <div class="plugin-surface__toolbar">
          <span class="plugin-surface__count" aria-live="polite">
            {{ count().total || 0 }} {{ "harness.audit.entries" | translate }}
          </span>
          <label class="plugin-form__label" for="audit-category">{{ "harness.audit.filter.category" | translate }}</label>
          <select
            id="audit-category"
            class="plugin-surface__select"
            [value]="categoryFilter()"
            (change)="onCategory($event)"
          >
            <option value="">{{ "harness.audit.filter.all" | translate }}</option>
            @for (category of categories; track category) {
              <option [value]="category">{{ category }}</option>
            }
          </select>
          <span class="plugin-surface__spacer"></span>
          <button type="button" class="plugin-button plugin-button--small" (click)="load()">
            {{ "harness.audit.refresh" | translate }}
          </button>
        </div>

        <div class="plugin-list" [attr.role]="entries().length ? 'list' : null">
          @for (entry of entries(); track entry.id) {
            <div class="plugin-list__item" role="listitem">
              <div class="plugin-list__body">
                <h3 class="plugin-list__title">{{ entry.summary }}</h3>
                <p class="plugin-list__meta">
                  <span class="plugin-surface__badge" [class.plugin-surface__badge--error]="entry.severity === 'error'" [class.plugin-surface__badge--active]="entry.severity === 'success'" [class.plugin-surface__badge--warning]="entry.severity === 'warning'">
                    {{ entry.category }}
                  </span>
                  <span class="plugin-card__tag">{{ entry.action }}</span>
                  @if (entry.actor) {
                    <span>{{ entry.actor }}</span>
                  }
                  <span>{{ entry.at | date: "short" }}</span>
                </p>
              </div>
            </div>
          } @empty {
            <p class="plugin-empty">{{ "harness.audit.empty" | translate }}</p>
          }
        </div>
      }
    </section>
  `,
})
export class AuditPanelComponent implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessAuditPanel");

  readonly categories = CATEGORIES;
  readonly state = signal<SurfaceState>("loading");
  readonly entries = signal<HarnessAuditEntry[]>([]);
  readonly count = signal<HarnessAuditCount>({ total: 0, byCategory: {} });
  readonly categoryFilter = signal("");

  /**
   * @description Load the first page of audit entries on mount
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
  }

  /**
   * @description Fetch the audit trail and total count for the active filter
   * @summary Loads entries (`limit: 200`) and the per-category count together.
   * A `404` (audit plugin unmounted) moves the panel to its `disabled` state;
   * any other failure logs through `Logging.for(...)` and shows `error`.
   * @return {Promise<void>} Resolves once the panel state is settled.
   * @method
   */
  async load(): Promise<void> {
    this.state.set("loading");
    try {
      const filter = this.categoryFilter() ? { category: this.categoryFilter() } : undefined;
      const [entries, count] = await Promise.all([
        this.api.auditEntries({ ...(filter ?? {}), limit: 200 }),
        this.api.auditCount(this.categoryFilter() || undefined).catch(() => ({ total: 0, byCategory: {} })),
      ]);
      this.entries.set(entries);
      this.count.set(count);
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        this.state.set("disabled");
        return;
      }
      this.log.error("Failed to load the audit trail", asError(error));
      this.state.set("error");
    }
  }

  /**
   * @description Apply the selected category filter and reload the trail
   * @param {Event} event - the category `<select>` change event.
   * @return {void}
   * @method
   */
  onCategory(event: Event): void {
    this.categoryFilter.set((event.target as HTMLSelectElement).value);
    void this.load();
  }
}
