/**
 * @module harness-core/ui/components/onboarding/onboarding
 * @description The onboarding window: brand, the library wizard with one page per step panel, language and
 * theme below the card.
 * @summary It names no plugin: the pages come from the slot `onboarding.step` through
 * {@link DcfHarnessOnboardingService}, and the wizard mounts each step with the injector of its plugin through
 * a small host. Next asks the gate (`complete()`) of the step once, keeps the page while it waits, with the
 * content inert, and moves only when it answers `true`. The window mounts the wizard only after the general
 * settings, the first list of plugins and the panels are there.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  afterRenderEffect,
  computed,
  inject,
  input,
  runInInjectionContext,
  signal,
  untracked,
} from "@angular/core";
import { FormArray, FormGroup } from "@angular/forms";
import {
  CRUD_WIZARD_PAGE_CHANGE_HANDLER,
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCrudWizardComponent,
  DcfIconComponent,
  DcfSpinnerComponent,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { ICrudWizardPageEvent } from "@decaf-ts/for-angular";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NavigationEnd, Router } from "@angular/router";
import {
  DcfHarnessMenuComponent,
  type IHarnessMenuItem,
} from "../menu/public-api";
import { DcfHarnessNoticesService } from "../../services/notices.service";
import { HarnessPreferencesService } from "../../preferences/harness-preferences.service";
import { DcfHarnessOnboardingService } from "../../onboarding/onboarding.service";
import type {
  OnboardingStepAction,
  OnboardingStepStatus,
} from "../../onboarding/types";
import { DcfHarnessOnboardingStepHostComponent } from "./step-host.component";
import type { IHarnessOnboardingTheme } from "./theme";
import { harnessOnboardingTheme, onboardingWizardTheme } from "./theme";

/** Selector of the host that mounts the content of a step, by `tag` of the wizard child definition. */
const STEP_HOST_TAG = "ngx-decaf-harness-onboarding-step-host";

/** Address the window opens when it finishes or skips without an address of its own. */
const DEFAULT_LEAVE_ADDRESS = "/home";

/** Address of "Back to Settings", the way out of a reopened window. */
const RETURN_TO_SETTINGS_ADDRESS = "/settings/general";

/** Menu open below the card, if any. */
type OpenMenu = "language" | null;

