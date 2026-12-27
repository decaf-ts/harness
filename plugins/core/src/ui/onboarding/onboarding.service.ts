/**
 * @module harness-core/ui/onboarding/onboarding.service
 * @description The state of the onboarding window: its steps, the page it shows and how it is left.
 * @summary The steps come from the registry of the slot `onboarding.step`, ordered by the `order` of their
 * panels; the window names no plugin. One window per page load: the component resets the state when it mounts.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { Router } from "@angular/router";
import { onboardingSteps } from "./registry";
import type { OnboardingStep } from "./registry";

/**
 * @description State of the onboarding window
 * @summary Which steps exist, which one is shown, and whether a step's gate is working. A step reads it to
 * keep itself inert while its gate works; the window calls the hooks of the step in the injector of its plugin.
 * @class DcfHarnessOnboardingService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessOnboardingService {
  private readonly router = inject(Router, { optional: true });
  private readonly pageIndex = signal(1);

  /** Steps of the window, by the `order` of their panels; a panel of a plugin that is off gives none. */
  readonly steps = onboardingSteps;

  /** One-based page shown. */
  readonly page: Signal<number> = this.pageIndex.asReadonly();

  /** Step shown, or `undefined` when no panel has registered a step. */
  readonly current = computed<OnboardingStep | undefined>(() => this.steps()[this.pageIndex() - 1]);

  /** True while the gate (`complete()`) of the step shown works: Back, Next and the content wait. */
  readonly busy = signal(false);

  /**
   * @description Moves the window to a page
   * @param {number} page - one-based page shown after a move.
   * @return {void}
   * @method
   */
  show(page: number): void {
    this.pageIndex.set(Math.max(1, page));
  }

  /**
   * @description Leaves the window for an address
   * @param {string} address - address to open; `/home` when a step gives none.
   * @return {Promise<void>} resolves once the router navigated.
   * @method
   */
  async leave(address: string): Promise<void> {
    if (this.router) await this.router.navigateByUrl(address || "/home");
  }

  /**
   * @description Starts the window again from its first page, with no gate working
   * @return {void}
   * @method
   */
  reset(): void {
    this.pageIndex.set(1);
    this.busy.set(false);
  }
}
