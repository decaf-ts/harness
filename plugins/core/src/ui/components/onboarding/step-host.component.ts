/**
 * @module harness-core/ui/components/onboarding/step-host
 * @description Small host that mounts the content of one onboarding step in the injector of its plugin.
 * @summary The wizard draws its page children through its own renderer, which would give a step its form
 * inputs and not the injector of the plugin; the window gives it one child per page, this host, which
 * renders the component the panel names with `ngComponentOutlet` and the plugin's injector, as the slots
 * of the Workspace page do. The region is the group a screen reader names by the title of the step; it
 * takes the focus when the page is shown and is `inert` while the gate of the step works.
 */
import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  type EnvironmentInjector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { Dynamic, mergeTheme } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import { componentOf, requestComponent } from "../../plugin/lazy-component";
import type { LazyComponent } from "../../plugin/lazy-component";
import { DcfHarnessOnboardingService } from "../../onboarding/onboarding.service";
import type { OnboardingStep } from "../../onboarding/registry";
import type { IHarnessOnboardingStepTheme } from "./theme";
import { harnessOnboardingStepTheme } from "./theme";

/**
 * @description Host of the content of one onboarding step
 * @class DcfHarnessOnboardingStepHostComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-onboarding-step-host",
  standalone: true,
  imports: [NgComponentOutlet, TranslatePipe],
  templateUrl: "./step-host.component.html",
  styleUrl: "./step-host.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessOnboardingStepHostComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessOnboardingStepTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessOnboardingStepTheme>(() =>
    mergeTheme<IHarnessOnboardingStepTheme>(harnessOnboardingStepTheme, this.theme())
  );
  /** One-based page this host belongs to, given by the child definition of the wizard. */
  readonly page = input.required<number>();

  private readonly onboarding = inject(DcfHarnessOnboardingService);
  private readonly region = viewChild.required<ElementRef<HTMLElement>>("region");

  /** Step shown on this page, or `undefined` when its plugin is off. */
  protected readonly step = computed<OnboardingStep | undefined>(
    () => this.onboarding.steps()[this.page() - 1]
  );
  /** Whether the gate of the step works: the content waits, inert. */
  protected readonly busy = this.onboarding.busy;
  /** Injector of the plugin of the step, which creates its content. */
  protected readonly injector = computed<EnvironmentInjector | undefined>(
    () => this.step()?.panel.injector ?? undefined
  );
  private readonly lazy = computed<LazyComponent | undefined>(() => {
    const load = this.step()?.panel.load;
    return load ? { loadComponent: load } : undefined;
  });
  /** Component of the step, once its loader answered. */
  protected readonly component = computed(() => {
    const lazy = this.lazy();
    return lazy ? componentOf(lazy) : undefined;
  });

  constructor() {
    effect(() => {
      const lazy = this.lazy();
      if (lazy) untracked(() => requestComponent(lazy));
    });
    afterNextRender(() => this.region().nativeElement.focus());
  }
}
