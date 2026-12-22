/**
 * @module ui/harness/theme/theme-settings
 * @description Settings row choosing the palette preset and the light/dark mode.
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
import { ThemeModeService } from "../theme-mode.service";
import type { ThemeMode } from "../theme-mode.service";
import { ThemePaletteService } from "../theme-palette.service";
import { DcfHarnessSettingsItemComponent } from "../../settings/harness-settings-item/harness-settings-item.component";
import { themeSettingsTheme } from "./theme";

/**
 * @description Theme row: a palette menu with colour dots and a System / Light / Dark menu.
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
  protected readonly modes: readonly ThemeMode[] = ["system", "light", "dark"];
  protected readonly themeMode = inject(ThemeModeService);
  protected readonly palette = inject(ThemePaletteService);
  /** Label of the applied preset. */
  protected readonly presetLabel = computed(
    () => THEME_PALETTES.find(({ id }) => id === this.palette.preset())?.label
  );
  /** Which menu is open. */
  protected readonly open = signal<"palette" | "mode" | null>(null);

  protected handleToggle(menu: "palette" | "mode"): void {
    this.open.update((open) => (open === menu ? null : menu));
  }

  protected handleClose(menu: "palette" | "mode"): void {
    this.open.update((open) => (open === menu ? null : open));
  }
}
