/**
 * @module harness-voice/ui/components/state
 * @description Loading and failure of the reading of the settings.
 */
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { DcfAlertComponent, DcfButtonComponent, DcfSpinnerComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { voiceSectionTheme } from "../theme";

/** Reads the settings when the section opens, and says that it is reading or that it failed. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-state",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfAlertComponent, DcfButtonComponent, DcfSpinnerComponent, DcfTranslatePipe],
  templateUrl: "./state.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceStateComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;

  constructor() {
    void this.store.load();
  }
}
