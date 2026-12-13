import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessCreatorRequest,
  type HarnessCreatorStatus,
} from "../../services/harness-api.client";
import { asError, isNotFound } from "../../utils/errors";

type PanelState = "loading" | "ready" | "disabled" | "error";

/**
 * @description Compact Creator mode panel for the Usage screen
 * @summary Surfaces the approval-gated creator pipeline on `/usage` the way the
 * Stage-2 usage mockup does: an enabled/pending banner and the newest creator
 * request's real plan, sandbox preview, diff and approval gate, with a link to
 * the full creator console. It reads only the redacted `GET /creator/status`
 * and `GET /creator/requests` payloads; when the creator plugin is not mounted
 * (`404`) the panel degrades to an honest disabled state instead of inventing
 * activity. Nothing here applies changes — every stage stays behind the console's
 * operator approval.
 * @class HarnessCreatorModeComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-creator-mode",
  standalone: true,
  imports: [DecafTranslatePipe],
  template: `
    <section
      class="creator-mode"
      data-testid="usage-creator-mode"
      aria-labelledby="creator-mode-title"
    >
      <header class="creator-mode__head">
        <span class="creator-mode__glyph" aria-hidden="true">✦</span>
        <div class="creator-mode__heading">
          <h2 class="creator-mode__title" id="creator-mode-title">
            {{ "harness.creatorMode.title" | translate }}
          </h2>
          <p class="creator-mode__sub">
            {{ "harness.creatorMode.subtitle" | translate }}
          </p>
        </div>
        <span class="creator-mode__spacer"></span>
        @if (state() === "ready") {
          <span
            class="creator-mode__pill"
            [class.is-pending]="pendingCount() > 0"
            data-testid="usage-creator-mode-status"
          >
            {{ (enabled() ? "harness.creatorMode.enabled" : "harness.creatorMode.locked") | translate }}
            @if (pendingCount() > 0) {
              · {{ pendingCount() }} {{ "harness.creatorMode.pending" | translate }}
            }
          </span>
        }
      </header>

      @if (state() === "loading") {
        <p class="creator-mode__state" role="status">
          {{ "harness.creatorMode.loading" | translate }}
        </p>
      } @else if (state() === "disabled") {
        <div class="creator-mode__state" data-testid="usage-creator-mode-disabled" role="status">
          {{ "harness.creatorMode.disabled" | translate }}
        </div>
      } @else if (state() === "error") {
        <div class="creator-mode__state creator-mode__state--error" role="alert">
          <span>{{ "harness.creatorMode.error" | translate }}</span>
          <button type="button" class="creator-mode__btn" (click)="load()">
            {{ "harness.creatorMode.retry" | translate }}
          </button>
        </div>
      } @else {
        <div class="creator-mode__body">
          @if (latest(); as request) {
            <p class="creator-mode__prompt">{{ request.prompt }}</p>
            <div class="creator-mode__rows">
              <div class="creator-mode__row" data-testid="usage-creator-mode-plan">
                <span class="creator-mode__tag creator-mode__tag--plan">
                  {{ "harness.creatorMode.tag.plan" | translate }}
                </span>
                <span class="creator-mode__rowlabel">
                  {{ request.plan?.summary || ("harness.creatorMode.noPlan" | translate) }}
                </span>
                @if (request.plan; as plan) {
                  <span class="creator-mode__muted">
                    {{ plan.steps.length }} {{ "harness.creatorMode.steps" | translate }}
                  </span>
                }
                <span class="creator-mode__badge">{{ statusLabel(request.status) | translate }}</span>
              </div>
              <div class="creator-mode__row" data-testid="usage-creator-mode-preview">
                <span class="creator-mode__tag creator-mode__tag--preview">
                  {{ "harness.creatorMode.tag.preview" | translate }}
                </span>
                <span class="creator-mode__rowlabel">
                  {{ request.preview?.summary || ("harness.creatorMode.noPreview" | translate) }}
                </span>
                @if (request.preview; as preview) {
                  <span class="creator-mode__muted">
                    {{ preview.fileCount }} {{ "harness.creatorMode.files" | translate }}
                  </span>
                }
              </div>
              @if (request.diff; as diff) {
                <div class="creator-mode__row" data-testid="usage-creator-mode-diff">
                  <span class="creator-mode__tag creator-mode__tag--diff">
                    {{ "harness.creatorMode.tag.diff" | translate }}
                  </span>
                  <span class="creator-mode__rowlabel creator-mode__counts">
                    <span class="creator-mode__add">+{{ diff.added }}</span>
                    <span class="creator-mode__chg">~{{ diff.changed }}</span>
                    <span class="creator-mode__del">-{{ diff.removed }}</span>
                  </span>
                  @if (request.preview; as preview) {
                    <span class="creator-mode__muted">
                      {{ preview.version }}
                    </span>
                  }
                </div>
              }
              <div class="creator-mode__row" data-testid="usage-creator-mode-gate">
                <span class="creator-mode__tag creator-mode__tag--gate">
                  {{ "harness.creatorMode.tag.gate" | translate }}
                </span>
                <span class="creator-mode__rowlabel">
                  {{ request.approval
                    ? (request.approval.approved
                      ? ("harness.creatorMode.approved" | translate)
                      : ("harness.creatorMode.rejected" | translate))
                    : ("harness.creatorMode.awaiting" | translate) }}
                </span>
                <span class="creator-mode__spacer"></span>
                <button
                  type="button"
                  class="creator-mode__btn creator-mode__btn--primary"
                  data-testid="usage-creator-mode-review"
                  (click)="openConsole()"
                >
                  {{ "harness.creatorMode.review" | translate }}
                </button>
              </div>
            </div>
          } @else {
            <div class="creator-mode__state" data-testid="usage-creator-mode-empty" role="status">
              {{ "harness.creatorMode.empty" | translate }}
            </div>
          }
          <p class="creator-mode__note">
            {{ "harness.creatorMode.note" | translate }}
          </p>
        </div>
      }
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .creator-mode {
        border: 1px solid var(--dcf-alias-border-default);
        border-radius: var(--dcf-alias-radius-lg, 12px);
        background: var(--dcf-alias-surface-elevated);
        overflow: hidden;
      }
      .creator-mode__head {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px 14px;
        border-bottom: 1px solid var(--dcf-alias-border-default);
        background: linear-gradient(
          120deg,
          var(--dcf-alias-brand-soft),
          var(--dcf-alias-surface-elevated)
        );
      }
      .creator-mode__glyph {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        flex: none;
        border-radius: 9px;
        background: var(--dcf-alias-brand-primary);
        color: var(--dcf-alias-label-inverted, #fff);
        font-size: 16px;
      }
      .creator-mode__heading {
        min-width: 0;
      }
      .creator-mode__title {
        margin: 0;
        font-size: 13px;
        font-weight: 700;
        color: var(--dcf-alias-text-primary);
      }
      .creator-mode__sub {
        margin: 2px 0 0;
        font-size: 11px;
        color: var(--dcf-alias-text-secondary);
      }
      .creator-mode__spacer {
        flex: 1;
      }
      .creator-mode__pill {
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid var(--dcf-alias-border-default);
        background: var(--dcf-alias-surface-layer-2);
        color: var(--dcf-alias-text-secondary);
        font-size: 11px;
        font-weight: 650;
        white-space: nowrap;
      }
      .creator-mode__pill.is-pending {
        color: var(--dcf-alias-state-warning-strong);
        border-color: var(--dcf-alias-state-warning-strong);
      }
      .creator-mode__body {
        padding: 12px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .creator-mode__prompt {
        margin: 0;
        font-size: 12.5px;
        font-weight: 600;
        color: var(--dcf-alias-text-primary);
      }
      .creator-mode__rows {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .creator-mode__row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 9px;
        border: 1px solid var(--dcf-alias-border-default);
        border-radius: 8px;
        background: var(--dcf-alias-surface-layer-1);
        font-size: 11.5px;
      }
      .creator-mode__rowlabel {
        color: var(--dcf-alias-text-primary);
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .creator-mode__tag {
        flex: none;
        padding: 1px 7px;
        border-radius: 6px;
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
      }
      .creator-mode__tag--plan {
        background: var(--dcf-alias-brand-soft);
        color: var(--dcf-alias-brand-primary);
      }
      .creator-mode__tag--preview {
        background: var(--dcf-alias-state-info-soft, var(--dcf-alias-surface-layer-2));
        color: var(--dcf-alias-state-info-strong);
      }
      .creator-mode__tag--diff {
        background: var(--dcf-alias-surface-layer-2);
        color: var(--dcf-alias-text-secondary);
      }
      .creator-mode__tag--gate {
        background: var(--dcf-alias-state-warning-soft, var(--dcf-alias-surface-layer-2));
        color: var(--dcf-alias-state-warning-strong);
      }
      .creator-mode__counts {
        display: inline-flex;
        gap: 8px;
        font-family: var(--dcf-alias-font-mono, ui-monospace, monospace);
      }
      .creator-mode__add {
        color: var(--dcf-alias-state-success-strong);
      }
      .creator-mode__chg {
        color: var(--dcf-alias-state-warning-strong);
      }
      .creator-mode__del {
        color: var(--dcf-alias-state-danger-strong);
      }
      .creator-mode__muted {
        color: var(--dcf-alias-text-tertiary);
        font-size: 10.5px;
        white-space: nowrap;
      }
      .creator-mode__badge {
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--dcf-alias-surface-layer-2);
        color: var(--dcf-alias-text-secondary);
        font-size: 10px;
        font-weight: 650;
        white-space: nowrap;
      }
      .creator-mode__btn {
        padding: 4px 11px;
        border-radius: var(--dcf-alias-radius-md, 8px);
        border: 1px solid var(--dcf-alias-border-default);
        background: var(--dcf-alias-surface-elevated);
        color: inherit;
        font: inherit;
        font-size: 11.5px;
        cursor: pointer;
      }
      .creator-mode__btn--primary {
        border-color: transparent;
        background: var(--dcf-alias-brand-primary);
        color: var(--dcf-alias-label-inverted, #fff);
        font-weight: 650;
      }
      .creator-mode__btn:focus-visible {
        outline: 2px solid var(--dcf-alias-border-focus);
        outline-offset: 2px;
      }
      .creator-mode__state {
        padding: 14px;
        color: var(--dcf-alias-text-secondary);
        font-size: 12px;
      }
      .creator-mode__state--error {
        display: flex;
        align-items: center;
        gap: 10px;
        color: var(--dcf-alias-text-primary);
      }
      .creator-mode__note {
        margin: 0;
        color: var(--dcf-alias-text-tertiary);
        font-size: 10.5px;
        line-height: 1.5;
      }
    `,
  ],
})
export class HarnessCreatorModeComponent implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly log = Logging.for("HarnessCreatorMode");

  readonly state = signal<PanelState>("loading");
  readonly status = signal<HarnessCreatorStatus | null>(null);
  readonly requests = signal<HarnessCreatorRequest[]>([]);

  readonly enabled = computed(() => this.status() !== null);
  readonly latest = computed<HarnessCreatorRequest | null>(
    () => this.requests()[0] ?? null,
  );
  readonly pendingCount = computed(
    () =>
      this.requests().filter((request) =>
        ["planned", "preview", "approved"].includes(request.status),
      ).length,
  );

  ngOnInit(): void {
    void this.load();
  }

  /**
   * @description Load creator status and the newest requests
   * @summary A `404` from `/creator/status` (plugin not mounted) moves the panel
   * to its honest disabled state without logging the expected miss; any other
   * failure logs and shows the error state with a retry.
   * @return {Promise<void>} Resolves once the panel state is settled.
   * @method
   */
  async load(): Promise<void> {
    this.state.set("loading");
    try {
      const status = await this.api.creatorStatus({ quiet: true });
      this.status.set(status);
      const requests = await this.api.creatorRequests();
      this.requests.set(Array.isArray(requests) ? requests : []);
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        this.status.set(null);
        this.requests.set([]);
        this.state.set("disabled");
        return;
      }
      this.log.error("Failed to load creator mode", asError(error));
      this.state.set("error");
    }
  }

  /**
   * @description Open the full creator console
   * @summary The approval/apply stages stay in the guarded `/creator` console;
   * this panel only links to it so the usage screen never bypasses the gate.
   * @return {void}
   * @method
   */
  openConsole(): void {
    void this.router.navigate(["/creator"]);
  }

  /**
   * @description Map a creator request status to its i18n label key
   * @param {HarnessCreatorRequestStatus} status - the request status.
   * @return {string} the `harness.creatorConsole.status.*` translation key.
   * @method
   */
  statusLabel(status: HarnessCreatorRequest["status"]): string {
    return `harness.creatorConsole.status.${status}`;
  }
}
