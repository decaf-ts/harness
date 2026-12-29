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
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type { VoiceModelView } from "../../../shared/catalog";
import { keepFocus } from "../../helpers/focus";
import { formatBytes, isInstalling, percent } from "../../helpers/format";
import { VoicePoll } from "../../helpers/poll";
import { VOICE_CONFIRM } from "../../services/confirm";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";

/** Download, activate and remove the models of the chosen engine. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-models",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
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
    () => void this.installEnded(),
    (items) => items.some((model) => model.removing)
  );
  /** The download that waits for the answer about the other Whisper models; `null` when none does. */
  protected readonly asking = signal<{ id: string; old: VoiceModelView[] } | null>(null);
  protected readonly question = computed(() => {
    const old = this.asking()?.old ?? [];
    const names = old.map((model) => this.translate.instant(this.nameKey(model)) as string);
    return {
      key: `voice.models.replace.${old.length > 1 ? "many" : "one"}`,
      params: { name: names[0], list: names.join(", ") },
      size: formatBytes(old.reduce((total, model) => total + model.bytes, 0)),
    };
  });
  protected readonly errors = signal<Readonly<Record<string, string>>>({});

  protected readonly rows = computed(() => {
    const values = this.store.values();
    // Only the models of the chosen engine.
    return (this.models.value() ?? []).filter((model) => model.engine === values?.backend).map((model) => ({
      ...model,
      installing: isInstalling(model.state.state),
      ready: model.state.state === "ready",
      percent: percent(model.state.progress),
      size: formatBytes(model.bytes),
      paramsText: model.params >= 1e9 ? `${(model.params / 1e9).toFixed(1)}B` : `${Math.round(model.params / 1e6)}M`,
      // A model is listed only under its engine, and Parakeet has one.
      active:
        model.engine === "parakeet"
          ? values?.backend === "parakeet"
          : values?.backend === "whisper" && values?.whisperModel === model.id,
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

  /** Downloads a model; a Whisper model asks first when other Whisper models are on the disk. */
  protected download(id: string): void {
    const items = this.models.value() ?? [];
    const old = items.some((model) => model.id === id && model.engine === "whisper")
      ? items.filter((model) => model.engine === "whisper" && model.state.state === "ready" && model.id !== id)
      : [];
    if (old.length) this.asking.set({ id, old });
    else void this.act(id, () => this.transport.installModel(id));
  }

  /** The answer of the question: download, and with `remove` let the server remove the old ones. */
  protected answer(remove: boolean): Promise<void> {
    const asked = this.asking();
    if (!asked) return Promise.resolve();
    this.asking.set(null);
    const replace = remove ? asked.old.map((model) => model.id) : undefined;
    return this.act(asked.id, () => this.transport.installModel(asked.id, replace));
  }

  protected cancel(id: string): Promise<void> {
    return this.act(id, () => this.transport.cancelModel(id));
  }

  /** Links the copy OpenWhispr already has on this computer; the server verifies its hash. */
  protected async importFrom(id: string): Promise<void> {
    await this.act(id, () => this.transport.importModel(id));
    this.store.installs.update((count) => count + 1);
  }

  /** Activates a Whisper model; the Parakeet one is active while its engine is chosen. */
  protected activate(model: VoiceModelView): void {
    void this.store.save({ whisperModel: model.id as never, backend: "whisper" });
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

  /** The server may have changed the active model, so the settings are read before the cards. */
  private async installEnded(): Promise<void> {
    await this.store.reload();
    this.store.installs.update((count) => count + 1);
  }

  private async act(id: string, request: () => Promise<unknown>): Promise<void> {
    this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
    try {
      await request();
    } catch (error: unknown) {
      this.errors.update((all) => ({ ...all, [id]: reasonOf(error) }));
    }
    // The server makes the downloaded model active at the start of the install; read it at once.
    await this.store.reload();
    await this.models.refresh();
    keepFocus(this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="voice-model-${id}"]`));
  }
}
