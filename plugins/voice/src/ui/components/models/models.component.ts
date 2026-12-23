/**
 * @module harness-voice/ui/components/models
 * @description The card of the models that run on this machine.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked } from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { VoiceModelView } from "../../../shared/catalog";
import { keepFocus } from "../../helpers/focus";
import { formatBytes, isInstalling, percent } from "../../helpers/format";
import { VoicePoll } from "../../helpers/poll";
import { VOICE_CONFIRM } from "../../services/confirm";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";

/** Download, activate and remove the models. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-models",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./models.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceModelsComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  private readonly confirm = inject(VOICE_CONFIRM);
  protected readonly models = new VoicePoll(
    () => this.transport.models(),
    (items) => items.some((model) => isInstalling(model.state.state)),
    () => this.store.installs.update((count) => count + 1)
  );
  protected readonly errors = signal<Readonly<Record<string, string>>>({});

  protected readonly rows = computed(() => {
    const values = this.store.values();
    return (this.models.value() ?? []).map((model) => ({
      ...model,
      installing: isInstalling(model.state.state),
      ready: model.state.state === "ready",
      percent: percent(model.state.progress),
      size: formatBytes(model.bytes),
      paramsText: model.params >= 1e9 ? `${(model.params / 1e9).toFixed(1)}B` : `${Math.round(model.params / 1e6)}M`,
      active:
        model.engine === "parakeet"
          ? values?.backend === "parakeet"
          : values?.whisperModel === model.id && values.backend !== "parakeet" && values.backend !== "native",
    }));
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.models.stop());
    effect(() => {
      this.store.installs();
      untracked(() => void this.models.refresh());
    });
  }

  protected nameKey(model: VoiceModelView): string {
    return model.engine === "parakeet" ? "voice.models.parakeet" : `voice.models.${model.id}`;
  }

  protected download(id: string): Promise<void> {
    return this.act(id, () => this.transport.installModel(id));
  }

  protected cancel(id: string): Promise<void> {
    return this.act(id, () => this.transport.cancelModel(id));
  }

  /** A Whisper model leaves the engine as it is, unless that engine would not use it. */
  protected activate(model: VoiceModelView): void {
    if (model.engine === "parakeet") {
      void this.store.save({ backend: "parakeet" });
      return;
    }
    const backend = this.store.values()?.backend;
    void this.store.save({
      whisperModel: model.id as never,
      ...((backend === "parakeet" || backend === "native") && { backend: "whisper" as const }),
    });
  }

  protected async remove(model: VoiceModelView): Promise<void> {
    const confirmed = await this.confirm(
      this.translate.instant("voice.models.remove"),
      this.translate.instant("voice.models.removeConfirm", {
        name: this.translate.instant(this.nameKey(model)),
        size: formatBytes(model.bytes),
      })
    );
    if (!confirmed) return;
    await this.act(model.id, () => this.transport.removeModel(model.id));
    await this.store.reload();
  }

  private async act(id: string, request: () => Promise<unknown>): Promise<void> {
    this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
    try {
      await request();
    } catch (error: unknown) {
      this.errors.update((all) => ({ ...all, [id]: reasonOf(error) }));
    }
    await this.models.refresh();
    keepFocus(this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="voice-model-${id}"]`));
  }
}
