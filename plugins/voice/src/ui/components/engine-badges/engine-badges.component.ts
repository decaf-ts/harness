/**
 * @module harness-voice/ui/components/engine-badges
 * @description The engines an option of the voice settings applies to.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { DcfBadgeComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { VOICE_OPTION_ENGINES, type VoiceEngineId } from "../../../shared/models/VoiceSettings";

/**
 * One small badge for each engine that uses a field, read from `VOICE_OPTION_ENGINES`; nothing for a
 * field that every engine uses. A screen reader hears one phrase in place of the badges.
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-engine-badges",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfBadgeComponent, DcfTranslatePipe],
  templateUrl: "./engine-badges.component.html",
  host: { class: "block", "[class.hidden]": "!engines().length" },
})
export class DcfHarnessVoiceEngineBadgesComponent {
  /** Name of the settings field. */
  readonly field = input.required<string>();

  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);

  protected readonly engines = computed<readonly VoiceEngineId[]>(() => VOICE_OPTION_ENGINES[this.field()] ?? []);
  /** The names, as the phrase of the screen reader lists them. */
  protected readonly names = computed(() => {
    this.language();
    return this.engines()
      .map((engine) => this.translate.instant(`voice.badges.engine.${engine}`))
      .join(", ");
  });
}
