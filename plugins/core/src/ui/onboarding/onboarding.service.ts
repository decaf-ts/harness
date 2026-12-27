/**
 * @module harness-core/ui/onboarding/onboarding.service
 * @description The state of the onboarding window and the first-start rules: whether Home opens it, where
 * it continues, what is stored, and how it ends.
 * @summary The steps come from the registry of the slot `onboarding.step`, ordered by the `order` of their
 * panels; the window names no plugin. The one owner of "does it show" reads `GeneralSettings.onboarding`
 * once at the start of Home; when it is empty, it asks whether a provider is listed (once per page load).
 * A window is opened as the first run (stores the step shown and then `done`) or reopened (step 1,
 * stores nothing). Whatever fails leads Home, and a refused progress write keeps the service from
 * leading back to the window in the same page load.
 */
import { Injectable, Injector, computed, inject, runInInjectionContext, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { Router } from "@angular/router";
import { Logging } from "@decaf-ts/logging";
import { ONBOARDING_DONE } from "../../shared/constants/general";
import { HarnessPreferencesService } from "../preferences/harness-preferences.service";
import { HARNESS_PROVIDERS_API } from "../preferences/harness-providers-api";
import { DcfHarnessNoticesService } from "../services/notices.service";
import { onboardingSteps } from "./registry";
import type { OnboardingStep } from "./registry";

/** Where Home leads for the first-run onboarding. */
export type OnboardingHomeEntry = "home" | "onboarding";

/** How the window was opened: the first run, or opened again after it ended. */
export type OnboardingMode = "first" | "reopened";

/**
 * @description State of the onboarding window and the first-start rules
 * @summary Which steps exist, which one is shown, and whether a step's gate is working. A step reads it to
 * keep itself inert while its gate works; the window calls the hooks of the step in the injector of its plugin.
 * It also owns whether Home opens the window, the mode of an open window and the progress stored for it.
 * @class DcfHarnessOnboardingService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessOnboardingService {
  private readonly injector = inject(Injector);
  private readonly router = inject(Router, { optional: true });
  private readonly pageIndex = signal(1);
  private readonly modeState = signal<OnboardingMode | null>(null);
  /** Answer to "a provider is listed", kept for this page load; a rejection is kept too. */
  private providersListed: Promise<boolean> | null = null;
  /** A progress write was refused: Home does not lead back to the window in this page load. */
  private blocked = false;

  /** Steps of the window, by the `order` of their panels; a panel of a plugin that is off gives none. */
  readonly steps = onboardingSteps;

  /** One-based page shown. */
  readonly page: Signal<number> = this.pageIndex.asReadonly();

  /** Step shown, or `undefined` when no panel has registered a step. */
  readonly current = computed<OnboardingStep | undefined>(() => this.steps()[this.pageIndex() - 1]);

  /** How the open window runs: first run or reopened; `null` until {@link begin} decides it. */
  readonly mode: Signal<OnboardingMode | null> = this.modeState.asReadonly();

  /** True while the gate (`complete()`) of the step shown works: Back, Next and the content wait. */
  readonly busy = signal(false);

  /**
   * @description Where Home goes: the onboarding window or Home itself
   * @summary Reads `GeneralSettings.onboarding` once at the start of Home, after the preferences loaded.
   * `done` goes Home and asks for no provider; the id of a step opens the window; an empty value asks
   * whether a provider is listed (that answer is remembered for this load of the page), and none opens the
   * window. The window opens by itself only while a step with `required` is registered. Anything unreadable
   * or failed goes Home, and after a refused progress write it never leads back in this page load.
   * @return {Promise<OnboardingHomeEntry>} `"onboarding"` to open the window, `"home"` to stay.
   * @method
   */
  async homeEntry(): Promise<OnboardingHomeEntry> {
    if (this.blocked) return "home";
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      await preferences.loaded;
      if (!preferences.generalLoaded()) return "home";
      await this.injector.get(DcfHarnessNoticesService).ready;
      if (!this.hasRequiredStep()) return "home";
      const progress = preferences.general()?.onboarding ?? "";
      if (progress === ONBOARDING_DONE) return "home";
      if (progress !== "") return "onboarding";
      return (await this.providerListed()) ? "home" : "onboarding";
    } catch {
      return "home";
    }
  }

  /**
   * @description Decides how the window runs, where it starts and stores its first progress
   * @summary First run or reopened is decided here, when the window opens, and does not change after: an
   * install that does not need the onboarding (progress `done`, or empty with a provider listed) is
   * reopened, which stores nothing. A first run continues at the stored step (the first step when no panel
   * has that id) and stores the id of the step shown before the step can act; a refused write blocks the
   * service from leading back to the window in this page load. Whatever fails returns `false`: the window
   * then leaves for Home.
   * @return {Promise<boolean>} `true` when the window may open; `false` when it must leave for Home.
   * @method
   */
  async begin(): Promise<boolean> {
    this.modeState.set(null);
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      await preferences.loaded;
      if (!preferences.generalLoaded()) return false;
      await this.injector.get(DcfHarnessNoticesService).ready;
      const steps = this.steps();
      if (!steps.length) return false;
      const progress = preferences.general()?.onboarding ?? "";
      let mode: OnboardingMode;
      if (progress === ONBOARDING_DONE) mode = "reopened";
      else if (progress !== "") mode = "first";
      else mode = (await this.providerListed()) ? "reopened" : "first";
      let page = 1;
      if (mode === "first") {
        const index = steps.findIndex((step) => step.id === progress);
        page = index >= 0 ? index + 1 : 1;
        const opening = steps[page - 1];
        if (progress !== opening.id) {
          try {
            await preferences.saveGeneral({ onboarding: opening.id });
          } catch {
            this.blocked = true;
            return false;
          }
        }
      }
      this.modeState.set(mode);
      this.show(page);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * @description Stores the id of the step a Next showed, for a first run
   * @summary Reopened windows and Back store nothing. A failure is only logged: the page stays usable.
   * @param {number} page - one-based page shown after the Next move.
   * @return {Promise<void>} resolves once the store settled.
   * @method
   */
  async shownOnNext(page: number): Promise<void> {
    if (this.modeState() !== "first") return;
    const step = this.steps()[page - 1];
    if (!step) return;
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      if ((preferences.general()?.onboarding ?? "") === step.id) return;
      await preferences.saveGeneral({ onboarding: step.id });
    } catch (error) {
      Logging.for("DcfHarnessOnboardingService").warn(
        `the onboarding step could not be stored: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * @description Stores `done` as the end of a first run, before the window leaves
   * @summary A reopened window stores nothing: `done` stays as it is and the call succeeds.
   * @return {Promise<boolean>} `true` when the value is stored (or nothing had to be); `false` when
   * the store was refused and the window has to stay with its text.
   * @method
   */
  async storeDone(): Promise<boolean> {
    if (this.modeState() !== "first") return true;
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      await preferences.saveGeneral({ onboarding: ONBOARDING_DONE });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * @description Calls `closed()` of every step, in the injector of its plugin
   * @summary Runs when the window is left without finishing, when a reopened window leaves by any path,
   * and when a step is cleaned up; a step that throws does not stop the others.
   * @return {void}
   * @method
   */
  closeSteps(): void {
    for (const step of this.steps()) {
      const hooks = step.hooks;
      const injector = step.panel.injector;
      if (!hooks?.closed || !injector) continue;
      try {
        runInInjectionContext(injector, () => hooks.closed!());
      } catch {
        // Leaving must not fail on a step that cannot close.
      }
    }
  }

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
    this.modeState.set(null);
    this.busy.set(false);
  }

  /** Whether a panel with `props.required` is registered: without one the window never opens by itself. */
  private hasRequiredStep(): boolean {
    return this.steps().some((step) => step.props.required === true);
  }

  /** Whether a provider is listed, asked once for this page load; a rejection is remembered too. */
  private providerListed(): Promise<boolean> {
    this.providersListed ??= Promise.resolve()
      .then(() => this.injector.get(HARNESS_PROVIDERS_API).aiProviders())
      .then((list) => Array.isArray(list) && list.length > 0);
    return this.providersListed;
  }
}