/**
 * @description Onboarding window (`ngx-decaf-harness-onboarding`)
 * @class DcfHarnessOnboardingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-onboarding",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfCrudWizardComponent,
    DcfIconComponent,
    DcfSpinnerComponent,
    TranslatePipe,
    DcfHarnessMenuComponent,
  ],
  templateUrl: "./onboarding.component.html",
  styleUrl: "./onboarding.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessOnboardingComponent implements OnInit {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessOnboardingTheme>>();

  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessOnboardingTheme>(() =>
    mergeTheme<IHarnessOnboardingTheme>(harnessOnboardingTheme, this.theme())
  );

  private readonly onboarding = inject(DcfHarnessOnboardingService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly notices = inject(DcfHarnessNoticesService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Language the application shows now, kept in step with the translations. */
  private readonly translatedLang = signal<"en" | "pt">("en");

  private readonly loaded = signal(false);
  /** Menu shown below the card. */
  protected readonly openMenu = signal<OpenMenu>(null);
  /** True once the window left for another page: `closed()` of the step is then not called again. */
  private leaving = false;
  /** Whether the window is on screen for the opening in progress. */
  private active = false;
  /** Whether the route moved away without destroying this window: the next entry starts it again. */
  private cached = false;
  /** Number of the last start; an answer of an earlier start is ignored. */
  private startNumber = 0;
  /** Last focus request applied by the window. */
  private appliedFocus = 0;
  /** True while the gate of the step works: a second call is ignored. */
  private completing = false;
  /** True while the window finishes or skips: a second press is ignored. */
  private finishing = false;
  /** The last step already passed its gate in this page: the next press only retries what is missing. */
  private endReady = false;

  /**
   * Class of the host the wizard child tag names. Kept by name so the production build, which drops classes nobody
   * reads, keeps it for the tag the wizard renders.
   */
  protected readonly stepHost = DcfHarnessOnboardingStepHostComponent;
  /** Page the wizard starts at: the stored step to continue at, or the first. */
  protected readonly page = this.onboarding.page;
  /** Whether the window was opened again after the onboarding ended: step 1, "Back to Settings". */
  protected readonly reopened = computed(() => this.onboarding.mode() === "reopened");
  /** Whether the end of the onboarding could not be stored and the window stays with its text. */
  protected readonly endError = signal(false);
  /** Whether the last language choice could not be stored. */
  protected readonly languageError = signal(false);
  /** Steps of the window, ordered by their panels. */
  protected readonly steps = this.onboarding.steps;
  /** Step shown now. */
  protected readonly current = this.onboarding.current;
  /** Whether the gate of the step works. */
  protected readonly busy = this.onboarding.busy;
  /** Whether the wizard can mount: settings, statuses and panels are there and a step exists. */
  protected readonly ready = computed(() => this.loaded() && this.steps().length > 0);
  /** Brand name of the application, or its name from the application texts. */
  protected readonly brand = computed(() => this.preferences.branding().harnessName.trim() || "shell.menuActions.brand");
  /** Logo of the application, or the icon of the library. */
  protected readonly logo = computed(() => this.preferences.logoUrl() ?? "assets/images/decaf-logo-icon.svg");
  /** Titles and descriptions of the pages, translated by the wizard. */
  protected readonly titles = computed(() =>
    this.steps().map((step) => ({ title: step.title, description: step.description }))
  );
  /** Theme of the wizard for the page shown. */
  protected readonly wizardTheme = computed(() => onboardingWizardTheme(this.onboarding.page()));
  /** Translation prefix of the wizard button labels, as the step configures it. */
  protected readonly wizardLocale = computed(() => {
    const step = this.current();
    const hooks = step?.hooks;
    const injector = step?.panel.injector;
    if (!hooks?.locale || !injector) return "onboarding.wizard";
    return runInInjectionContext(injector, () => hooks.locale!()()) ?? "onboarding.wizard";
  });
  /** One empty form group per page: the wizard validates it and the steps validate themselves. */
  protected readonly parentForm = computed(
    () => new FormArray(this.steps().map(() => new FormGroup({})))
  );
  /** One host child per page, which mounts its step with the injector of the step's plugin. */
  protected readonly wizardChildren = computed(() =>
    this.steps().map((_step, index) => ({
      tag: STEP_HOST_TAG,
      props: { page: index + 1 },
    }))
  );
  /** Handlers of the wizard: the gate of Next. */
  protected readonly handlers = computed(() => ({
    [CRUD_WIZARD_PAGE_CHANGE_HANDLER]: (): Promise<boolean> => this.complete(),
  }));
  /** Extra button of the step shown, or `null`. */
  protected readonly action = computed<OnboardingStepAction | null>(() => {
    const step = this.current();
    const hooks = step?.hooks;
    const injector = step?.panel.injector;
    if (!hooks?.action || !injector) return null;
    return runInInjectionContext(injector, () => hooks.action!()()) ?? null;
  });
  /** Status line of the step shown, or `null`. */
  protected readonly status = computed<OnboardingStepStatus | null>(() => {
    const step = this.current();
    const hooks = step?.hooks;
    const injector = step?.panel.injector;
    if (!hooks?.status || !injector) return null;
    return runInInjectionContext(injector, () => hooks.status!()()) ?? null;
  });
  /** Language of the interface: the stored one, else the one the application shows. */
  protected readonly language = computed<"en" | "pt">(() => {
    const chosen = this.preferences.general()?.language;
    const active = chosen || this.translatedLang();
    return active === "pt" ? "pt" : "en";
  });
  /** Name of the language shown, in that language. */
  protected readonly languageName = computed(() =>
    this.language() === "pt" ? "Português" : "English"
  );
  /** Rows of the language menu. */
  protected readonly languageItems = computed<readonly IHarnessMenuItem[]>(() => [
    { id: "en", label: "English", literal: true, checked: this.language() === "en" },
    { id: "pt", label: "Português", literal: true, checked: this.language() === "pt" },
  ]);
  /** Class string of the region for actions. */
  protected readonly actionsClass = computed(() => {
    const theme = this.resolvedTheme();
    return [
      theme.actions,
      ...(this.current()?.props?.skippable ? [theme.actionsEnd] : []),
      ...(this.action() ? [theme.actionsExtra] : []),
    ].join(" ");
  });

  constructor() {
    this.translatedLang.set(this.translate.currentLang === "pt" ? "pt" : "en");
    const language = this.translate.onLangChange?.subscribe(({ lang }) =>
      this.translatedLang.set(lang === "pt" ? "pt" : "en")
    );
    this.destroyRef.onDestroy(() => language?.unsubscribe());
    this.destroyRef.onDestroy(() => this.closed());
    const navigation = this.router?.events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      const path = (event.urlAfterRedirects || "/").split(/[?#]/)[0] || "/";
      if (path === "/onboarding") {
        if (this.cached) {
          this.cached = false;
          this.enter();
        }
        return;
      }
      if (!this.active && !this.leaving) {
        // A component kept alive while another page shows is a cache for the next opening.
        this.cached = true;
        return;
      }
      const wasActive = this.active;
      this.active = false;
      this.cached = true;
      if (wasActive && !this.leaving) this.onboarding.closeSteps();
    });
    this.destroyRef.onDestroy(() => navigation?.unsubscribe());
    afterRenderEffect(() => {
      const request = this.onboarding.focusRequest();
      if (!request || request.nonce === this.appliedFocus) return;
      this.appliedFocus = request.nonce;
      untracked(() => this.applyFocus(request.selector));
    });
  }

  ngOnInit(): void {
    this.enter();
  }

  /** Starts the window for a new opening, whatever a previous one left behind. */
  private enter(): void {
    this.leaving = false;
    this.active = true;
    this.onboarding.reset();
    this.openMenu.set(null);
    this.endReady = false;
    this.endError.set(false);
    this.languageError.set(false);
    this.loaded.set(false);
    void this.loading();
  }

  /** Decides the mode and starting page and stores the first progress; a failure leaves for Home. */
  private async loading(): Promise<void> {
    const number = ++this.startNumber;
    const opened = await this.onboarding.begin();
    if (number !== this.startNumber) return;
    if (!opened) {
      this.leaving = true;
      this.active = false;
      await this.onboarding.leave(DEFAULT_LEAVE_ADDRESS);
      return;
    }
    this.loaded.set(true);
  }

  /**
   * Gate of Next: calls `complete()` of the step shown once, in the injector of its plugin.
   * @return {Promise<boolean>} true when the page may move; `false` and a rejection keep it.
   */
  protected complete(): Promise<boolean> {
    // The last step already passed its gate and only the end could not be stored: try only that.
    if (this.endReady) return Promise.resolve(true);
    const step = this.current();
    const hooks = step?.hooks;
    if (!step || !hooks?.complete) return Promise.resolve(true);
    if (this.completing) return Promise.resolve(false);
    this.completing = true;
    const focusBefore = this.onboarding.focusRequest()?.nonce ?? 0;
    let kept = false;
    this.onboarding.busy.set(true);
    const injector = step.panel.injector;
    let answered: Promise<boolean>;
    try {
      answered = Promise.resolve(
        injector ? runInInjectionContext(injector, () => hooks.complete()) : hooks.complete()
      );
    } catch {
      this.completing = false;
      this.onboarding.busy.set(false);
      return Promise.resolve(false);
    }
    return answered
      .then(
        (ok) => ok === true,
        () => false
      )
      .then((ok) => {
        if (ok && this.isLastPage()) this.endReady = true;
        if (!ok) kept = true;
        return ok;
      })
      .finally(() => {
        this.completing = false;
        this.onboarding.busy.set(false);
        if (kept) this.restoreFocus(focusBefore);
      });
  }

  /** A page was shown after a move: the first run stores the id of each page Next shows, never Back. */
  protected onPageEvent(event: ICrudWizardPageEvent): void {
    if (event.completed) return;
    this.endReady = false;
    this.endError.set(false);
    this.onboarding.show(event.page);
    if (event.direction === "next") void this.onboarding.shownOnNext(event.page);
  }

  /** Last page finished: stores `done` (first run), then leaves for the address of `leave()`. */
  protected async finish(): Promise<void> {
    if (this.finishing || this.busy()) return;
    this.finishing = true;
    try {
      if (!(await this.onboarding.storeDone())) {
        this.endError.set(true);
        return;
      }
      const address = await this.leaveAddress();
      await this.leaveWindow(address);
    } finally {
      this.finishing = false;
    }
  }

  /** Skip of a step that declares itself skippable: stores `done` (first run), then leaves. */
  protected async skip(): Promise<void> {
    if (this.busy() || this.finishing) return;
    const step = this.current();
    if (!step?.props?.skippable) return;
    this.finishing = true;
    try {
      if (!(await this.onboarding.storeDone())) {
        this.endError.set(true);
        return;
      }
      const address = await this.leaveAddress();
      await this.leaveWindow(address);
    } finally {
      this.finishing = false;
    }
  }

  /** Way out of a reopened window: calls `closed()` of each step and goes back to Settings, storing nothing. */
  protected async backToSettings(): Promise<void> {
    if (this.busy() || this.finishing || !this.reopened()) return;
    await this.leaveWindow(RETURN_TO_SETTINGS_ADDRESS);
  }

  /** Whether the page shown is the last one of the window. */
  private isLastPage(): boolean {
    const total = this.steps().length;
    return total > 0 && this.onboarding.page() === total;
  }

  /** Address the step shown gives in `leave()`, or `undefined` when it gives none or fails. */
  private async leaveAddress(): Promise<string | undefined> {
    const step = this.current();
    const hooks = step?.hooks;
    const injector = step?.panel.injector;
    if (!hooks?.leave || !injector) return undefined;
    try {
      return await runInInjectionContext(injector, () => hooks.leave!());
    } catch {
      return undefined;
    }
  }

  /** Closes every step and leaves the window for an address. */
  private async leaveWindow(address?: string): Promise<void> {
    this.leaving = true;
    this.active = false;
    this.startNumber += 1;
    this.onboarding.closeSteps();
    await this.onboarding.leave(address || DEFAULT_LEAVE_ADDRESS);
  }

  /** Opens or closes the language menu below the card. */
  protected toggleMenu(menu: Exclude<OpenMenu, null>): void {
    this.openMenu.update((open) => (open === menu ? null : menu));
  }

  /** Chooses the language: stored in the general settings and applied at once; a refusal is told. */
  protected chooseLanguage(item: IHarnessMenuItem): void {
    this.openMenu.set(null);
    if (item.id !== "en" && item.id !== "pt") return;
    void this.preferences.saveGeneral({ language: item.id }).then(
      () => this.languageError.set(false),
      () => this.languageError.set(true)
    );
  }

  /**
   * Enter in a field presses Next, for every step: a button, a text area, a select or a menu keeps its own Enter.
   * @param {KeyboardEvent} event - the keydown event of the field.
   * @return {void}
   * @method
   */
  @HostListener("keydown.enter", ["$event"])
  protected nextOnEnter(event: Event): void {
    if (!this.ready() || this.busy() || this.finishing || event.defaultPrevented) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== "INPUT") return;
    if (target.closest("button, [role='listbox'], [role='combobox'], [role='option']")) return;
    const next = this.nextButton();
    if (!next || next.disabled) return;
    event.preventDefault();
    next.click();
  }

  /** The Next (or submit) button of the wizard. */
  private nextButton(): HTMLButtonElement | undefined {
    const buttons = [...this.host.nativeElement.querySelectorAll<HTMLButtonElement>("form button")];
    return buttons[buttons.length - 1];
  }

  /** Gives the focus back to Next when the step asked for none while keeping the page. */
  private restoreFocus(before: number): void {
    setTimeout(() => {
      if (this.leaving || this.busy()) return;
      const latest = this.onboarding.focusRequest()?.nonce ?? 0;
      if (latest > before) return;
      const next = this.nextButton();
      if (next && !next.disabled) next.focus();
    }, 0);
  }

  /** Moves the focus to the element a step asked for. */
  private applyFocus(selector: string): void {
    const scope = this.host.nativeElement.querySelector<HTMLElement>(selector);
    if (!scope) return;
    if (scope.matches("input, textarea, select, button, [tabindex]")) {
      scope.focus();
      return;
    }
    const control = scope.querySelector<HTMLElement>('input, textarea, select, [role="combobox"], button, [tabindex]');
    (control ?? scope).focus();
  }

  /** Calls `closed()` of every step when the window is left before finishing. */
  private closed(): void {
    if (this.leaving) return;
    this.onboarding.closeSteps();
  }
}
