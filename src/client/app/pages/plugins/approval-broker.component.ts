import {
  Component,
  OnDestroy,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import { DatePipe } from "@angular/common";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessApprovalRequest,
  type HarnessApprovalRequestedEvent,
  type HarnessApprovalResolvedEvent,
  type HarnessApprovalTool,
  type HarnessEventStream,
} from "../../services/harness-api.client";
import {
  asError,
  isApprovalCredentialExpired,
  isApprovalUnauthorized,
  isApprovalUnavailable,
  isConflict,
  isNotFound,
} from "../../utils/errors";
import { HarnessApprovalAccessService } from "../../services/harness-approval-access.service";

type SurfaceState = "loading" | "ready" | "disabled" | "error";
type StreamState = "idle" | "connecting" | "live" | "closed" | "error";

interface ApprovalDetails {
  previewDigest?: string;
  diff?: string;
  surfaces?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

function formatValue(value: unknown, maxLength = 2000): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length ? trimmed.slice(0, maxLength) : undefined;
  }
  if (Array.isArray(value)) {
    if (!value.length) return undefined;
    if (value.every((entry) => typeof entry === "string")) {
      return (value as string[]).join(", ");
    }
  }
  try {
    const encoded = JSON.stringify(value, null, 2);
    return encoded.length > maxLength
      ? `${encoded.slice(0, maxLength)}…`
      : encoded;
  } catch {
    return String(value);
  }
}

