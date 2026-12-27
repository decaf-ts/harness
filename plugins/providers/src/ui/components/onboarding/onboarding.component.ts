/**
 * @module harness-providers/ui/components/onboarding
 * @description The content of the default provider step of the onboarding window.
 * @summary It draws the two cards of how to connect, the command of a CLI and the fields of the
 * provider with a key. The window draws the title, the buttons and the status line; every rule
 * lives in {@link DcfHarnessProvidersOnboardingService}. The typed key is bound through a plain
 * field, never a signal, and the input is emptied when the service drops it.
 */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnInit,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfFieldErrorComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfPasswordFieldComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { resolveProviderMark } from "@decaf-ts/harness-chat/shared";
import { TranslateService } from "@ngx-translate/core";
import { cliProviderId } from "../../../cli/shared/provider-id";
import { copyText } from "../../helpers/clipboard";
import { followTheme } from "../../helpers/theme";
import {
  DcfHarnessProvidersOnboardingService,
  KEY_CHOICE,
  type OnboardingFocusTarget,
} from "../../services/onboarding.service";
import {
  harnessProvidersOnboardingTheme,
  type IHarnessProvidersOnboardingTheme,
} from "./theme";

/**
 * @description Default provider step of the onboarding window (`ngx-decaf-harness-providers-onboarding`)
 * @class DcfHarnessProvidersOnboardingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-onboarding",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfFieldErrorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfPasswordFieldComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./onboarding.component.html",
  styleUrl: "./onboarding.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersOnboardingComponent implements IDecafComponent, OnInit {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersOnboardingTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessProvidersOnboardingTheme>(() =>
    mergeTheme<IHarnessProvidersOnboardingTheme>(harnessProvidersOnboardingTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-onboarding-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The rules of the step. */
  protected readonly state = inject(DcfHarnessProvidersOnboardingService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly change = inject(ChangeDetectorRef);

  /** The key typed in the form: a plain field, never a signal. */
  protected keyText = "";
  /** Last count of the key dropped: the field empties when it changes. */
  private lastCleared: number;

  /** The command last copied, to name the copy button "Copied". */
  protected readonly copied = signal("");

  /** The texts of the errors under the fields, in the language of the moment. */
  protected readonly errorTexts = computed(() => {
    const { lang, errors } = this.state;
    lang();
    const keys = errors();
    return {
      name: keys.name ? this.translate.instant(keys.name) : "",
      address: keys.address ? this.translate.instant(keys.address) : "",
      key: keys.key ? this.translate.instant(keys.key) : "",
      model: keys.model ? this.translate.instant(keys.model) : "",
    };
  });

  /** The message above the content, in the language of the moment. */
  protected readonly alertText = computed(() => {
    const { lang, alert } = this.state;
    lang();
    const current = alert();
    return current ? this.translate.instant(current.key, current.params ?? {}) : "";
  });

  /** What the model field is: nothing yet, a select of the listed models, or the id as text. */
  protected readonly modelKind = computed<"none" | "select" | "text">(() => {
    const choice = this.state.choice();
    if (choice === KEY_CHOICE) {
      if (this.state.testState() !== "ok") return "none";
      return this.state.modelListed() ? "select" : "text";
    }
    const card = this.state.clis().find((entry) => entry.id === choice);
    return card?.state === "ready" && card.models.length ? "select" : "none";
  });

  /** Options of the model select: the models that are on. */
  protected readonly modelOptions = computed(() => {
    if (this.state.choice() === KEY_CHOICE)
      return this.state.testModels().map((model) => ({ value: model.id, text: model.id }));
    const card = this.state.clis().find((entry) => entry.id === this.state.choice());
    return (card?.models ?? []).map((model) => ({ value: model.id, text: model.id }));
  });

  /** The chosen model of whichever option is chosen. */
  protected readonly modelValue = computed(() =>
    this.state.choice() === KEY_CHOICE ? this.state.model() : this.state.cliModel()
  );

  /** The line under the model select: where the other models are. */
  protected readonly modelHelper = computed(() => {
    const key = this.state.choice() === KEY_CHOICE;
    return key && this.state.testState() === "ok" && this.state.modelListed() && this.state.testModels().length > 1
      ? "onboarding.provider.modelHelp"
      : "";
  });

  constructor() {
    followTheme(this.enableDarkMode);
    this.lastCleared = this.state.keyCleared();
    effect(() => {
      const cleared = this.state.keyCleared();
      if (cleared === this.lastCleared) return;
      this.lastCleared = cleared;
      untracked(() => {
        this.keyText = "";
        this.change.markForCheck();
      });
    });
    afterRenderEffect(() => {
      const request = this.state.focusRequest();
      if (!request) return;
      untracked(() => this.moveFocus(request.target));
    });
  }

  /** Reads the state of the step and fills the key field when it was typed before. */
  ngOnInit(): void {
    this.keyText = this.state.currentKey;
    void this.state.open();
  }

  /**
   * Classes of the host of a card radio
   * @summary With a command under it the radio narrows at 390, so "Check again" goes under
   * the name as the drawing has it.
   * @param {string} [command] - the command the card shows, when it has one.
   * @return {string} the classes of the host of the radio button.
   * @method
   */
  protected radioClass(command?: string): string {
    return command
      ? "block min-w-0 flex-1 max-sm:basis-[calc(60%_+_3rem)] max-sm:grow-0"
      : "block min-w-0 flex-1";
  }

  /** The mark the chat shows for the same program. */
  protected markOf(id: string): ReturnType<typeof resolveProviderMark> {
    return resolveProviderMark(cliProviderId(id));
  }

  /** Whether a field of the form is marked with its error. */
  protected marked(field: "name" | "address" | "key" | "model"): boolean {
    return !!this.errorTexts()[field];
  }

  /** Id of the description of a field: its error while it has one. */
  protected describedBy(field: "name" | "address" | "key" | "model"): string | undefined {
    return this.marked(field) ? `${this.uid()}-${field}-error` : undefined;
  }

  /** Value of a library field event or a bare value, as text. */
  protected valueOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /** The key typed: kept in the service, never in a signal. */
  protected keyTyped(event: unknown): void {
    const value = this.valueOf(event);
    this.keyText = value;
    this.state.setKey(value);
  }

  /** The person chose an item of the model select. */
  protected modelChosen(event: unknown): void {
    const value = this.valueOf(event);
    if (this.state.choice() === KEY_CHOICE) this.state.setModel(value);
    else this.state.setCliModel(value);
  }

  /**
   * Asks the state of a program again
   * @summary The focus stays on "Check again"; when the program is ready and the button goes
   * away, it goes to the card of the program.
   * @param {string} id - id of the CLI.
   * @return {Promise<void>} resolves after the new state is applied.
   * @method
   */
  protected async checkAgain(id: string): Promise<void> {
    await this.state.checkAgain();
    setTimeout(() => {
      const card = this.state.clis().find((entry) => entry.id === id);
      const selector =
        card?.state === "ready" ? `[data-testid="connect-${id}"] button` : `[data-testid="connect-check-${id}"] button`;
      this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  /**
   * Enter in a field presses Next, as the window asks; a list, a button or a menu keeps its own Enter
   * @param {Event} event - the keydown event of the field.
   * @return {void}
   * @method
   */
  protected nextOnEnter(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target || target.closest("button, [role='listbox'], [role='combobox']")) return;
    const form = target.closest("form");
    const buttons = [...(form?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const next = buttons[buttons.length - 1];
    if (!next || next.disabled) return;
    event.preventDefault();
    next.click();
  }

  /** Copies the command of a program and names the button "Copied". */
  protected async copy(command: string): Promise<void> {
    if (await copyText(command)) this.copied.set(command);
  }

  /** Targets of the radiogroup, in the order of the screen: the ready programs, then the key. */
  protected choosable(): string[] {
    return [...this.state.clis().filter((card) => card.state === "ready").map((card) => card.id), KEY_CHOICE];
  }

  /** Roving tabindex of the radiogroup: the chosen card, or the first that can be chosen. */
  protected tabIndexOf(target: string, canChoose: boolean): number {
    if (!canChoose) return -1;
    const chosen = this.state.choice();
    if (chosen) return chosen === target ? 0 : -1;
    return this.choosable()[0] === target ? 0 : -1;
  }

  /** Arrows, Home and End move through the cards that can be chosen, as a radiogroup does. */
  protected handleRadioKey(event: KeyboardEvent, current: string): void {
    const targets = this.choosable();
    if (!targets.length) return;
    const at = targets.indexOf(current);
    let next: string | undefined;
    if (at < 0) next = targets[0];
    else if (event.key === "ArrowDown" || event.key === "ArrowRight") next = targets[(at + 1) % targets.length];
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
      next = targets[(at - 1 + targets.length) % targets.length];
    else if (event.key === "Home") next = targets[0];
    else if (event.key === "End") next = targets[targets.length - 1];
    if (!next) return;
    event.preventDefault();
    this.state.choose(next);
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="connect-${next}"] button`)?.focus()
    );
  }

  /** Puts the focus where the service asked. */
  private moveFocus(target: OnboardingFocusTarget): void {
    const scope = this.host.nativeElement.querySelector<HTMLElement>(`[data-focus="${target}"]`);
    if (!scope) return;
    if (target === "alert") {
      scope.focus();
      return;
    }
    const control = scope.querySelector<HTMLElement>('input, textarea, [role="combobox"], button');
    (control ?? scope).focus();
  }
}
