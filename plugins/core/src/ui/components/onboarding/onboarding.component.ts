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
  OnInit,
  computed,
  inject,
  input,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { FormArray, FormGroup } from "@angular/forms";
import {
  CRUD_WIZARD_PAGE_CHANGE_HANDLER,
  DcfButtonComponent,
  DcfCrudWizardComponent,
  DcfIconComponent,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { ICrudWizardPageEvent } from "@decaf-ts/for-angular";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfHarnessMenuComponent,
  type IHarnessMenuItem,
} from "../menu/public-api";
import { DcfHarnessNoticesService } from "../../services/notices.service";
import { HarnessPreferencesService } from "../../preferences/harness-preferences.service";
import { ThemeModeService, type ThemeMode } from "../../theme/theme-mode.service";
import { DcfHarnessOnboardingService } from "../../onboarding/onboarding.service";
import { DcfHarnessOnboardingPluginsService } from "../../onboarding/onboarding-plugins.service";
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

/** Menu open below the card, if any. */
type OpenMenu = "language" | "theme" | null;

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
    DcfButtonComponent,
    DcfCrudWizardComponent,
    DcfIconComponent,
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
  private readonly plugins = inject(DcfHarnessOnboardingPluginsService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly notices = inject(DcfHarnessNoticesService);
  protected readonly themeMode = inject(ThemeModeService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  /** Language the application shows now, kept in step with the translations. */
  private readonly translatedLang = signal<"en" | "pt">("en");

  private readonly loaded = signal(false);
  /** Menu shown below the card. */
  protected readonly openMenu = signal<OpenMenu>(null);
  /** True once the window left for another page: `closed()` of the step is then not called. */
  private leaving = false;
  /** True while the gate of the step works: a second call is ignored. */
  private completing = false;

  /**
   * Class of the host the wizard child tag names. Kept by name so the production build, which drops classes nobody
   * reads, keeps it for the tag the wizard renders.
   */
  protected readonly stepHost = DcfHarnessOnboardingStepHostComponent;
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
  /** Rows of the theme menu. */
  protected readonly themeItems = computed<readonly IHarnessMenuItem[]>(() =>
    (["system", "light", "dark"] as const).map((mode) => ({
      id: mode,
      label: `harness.theme.${mode}`,
      checked: this.themeMode.mode() === mode,
    }))
  );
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
  }

  ngOnInit(): void {
    this.onboarding.reset();
    this.plugins.reset();
    this.openMenu.set(null);
    this.loading();
  }

  private async loading(): Promise<void> {
    try {
      await this.preferences.loaded;
    } catch {
      // The window still opens with the default general settings.
    }
    await this.notices.ready;
    this.loaded.set(true);
  }

  /**
   * Gate of Next: calls `complete()` of the step shown once, in the injector of its plugin.
   * @return {Promise<boolean>} true when the page may move; `false` and a rejection keep it.
   */
  protected complete(): Promise<boolean> {
    const step = this.current();
    const hooks = step?.hooks;
    if (!step || !hooks?.complete) return Promise.resolve(true);
    if (this.completing) return Promise.resolve(false);
    this.completing = true;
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
      .finally(() => {
        this.completing = false;
        this.onboarding.busy.set(false);
      });
  }

  /** A page was shown after a move; a completed page is stored by the first-start flow. */
  protected onPageEvent(event: ICrudWizardPageEvent): void {
    if (!event.completed) this.onboarding.show(event.page);
  }

  /** Last page finished: the window leaves. */
  protected finish(): void {
    this.leaving = true;
    void this.onboarding.leave(DEFAULT_LEAVE_ADDRESS);
  }

  /** Skip of a step that declares itself skippable: the address its `leave()` gives, else Home. */
  protected async skip(): Promise<void> {
    if (this.busy()) return;
    const step = this.current();
    if (!step?.props?.skippable) return;
    this.leaving = true;
    let address: string | undefined;
    const hooks = step.hooks;
    const injector = step.panel.injector;
    if (hooks?.leave && injector) {
      try {
        address = await runInInjectionContext(injector, () => hooks.leave!());
      } catch {
        address = undefined;
      }
    }
    await this.onboarding.leave(address || DEFAULT_LEAVE_ADDRESS);
  }

  /** Opens or closes one of the menus below the card. */
  protected toggleMenu(menu: Exclude<OpenMenu, null>): void {
    this.openMenu.update((open) => (open === menu ? null : menu));
  }

  /** Chooses the language: stored in the general settings and applied at once. */
  protected chooseLanguage(item: IHarnessMenuItem): void {
    this.openMenu.set(null);
    if (item.id !== "en" && item.id !== "pt") return;
    void this.preferences.saveGeneral({ language: item.id }).catch(() => undefined);
  }

  /** Chooses the theme: applied at once by the service of the theme buttons. */
  protected chooseTheme(item: IHarnessMenuItem): void {
    this.openMenu.set(null);
    if (item.id !== "system" && item.id !== "light" && item.id !== "dark") return;
    void this.themeMode.setMode(item.id as ThemeMode);
  }

  /** Calls `closed()` of the step shown when the window is left before finishing. */
  private closed(): void {
    if (this.leaving) return;
    const step = this.current();
    const hooks = step?.hooks;
    const injector = step?.panel.injector;
    if (!hooks?.closed || !injector) return;
    try {
      runInInjectionContext(injector, () => hooks.closed!());
    } catch {
      // Leaving must not fail on a step that cannot close.
    }
  }
}
