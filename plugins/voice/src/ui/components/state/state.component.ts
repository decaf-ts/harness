/**
 * @module harness-voice/ui/components/state
 * @description Loading and failure of the reading of the settings.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { DcfAlertComponent, DcfButtonComponent, DcfSpinnerComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsStateService } from "@decaf-ts/harness-core/ui";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { voiceSectionTheme } from "../theme";

/**
 * Reads the settings when the section opens, and says that it is reading or that it failed.
 * While the plugin of the page is off it reads nothing and draws nothing.
 */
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
  /** State of the plugin of the page; none where the section is drawn on its own. */
  private readonly page = inject(DcfHarnessSettingsStateService, { optional: true });
  /** Whether the plugin of the page is on: off, the section reads nothing. */
  protected readonly on = computed(() => this.page?.on() ?? true);
  /** Whether this screen already read the settings once: turning the plugin back on keeps what was read. */
  private read = false;

  constructor() {
    effect(() => {
      const on = this.on();
      this.store.active.set(on);
      if (!on) return;
      untracked(() => {
        if (this.read && this.store.values()) return;
        this.read = true;
        void this.store.load();
      });
    });
  }
}
