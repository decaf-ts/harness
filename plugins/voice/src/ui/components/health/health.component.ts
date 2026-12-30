/**
 * @module harness-voice/ui/components/health
 * @description The card of what the plugin needs and how to repair it.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked } from "@angular/core";
import { DcfButtonComponent, DcfProgressComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import type { VoiceHealthRow } from "../../../shared/health";
import { VOICE_ENGINE_CARDS } from "../../../shared/models/VoiceSettings";
import { keepFocus } from "../../helpers/focus";
import { isInstalling, percent } from "../../helpers/format";
import { VoicePoll } from "../../helpers/poll";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";

/** Time the copy button says that it copied. */
const COPIED_MS = 2000;

function rowOf(row: VoiceHealthRow) {
  const installing = isInstalling(row.install?.state);
  const denied = row.install?.state === "failed" ? row.install.code : undefined;
  return {
    ...row,
    installing,
    percent: percent(row.install?.progress),
    state: row.ok ? "voice.health.state.ok" : `voice.health.state.${row.level}`,
    // A manual repair shows its command; an automatic one only after it could not run.
    command: row.ok
      ? undefined
      : row.fix?.kind === "manual" || row.fix?.kind === "admin"
        ? (row.install?.manualCommand ?? row.fix.command)
        : row.install?.manualCommand,
    failure: !row.ok && denied ? `voice.install.code.${denied}` : "",
  };
}

/**
 * One row for each thing the chosen engine needs, with its repair; the server sends every row and
 * the card shows those of `VOICE_ENGINE_CARDS`. Read when drawn, after installs, and
 * once a change of the engine or of the active Whisper model is saved.
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-health",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./health.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceHealthComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly health = new VoicePoll(
    () => this.transport.health(),
    (view) => view.items.some((row) => isInstalling(row.install?.state)),
    () => this.store.installs.update((count) => count + 1)
  );
  /** The ids of the rows the chosen engine needs; `undefined` while the settings are read. */
  private readonly needed = computed(() => {
    const values = this.store.values();
    return values && (VOICE_ENGINE_CARDS[values.backend]?.health ?? []);
  });
  /** Whether the chosen engine has nothing to install. */
  protected readonly nothing = computed(() => this.needed()?.length === 0);
  protected readonly rows = computed(() => {
    const needed = this.needed() ?? [];
    const accelerated = this.store.values()?.gpuEnabled;
    return (this.health.value()?.items ?? [])
      // A library that is missing turns the acceleration off again: its repair stays on the screen.
      .filter((row) => needed.includes(row.id) && (row.id !== "gpu" || accelerated || !row.ok))
      .map(rowOf);
  });
  protected readonly allOk = computed(() => this.rows().length > 0 && this.rows().every((row) => row.ok));
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly copied = signal("");
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.health.stop();
      clearTimeout(this.timer);
    });
    effect(() => {
      this.store.installs();
      untracked(() => void this.health.refresh());
    });
    // A string, so a change of any other field reads nothing.
    const chosen = computed(() => {
      const values = this.store.values();
      return values ? `${values.backend} ${values.whisperModel}` : "";
    });
    let seen = "";
    effect(() => {
      const next = chosen();
      if (!next) return;
      if (seen && next !== seen) untracked(() => void this.store.settled().then(() => this.health.refresh()));
      seen = next;
    });
  }

  protected fix(id: string): Promise<void> {
    return this.act(id, () => this.transport.fix(id));
  }

  protected cancel(id: string): Promise<void> {
    return this.act(id, () => this.transport.cancelFix(id));
  }

  protected async copy(id: string, command: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(command);
    } catch (error: unknown) {
      this.errors.update((all) => ({ ...all, [id]: reasonOf(error) }));
      return;
    }
    this.copied.set(id);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.copied.set(""), COPIED_MS);
  }

  private async act(id: string, request: () => Promise<unknown>): Promise<void> {
    this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
    try {
      await request();
    } catch (error: unknown) {
      this.errors.update((all) => ({ ...all, [id]: reasonOf(error) }));
    }
    await this.health.refresh();
    keepFocus(this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="voice-health-${id}"]`));
  }
}
