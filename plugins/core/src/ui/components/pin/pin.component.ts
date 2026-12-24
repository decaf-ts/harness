/**
 * @module harness-core/ui/components/pin
 * @description The PIN of the harness, on the PIN field of the library.
 * @summary `input` only asks a PIN; the host reads {@link DcfHarnessPinComponent.value}. `change` asks
 * the current PIN, goes on only when `check` accepts it, and then asks the new one twice. With no PIN
 * saved, `change` starts at the new one. It calls no server: the host gives `check` and saves.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfPinComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { harnessPinTheme, type IHarnessPinTheme } from "./theme";

/** What the component does. */
export type HarnessPinMode = "input" | "change";

/** What `change` ends with; `currentPin` is empty when none was saved. */
export interface IHarnessPinChange {
  readonly currentPin: string;
  readonly pin: string;
}

/**
 * @description PIN of the harness (`ngx-decaf-harness-pin`)
 * @class DcfHarnessPinComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-pin",
  standalone: true,
  imports: [DcfButtonComponent, DcfInputFieldComponent, DcfPinComponent, DcfTranslatePipe],
  templateUrl: "./pin.component.html",
  styleUrl: "./pin.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPinComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly field = viewChild(DcfPinComponent);

  readonly theme = input<Partial<IHarnessPinTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPinTheme>(() =>
    mergeTheme<IHarnessPinTheme>(harnessPinTheme, this.theme())
  );

  readonly mode = input<HarnessPinMode>("input");
  /** Digits of the PIN asked (`input`) or of the new one (`change`); `0` is not known. */
  readonly length = input(4);
  /** `change` only: digits of the saved PIN, `0` not known, `null` none saved. */
  readonly currentLength = input<number | null>(null);
  /** Text key of the PIN asked in `input`. */
  readonly label = input("harness.pin.current");
  readonly name = input("harness-pin");
  /** `change` only: asks the server about the current PIN; rejects with the HTTP status. */
  readonly check = input<(pin: string) => Promise<void>>();
  /** Text key of a failure of the host; the field is emptied. */
  readonly error = input<string | null>(null);
  readonly className = input("");
  readonly uid = input(`dcf-harness-pin-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  /** `change` only: the new PIN was typed twice. */
  readonly completeEvent = output<IHarnessPinChange>();

  private readonly accepted = signal<string | null>(null);
  private readonly typed = signal("");
  private readonly busy = signal(false);
  /** Text key of the last refusal of `check`. */
  protected readonly refused = signal<string | null>(null);

  protected readonly page = computed<"ask" | "current" | "next">(() => {
    if (this.mode() === "input") return "ask";
    return this.currentLength() !== null && this.accepted() === null ? "current" : "next";
  });
  /** Digits of the PIN the first page asks. */
  protected readonly asked = computed(() => (this.page() === "current" ? (this.currentLength() ?? 0) : this.length()));

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect(() => {
      if (this.error()) untracked(() => this.field()?.reset());
    });
  }

  /** What is typed. */
  value(): string {
    return this.field()?.currentCode() ?? this.typed();
  }

  protected handleType(value: unknown): void {
    this.typed.set(String(value ?? ""));
  }

  protected async handleCurrent(pin: string): Promise<void> {
    const check = this.check();
    if (this.page() !== "current" || !pin || !check || this.busy()) return;
    this.busy.set(true);
    this.refused.set(null);
    try {
      await check(pin);
      this.typed.set("");
      this.accepted.set(pin);
    } catch (error) {
      const status = (error as { status?: number }).status;
      this.refused.set(`harness.pin.${status === 401 ? "wrong" : status === 429 ? "paused" : "failed"}`);
      this.field()?.reset();
    } finally {
      this.busy.set(false);
    }
  }

  protected handleNext(pin: string): void {
    this.completeEvent.emit({ currentPin: this.accepted() ?? "", pin });
  }
}
