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
import {
  asError,
  isApprovalUnauthorized,
  isApprovalUnavailable,
  isConflict,
  isDigestMismatch,
  isNotFound,
} from "../../utils/errors";
import { HarnessApprovalAccessService } from "../../services/harness-approval-access.service";
import { ApprovalBrokerComponent } from "./approval-broker.component";

type SurfaceState = "loading" | "ready" | "disabled" | "error";
type Action = "install" | "update" | "remove";
type ConfirmKind = "approve" | "reject" | "apply" | "rollback";
type ApprovalChannel = "interactive" | "unavailable" | "unknown";
type ActionErrorKind =
  | "digest-mismatch"
  | "approval-unavailable"
  | "unauthorized"
  | "conflict"
  | "error";

interface PendingConfirmation {
  id: string;
  kind: ConfirmKind;
}

interface ActionFailure {
  kind: ActionErrorKind;
  message: string;
}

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
  imports: [DatePipe, DecafTranslatePipe, ApprovalBrokerComponent],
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
        @if (approvalChannel() !== "unknown") {
          <div class="plugin-surface__toolbar" data-testid="creator-diagnostics">
            <span
              class="plugin-surface__badge"
              [class.plugin-surface__badge--active]="approvalChannel() === 'interactive'"
              [class.plugin-surface__badge--warning]="approvalChannel() === 'unavailable'"
              data-testid="creator-approval-channel"
              [attr.data-approval-channel]="approvalChannel()"
            >
              {{ "harness.creatorConsole.approvalChannel.label" | translate }}:
              {{ approvalChannel() }}
            </span>
          </div>
        }
      </header>

      @if (approvalChannel() === "unavailable") {
        <div
          class="plugin-surface__banner plugin-surface__banner--warning"
          role="status"
          data-testid="creator-approval-warning"
        >
          {{ "harness.creatorConsole.approvalChannel.unavailable" | translate }}
        </div>
      }

      @if (approvalAccess.requiresAuthentication()) {
        <div
          class="plugin-surface__banner plugin-surface__banner--warning"
          role="status"
          data-testid="creator-approval-auth-warning"
        >
          {{ "harness.creatorConsole.approvalAuth.required" | translate }}
        </div>
      }

      @if (actionError(); as failure) {
        <div
          class="plugin-surface__state plugin-surface__state--error"
          role="alert"
          data-testid="creator-action-error"
          [attr.data-error-kind]="failure.kind"
        >
          <div>
            <p class="plugin-card__name">
              {{ ("harness.creatorConsole.errors." + failure.kind) | translate }}
            </p>
            @if (failure.message) {
              <p class="plugin-card__desc">{{ failure.message }}</p>
            }
            @if (failure.kind === "digest-mismatch") {
              <p class="plugin-card__desc">
                {{ "harness.creatorConsole.errors.digestMismatchHint" | translate }}
              </p>
            }
            @if (failure.kind === "approval-unavailable") {
              <p class="plugin-card__desc">
                {{ "harness.creatorConsole.approvalChannel.unavailable" | translate }}
              </p>
            }
            @if (failure.kind === "unauthorized") {
              <p class="plugin-card__desc">
                {{ "harness.creatorConsole.errors.unauthorizedHint" | translate }}
              </p>
            }
          </div>
          <button
            type="button"
            class="plugin-button plugin-button--small"
            (click)="actionError.set(null)"
          >
            {{ "harness.creatorConsole.dismiss" | translate }}
          </button>
        </div>
      }

      <ngx-harness-approval-broker />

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
                  <button type="button" class="plugin-button plugin-button--small plugin-button--primary" [disabled]="busy() === request.id || !approvalAccess.ready()" (click)="requestConfirm(request, 'approve')">
                    {{ "harness.creatorConsole.stage.approve" | translate }}
                  </button>
                  <button type="button" class="plugin-button plugin-button--small" [disabled]="busy() === request.id || !approvalAccess.ready()" (click)="requestConfirm(request, 'reject')">
                    {{ "harness.creatorConsole.stage.reject" | translate }}
                  </button>
                }
                @if (request.status === "approved" || request.status === "preview" || request.status === "failed") {
                  <button
                    type="button"
                    class="plugin-button plugin-button--small plugin-button--primary"
                    data-testid="creator-apply"
                    [disabled]="busy() === request.id || !canApply(request) || !approvalAccess.ready()"
                    [attr.aria-disabled]="!canApply(request) || !approvalAccess.ready()"
                    (click)="requestConfirm(request, 'apply')"
                  >
                    {{ "harness.creatorConsole.stage.apply" | translate }}
                  </button>
                }
                @if (request.status === "applied") {
                  <button
                    type="button"
                    class="plugin-button plugin-button--small plugin-button--danger"
                    data-testid="creator-rollback"
                    [disabled]="busy() === request.id || !rollbackAvailable(request) || !approvalAccess.ready()"
                    [attr.aria-disabled]="!rollbackAvailable(request) || !approvalAccess.ready()"
                    (click)="requestConfirm(request, 'rollback')"
                  >
                    {{ "harness.creatorConsole.stage.rollback" | translate }}
                  </button>
                  @if (!rollbackAvailable(request)) {
                    <span class="plugin-surface__badge plugin-surface__badge--warning" data-testid="creator-rollback-unavailable">
                      {{ "harness.creatorConsole.rollback.unavailable" | translate }}
                    </span>
                  }
                }
                @if (request.status !== "applied" && request.status !== "rolled_back" && request.status !== "cancelled") {
                  <button type="button" class="plugin-button plugin-button--small plugin-button--ghost" [disabled]="busy() === request.id" (click)="stage(request, 'cancel')">
                    {{ "harness.creatorConsole.stage.cancel" | translate }}
                  </button>
                }
              </div>

              @if (pendingConfirmation(request); as confirmation) {
                <div class="plugin-confirm" role="group" aria-live="polite" data-testid="creator-confirm" [attr.data-confirm-kind]="confirmation.kind">
                  <p class="plugin-card__desc">
                    {{ ("harness.creatorConsole.confirm." + confirmation.kind) | translate }}
                  </p>
                  @if ((confirmation.kind === "approve" || confirmation.kind === "apply") && request.preview?.digest) {
                    <div class="plugin-facts">
                      <div class="plugin-fact">
                        <span class="plugin-fact__label">
                          {{ "harness.creatorConsole.preview.digest" | translate }}
                        </span>
                        <span class="plugin-fact__value plugin-digest">{{ request.preview?.digest }}</span>
                      </div>
                    </div>
                  }
                  @if (confirmation.kind === "apply" && approvalChannel() === "unavailable") {
                    <p class="plugin-card__desc">
                      {{ "harness.creatorConsole.approvalChannel.unavailable" | translate }}
                    </p>
                  }
                  @if (confirmation.kind === "rollback" && !rollbackAvailable(request)) {
                    <p class="plugin-card__desc">
                      {{ "harness.creatorConsole.rollback.unavailable" | translate }}
                    </p>
                  }
                  <div class="plugin-surface__toolbar">
                    <button
                      type="button"
                      class="plugin-button plugin-button--small"
                      [class.plugin-button--primary]="confirmation.kind === 'approve' || confirmation.kind === 'apply'"
                      [class.plugin-button--danger]="confirmation.kind === 'reject' || confirmation.kind === 'rollback'"
                      [disabled]="busy() === request.id || !approvalAccess.ready() || (confirmation.kind === 'apply' && !canApply(request)) || (confirmation.kind === 'rollback' && !rollbackAvailable(request))"
                      (click)="confirmPending()"
                    >
                      {{ ("harness.creatorConsole.confirm.confirm." + confirmation.kind) | translate }}
                    </button>
                    <button type="button" class="plugin-button plugin-button--small plugin-button--ghost" [disabled]="busy() === request.id" (click)="cancelConfirm()">
                      {{ "harness.creatorConsole.confirm.cancel" | translate }}
                    </button>
                  </div>
                </div>
              }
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
                    <span class="plugin-fact__value" data-testid="creator-plan-source-kind">{{ plan.sourceKind }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.plan.hash" | translate }}</span>
                    <span class="plugin-fact__value plugin-digest">{{ plan.planHash }}</span>
                  </div>
                  @if (plan.filesDigest) {
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.plan.filesDigest" | translate }}</span>
                      <span class="plugin-fact__value plugin-digest">{{ plan.filesDigest }}</span>
                    </div>
                  }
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
                @if (request.sourceFiles; as sourceFiles) {
                  @if (sourceFiles.length) {
                    <div class="plugin-facts">
                      <div class="plugin-fact">
                        <span class="plugin-fact__label">{{ "harness.creatorConsole.sourceFiles" | translate }}</span>
                        <span class="plugin-fact__value">{{ sourceFiles.length }}</span>
                      </div>
                    </div>
                    <ul class="plugin-steps">
                      @for (file of sourceFiles; track file.path) {
                        <li class="plugin-steps__item">
                          <span class="plugin-card__tag">{{ "harness.creatorConsole.sourceKind.files" | translate }}</span>
                          <div>
                            <p class="plugin-steps__title">{{ file.path }}</p>
                            <p class="plugin-steps__detail">
                              {{ file.size }} B ·
                              <span class="plugin-digest">{{ file.sha256 }}</span>
                            </p>
                          </div>
                        </li>
                      }
                    </ul>
                  }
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
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.preview.sourceKind" | translate }}</span>
                    <span class="plugin-fact__value" data-testid="creator-preview-source-kind">{{ preview.sourceKind }}</span>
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
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.preview.digest" | translate }}</span>
                    <span class="plugin-fact__value plugin-digest" data-testid="creator-preview-digest">{{ preview.digest || "—" }}</span>
                  </div>
                </div>
                @if (preview.policy; as policy) {
                  <div class="plugin-policy" data-testid="creator-policy">
                    <p class="plugin-card__desc">
                      <span
                        class="plugin-surface__badge"
                        [class.plugin-surface__badge--active]="policy.allowed"
                        [class.plugin-surface__badge--error]="!policy.allowed"
                      >
                        {{ (policy.allowed ? "harness.creatorConsole.policy.allowed" : "harness.creatorConsole.policy.rejected") | translate }}
                      </span>
                      <span>
                        {{ "harness.creatorConsole.policy.checked" | translate }}: {{ policy.checkedFiles }}
                      </span>
                    </p>
                    @if (policy.violations.length) {
                      <p class="plugin-surface__state plugin-surface__state--error" role="alert">
                        <strong>{{ "harness.creatorConsole.policy.violations" | translate }}:</strong>
                        {{ policy.violations.join(" · ") }}
                      </p>
                    }
                  </div>
                }
                @if (preview.build; as build) {
                  <div class="plugin-build" data-testid="creator-build">
                    <h5 class="plugin-card__name">
                      {{ "harness.creatorConsole.build.title" | translate }}
                    </h5>
                    @if (build.note) {
                      <p class="plugin-card__desc">{{ build.note }}</p>
                    }
                    @if (build.durationMs !== undefined) {
                      <p class="plugin-card__desc">
                        {{ "harness.creatorConsole.build.total" | translate }}: {{ build.durationMs }} ms
                      </p>
                    }
                    @if (build.commands.length) {
                      <ul class="plugin-steps">
                        @for (command of build.commands; track $index) {
                          <li class="plugin-steps__item plugin-build__step" [attr.data-build-script]="command.script">
                            <span class="plugin-steps__n">{{ $index + 1 }}</span>
                            <div class="plugin-build__body">
                              <p class="plugin-steps__title">
                                {{ command.script }} —
                                @if (command.timedOut) {
                                  {{ "harness.creatorConsole.build.timedOut" | translate }}
                                } @else if (command.exitCode === 0) {
                                  {{ "harness.creatorConsole.build.passed" | translate }}
                                } @else {
                                  {{ "harness.creatorConsole.build.failed" | translate }}
                                }
                              </p>
                              <div class="plugin-facts">
                                <div class="plugin-fact">
                                  <span class="plugin-fact__label">{{ "harness.creatorConsole.build.command" | translate }}</span>
                                  <span class="plugin-fact__value plugin-digest">{{ command.argv.join(" ") }}</span>
                                </div>
                                <div class="plugin-fact">
                                  <span class="plugin-fact__label">{{ "harness.creatorConsole.build.exitCode" | translate }}</span>
                                  <span class="plugin-fact__value">{{ command.exitCode === null ? "—" : command.exitCode }}</span>
                                </div>
                                <div class="plugin-fact">
                                  <span class="plugin-fact__label">{{ "harness.creatorConsole.build.duration" | translate }}</span>
                                  <span class="plugin-fact__value">{{ command.durationMs }} ms</span>
                                </div>
                                <div class="plugin-fact">
                                  <span class="plugin-fact__label">{{ "harness.creatorConsole.build.timedOutLabel" | translate }}</span>
                                  <span class="plugin-fact__value">
                                    {{ command.timedOut ? ("harness.creatorConsole.yes" | translate) : ("harness.creatorConsole.no" | translate) }}
                                  </span>
                                </div>
                              </div>
                              @if (command.stdoutTail) {
                                <div class="plugin-output">
                                  <span class="plugin-fact__label">{{ "harness.creatorConsole.build.stdout" | translate }}</span>
                                  <pre class="plugin-code">{{ command.stdoutTail }}</pre>
                                </div>
                              }
                              @if (command.stderrTail) {
                                <div class="plugin-output">
                                  <span class="plugin-fact__label">{{ "harness.creatorConsole.build.stderr" | translate }}</span>
                                  <pre class="plugin-code">{{ command.stderrTail }}</pre>
                                </div>
                              }
                            </div>
                          </li>
                        }
                      </ul>
                    } @else if (!build.note) {
                      <p class="plugin-card__desc">{{ "harness.creatorConsole.build.none" | translate }}</p>
                    }
                  </div>
                }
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
                          @if (entry.beforeSha256) {
                            <p class="plugin-steps__detail">
                              {{ "harness.creatorConsole.diff.before" | translate }}:
                              <span class="plugin-digest">{{ entry.beforeSha256 }}</span>
                            </p>
                          }
                          @if (entry.afterSha256) {
                            <p class="plugin-steps__detail">
                              {{ "harness.creatorConsole.diff.after" | translate }}:
                              <span class="plugin-digest">{{ entry.afterSha256 }}</span>
                            </p>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                }
              </section>
            }

            @if (request.approval; as approval) {
              <section class="plugin-card" aria-labelledby="creator-approval-title" data-testid="creator-approval">
                <h4 class="plugin-card__name" id="creator-approval-title">
                  {{ "harness.creatorConsole.approval.title" | translate }}
                </h4>
                <div class="plugin-facts">
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.approval.decision" | translate }}</span>
                    <span class="plugin-fact__value">
                      <span
                        class="plugin-surface__badge"
                        [class.plugin-surface__badge--active]="approval.approved"
                        [class.plugin-surface__badge--error]="!approval.approved"
                      >
                        {{ (approval.approved ? "harness.creatorConsole.approval.approved" : "harness.creatorConsole.approval.rejected") | translate }}
                      </span>
                    </span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.approval.actor" | translate }}</span>
                    <span class="plugin-fact__value">{{ approval.actor }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.approval.at" | translate }}</span>
                    <span class="plugin-fact__value">{{ approval.at | date: "short" }}</span>
                  </div>
                  <div class="plugin-fact">
                    <span class="plugin-fact__label">{{ "harness.creatorConsole.approval.previewDigest" | translate }}</span>
                    <span class="plugin-fact__value plugin-digest" data-testid="creator-approval-digest">{{ approval.previewDigest || "—" }}</span>
                  </div>
                </div>
                @if (approval.note) {
                  <p class="plugin-card__desc">
                    <strong>{{ "harness.creatorConsole.approval.note" | translate }}:</strong>
                    {{ approval.note }}
                  </p>
                }
                @if (approvalDigestMismatch(request)) {
                  <p class="plugin-surface__state plugin-surface__state--error" role="alert" data-testid="creator-approval-digest-mismatch">
                    {{ "harness.creatorConsole.approval.digestMismatch" | translate }}
                  </p>
                }
              </section>
            }

            @if (request.apply || request.rollback) {
              <section class="plugin-card" aria-labelledby="creator-result-title">
                <h4 class="plugin-card__name" id="creator-result-title">{{ "harness.creatorConsole.result.title" | translate }}</h4>
                @if (request.apply; as applied) {
                  <div class="plugin-facts">
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.plugin" | translate }}</span>
                      <span class="plugin-fact__value">{{ applied.plugin?.version || applied.appliedVersion || "—" }}</span>
                    </div>
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.enabled" | translate }}</span>
                      <span class="plugin-fact__value">{{ applied.plugin?.enabled ? ("harness.creatorConsole.yes" | translate) : ("harness.creatorConsole.no" | translate) }}</span>
                    </div>
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.noop" | translate }}</span>
                      <span class="plugin-fact__value">{{ applied.noop ? ("harness.creatorConsole.yes" | translate) : ("harness.creatorConsole.no" | translate) }}</span>
                    </div>
                    <div class="plugin-fact">
                      <span class="plugin-fact__label">{{ "harness.creatorConsole.result.rollback" | translate }}</span>
                      <span class="plugin-fact__value" data-testid="creator-rollback-availability">
                        {{ (rollbackAvailable(request) ? "harness.creatorConsole.rollback.available" : "harness.creatorConsole.rollback.unavailable") | translate }}
                      </span>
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
                      @if (event.metadata) {
                        <pre class="plugin-code">{{ formatMetadata(event.metadata) }}</pre>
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
  readonly approvalAccess = inject(HarnessApprovalAccessService);

  readonly state = signal<SurfaceState>("loading");
  readonly requests = signal<HarnessCreatorRequest[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly audit = signal<HarnessCreatorAuditEvent[]>([]);
  readonly busy = signal<string | null>(null);
  readonly notice = signal("");
  readonly approvalChannel = signal<ApprovalChannel>("unknown");
  readonly confirmation = signal<PendingConfirmation | null>(null);
  readonly actionError = signal<ActionFailure | null>(null);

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
    const channel = this.loadApprovalChannel();
    try {
      this.requests.set(await this.api.creatorRequests());
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        this.state.set("disabled");
      } else {
        this.log.error("Failed to load creator requests", asError(error));
        this.state.set("error");
      }
    }
    await channel;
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
    this.actionError.set(null);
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
    this.confirmation.set(null);
    this.actionError.set(null);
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
    this.confirmation.set(null);
    this.actionError.set(null);
  }

  /**
   * @description Opens an inline confirmation for a creator request action
   * @param {HarnessCreatorRequest} request - request being acted on.
   * @param {ConfirmKind} kind - approve, reject, apply, or rollback confirmation.
   * @return {void}
   * @method
   */
  requestConfirm(
    request: HarnessCreatorRequest,
    kind: ConfirmKind,
  ): void {
    if (this.busy()) return;
    this.actionError.set(null);
    this.confirmation.set({ id: request.id, kind });
  }

  /**
   * @description Closes any open inline confirmation
   * @return {void}
   * @method
   */
  cancelConfirm(): void {
    this.confirmation.set(null);
  }

  /**
   * @description Returns the pending confirmation for a request, when it matches
   * @param {HarnessCreatorRequest} request - request rendered in the list.
   * @return {PendingConfirmation | null} the matching pending confirmation.
   * @method
   */
  pendingConfirmation(
    request: HarnessCreatorRequest,
  ): PendingConfirmation | null {
    const pending = this.confirmation();
    return pending && pending.id === request.id ? pending : null;
  }

  /**
   * @description Executes the action for the currently pending confirmation
   * @return {Promise<void>} resolves after the approval or apply/rollback stage completes.
   * @method
   */
  async confirmPending(): Promise<void> {
    const pending = this.confirmation();
    const request = this.selected();
    if (!pending || !request || pending.id !== request.id) return;
    this.confirmation.set(null);
    if (pending.kind === "approve") {
      await this.approve(request, true);
      return;
    }
    if (pending.kind === "reject") {
      await this.approve(request, false);
      return;
    }
    if (pending.kind === "apply") {
      await this.stage(request, "apply");
      return;
    }
    await this.stage(request, "rollback");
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
    if (
      (stage === "apply" || stage === "rollback") &&
      !this.approvalAccess.ready()
    ) {
      this.actionError.set({ kind: "unauthorized", message: "" });
      return;
    }
    this.busy.set(request.id);
    this.notice.set("");
    this.actionError.set(null);
    this.confirmation.set(null);
    const credential = this.approvalAccess.actionCredential();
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
          updated = credential
            ? await this.api.applyCreatorRequest(request.id, { credential })
            : await this.api.applyCreatorRequest(request.id);
          this.approvalAccess.consume();
          break;
        case "rollback":
          updated = credential
            ? await this.api.rollbackCreatorRequest(request.id, { credential })
            : await this.api.rollbackCreatorRequest(request.id);
          this.approvalAccess.consume();
          break;
        case "cancel":
          updated = await this.api.cancelCreatorRequest(request.id);
          break;
      }
      this.upsert(updated);
      await this.loadAudit(updated.id);
    } catch (error) {
      this.log.error(`Creator request stage "${stage}" failed`, asError(error));
      this.setActionError(error, stage);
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
    if (!this.approvalAccess.ready()) {
      this.actionError.set({ kind: "unauthorized", message: "" });
      return;
    }
    this.busy.set(request.id);
    this.notice.set("");
    this.actionError.set(null);
    this.confirmation.set(null);
    try {
      const body: {
        approved: boolean;
        previewDigest?: string;
      } = {
        approved,
      };
      if (approved && request.preview?.digest) {
        body.previewDigest = request.preview.digest;
      }
      const credential = this.approvalAccess.actionCredential();
      const updated = credential
        ? await this.api.approveCreatorRequest(request.id, body, { credential })
        : await this.api.approveCreatorRequest(request.id, body);
      this.approvalAccess.consume();
      this.upsert(updated);
      await this.loadAudit(updated.id);
      this.notice.set(approved ? "Request approved." : "Request rejected.");
    } catch (error) {
      this.log.error("Creator request approval failed", asError(error));
      this.setActionError(error, approved ? "approve" : "reject");
      await this.load();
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

  /**
   * @description Tests whether a creator request is approved and ready to apply
   * @param {HarnessCreatorRequest} request - request to inspect.
   * @return {boolean} true when approval is present and the channel is interactive.
   * @method
   */
  canApply(request: HarnessCreatorRequest): boolean {
    if (this.approvalChannel() === "unavailable") return false;
    return request.approval?.approved === true;
  }

  /**
   * @description Tests whether a creator request can be rolled back
   * @param {HarnessCreatorRequest} request - request to inspect.
   * @return {boolean} true unless already rolled back or explicitly unavailable.
   * @method
   */
  rollbackAvailable(request: HarnessCreatorRequest): boolean {
    if (request.status === "rolled_back") return false;
    if (request.rollbackAvailable === false) return false;
    if (request.apply?.rollbackAvailable === false) return false;
    return true;
  }

  /**
   * @description Tests whether approval was granted for a different preview digest
   * @param {HarnessCreatorRequest} request - request to inspect.
   * @return {boolean} true when both digests exist and differ.
   * @method
   */
  approvalDigestMismatch(request: HarnessCreatorRequest): boolean {
    const approvedDigest = request.approval?.previewDigest;
    const previewDigest = request.preview?.digest;
    return (
      typeof approvedDigest === "string" &&
      approvedDigest.length > 0 &&
      typeof previewDigest === "string" &&
      previewDigest.length > 0 &&
      approvedDigest !== previewDigest
    );
  }

  /**
   * @description Formats creator request metadata as bounded pretty-printed JSON
   * @param {Record<string, unknown>} metadata - metadata map to display.
   * @return {string} JSON text truncated to 2000 characters.
   * @method
   */
  formatMetadata(metadata: Record<string, unknown>): string {
    try {
      const encoded = JSON.stringify(metadata, null, 2);
      return encoded.length > 2000 ? `${encoded.slice(0, 2000)}…` : encoded;
    } catch {
      return String(metadata);
    }
  }

  private async loadApprovalChannel(): Promise<void> {
    if (typeof this.api.plugins !== "function") return;
    try {
      const statuses = await this.api.plugins({ quiet: true });
      if (!Array.isArray(statuses)) return;
      const status = statuses.find(
        (entry) =>
          entry.approvalChannel === "interactive" ||
          entry.approvalChannel === "unavailable",
      );
      if (status?.approvalChannel) {
        this.approvalChannel.set(status.approvalChannel);
      }
    } catch (error) {
      this.log.debug(
        `Creator approval channel diagnostics unavailable: ${asError(error).message}`,
      );
    }
  }

  private setActionError(error: unknown, stage: string): void {
    const message = asError(error).message;
    if (isApprovalUnauthorized(error)) {
      this.approvalAccess.invalidate(error);
      this.actionError.set({ kind: "unauthorized", message });
      return;
    }
    if (isApprovalUnavailable(error)) {
      this.actionError.set({ kind: "approval-unavailable", message });
      return;
    }
    if (
      isDigestMismatch(error) ||
      ((stage === "approve" || stage === "apply") &&
        isConflict(error) &&
        /digest|preview/i.test(message))
    ) {
      this.actionError.set({ kind: "digest-mismatch", message });
      return;
    }
    if (isConflict(error)) {
      this.actionError.set({ kind: "conflict", message });
      return;
    }
    this.actionError.set({ kind: "error", message });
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
