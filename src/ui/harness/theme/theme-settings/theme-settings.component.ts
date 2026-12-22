/**
 * @module ui/harness/theme/theme-settings
 * @description Settings row choosing the palette preset and the light / dark / system mode.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  Dynamic,
} from "@decaf-ts/for-angular";
import { THEME_PALETTES } from "@decaf-ts/harness/shared";
import { DcfHarnessThemeModeComponent } from "../harness-theme-mode/harness-theme-mode.component";
import { ThemePaletteService } from "../theme-palette.service";
import { DcfHarnessSettingsItemComponent } from "../../settings/harness-settings-item/harness-settings-item.component";
import { themeSettingsTheme } from "./theme";

/**
 * @description Theme row: a palette menu with colour dots and, on its right, the light / dark / system buttons.
 * @class HarnessThemeSettingsComponent
 * @category HarnessSettings
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-theme-settings",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessThemeModeComponent,
    DcfIconComponent,
    TranslatePipe,
  ],
  templateUrl: "./theme-settings.component.html",
  styleUrl: "./theme-settings.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessThemeSettingsComponent {
  readonly theme = themeSettingsTheme;
  protected readonly palettes = THEME_PALETTES;
  protected readonly palette = inject(ThemePaletteService);
  /** Label of the applied preset. */
  protected readonly presetLabel = computed(
    () => THEME_PALETTES.find(({ id }) => id === this.palette.preset())?.label
  );
  /** Whether the palette menu is open. */
  protected readonly open = signal(false);
}
