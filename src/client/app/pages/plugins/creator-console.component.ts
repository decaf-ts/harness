import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { DatePipe } from "@angular/common";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessCreateCreatorRequestInput,
  type HarnessCreatorAuditEvent,
  type HarnessCreatorRequest,
} from "../../services/harness-api.client";
import { asError, isNotFound } from "../../utils/errors";

type SurfaceState = "loading" | "ready" | "disabled" | "error";
type Action = "install" | "update" | "remove";

/**
 * @description Creator console panel
 * @summary Drives the approval-gated creator pipeline against
 * `GET|POST /creator/requests`: create a request, plan, build a sandbox preview
 * and diff, approve or reject, apply, roll back, cancel, and read the redacted
 * audit trail. Every response is already redacted server-side, so secrets are
 * never displayed. When the creator console is not mounted (`404`) the panel
 * degrades to a disabled state.
 * @class CreatorConsoleComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-creator-console",
  standalone: true,
  imports: [DatePipe, DecafTranslatePipe],
  styleUrls: ["./plugin-surfaces.scss"],
  template: `
    <section class="plugin-surface" aria-labelledby="creator-console-title">
      <header class="plugin-surface__header">
        <h2 id="creator-console-title" class="plugin-surface__title">
          {{ "harness.creatorConsole.title" | translate }}
        </h2>
        <p class="plugin-surface__subtitle">
          {{ "harness.creatorConsole.subtitle" | translate }}
        </p>
      </header>

      @if (state() === "loading") {
        <p class="plugin-surface__state" role="status">
          {{ "harness.creatorConsole.loading" | translate }}
        </p>
      } @else if (state() === "disabled") {
        <div class="plugin-surface__banner" role="status">
          {{ "harness.creatorConsole.disabled" | translate }}
        </div>
      } @else if (state() === "error") {
        <div class="plugin-surface__state plugin-surface__state--error" role="alert">
          <span>{{ "harness.creatorConsole.error" | translate }}</span>
          <button type="button" class="plugin-button plugin-button--small" (click)="load()">
            {{ "harness.plugins.retry" | translate }}
          </button>
        </div>
      } @else {
        @if (notice()) {
          <p class="plugin-surface__banner" role="status" aria-live="polite">{{ notice() }}</p>
        }

        @if (!selected()) {
          <form class="plugin-form" (submit)="create($event)">
            <div class="plugin-form__field">
              <label class="plugin-form__label" for="creator-prompt">
                {{ "harness.creatorConsole.form.prompt" | translate }}
              </label>
              <textarea
                id="creator-prompt"
                class="plugin-form__textarea"
                [attr.placeholder]="'harness.creatorConsole.form.promptPlaceholder' | translate"
                [value]="prompt()"
                (input)="prompt.set($any($event.target).value)"
                required
              ></textarea>
            </div>
            <div class="plugin-form__row">
              <div class="plugin-form__field">
                <label class="plugin-form__label" for="creator-action">
                  {{ "harness.creatorConsole.form.action" | translate }}
                </label>
                <select
                  id="creator-action"
                  class="plugin-form__input"
                  [value]="action()"
                  (change)="action.set($any($event.target).value)"
                >
                  <option value="">{{ "harness.creatorConsole.form.auto" | translate }}</option>
                  <option value="install">{{ "harness.creatorConsole.action.install" | translate }}</option>
                  <option value="update">{{ "harness.creatorConsole.action.update" | translate }}</option>
                  <option value="remove">{{ "harness.creatorConsole.action.remove" | translate }}</option>
                </select>
              </div>
              <div class="plugin-form__field">
                <label class="plugin-form__label" for="creator-target">
                  {{ "harness.creatorConsole.form.target" | translate }}
                </label>
                <input
                  id="creator-target"
                  class="plugin-form__input"
                  type="text"
                  [value]="target()"
                  (input)="target.set($any($event.target).value)"
                />
              </div>
            </div>
            <div class="plugin-surface__toolbar">
              <button
                type="submit"
                class="plugin-button plugin-button--primary"
                [disabled]="!prompt().trim() || busy() === 'create'"
              >
                {{ "harness.creatorConsole.create" | translate }}
              </button>
            </div>
          </form>

          <div class="plugin-surface__toolbar">
            <h3 class="plugin-surface__title" id="creator-requests-title">
              {{ "harness.creatorConsole.requests" | translate }}
            </h3>
            <span class="plugin-surface__spacer"></span>
            <span class="plugin-surface__count">{{ requests().length }}</span>
            <button type="button" class="plugin-button plugin-button--small" (click)="load()">
              {{ "harness.creatorConsole.refresh" | translate }}
            </button>
          </div>

          <div class="plugin-list" [attr.role]="requests().length ? 'list' : null">
            @for (request of requests(); track request.id) {
              <div class="plugin-list__item" role="listitem">
                <div class="plugin-list__body">
                  <h4 class="plugin-list__title">{{ request.prompt }}</h4>
                  <p class="plugin-list__meta">
                    <span class="plugin-surface__badge" [class.plugin-surface__badge--active]="request.status === 'applied'" [class.plugin-surface__badge--error]="request.status === 'failed'">
                      {{ statusLabel(request.status) | translate }}
                    </span>
                    <span>{{ "harness.creatorConsole.action." + request.action | translate }}</span>
                    @if (request.target) {
                      <span class="plugin-card__pkg">{{ request.target }}</span>
                    }
                    <span>{{ request.updatedAt | date: "short" }}</span>
                  </p>
                </div>
                <div class="plugin-list__actions">
                  <button type="button" class="plugin-button plugin-button--small" (click)="open(request)">
                    {{ "harness.creatorConsole.open" | translate }}
                  </button>
                </div>
              </div>
            } @empty {
              <p class="plugin-empty">{{ "harness.creatorConsole.empty" | translate }}</p>
            }
          </div>
        } @else {
          @if (selected(); as request) {
            <div class="plugin-surface__toolbar">
              <button type="button" class="plugin-button plugin-button--small" (click)="back()">
                ← {{ "harness.creatorConsole.back" | translate }}
              </button>
              <span class="plugin-surface__spacer"></span>
              <span class="plugin-surface__badge" [class.plugin-surface__badge--active]="request.status === 'applied'" [class.plugin-surface__badge--error]="request.status === 'failed'">
                {{ statusLabel(request.status) | translate }}
              </span>
            </div>

            <div class="plugin-card">
              <div class="plugin-card__head">
                <div>
                  <h3 class="plugin-card__name">{{ request.prompt }}</h3>
                  <p class="plugin-card__pkg">
                    {{ request.action }} · {{ request.target || "—" }}
                  </p>
                </div>
              </div>
              @if (request.error) {
                <p class="plugin-surface__state plugin-surface__state--error" role="alert">
                  {{ request.error }}
                </p>
              }
              <div class="plugin-card__actions">
                @if (request.status === "draft" || request.status === "failed") {
                  <button type="button" class="plugin-button plugin-button--small plugin-button--primary" [disabled]="busy() === request.id" (click)="stage(request, 'plan')">
                    {{ "harness.creatorConsole.stage.plan" | translate }}
                  </button>
                }
                @if (request.status === "planned" || request.status === "failed" || request.status === "preview") {
                  <button type="button" class="plugin-button plugin-button--small" [disabled]="busy() === request.id" (click)="stage(request, 'build')">
                    {{ "harness.creatorConsole.stage.build" | translate }}
                  </button>
                }
                @if (request.status === "preview") {
                  <button type="button" class="plugin-button plugin-button--small plugin-button--primary" [disabled]="busy() === request.id" (click)="approve(request, true)">
                    {{ "harness.creatorConsole.stage.approve" | translate }}
                  </button>
                  <button type="button" class="plugin-button plugin-button--small" [disabled]="busy() === request.id" (click)="approve(request, false)">
                    {{ "harness.creatorConsole.stage.reject" | translate }}
                  </button>
                }
                @if (request.status === "approved" || request.status === "preview") {
                  <button type="button" class="plugin-button plugin-button--small plugin-button--primary" [disabled]="busy() === request.id" (click)="stage(request, 'apply')">
                    {{ "harness.creatorConsole.stage.apply" | translate }}
                  </button>
                }
                @if (request.status === "applied") {
                  <button type="button" class="plugin-button plugin-button--small plugin-button--danger" [disabled]="busy() === request.id" (click)="stage(request, 'rollback')">
                    {{ "harness.creatorConsole.stage.rollback" | translate }}
                  </button>
                }
                @if (request.status !== "applied" && request.status !== "rolled_back" && request.status !== "cancelled") {
                  <button type="button" class="plugin-button plugin-button--small plugin-button--ghost" [disabled]="busy() === request.id" (click)="stage(request, 'cancel')">
                    {{ "harness.creatorConsole.stage.cancel" | translate }}
                  </button>
                }
              </div>
            </div>

            @if (request.plan; as plan) {
              <section class="plugin-card" aria-labelledby="creator-plan-title">
                <h4 class="plugin-card__name" id="creator-plan-title">
                  {{ "harness.creatorConsole.plan.title" | translate }}
                </h4>
                <p class="plugin-card__desc">{{ plan.summary }}</p>
                <div class="plugin-facts">
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.plan.plugin" | translate }}</span>
                    <span class="plugin-fact__value">{{ plan.pluginName }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.plan.sourceKind" | translate }}</span>
                    <span class="plugin-fact__value">{{ plan.sourceKind }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.plan.hash" | translate }}</span>
                    <span class="plugin-fact__value">{{ plan.planHash }}</span>
                  </div>
                </div>
                <ol class="plugin-steps">
                  @for (step of plan.steps; track step.id; let index = $index) {
                    <li class="plugin-steps__item">
                      <span class="plugin-steps__n">{{ index + 1 }}</span>
                      <div>
                        <p class="plugin-steps__title">{{ step.title }}</p>
                        @if (step.detail) {
                          <p class="plugin-steps__detail">{{ step.detail }}</p>
                        }
                      </div>
                    </li>
                  }
                </ol>
                @if (plan.risks.length) {
                  <p class="plugin-card__desc">
                    <strong>{{ "harness.creatorConsole.plan.risks" | translate }}:</strong>
                    {{ plan.risks.join(" · ") }}
                  </p>
                }
                @if (plan.secretReferences.length) {
                  <p class="plugin-card__desc">
                    <strong>{{ "harness.creatorConsole.plan.secrets" | translate }}:</strong>
                    @for (ref of plan.secretReferences; track ref) {
                      <span class="plugin-card__tag">{{ ref }}</span>
                    }
                  </p>
                }
              </section>
            }

            @if (request.preview; as preview) {
              <section class="plugin-card" aria-labelledby="creator-preview-title">
                <h4 class="plugin-card__name" id="creator-preview-title">
                  {{ "harness.creatorConsole.preview.title" | translate }}
                </h4>
                <p class="plugin-card__desc">{{ preview.summary }}</p>
                <div class="plugin-facts">
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.preview.version" | translate }}</span>
                    <span class="plugin-fact__value">{{ preview.version }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.preview.files" | translate }}</span>
                    <span class="plugin-fact__value">{{ preview.fileCount }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.preview.secrets" | translate }}</span>
                    <span class="plugin-fact__value">
                      {{ preview.secretScan.found ? preview.secretScan.kinds.join(", ") : ("harness.creatorConsole.preview.none" | translate) }}
                    </span>
                  </div>
                </div>
                @if (preview.truncated) {
                  <p class="plugin-surface__banner">{{ "harness.plugins.detail.truncated" | translate }}</p>
                }
              </section>
            }

            @if (request.diff; as diff) {
              <section class="plugin-card" aria-labelledby="creator-diff-title">
                <h4 class="plugin-card__name" id="creator-diff-title">
                  {{ "harness.creatorConsole.diff.title" | translate }}
                </h4>
                <p class="plugin-card__desc">{{ diff.summary }}</p>
                <div class="plugin-facts">
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.diff.added" | translate }}</span>
                    <span class="plugin-fact__value">{{ diff.added }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.diff.changed" | translate }}</span>
                    <span class="plugin-fact__value">{{ diff.changed }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.diff.removed" | translate }}</span>
                    <span class="plugin-fact__value">{{ diff.removed }}</span>
                  </div>
                </div>
                @if (diff.entries.length) {
                  <ul class="plugin-steps">
                    @for (entry of diff.entries; track entry.path) {
                      <li class="plugin-steps__item">
                        <span class="plugin-card__tag">{{ entry.kind }}</span>
                        <div>
                          <p class="plugin-steps__title">{{ entry.path }}</p>
                        </div>
                      </li>
                    }
                  </ul>
                }
              </section>
            }

            @if (request.apply || request.rollback) {
              <section class="plugin-card">
                <h4 class="plugin-card__name">{{ "harness.creatorConsole.result.title" | translate }}</h4>
                @if (request.apply; as applied) {
                  <div class="plugin-facts">
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.plugin" | translate }}</span>
                      <span class="plugin-fact__value">{{ applied.plugin?.version || applied.appliedVersion || "—" }}</span>
                    </div>
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.enabled" | translate }}</span>
                      <span class="plugin-fact__value">{{ applied.plugin?.enabled ? "yes" : "no" }}</span>
                    </div>
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.noop" | translate }}</span>
                      <span class="plugin-fact__value">{{ applied.noop ? "yes" : "no" }}</span>
                    </div>
                  </div>
                }
                @if (request.rollback) {
                  <p class="plugin-card__desc">{{ "harness.creatorConsole.result.rolledBack" | translate }}</p>
                }
              </section>
            }

            <details class="plugin-card plugin-details">
              <summary class="plugin-details__summary">
                {{ "harness.creatorConsole.audit.title" | translate }} ({{ audit().length }})
              </summary>
              <div class="plugin-details__body">
                @for (event of audit(); track event.id) {
                  <div class="plugin-list__item">
                    <div class="plugin-list__body">
                      <p class="plugin-list__title">{{ event.stage }} · {{ event.outcome }}</p>
                      <p class="plugin-list__meta">{{ event.createdAt | date: "short" }}</p>
                      @if (event.message) {
                        <p class="plugin-list__text">{{ event.message }}</p>
                      }
                    </div>
                  </div>
                } @empty {
                  <p class="plugin-empty">{{ "harness.creatorConsole.audit.empty" | translate }}</p>
                }
              </div>
            </details>
          }
        }
      }
    </section>
  `,
})
export class CreatorConsoleComponent implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly route = inject(ActivatedRoute);
  private readonly log = Logging.for("HarnessCreatorConsole");

  readonly state = signal<SurfaceState>("loading");
  readonly requests = signal<HarnessCreatorRequest[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly audit = signal<HarnessCreatorAuditEvent[]>([]);
  readonly busy = signal<string | null>(null);
  readonly notice = signal("");

  readonly prompt = signal("");
  readonly action = signal<"" | Action>("");
  readonly target = signal("");

  readonly selected = computed(() =>
    this.requests().find((request) => request.id === this.selectedId()) ?? null,
  );

  /**
   * @description Seed the composer from `?prompt`/`?target`/`?action` and load requests
   * @summary The marketplace routes install/update/remove here with query params,
   * so this pre-fills the form before the first request list load.
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const prompt = params.get("prompt");
    const target = params.get("target");
    const action = params.get("action");
    if (prompt) this.prompt.set(prompt);
    if (target) this.target.set(target);
    if (action === "install" || action === "update" || action === "remove") {
      this.action.set(action);
    }
    void this.load();
  }

  /**
   * @description Load the creator request list
   * @summary A `404` (creator console unmounted) moves the panel to its
   * `disabled` state; any other failure logs and shows `error`.
   * @return {Promise<void>} Resolves once the panel state is settled.
   * @method
   */
  async load(): Promise<void> {
    this.state.set("loading");
    try {
      this.requests.set(await this.api.creatorRequests());
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        this.state.set("disabled");
        return;
      }
      this.log.error("Failed to load creator requests", asError(error));
      this.state.set("error");
    }
  }

  /**
   * @description Create a creator request from the composer
   * @summary Submits the prompt plus the optional action/target overrides, then
   * selects the new request and loads its audit trail.
   * @param {Event} event - the composer submit event.
   * @return {Promise<void>} Resolves once the request is created or rejected.
   * @method
   */
  async create(event: Event): Promise<void> {
    event.preventDefault();
    const prompt = this.prompt().trim();
    if (!prompt || this.busy()) return;
    this.busy.set("create");
    this.notice.set("");
    try {
      const input: HarnessCreateCreatorRequestInput = { prompt };
      if (this.action()) input.action = this.action() as Action;
      if (this.target().trim()) input.target = this.target().trim();
      const created = await this.api.createCreatorRequest(input);
      this.upsert(created);
      this.open(created);
      this.prompt.set("");
      this.notice.set("Request created.");
    } catch (error) {
      this.log.error("Failed to create a creator request", asError(error));
      this.notice.set("The request could not be created.");
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * @description Select a request and load its redacted audit trail
   * @param {HarnessCreatorRequest} request - the request to open.
   * @return {void}
   * @method
   */
  open(request: HarnessCreatorRequest): void {
    this.selectedId.set(request.id);
    this.audit.set([]);
    void this.loadAudit(request.id);
  }

  /**
   * @description Clear the selected request and return to the list
   * @return {void}
   * @method
   */
  back(): void {
    this.selectedId.set(null);
    this.audit.set([]);
  }

  /**
   * @description Advance a request through one pipeline stage
   * @summary Dispatches `plan`, `build`, `apply`, `rollback`, or `cancel` to the
   * matching client call, updates the row in place, and reloads the audit trail;
   * on failure it logs and reloads the list to resynchronise state.
   * @param {HarnessCreatorRequest} request - the request to advance.
   * @param {"plan"|"build"|"apply"|"rollback"|"cancel"} stage - the stage to run.
   * @return {Promise<void>} Resolves once the stage completes.
   * @method
   */
  async stage(
    request: HarnessCreatorRequest,
    stage: "plan" | "build" | "apply" | "rollback" | "cancel",
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(request.id);
    this.notice.set("");
    try {
      let updated: HarnessCreatorRequest;
      switch (stage) {
        case "plan":
          updated = await this.api.planCreatorRequest(request.id, this.planOverrides(request));
          break;
        case "build":
          updated = await this.api.buildCreatorRequest(request.id);
          break;
        case "apply":
          updated = await this.api.applyCreatorRequest(request.id);
          break;
        case "rollback":
          updated = await this.api.rollbackCreatorRequest(request.id);
          break;
        case "cancel":
          updated = await this.api.cancelCreatorRequest(request.id);
          break;
      }
      this.upsert(updated);
      await this.loadAudit(updated.id);
    } catch (error) {
      this.log.error(`Creator request stage "${stage}" failed`, asError(error));
      this.notice.set("The stage action failed. Reload and try again.");
      await this.load();
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * @description Record an approval decision for a request
   * @param {HarnessCreatorRequest} request - the request to decide on.
   * @param {boolean} approved - `true` to approve, `false` to reject.
   * @return {Promise<void>} Resolves once the decision is recorded.
   * @method
   */
  async approve(request: HarnessCreatorRequest, approved: boolean): Promise<void> {
    if (this.busy()) return;
    this.busy.set(request.id);
    this.notice.set("");
    try {
      const updated = await this.api.approveCreatorRequest(request.id, {
        approved,
        actor: "creator-console",
      });
      this.upsert(updated);
      await this.loadAudit(updated.id);
      this.notice.set(approved ? "Request approved." : "Request rejected.");
    } catch (error) {
      this.log.error("Creator request approval failed", asError(error));
      this.notice.set("The approval decision could not be recorded.");
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * @description Map a request status to its i18n label key
   * @param {string} status - the request status value.
   * @return {string} the `harness.creatorConsole.status.*` translation key.
   * @method
   */
  statusLabel(status: HarnessCreatorRequest["status"]): string {
    return `harness.creatorConsole.status.${status}`;
  }

  private planOverrides(request: HarnessCreatorRequest): {
    action?: string;
    target?: string;
  } {
    const overrides: { action?: string; target?: string } = {};
    if (request.action) overrides.action = request.action;
    if (request.target) overrides.target = request.target;
    return overrides;
  }

  private upsert(request: HarnessCreatorRequest): void {
    this.requests.update((current) => {
      const index = current.findIndex((item) => item.id === request.id);
      if (index < 0) return [request, ...current];
      const next = [...current];
      next[index] = request;
      return next;
    });
  }

  private async loadAudit(id: string): Promise<void> {
    try {
      this.audit.set(await this.api.creatorRequestAudit(id));
    } catch (error) {
      this.log.warn(`Failed to load creator audit trail: ${asError(error).message}`);
    }
  }
}
