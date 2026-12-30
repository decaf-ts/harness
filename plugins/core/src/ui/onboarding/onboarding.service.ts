/**
 * @module harness-core/ui/onboarding/onboarding.service
 * @description The state of the onboarding window and the first-start rules: whether Home opens it, where
 * it continues, what is stored, and how it ends.
 * @summary The steps come from the registry of the slot `onboarding.step`, ordered by the `order` of their
 * panels; the window names no plugin. The one owner of "does it show" reads `GeneralSettings.onboarding`
 * once at the start of Home, as soon as the general settings answer and with a time limit that leads Home;
 * when it is empty, it asks whether a provider is listed (once per page load). A window is opened as the
 * first run (stores the step shown and then `done`) or reopened (step 1, stores nothing). Whatever fails
 * leads Home, and a refused progress write blocks Home from leading back to the window in the same page
 * load. Every opening has a number: a new one closes the steps of the last one, and answers of an earlier
 * opening are dropped. Focus requests are kept here too; the window is the one place that moves the focus.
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

/** A focus request of the step shown: a CSS selector within the window and a number. */
export interface OnboardingFocusRequest {
  readonly selector: string;
  readonly nonce: number;
}

/** Longest Home, or the window start, waits for an answer before going Home. */
export const ONBOARDING_DECISION_TIMEOUT_MS = 3000;

