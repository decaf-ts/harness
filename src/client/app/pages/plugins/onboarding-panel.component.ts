import { Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";

/**
 * @description First-run onboarding for the extensions surfaces
 * @summary A compact, accessible guide that links the operator to the four
 * plugin-backed surfaces (marketplace, creator console, inbox, audit). It is
 * rendered inside the plugins page so onboarding is always reachable, even when
 * a given plugin is disabled.
 * @class OnboardingPanelComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-onboarding-panel",
  standalone: true,
  imports: [DecafTranslatePipe, RouterLink],
  styleUrls: ["./plugin-surfaces.scss"],
  template: `
    @if (hasSteps()) {
      <section class="plugin-card" aria-labelledby="onboarding-title">
        <div class="plugin-card__head">
          <div>
            <h2 class="plugin-card__name" id="onboarding-title">
              {{ "harness.onboarding.title" | translate }}
            </h2>
            <p class="plugin-card__pkg">{{ "harness.onboarding.subtitle" | translate }}</p>
          </div>
        </div>
        <ol class="plugin-steps">
          @if (marketplaceEnabled()) {
            <li class="plugin-steps__item" data-onboarding-surface="marketplace">
              <span class="plugin-steps__n">1</span>
              <div>
                <p class="plugin-steps__title">{{ "harness.onboarding.steps.market.title" | translate }}</p>
                <p class="plugin-steps__detail">{{ "harness.onboarding.steps.market.detail" | translate }}</p>
                <a class="plugin-button plugin-button--small" routerLink="/extensions">
                  {{ "harness.onboarding.steps.market.action" | translate }}
                </a>
              </div>
            </li>
          }
          @if (creatorEnabled()) {
            <li class="plugin-steps__item" data-onboarding-surface="creator">
              <span class="plugin-steps__n">2</span>
              <div>
                <p class="plugin-steps__title">{{ "harness.onboarding.steps.creator.title" | translate }}</p>
                <p class="plugin-steps__detail">{{ "harness.onboarding.steps.creator.detail" | translate }}</p>
                <a class="plugin-button plugin-button--small" routerLink="/creator">
                  {{ "harness.onboarding.steps.creator.action" | translate }}
                </a>
              </div>
            </li>
          }
          @if (inboxEnabled()) {
            <li class="plugin-steps__item" data-onboarding-surface="inbox">
              <span class="plugin-steps__n">3</span>
              <div>
                <p class="plugin-steps__title">{{ "harness.onboarding.steps.inbox.title" | translate }}</p>
                <p class="plugin-steps__detail">{{ "harness.onboarding.steps.inbox.detail" | translate }}</p>
                <a class="plugin-button plugin-button--small" routerLink="/inbox">
                  {{ "harness.onboarding.steps.inbox.action" | translate }}
                </a>
              </div>
            </li>
          }
          @if (auditEnabled()) {
            <li class="plugin-steps__item" data-onboarding-surface="audit">
              <span class="plugin-steps__n">4</span>
              <div>
                <p class="plugin-steps__title">{{ "harness.onboarding.steps.audit.title" | translate }}</p>
                <p class="plugin-steps__detail">{{ "harness.onboarding.steps.audit.detail" | translate }}</p>
                <a class="plugin-button plugin-button--small" routerLink="/audit">
                  {{ "harness.onboarding.steps.audit.action" | translate }}
                </a>
              </div>
            </li>
          }
        </ol>
      </section>
    }
  `,
})
export class OnboardingPanelComponent {
  readonly marketplaceEnabled = input(false);
  readonly creatorEnabled = input(false);
  readonly inboxEnabled = input(false);
  readonly auditEnabled = input(false);

  readonly hasSteps = computed(
    () =>
      this.marketplaceEnabled() ||
      this.creatorEnabled() ||
      this.inboxEnabled() ||
      this.auditEnabled(),
  );
}
