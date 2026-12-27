/**
 * @module harness-core/ui/components/harness-theme-mode
 * @description Light / dark / system button group, shared by the sidebar footer and the settings.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTooltipDirective,
  Dynamic,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DEFAULT_PALETTE_ID } from "@decaf-ts/harness/shared";
import { ThemeModeService } from "../../theme/theme-mode.service";
import type { ThemeMode } from "../../theme/theme-mode.service";
import { ThemePaletteService } from "../../theme/theme-palette.service";
import type { IHarnessThemeModeTheme } from "./theme";
import { HARNESS_THEME_MODE_OPTIONS, harnessThemeModeTheme } from "./theme";

/**
 * @description One button per theme mode. Choosing `system` also returns to the default palette.
 * @class DcfHarnessThemeModeComponent
 * @category HarnessSettings
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-theme-mode",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    TranslatePipe,
  ],
  templateUrl: "./harness-theme-mode.component.html",
  styleUrl: "./harness-theme-mode.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessThemeModeComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessThemeModeTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessThemeModeTheme>(() =>
    mergeTheme<IHarnessThemeModeTheme>(harnessThemeModeTheme, this.theme())
  );
  /** Whether the buttons stack in a column, as in the collapsed rail. */
  readonly collapsed = input(false);

  protected readonly options = HARNESS_THEME_MODE_OPTIONS;
  protected readonly themeMode = inject(ThemeModeService);
  private readonly palette = inject(ThemePaletteService);

  /** Class string of the button of a mode. */
  protected optionClass(mode: ThemeMode): string {
    const theme = this.resolvedTheme();
    const active = this.themeMode.mode() === mode;
    if (this.collapsed())
      return active ? theme.optionActiveCollapsed : theme.optionCollapsed;
    return active ? theme.optionActive : theme.option;
  }

  /** Applies the mode. Only a click resets the palette: a stored one survives the page load. */
  protected handleMode(mode: ThemeMode): void {
    void this.themeMode.setMode(mode);
    if (mode === "system") this.palette.setPreset(DEFAULT_PALETTE_ID);
  }
}
