/**
 * @module harness-core/ui/components/settings/page
 * @description Page of the settings: the card with its title and, when the section has them, its tabs.
 * @summary The application gives the content of the section, or of each tab, as one template.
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
import {
  AngularEngineKeys,
  DcfContainerComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent } from "../card/card.component";
import { DcfHarnessSettingsTabsComponent } from "../tabs/tabs.component";
import type { IHarnessSettingsTab } from "../tabs/tabs.component";
import type { IHarnessSettingsPageTheme } from "./theme";
import { harnessSettingsPageTheme } from "./theme";

/**
 * @description Settings page (`ngx-decaf-harness-settings-page`)
 * @class DcfHarnessSettingsPageComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-page",
  standalone: true,
  imports: [
    DcfContainerComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsTabsComponent,
    NgTemplateOutlet,
  ],
  templateUrl: "./page.component.html",
  styleUrl: "./page.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsPageComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsPageTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsPageTheme>(() =>
    mergeTheme<IHarnessSettingsPageTheme>(harnessSettingsPageTheme, this.theme())
  );

  /** Title of the card, as text or translation key. */
  readonly title = input<string | undefined>();
  /** Name of the page, in its `dcf-page-<name>` class. */
  readonly page = input("settings");
  /** Tabs of the section; without them the template is drawn once. */
  readonly tabs = input<readonly IHarnessSettingsTab[] | undefined>();
  /**
   * Whether the section brings its own card: the page then draws neither the card nor its title,
   * only the container. Tabs need the card, so they are ignored with it.
   */
  readonly bare = input(false);
  /** Index of the open tab. */
  readonly activeIndex = model(0);
  /** Content of the section or of one tab; its implicit context is the tab. */
  protected readonly content =
    contentChild.required<TemplateRef<{ $implicit: IHarnessSettingsTab }>>(TemplateRef);
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-page-${generateRandomValue()}`);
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