/** Settles with the value, or the fallback when the deadline passes or the promise rejects. */
async function withDeadline<T>(promise: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ONBOARDING_DECISION_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Whether a refused request was the access of a limited device. */
function isForbidden(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status === 403;
}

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
  private readonly openingIndex = signal(0);
  private readonly focusState = signal<OnboardingFocusRequest | null>(null);
  /** Answer to "a provider is listed", kept for this page load; a rejection is kept too. */
  private providersListed: Promise<boolean> | null = null;
  /** A progress write was refused: Home does not lead back to the window in this page load. */
  private blocked = false;
  private focusNonce = 0;

  /** Steps of the window, by the `order` of their panels; a panel of a plugin that is off gives none. */
  readonly steps = onboardingSteps;

  /** One-based page shown. */
  readonly page: Signal<number> = this.pageIndex.asReadonly();

  /** Step shown, or `undefined` when no panel has registered a step. */
  readonly current = computed<OnboardingStep | undefined>(() => this.steps()[this.pageIndex() - 1]);

  /** How the open window runs: first run or reopened; `null` until {@link begin} decides it. */
  readonly mode: Signal<OnboardingMode | null> = this.modeState.asReadonly();

  /**
   * Number of the opening in progress: it changes when a new opening starts and when the window ends.
   * A step compares it with the value it started with to drop answers of an earlier opening.
   */
  readonly opening: Signal<number> = this.openingIndex.asReadonly();

  /** Last focus request of the step shown; the window moves the focus on each new `nonce`. */
  readonly focusRequest: Signal<OnboardingFocusRequest | null> = this.focusState.asReadonly();

  /** True while the gate (`complete()`) of the step shown works: Back, Next and the content wait. */
  readonly busy = signal(false);

  /**
   * @description Where Home goes: the onboarding window or Home itself
   * @summary Reads `GeneralSettings.onboarding` as soon as the general settings answer. `done` goes Home
   * at once and asks for no provider; the id of a step opens the window; an empty value asks whether a
   * provider is listed (remembered for this load), and none opens the window. The window opens by itself
   * only while a step with `required` is registered. Anything unreadable or failed, or an answer that
   * takes longer than {@link ONBOARDING_DECISION_TIMEOUT_MS}, goes Home; after a refused progress write
   * it never leads back in this page load.
   * @return {Promise<OnboardingHomeEntry>} `"onboarding"` to open the window, `"home"` to stay.
   * @method
   */
  async homeEntry(): Promise<OnboardingHomeEntry> {
    if (this.blocked) return "home";
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      const general = await withDeadline(preferences.generalReady.then(() => true, () => false), false);
      if (!general || !preferences.generalLoaded()) return "home";
      const progress = preferences.general()?.onboarding ?? "";
      if (progress === ONBOARDING_DONE) return "home";
      const notices = this.injector.get(DcfHarnessNoticesService);
      const ready = await withDeadline(notices.ready.then(() => true, () => false), false);
      if (!ready || !this.hasRequiredStep()) return "home";
      if (progress !== "") return "onboarding";
      const listed = await withDeadline(this.providerListed(), null);
      if (listed === null) return "home";
      return listed ? "home" : "onboarding";
    } catch {
      return "home";
    }
  }

  /**
   * @description Whether a first run is still waiting when the general settings answer late
   * @summary Used by the guard of Home after a first decision went Home without an answer: waits for
   * the general settings, then for the plugin statuses, and returns `true` only for a first run
   * (nothing stored and no provider listed). A stored value, including `done`, never opens; a
   * failure or timeout never opens. The caller checks that the person is still on Home and has
   * touched nothing before navigating.
   * @return {Promise<boolean>} `true` when a first run may still open the window.
   * @method
   */
  async lateFirstRun(): Promise<boolean> {
    if (this.blocked) return false;
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      const general = await preferences.generalReady.then(() => true, () => false);
      if (!general || this.blocked || !preferences.generalLoaded()) return false;
      if ((preferences.general()?.onboarding ?? "") !== "") return false;
      const notices = this.injector.get(DcfHarnessNoticesService);
      const ready = await notices.ready.then(() => true, () => false);
      if (!ready || this.blocked || !this.hasRequiredStep()) return false;
      const listed = await withDeadline(this.providerListed(), null);
      return listed === false && !this.blocked;
    } catch {
      return false;
    }
  }

  /**
   * @description Decides how the window runs, where it starts and stores its first progress
   * @summary A new opening starts here: the steps of the last opening are closed and the opening number
   * changes. First run or reopened is decided here, and does not change after: an install that does not
   * need the onboarding (progress `done`, or empty with a provider listed) is reopened, which stores
   * nothing. A first run continues at the stored step (the first step when no panel has that id) and
   * stores the id of the step shown before the step can act; a refused write blocks the service from
   * leading back to the window in this page load. Whatever fails or takes too long returns `false`: the
   * window then leaves for Home.
   * @return {Promise<boolean>} `true` when the window may open; `false` when it must leave for Home.
   * @method
   */
  async begin(): Promise<boolean> {
    const opening = this.startOpening();
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      const general = await withDeadline(preferences.generalReady.then(() => true, () => false), false);
      if (!general || opening !== this.openingIndex() || !preferences.generalLoaded()) return false;
      const notices = this.injector.get(DcfHarnessNoticesService);
      const ready = await withDeadline(notices.ready.then(() => true, () => false), false);
      if (!ready || opening !== this.openingIndex()) return false;
      const steps = this.steps();
      if (!steps.length) return false;
      const progress = preferences.general()?.onboarding ?? "";
      let mode: OnboardingMode;
      if (progress === ONBOARDING_DONE) mode = "reopened";
      else if (progress !== "") mode = "first";
      else {
        const listed = await withDeadline(this.providerListed(), null);
        if (opening !== this.openingIndex()) return false;
        if (listed === null) return false;
        mode = listed ? "reopened" : "first";
      }
      let page = 1;
      if (mode === "first") {
        const index = steps.findIndex((step) => step.id === progress);
        page = index >= 0 ? index + 1 : 1;
        const first = steps[page - 1];
        try {
          await preferences.saveGeneral({ onboarding: first.id });
        } catch {
          this.blocked = true;
          return false;
        }
        if (opening !== this.openingIndex()) return false;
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
   * @summary Reopened windows and Back store nothing. A 403 from a limited device blocks Home from
   * leading back to the window in this page load; other failures are only logged and the page stays usable.
   * @param {number} page - one-based page shown after the Next move.
   * @return {Promise<void>} resolves once the store settled.
   * @method
   */
  async shownOnNext(page: number): Promise<void> {
    if (this.modeState() !== "first") return;
    const opening = this.openingIndex();
    const step = this.steps()[page - 1];
    if (!step) return;
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      if ((preferences.general()?.onboarding ?? "") === step.id) return;
      await preferences.saveGeneral({ onboarding: step.id });
    } catch (error) {
      if (isForbidden(error) && opening === this.openingIndex()) this.blocked = true;
      Logging.for("DcfHarnessOnboardingService").warn(
        `the onboarding step could not be stored: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * @description Stores `done` as the end of a first run, before the window leaves
   * @summary A reopened window stores nothing: `done` stays as it is and the call succeeds. A 403 from a
   * limited device never holds the person: the window still leaves and Home does not open the window
   * again in this page load. Any other refusal returns `false` and keeps the page with its text.
   * @return {Promise<boolean>} `true` when the value is stored (or nothing had to be); `false` when
   * the store was refused and the window has to stay with its text.
   * @method
   */
  async storeDone(): Promise<boolean> {
    if (this.modeState() !== "first") return true;
    const opening = this.openingIndex();
    try {
      const preferences = this.injector.get(HarnessPreferencesService);
      await preferences.saveGeneral({ onboarding: ONBOARDING_DONE });
      return true;
    } catch (error) {
      if (isForbidden(error)) {
        if (opening === this.openingIndex()) this.blocked = true;
        return true;
      }
      return false;
    }
  }

  /**
   * @description Calls `closed()` of every step, in the injector of its plugin
   * @summary Runs when the window is left without finishing, when a reopened window leaves by any path,
   * when a new opening starts and when a step is cleaned up; a step that throws does not stop the others.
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
   * @description Asks the window to move the focus to an element of the step shown
   * @summary The step names a CSS selector within the window; the window focuses it on the next render.
   * @param {string} selector - CSS selector of the element to focus, inside the window.
   * @return {void}
   * @method
   */
  requestFocus(selector: string): void {
    if (!selector) return;
    this.focusState.set({ selector, nonce: ++this.focusNonce });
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
   * @description Leaves the window for an address, replacing the window in the history
   * @summary Replacing the page destroys the window, so the next opening starts anew whatever the
   * route strategy keeps alive.
   * @param {string} address - address to open; `/home` when a step gives none.
   * @return {Promise<void>} resolves once the router navigated.
   * @method
   */
  async leave(address: string): Promise<void> {
    if (this.router) await this.router.navigateByUrl(address || "/home", { replaceUrl: true });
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
    this.focusState.set(null);
  }

  /** Starts a new opening: closes the steps of the last one, clears the state and bumps the opening number. */
  private startOpening(): number {
    if (this.openingIndex() > 0) this.closeSteps();
    this.pageIndex.set(1);
    this.modeState.set(null);
    this.busy.set(false);
    this.focusState.set(null);
    this.openingIndex.update((value) => value + 1);
    return this.openingIndex();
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
