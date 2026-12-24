/**
 * @module harness-voice/ui/components/acceleration
 * @description The card of the graphics card.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from "@angular/core";
import {
  DcfProgressComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { formatBytes, isInstalling, percent } from "../../helpers/format";
import { VoicePoll } from "../../helpers/poll";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";

/** The card and its switch; on a machine without one nothing is drawn and the host takes no space. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-acceleration",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfProgressComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./acceleration.component.html",
  host: { class: "block w-full", "[class.hidden]": "!gpu.value()?.card" },
})
export class DcfHarnessVoiceAccelerationComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  protected readonly gpu = new VoicePoll(
    () => this.transport.gpu(),
    (view) => isInstalling(view.state),
    () => this.changed()
  );
  protected readonly busy = signal(false);
  protected readonly failure = signal("");

  protected readonly title = computed(() => {
    const view = this.gpu.value();
    if (!view?.card) return "";
    return view.sizeBytes ? `${view.card.name} · ${formatBytes(view.sizeBytes)}` : view.card.name;
  });
  protected readonly installing = computed(() => isInstalling(this.gpu.value()?.state));
  /** What is really on: a driver that installed. */
  protected readonly on = computed(() => Boolean(this.gpu.value()?.enabled && this.gpu.value()?.variant));
  protected readonly percent = computed(() => percent(this.gpu.value()?.progress));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.gpu.stop());
    effect(() => {
      this.store.installs();
      untracked(() => void this.gpu.refresh());
    });
  }

  protected async toggle(): Promise<void> {
    const on = !this.on();
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set("");
    try {
      await this.transport.setGpu(on);
    } catch (error: unknown) {
      this.failure.set(reasonOf(error));
    }
    this.busy.set(false);
    await this.gpu.refresh();
    await this.store.reload();
  }

  private changed(): void {
    this.store.installs.update((count) => count + 1);
    void this.store.reload();
  }
}
