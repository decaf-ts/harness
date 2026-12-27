/**
 * @module harness-core/ui/components/settings/preview
 * @description The window that shows the source of one item of a settings list, as text.
 */
import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "../../harness-modal/harness-modal.component";
import { harnessSettingsPreviewTheme } from "./theme";

/**
 * @description Source preview (`ngx-decaf-harness-settings-preview`)
 * @class DcfHarnessSettingsPreviewComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-preview",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfTranslatePipe, DcfHarnessModalComponent],
  templateUrl: "./preview.component.html",
})
export class DcfHarnessSettingsPreviewComponent {
  protected readonly theme = harnessSettingsPreviewTheme;

  readonly open = input(false);
  /** Title of the window, already translated. */
  readonly heading = input("");
  /** Where the text comes from. */
  readonly path = input<string | undefined>();
  readonly content = input("");
  /** Text or translation key of the close button. */
  readonly closeLabel = input("");
  /** `data-testid` of the text; the close button gets it with `-close`. */
  readonly testId = input("settings-preview");

  readonly closed = output<void>();
}
