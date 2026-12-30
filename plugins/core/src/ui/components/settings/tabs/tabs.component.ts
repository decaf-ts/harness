/**
 * @module harness-core/ui/components/settings/tabs
 * @description Tabs of a settings page.
 * @summary The library tab over the cards, with no inset of its own. The projected template is drawn
 * once per tab with the tab as its context; without one, each tab draws its own `layout`, so a layout model can
 * declare its tabs with `@uislot`. Every panel stays mounted, so what was typed in one tab is still
 * there after visiting another.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  TemplateRef,
  computed,
  contentChild,
  effect,
  inject,
  input,
  model,
  untracked,
} from "@angular/core";
import type { Model } from "@decaf-ts/decorator-validation";
import {
  AngularEngineKeys,
  DcfRendererComponent,
  DcfTabComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessSettingsTabsTheme } from "./theme";
import { harnessSettingsTabsTheme } from "./theme";

/** One tab: its title is text or a translation key. */
export interface IHarnessSettingsTab {
  readonly title: string;
  /** Model of what the tab draws, for tabs declared in a layout model. */
  readonly layout?: new () => Model;
}

/**
 * @description Settings tabs (`ngx-decaf-harness-settings-tabs`)
 * @class DcfHarnessSettingsTabsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-tabs",
  standalone: true,
  imports: [DcfRendererComponent, DcfTabComponent, NgTemplateOutlet],
  templateUrl: "./tabs.component.html",
  styleUrl: "./tabs.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsTabsComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Override of the library tab slots, merged one level over the settings ones. */
  readonly theme = input<IHarnessSettingsTabsTheme>();
  protected readonly tabTheme = computed<IHarnessSettingsTabsTheme>(() =>
    mergeTheme<IHarnessSettingsTabsTheme>(harnessSettingsTabsTheme, this.theme())
  );

  /** Tabs, in order. */
  readonly tabs = input.required<readonly IHarnessSettingsTab[]>();
  protected readonly items = computed(() =>
    this.tabs().map(({ title }) => ({ title }))
  );
  /** One instance per screen: the engine writes what it resolves on the model it draws. */
  protected readonly layouts = computed(() => this.tabs().map(({ layout }) => layout && new layout()));
  /** Index of the open tab. */
  readonly activeIndex = model(0);
  /** Template of a panel; its implicit context is the tab. */
  protected readonly panel =
    contentChild<TemplateRef<{ $implicit: IHarnessSettingsTab }>>(TemplateRef);
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-tabs-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  constructor() {
    effect(() => {
      const isDark =
        this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }
}
