/**
 * @module harness-core/ui/components/onboarding-plugins/onboarding-plugins
 * @description Content of the plugins step of the onboarding window: the plugins that come on, and the
 * optional ones with a switch whose change is only a choice until Next.
 * @summary The rules live in {@link DcfHarnessOnboardingPluginsService}. Moving a switch calls no server;
 * the switch is named by the name of the plugin and described by its text. While one plugin is turned on or
 * off, a spinner sits left of its switch.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import {
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfSpinnerComponent,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { HarnessPreferencesService } from "../../preferences/harness-preferences.service";
import { DcfHarnessOnboardingPluginsService } from "../../onboarding/onboarding-plugins.service";
import { OnboardingStepScope } from "../../onboarding/step-scope";
import type { OnboardingPluginRow } from "../../onboarding/onboarding-plugins.service";
import type { IHarnessOnboardingPluginsTheme } from "./theme";
import { harnessOnboardingPluginsTheme } from "./theme";

/**
 * @description Plugins step of the onboarding window (`ngx-decaf-harness-onboarding-plugins`)
 * @class DcfHarnessOnboardingPluginsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-onboarding-plugins",
  standalone: true,
  imports: [DcfCheckboxComponent, DcfIconComponent, DcfSpinnerComponent, TranslatePipe],
  templateUrl: "./onboarding-plugins.component.html",
  styleUrl: "./onboarding-plugins.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessOnboardingPluginsComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessOnboardingPluginsTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessOnboardingPluginsTheme>(() =>
    mergeTheme<IHarnessOnboardingPluginsTheme>(harnessOnboardingPluginsTheme, this.theme())
  );

  private readonly service = inject(OnboardingStepScope).get(DcfHarnessOnboardingPluginsService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Language the application shows now, kept in step with the translations. */
  private readonly translatedLang = signal<"en" | "pt">("en");

  /** Information-only plugins that are on. */
  protected readonly information = this.service.information;
  /** Optional plugins, with a switch. */
  protected readonly optional = this.service.optional;
  /** Package name of the plugin working now, or `null`. */
  protected readonly working = computed(() => this.service.workingPlugin()?.name ?? null);
  /** Language of the interface. */
  private readonly language = computed<"en" | "pt">(() => {
    const chosen = this.preferences.general()?.language;
    const active = chosen || this.translatedLang();
    return active === "pt" ? "pt" : "en";
  });

  constructor() {
    this.translatedLang.set(this.translate?.currentLang === "pt" ? "pt" : "en");
    const language = this.translate?.onLangChange?.subscribe(({ lang }) =>
      this.translatedLang.set(lang === "pt" ? "pt" : "en")
    );
    this.destroyRef.onDestroy(() => language?.unsubscribe());
    // The switch is named by the name of the plugin and described by its text.
    afterRenderEffect(() => {
      this.optional();
      const root = this.host.nativeElement;
      for (const row of this.optional()) {
        const input = root.querySelector<HTMLElement>(
          `[data-testid="onboarding-plugin-${row.id}"] input[role="switch"]`
        );
        if (!input) continue;
        input.setAttribute("aria-labelledby", this.nameId(row));
        input.setAttribute("aria-describedby", this.descriptionId(row));
      }
    });
  }

  /** Id of the name of a row. */
  protected nameId(row: OnboardingPluginRow): string {
    return `onboarding-plugin-${row.id}-name`;
  }

  /** Id of the description of a row. */
  protected descriptionId(row: OnboardingPluginRow): string {
    return `onboarding-plugin-${row.id}-description`;
  }

  /** Name of the plugin in the language of the interface. */
  protected nameOf(row: OnboardingPluginRow): string {
    return this.language() === "pt" ? (row.title.pt ?? row.title.en) : row.title.en;
  }

  /** Description of the plugin in the language of the interface. */
  protected descriptionOf(row: OnboardingPluginRow): string {
    const text = row.description;
    if (!text) return "";
    return this.language() === "pt" ? (text.pt ?? text.en) : text.en;
  }

  /** Text of the error of a refused row, by the direction tried. */
  protected errorKey(row: OnboardingPluginRow): string {
    return row.error === "off" ? "onboarding.plugins.refused.off" : "onboarding.plugins.refused.on";
  }

  /** Moves the switch of a row: only the choice changes. */
  protected handleToggle(row: OnboardingPluginRow, event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    this.service.toggle(row.name, value === true || String(value) === "true");
  }
}
