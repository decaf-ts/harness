/**
 * @module harness-voice/ui/components/capture-bar
 * @description The row of a recording: cancel, the bars that follow the voice, stop.
 * @summary Drawing ported from the DSH (`tools/voice/client/Waveform.tsx`): 80 lines in an SVG of
 * 640 by 40, a new level at the end every 50 ms. With less motion asked, every line shows the
 * present level and nothing slides.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { DcfButtonComponent, DcfIconComponent, DcfTranslatePipe, Dynamic, DcfTooltipDirective } from "@decaf-ts/for-angular";
import { voiceCaptureBarTheme } from "./theme";

const BARS = 80;
const EVERY_MS = 50;

/** Half height of one line for a level of 0 to 1. */
const half = (level: number): number => 1 + Math.min(1, level * 5) * 17;

/** Cancel, live bars and stop of one recording. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-capture-bar",
  standalone: true,
  imports: [DcfButtonComponent, DcfIconComponent, DcfTranslatePipe, DcfTooltipDirective],
  templateUrl: "./capture-bar.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "block w-full min-w-0" },
})
export class DcfHarnessVoiceCaptureBarComponent {
  /** Level of the microphone now, 0 to 1. */
  readonly level = input.required<() => number>();
  readonly cancelEvent = output<void>();
  readonly stopEvent = output<void>();

  protected readonly theme = voiceCaptureBarTheme;
  /** Half height of each line, oldest first. */
  protected readonly bars = signal<number[]>(Array(BARS).fill(half(0)));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const timer = setInterval(() => {
      const next = half(this.level()());
      this.bars.update((bars) => (still ? Array(BARS).fill(next) : [...bars.slice(1), next]));
    }, EVERY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    // Only when the pressed button left the page: a shortcut leaves the keyboard where the user types.
    afterNextRender(() => {
      const { activeElement, body } = host.nativeElement.ownerDocument;
      if (activeElement === body) host.nativeElement.querySelector<HTMLElement>('[data-testid="voice-capture-stop"] button')?.focus();
    });
  }

  /** A press on the row, outside its buttons, ends the recording. */
  protected handleRow(event: Event): void {
    if (!(event.target as Element).closest("button")) this.stopEvent.emit();
  }
}
