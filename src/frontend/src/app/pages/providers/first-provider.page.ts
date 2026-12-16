import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import {
  HarnessProviderManagerComponent,
  HarnessUiApi,
  harnessErrorMessage,
  type HarnessProviderDraft,
  type HarnessProviderWriteRequest,
} from "@decaf-ts/for-angular/harness-ui";
import { Logging } from "@decaf-ts/logging";
import { firstValueFrom } from "rxjs";
import { HarnessApiClient } from "../../services/harness-api.client";

/**
 * @description Lifecycle state of the first-open provider screen.
 * @summary `"checking"` probes plugin and provider records, `"needs-provider"`
 * shows the setup flow, `"error"` shows a retryable load failure, and
 * `"redirecting"` navigates onward to `/chat`.
 * @typedef {("checking"|"needs-provider"|"error"|"redirecting")} FirstProviderState
 * @category Client
 */
type FirstProviderState = "checking" | "needs-provider" | "error" | "redirecting";

/**
 * @description First-open provider setup page (`ngx-harness-first-provider-page`).
 * @summary Shown at the empty root route when no provider is configured. It
 * probes the `providers` plugin and persisted provider records: when providers
 * exist or the plugin is unavailable/not found it redirects to `/chat`, and
 * otherwise it renders the actionable four-step first-run guide with the
 * `pdm.ai` provider preset pre-filled. Configuring a provider creates it
 * (accepting a raw API key once), sets its default model, and redirects to
 * `/chat` with `providerConfigured`.
 * @class FirstProviderPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-first-provider-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecafTranslatePipe, HarnessProviderManagerComponent, RouterLink],
  template: `
    <section class="first-provider" data-testid="first-provider-screen">
      @switch (state()) {
        @case ("checking") {
          <p class="first-provider__status" role="status">
            {{ "harness.firstProvider.checking" | translate }}
          </p>
        }
        @case ("error") {
          <div class="first-provider__error" role="alert" data-testid="first-provider-load-error">
            <h1>{{ "harness.firstProvider.title" | translate }}</h1>
            <p>{{ loadError() }}</p>
            <button type="button" class="first-provider__button" (click)="check()">
              {{ "harness.common.retry" | translate }}
            </button>
          </div>
        }
        @default {
          <header class="first-provider__header">
            <p class="first-provider__eyebrow" data-testid="first-provider-step">
              {{ "harness.firstProvider.step" | translate }}
            </p>
            <h1 class="first-provider__title">
              {{ "harness.firstProvider.title" | translate }}
            </h1>
            <p class="first-provider__subtitle">
              {{ "harness.firstProvider.subtitle" | translate }}
            </p>
          </header>

          <ol class="first-provider__flow" aria-label="First-open steps">
            <li>
              <button
                type="button"
                class="first-provider__step first-provider__step--active"
                data-testid="first-provider-step-provider"
                aria-current="step"
                (click)="startProviderSetup()"
              >
                <span class="first-provider__step-text">
                  {{ "harness.firstProvider.steps.provider" | translate }}
                </span>
                <span class="first-provider__step-cta">
                  {{ "harness.firstProvider.actions.provider" | translate }}
                </span>
              </button>
            </li>
            <li>
              <a
                class="first-provider__step"
                data-testid="first-provider-step-project"
                routerLink="/projects"
              >
                <span class="first-provider__step-text">
                  {{ "harness.firstProvider.steps.project" | translate }}
                </span>
                <span class="first-provider__step-cta">
                  {{ "harness.firstProvider.actions.project" | translate }}
                </span>
              </a>
            </li>
            <li>
              <a
                class="first-provider__step"
                data-testid="first-provider-step-workspace"
                routerLink="/workspaces"
              >
                <span class="first-provider__step-text">
                  {{ "harness.firstProvider.steps.workspace" | translate }}
                </span>
                <span class="first-provider__step-cta">
                  {{ "harness.firstProvider.actions.workspace" | translate }}
                </span>
              </a>
            </li>
            <li>
              <a
                class="first-provider__step"
                data-testid="first-provider-step-session"
                routerLink="/workspaces"
              >
                <span class="first-provider__step-text">
                  {{ "harness.firstProvider.steps.session" | translate }}
                </span>
                <span class="first-provider__step-cta">
                  {{ "harness.firstProvider.actions.session" | translate }}
                </span>
              </a>
            </li>
          </ol>

          <ngx-decaf-harness-provider-manager
            data-testid="first-provider-manager"
            [records]="[]"
            [autoOpen]="true"
            [requireCredential]="true"
            [initialDraft]="preset"
            [successMessage]="success()"
            [submitError]="submitError()"
            [busyId]="busyId()"
            (create)="configure($event)"
          />
        }
      }
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        overflow: auto;
        color: var(--dcf-alias-text-primary, CanvasText);
      }
      .first-provider {
        display: flex;
        flex-direction: column;
        gap: var(--dcf-alias-space-4, 1rem);
        max-width: 760px;
        margin: 0 auto;
        padding: var(--dcf-alias-space-5, 1.5rem) var(--dcf-alias-space-4, 1rem);
      }
      .first-provider__header {
        display: flex;
        flex-direction: column;
        gap: var(--dcf-alias-space-2, 0.5rem);
      }
      .first-provider__eyebrow {
        margin: 0;
        font-size: 0.75rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--dcf-alias-brand-primary, Highlight);
      }
      .first-provider__title {
        margin: 0;
        font-size: 1.5rem;
        line-height: 1.2;
      }
      .first-provider__subtitle,
      .first-provider__status {
        margin: 0;
        color: var(--dcf-alias-text-secondary, color-mix(in srgb, CanvasText 78%, Canvas));
        font-size: 0.9rem;
      }
      .first-provider__flow {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: var(--dcf-alias-space-2, 0.5rem);
        margin: 0;
        padding: 0;
        list-style: none;
        counter-reset: step;
      }
      .first-provider__flow li {
        position: relative;
        display: flex;
        counter-increment: step;
      }
      .first-provider__flow li::before {
        content: counter(step);
        position: absolute;
        inset-inline-start: 0.65rem;
        top: 0.75rem;
        z-index: 1;
        display: grid;
        place-items: center;
        width: 1.15rem;
        height: 1.15rem;
        border-radius: 999px;
        background: var(--dcf-alias-brand-soft, color-mix(in srgb, Highlight 16%, transparent));
        color: var(--dcf-alias-brand-primary, Highlight);
        font-size: 0.7rem;
        font-weight: 700;
        pointer-events: none;
      }
      .first-provider__step {
        display: flex;
        flex: 1;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.15rem;
        width: 100%;
        padding: 0.5rem 0.65rem 0.5rem 2.25rem;
        border: 1px solid var(--dcf-alias-border-default, color-mix(in srgb, CanvasText 14%, transparent));
        border-radius: var(--dcf-alias-radius-md, 0.625rem);
        background: var(--dcf-alias-surface-layer-1, Canvas);
        color: inherit;
        font: inherit;
        font-size: 0.78rem;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
      }
      .first-provider__step:hover {
        border-color: var(--dcf-alias-brand-primary, Highlight);
      }
      .first-provider__step:focus-visible {
        outline: 2px solid var(--dcf-alias-border-focus, Highlight);
        outline-offset: 2px;
      }
      .first-provider__step--active {
        border-color: var(--dcf-alias-brand-primary, Highlight);
        background: var(--dcf-alias-brand-soft, color-mix(in srgb, Highlight 10%, Canvas));
      }
      .first-provider__step-text {
        font-weight: 650;
        line-height: 1.3;
      }
      .first-provider__step-cta {
        color: var(--dcf-alias-text-secondary, color-mix(in srgb, CanvasText 78%, Canvas));
        font-size: 0.7rem;
        line-height: 1.25;
      }
      .first-provider__error {
        display: flex;
        flex-direction: column;
        gap: var(--dcf-alias-space-2, 0.5rem);
        padding: var(--dcf-alias-space-4, 1rem);
        border: 1px solid var(--dcf-alias-state-danger, ActiveText);
        border-radius: var(--dcf-alias-radius-lg, 0.875rem);
      }
      .first-provider__button {
        align-self: flex-start;
        min-height: 36px;
        padding: 0 var(--dcf-alias-space-3, 0.75rem);
        border: 1px solid var(--dcf-alias-border-default, color-mix(in srgb, CanvasText 16%, transparent));
        border-radius: var(--dcf-alias-radius-md, 0.625rem);
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
      }
      .first-provider__button:focus-visible {
        outline: 2px solid var(--dcf-alias-border-focus, Highlight);
        outline-offset: 2px;
      }
    `,
  ],
})
export class FirstProviderPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly providers = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly log = Logging.for("HarnessFirstProviderPage");

  /** Reference to the embedded provider manager form. */
  readonly manager = viewChild(HarnessProviderManagerComponent);

  /** Current screen lifecycle state. */
  readonly state = signal<FirstProviderState>("checking");
  /** Error message shown when the provider probe fails. */
  readonly loadError = signal<string | null>(null);
  /** Inline error from the last failed provider creation or default update. */
  readonly submitError = signal<string | null>(null);
  /** Success message passed to the provider manager after creation. */
  readonly success = signal<string | null>(null);
  /** Provider id whose creation request is in flight, or `null`. */
  readonly busyId = signal<string | null>(null);

  /** Preset fields used to seed the add-provider form with `pdm.ai`. */
  readonly preset: Partial<HarnessProviderDraft> = {
    id: "pdm.ai",
    label: "pdm.ai",
    baseUrl: "https://router.ai.pdmfc.com/v1",
    enabled: true,
  };

  /**
   * @description Angular lifecycle hook that starts the provider probe.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    void this.check();
  }

  /**
   * @description Open the provider form with the `pdm.ai` preset and focus it.
   * @summary Opens the embedded manager's add form when closed, clears prior
   * status messages, and focuses the provider id input after the view update.
   * @returns {void}
   * @method
   */
  startProviderSetup(): void {
    const manager = this.manager();
    if (!manager) return;
    if (!manager.formOpen()) manager.startAdd(this.preset);
    this.submitError.set(null);
    this.success.set(null);
    setTimeout(() => {
      const input = this.host.nativeElement.querySelector(
        '[data-testid="provider-form-id"]',
      ) as HTMLElement | null;
      input?.scrollIntoView({ block: "nearest" });
      input?.focus();
    }, 0);
  }

  /**
   * @description Decide whether the first-open screen must be shown.
   * @summary Redirects to `/chat` when the `providers` plugin is disabled, the
   * provider endpoint returns 404, or at least one provider record exists;
   * otherwise shows the setup flow. Other load failures show the retryable
   * error state.
   * @returns {Promise<void>} resolves after the state transition or redirect.
   * @method
   */
  async check(): Promise<void> {
    this.state.set("checking");
    this.loadError.set(null);
    const enabled = await this.api.isPluginEnabled("providers");
    if (!enabled) {
      this.state.set("redirecting");
      await this.router.navigateByUrl("/chat", { replaceUrl: true });
      return;
    }
    try {
      const records = await firstValueFrom(this.providers.providerRecords());
      if (Array.isArray(records) && records.length > 0) {
        this.state.set("redirecting");
        await this.router.navigateByUrl("/chat", { replaceUrl: true });
        return;
      }
      this.state.set("needs-provider");
    } catch (error: unknown) {
      const message = harnessErrorMessage(error);
      if (/HTTP 404/.test(message)) {
        this.state.set("redirecting");
        await this.router.navigateByUrl("/chat", { replaceUrl: true });
        return;
      }
      this.loadError.set(message);
      this.state.set("error");
    }
  }

  /**
   * @description Create the first provider, set it as default, and continue.
   * @summary Submits the create request once, selects the created provider's
   * default or first model as the global default when available, then
   * redirects to `/chat`. A default-selection failure keeps the user on the
   * page with the provider saved note and an inline error.
   * @param {HarnessProviderWriteRequest} request - validated provider form data.
   * @returns {void}
   * @method
   */
  configure(request: HarnessProviderWriteRequest): void {
    if (this.busyId()) return;
    this.busyId.set(request.id);
    this.submitError.set(null);
    this.success.set(null);
    void firstValueFrom(this.providers.createProvider(request))
      .then(async (created) => {
        const model = created.defaultModel || created.models[0] || "";
        if (model) {
          try {
            await firstValueFrom(
              this.providers.setProviderDefault({
                provider: created.id,
                model,
              }),
            );
          } catch (error: unknown) {
            const message = harnessErrorMessage(error);
            this.success.set(
              `Provider “${created.label || created.id}” configured${
                created.hasCredential ? " with an encrypted credential" : ""
              }.`,
            );
            this.submitError.set(
              `Provider saved, but the default model could not be set: ${message}`,
            );
            this.log.warn(`First provider default failed: ${message}`);
            return;
          }
        }
        this.success.set(
          `Provider “${created.label || created.id}” configured${
            created.hasCredential ? " with an encrypted credential" : ""
          } and set as default.`,
        );
        this.state.set("redirecting");
        await this.router.navigate(["/chat"], {
          queryParams: { providerConfigured: created.id },
          replaceUrl: true,
        });
      })
      .catch((error: unknown) => {
        const message = harnessErrorMessage(error);
        this.submitError.set(message);
        this.log.warn(`First provider setup failed: ${message}`);
      })
      .finally(() => this.busyId.set(null));
  }
}