/**
 * @description Plugin surface listing pending tool approvals and capturing
 * explicit human approval or rejection decisions
 * @summary Loads pending requests from the REST API, follows the live approval
 * SSE stream, and submits decisions with an optional reason.
 * @class ApprovalBrokerComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-approval-broker",
  standalone: true,
  imports: [DatePipe, DecafTranslatePipe],
  styleUrls: ["./plugin-surfaces.scss"],
  template: `
    <section
      class="plugin-surface"
      aria-labelledby="approval-broker-title"
      data-testid="approval-broker"
    >
      <header class="plugin-surface__header">
        <h3 id="approval-broker-title" class="plugin-surface__title">
          {{ "harness.approvals.title" | translate }}
        </h3>
        <p class="plugin-surface__subtitle">
          {{ "harness.approvals.subtitle" | translate }}
        </p>
      </header>

      <div class="plugin-surface__toolbar">
        <span class="plugin-surface__count" aria-live="polite" data-testid="approval-pending-count">
          {{ pending().length }} {{ "harness.approvals.pendingCount" | translate }}
        </span>
        <span
          class="plugin-surface__badge"
          [class.plugin-surface__badge--active]="streamState() === 'live'"
          [class.plugin-surface__badge--warning]="streamState() === 'connecting' || streamState() === 'closed'"
          [class.plugin-surface__badge--error]="streamState() === 'error'"
          data-testid="approval-stream-state"
        >
          {{ "harness.approvals.stream." + streamState() | translate }}
        </span>
        <span class="plugin-surface__spacer"></span>
        <button
          type="button"
          class="plugin-button plugin-button--small"
          [disabled]="state() === 'loading'"
          (click)="refresh()"
        >
          {{ "harness.approvals.refresh" | translate }}
        </button>
      </div>

      @if (approvalAccess.ready()) {
        <p class="plugin-surface__banner" role="status" data-testid="approval-auth-ready">
          {{ "harness.approvals.auth.ready" | translate }}
        </p>
      } @else {
        <section
          class="plugin-surface__banner plugin-surface__banner--warning"
          data-testid="approval-auth-required"
          aria-labelledby="approval-auth-required-title"
        >
          <p id="approval-auth-required-title">{{ "harness.approvals.auth.required" | translate }}</p>
          <div class="plugin-surface__toolbar">
            <label class="plugin-form__label" for="approval-credential-kind">
              {{ "harness.approvals.auth.kindLabel" | translate }}
            </label>
            <select
              id="approval-credential-kind"
              class="plugin-form__input"
              data-testid="approval-credential-kind"
              [value]="approvalAccess.kind()"
              (change)="setCredentialKind($event)"
            >
              <option value="approval-token">{{ "harness.approvals.auth.kind.approvalToken" | translate }}</option>
              <option value="desktop-secret">{{ "harness.approvals.auth.kind.desktopSecret" | translate }}</option>
              <option value="nonce">{{ "harness.approvals.auth.kind.nonce" | translate }}</option>
            </select>
          </div>
          <div class="plugin-surface__toolbar">
            <label class="plugin-form__label" for="approval-credential-input">
              {{ "harness.approvals.auth.credentialLabel" | translate }}
            </label>
            <input
              id="approval-credential-input"
              class="plugin-form__input"
              data-testid="approval-credential-input"
              type="password"
              autocomplete="off"
              [attr.placeholder]="'harness.approvals.auth.credentialPlaceholder' | translate"
              [value]="approvalAccess.value()"
              (input)="setCredentialValue($event)"
            />
            <button
              type="button"
              class="plugin-button plugin-button--small plugin-button--primary"
              data-testid="approval-authenticate"
              [disabled]="!approvalAccess.value().trim() || approvalAccess.state() === 'verifying'"
              (click)="submitCredential()"
            >
              {{ "harness.approvals.auth.submit" | translate }}
            </button>
          </div>
          <p class="plugin-card__desc">{{ "harness.approvals.auth.hint" | translate }}</p>
          @if (approvalAccess.error(); as authFailure) {
            <p class="plugin-surface__state plugin-surface__state--error" role="alert" data-testid="approval-auth-error">
              {{ authFailure.key | translate }}
              @if (authFailure.detail) {
                <span>{{ authFailure.detail }}</span>
              }
            </p>
          }
        </section>
      }

      @if (notice()) {
        <p class="plugin-surface__banner" role="status" aria-live="polite" data-testid="approval-notice">
          {{ notice() | translate }}
        </p>
      }

      @if (error(); as failure) {
        <div class="plugin-surface__state plugin-surface__state--error" role="alert" data-testid="approval-error">
          <span>{{ failure.key | translate }}</span>
          @if (failure.detail) {
            <span>{{ failure.detail }}</span>
          }
          <button type="button" class="plugin-button plugin-button--small" (click)="error.set(null)">
            {{ "harness.approvals.dismiss" | translate }}
          </button>
        </div>
      }

      @if (state() === "loading" && !pending().length) {
        <p class="plugin-surface__state" role="status">
          {{ "harness.approvals.loading" | translate }}
        </p>
      } @else if (state() === "disabled") {
        <div class="plugin-surface__banner" role="status">
          {{ "harness.approvals.disabled" | translate }}
        </div>
      } @else if (state() === "error" && !pending().length) {
        <div class="plugin-surface__state plugin-surface__state--error" role="alert">
          <span>{{ "harness.approvals.errors.load" | translate }}</span>
          <button type="button" class="plugin-button plugin-button--small" (click)="refresh()">
            {{ "harness.approvals.refresh" | translate }}
          </button>
        </div>
      } @else {
        <div class="plugin-list" [attr.role]="pending().length ? 'list' : null">
          @for (request of pending(); track request.id) {
            <article
              class="plugin-list__item plugin-approval__item"
              role="listitem"
              [attr.data-approval-id]="request.id"
              [attr.data-approval-tool]="request.tool"
            >
              <div class="plugin-list__body">
                <h4 class="plugin-list__title">{{ request.tool }}</h4>
                <p class="plugin-list__meta">
                  <span class="plugin-surface__badge plugin-surface__badge--warning">
                    {{ "harness.approvals.pending" | translate }}
                  </span>
                  @if (request.sessionId) {
                    <span>
                      {{ "harness.approvals.session" | translate }}:
                      <code class="plugin-digest">{{ request.sessionId }}</code>
                    </span>
                  }
                  <span>{{ request.createdAt | date: "short" }}</span>
                </p>
                @if (toolFor(request)?.description; as description) {
                  <p class="plugin-list__text">{{ description }}</p>
                }
                @if (details(request); as info) {
                  <div class="plugin-facts">
                    @if (info.previewDigest) {
                      <div class="plugin-fact">
                        <span class="plugin-fact__label">
                          {{ "harness.approvals.previewDigest" | translate }}
                        </span>
                        <span class="plugin-fact__value plugin-digest">{{ info.previewDigest }}</span>
                      </div>
                    }
                    @if (info.surfaces) {
                      <div class="plugin-fact">
                        <span class="plugin-fact__label">
                          {{ "harness.approvals.surfaces" | translate }}
                        </span>
                        <span class="plugin-fact__value">{{ info.surfaces }}</span>
                      </div>
                    }
                    @if (info.diff) {
                      <div class="plugin-fact">
                        <span class="plugin-fact__label">
                          {{ "harness.approvals.diff" | translate }}
                        </span>
                        <span class="plugin-fact__value">{{ info.diff }}</span>
                      </div>
                    }
                  </div>
                }
                <details class="plugin-details">
                  <summary class="plugin-details__summary">
                    {{ "harness.approvals.arguments" | translate }}
                  </summary>
                  <div class="plugin-details__body">
                    <pre class="plugin-code">{{ argumentsText(request) }}</pre>
                    @if (toolFor(request)?.parameters; as parameters) {
                      <pre class="plugin-code">{{ formatParameters(parameters) }}</pre>
                    }
                  </div>
                </details>
              </div>
              <div class="plugin-list__actions plugin-approval__actions">
                <label
                  class="plugin-form__label"
                  [attr.for]="'approval-reason-' + request.id"
                >
                  {{ "harness.approvals.reason" | translate }}
                </label>
                <input
                  class="plugin-form__input"
                  [id]="'approval-reason-' + request.id"
                  type="text"
                  [value]="reasonFor(request.id)"
                  [attr.placeholder]="'harness.approvals.reasonPlaceholder' | translate"
                  (input)="setReason(request.id, $event)"
                />
                <div class="plugin-surface__toolbar">
                  <button
                    type="button"
                    class="plugin-button plugin-button--small plugin-button--primary"
                    [disabled]="!approvalAccess.ready() || busyId() === request.id"
                    [attr.aria-disabled]="!approvalAccess.ready() || busyId() === request.id"
                    [attr.aria-busy]="busyId() === request.id"
                    (click)="respond(request, true)"
                  >
                    {{ "harness.approvals.approve" | translate }}
                  </button>
                  <button
                    type="button"
                    class="plugin-button plugin-button--small plugin-button--danger"
                    [disabled]="!approvalAccess.ready() || busyId() === request.id"
                    [attr.aria-disabled]="!approvalAccess.ready() || busyId() === request.id"
                    [attr.aria-busy]="busyId() === request.id"
                    (click)="respond(request, false)"
                  >
                    {{ "harness.approvals.deny" | translate }}
                  </button>
                </div>
                <p class="plugin-card__desc">{{ "harness.approvals.hint" | translate }}</p>
              </div>
            </article>
          } @empty {
            <p class="plugin-surface__state" data-testid="approval-empty">
              {{ "harness.approvals.empty" | translate }}
            </p>
          }
        </div>
      }
    </section>
  `,
})
export class ApprovalBrokerComponent implements OnInit, OnDestroy {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessApprovalBroker");
  readonly approvalAccess = inject(HarnessApprovalAccessService);
  private stream?: HarnessEventStream;
  private disposed = false;

  readonly state = signal<SurfaceState>("loading");
  readonly pending = signal<HarnessApprovalRequest[]>([]);
  readonly busyId = signal<string | null>(null);
  readonly notice = signal("");
  readonly error = signal<{ key: string; detail?: string } | null>(null);
  readonly streamState = signal<StreamState>("idle");
  readonly tools = signal<Record<string, HarnessApprovalTool>>({});
  readonly reasons = signal<Record<string, string>>({});


  /**
   * @description Loads pending approvals and opens the live approval stream
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
    this.connectStream();
  }


  /**
   * @description Marks the component disposed and aborts the approval stream
   * @return {void}
   * @method
   */
  ngOnDestroy(): void {
    this.disposed = true;
    this.stream?.controller.abort();
    this.stream = undefined;
  }


  /**
   * @description Loads pending approval requests from the REST API
   * @return {Promise<void>} resolves after updating state, or setting disabled/error state.
   * @method
   */
  async load(): Promise<void> {
    this.state.set("loading");
    try {
      const list = await this.api.approvals();
      if (this.disposed) return;
      const loaded = Array.isArray(list) ? list : [];
      this.pending.update((current) => {
        const merged = [...loaded];
        for (const item of current) {
          if (!merged.some((entry) => entry.id === item.id)) merged.push(item);
        }
        return merged;
      });
      this.state.set("ready");
    } catch (error) {
      if (isNotFound(error)) {
        this.state.set("disabled");
        return;
      }
      this.log.error("Failed to load pending approvals", asError(error));
      this.error.set({
        key: "harness.approvals.errors.load",
        detail: asError(error).message,
      });
      this.state.set("error");
    }
  }


  /**
   * @description Clears notices and errors, then reloads pending approvals
   * @return {void}
   * @method
   */
  refresh(): void {
    this.notice.set("");
    this.error.set(null);
    void this.load();
  }


  /**
   * @description Submits an approval decision for a pending request
   * @param {HarnessApprovalRequest} request - approval request being decided.
   * @param {boolean} approved - true to approve, false to reject.
   * @return {Promise<void>} resolves after the decision is submitted and state updated.
   * @method
   */
  async respond(
    request: HarnessApprovalRequest,
    approved: boolean,
  ): Promise<void> {
    if (this.busyId()) return;
    if (!this.approvalAccess.ready()) {
      this.error.set({ key: "harness.approvals.auth.required" });
      return;
    }
    this.busyId.set(request.id);
    this.notice.set("");
    this.error.set(null);
    const reason = this.reasonFor(request.id).trim();
    const body = {
      approved,
      ...(reason ? { reason } : {}),
    };
    const credential = this.approvalAccess.actionCredential();
    try {
      const snapshot = credential
        ? await this.api.respondApproval(request.id, body, { credential })
        : await this.api.respondApproval(request.id, body);
      this.approvalAccess.consume();
      this.removePending(request.id);
      if (snapshot?.tool) this.setTool(request.id, snapshot.tool);
      this.clearReason(request.id);
      this.notice.set(
        approved
          ? "harness.approvals.notice.approved"
          : "harness.approvals.notice.rejected",
      );
    } catch (error) {
      if (isConflict(error)) {
        this.removePending(request.id);
        this.error.set({
          key: "harness.approvals.errors.resolved",
          detail: asError(error).message,
        });
      } else if (isNotFound(error)) {
        this.removePending(request.id);
        this.error.set({
          key: "harness.approvals.errors.missing",
          detail: asError(error).message,
        });
      } else if (isApprovalUnauthorized(error)) {
        this.approvalAccess.invalidate(error);
        this.log.error(
          "Approval decision was rejected as unauthorized",
          asError(error),
        );
        this.error.set({
          key: isApprovalCredentialExpired(error)
            ? "harness.approvals.errors.expired"
            : "harness.approvals.errors.unauthorized",
          detail: asError(error).message,
        });
      } else if (isApprovalUnavailable(error)) {
        this.log.error("Approval channel unavailable", asError(error));
        this.error.set({
          key: "harness.creatorConsole.errors.approval-unavailable",
          detail: asError(error).message,
        });
      } else {
        this.log.error("Failed to submit an approval decision", asError(error));
        this.error.set({
          key: "harness.approvals.errors.respond",
          detail: asError(error).message,
        });
      }
    } finally {
      this.busyId.set(null);
    }
  }

  /**
   * @description Updates the approval credential kind from the selector event
   * @param {Event} event The change event from the credential kind select.
   * @return {void}
   */
  setCredentialKind(event: Event): void {
    this.approvalAccess.setKindFromEvent(event);
  }

  /**
   * @description Updates the approval credential value from the input event
   * @param {Event} event The input event from the credential field.
   * @return {void}
   */
  setCredentialValue(event: Event): void {
    this.approvalAccess.setValueFromEvent(event);
  }

  /**
   * @description Submits and verifies the manually entered approval credential
   * @return {Promise<void>} resolves after the shared access service updates its auth state.
   */
  async submitCredential(): Promise<void> {
    this.notice.set("");
    this.error.set(null);
    await this.approvalAccess.submitCredential();
  }


  /**
   * @description Looks up the tool descriptor cached for an approval request
   * @param {HarnessApprovalRequest} request - approval request to look up.
   * @return {HarnessApprovalTool | undefined} the cached tool descriptor.
   * @method
   */
  toolFor(request: HarnessApprovalRequest): HarnessApprovalTool | undefined {
    return this.tools()[request.id];
  }


  /**
   * @description Formats an approval request's arguments for display
   * @param {HarnessApprovalRequest} request - approval request to format.
   * @return {string} pretty-printed, bounded argument text.
   * @method
   */
  argumentsText(request: HarnessApprovalRequest): string {
    return formatValue(request.args, 4000) ?? "{}";
  }


  /**
   * @description Formats tool parameters for display
   * @param {Record<string, any>} parameters - tool parameter schema/value map.
   * @return {string} pretty-printed, bounded parameter text.
   * @method
   */
  formatParameters(parameters: Record<string, any>): string {
    return formatValue(parameters, 2000) ?? "{}";
  }


  /**
   * @description Extracts creator-specific preview details from approval arguments
   * @param {HarnessApprovalRequest} request - approval request to inspect.
   * @return {ApprovalDetails | null} preview digest, diff, and surfaces, when present.
   * @method
   */
  details(request: HarnessApprovalRequest): ApprovalDetails | null {
    const args: Record<string, unknown> = isRecord(request.args) ? request.args : {};
    const preview: Record<string, unknown> = isRecord(args["preview"])
      ? (args["preview"] as Record<string, unknown>)
      : {};
    const plan: Record<string, unknown> = isRecord(args["plan"])
      ? (args["plan"] as Record<string, unknown>)
      : {};
    const manifest: Record<string, unknown> = isRecord(preview["manifest"])
      ? (preview["manifest"] as Record<string, unknown>)
      : {};
    const previewDigest = firstString(
      args["previewDigest"],
      args["digest"],
      preview["digest"],
      preview["previewDigest"],
      plan["planHash"],
    );
    const surfacesValue =
      args["surfaces"] ??
      args["surface"] ??
      args["capabilities"] ??
      manifest["capabilities"] ??
      args["target"] ??
      args["pluginName"] ??
      args["packageName"];
    const hasDiff =
      args["diff"] !== undefined ||
      args["previewDiff"] !== undefined ||
      args["changes"] !== undefined;
    const diff = hasDiff
      ? formatValue(args["diff"] ?? args["previewDiff"] ?? args["changes"], 1200)
      : undefined;
    const surfaces = formatValue(surfacesValue, 600);
    if (!previewDigest && !diff && !surfaces) return null;
    return {
      ...(previewDigest ? { previewDigest } : {}),
      ...(diff ? { diff } : {}),
      ...(surfaces ? { surfaces } : {}),
    };
  }


  /**
   * @description Returns the draft decision reason for an approval request
   * @param {string} id - approval request id.
   * @return {string} the current draft reason text.
   * @method
   */
  reasonFor(id: string): string {
    return this.reasons()[id] ?? "";
  }


  /**
   * @description Stores the draft decision reason typed for an approval request
   * @param {string} id - approval request id.
   * @param {Event} event - input event carrying the new reason value.
   * @return {void}
   * @method
   */
  setReason(id: string, event: Event): void {
    const value = (event.target as HTMLInputElement | null)?.value ?? "";
    this.reasons.update((current) => ({ ...current, [id]: value }));
  }

  private connectStream(): void {
    if (this.disposed) return;
    if (typeof this.api.startApprovalStream !== "function") {
      this.streamState.set("closed");
      return;
    }
    this.streamState.set("connecting");
    try {
      this.stream = this.api.startApprovalStream({
        onRequested: (event) => this.applyRequested(event),
        onResolved: (event) => this.applyResolved(event),
        onError: (error) => {
          if (this.disposed) return;
          this.streamState.set("error");
          this.log.warn(
            `Approval stream failed: ${asError(error).message}`,
          );
        },
        onClose: () => {
          if (this.disposed) return;
          if (this.streamState() !== "error") this.streamState.set("closed");
        },
      });
      void this.stream.ready.then(
        () => {
          if (!this.disposed) this.streamState.set("live");
        },
        (error: unknown) => {
          if (this.disposed) return;
          this.streamState.set("error");
          this.log.warn(
            `Approval stream could not connect: ${asError(error).message}`,
          );
        },
      );
    } catch (error) {
      this.streamState.set("error");
      this.log.warn(`Approval stream could not start: ${asError(error).message}`);
    }
  }

  private applyRequested(event: HarnessApprovalRequestedEvent): void {
    if (this.disposed) return;
    if (event.tool) this.setTool(event.id, event.tool);
    this.pending.update((current) => {
      const index = current.findIndex((entry) => entry.id === event.request.id);
      if (index < 0) return [...current, event.request];
      const next = [...current];
      next[index] = event.request;
      return next;
    });
    if (this.state() !== "ready") this.state.set("ready");
    this.notice.set("harness.approvals.notice.new");
  }

  private applyResolved(event: HarnessApprovalResolvedEvent): void {
    if (this.disposed) return;
    if (event.tool) this.setTool(event.id, event.tool);
    this.removePending(event.id);
    if (this.state() !== "ready") this.state.set("ready");
    this.notice.set(
      event.decision.approved
        ? "harness.approvals.notice.approved"
        : "harness.approvals.notice.rejected",
    );
  }

  private setTool(id: string, tool: HarnessApprovalTool): void {
    this.tools.update((current) => ({ ...current, [id]: tool }));
  }

  private removePending(id: string): void {
    this.pending.update((current) => current.filter((entry) => entry.id !== id));
  }

  private clearReason(id: string): void {
    this.reasons.update((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }
}
