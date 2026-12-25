/**
 * @module harness-chat/ui/components/at-file-picker/at-file-picker.component
 * @description Presentational `@` workspace path picker for the chat composer.
 * @summary Renders the ranked candidate list above the composer with the small `at-file` header,
 * folder/file icons, active row highlight and loading/error/empty/truncated states. The host owns
 * the index, ranking, active index and keyboard forwarding.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessAtFilePickerTheme } from "./theme";
import { harnessAtFilePickerTheme } from "./theme";

/**
 * @description One candidate row shown by the `@` file picker.
 * @summary Projected from a ranked workspace entry; `relative` is the workspace-relative path and
 * `name` is the display name (disambiguated when two entries share a basename).
 * @interface HarnessAtFileCandidate
 * @memberOf module:harness-chat/ui/components/at-file-picker/at-file-picker.component
 */
export interface HarnessAtFileCandidate {
  readonly relative: string;
  readonly kind: "file" | "dir";
  readonly name: string;
  readonly description?: string;
}

/**
 * @description `@` workspace path picker (`ngx-decaf-harness-chat-at-file-picker`).
 * @summary Presentational panel mounted above the workspace composer while an `@` query is
 * active. Rows render a library folder/file icon and the candidate name; folders and files are
 * already ordered by the host's workspace path ranking. A folder row ends with a Browse folder
 * button that enters it without picking the row; the highlighted folder row also shows the Tab
 * hint. The component owns no I/O and emits `pick`, `navigate` (folders) and `dismiss`.
 * @class DcfHarnessChatAtFilePickerComponent
 * @category HarnessChat
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-chat-at-file-picker",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfIconComponent, DcfTranslatePipe],
  templateUrl: "./at-file-picker.component.html",
  styleUrl: "./at-file-picker.component.scss",
})
export class DcfHarnessChatAtFilePickerComponent implements IDecafComponent {
  /** Theme slots of the picker. */
  readonly theme: IHarnessAtFilePickerTheme = harnessAtFilePickerTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly destroyRef = inject(DestroyRef);
  private leaveTimer: ReturnType<typeof setTimeout> | null = null;

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-at-file-picker-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Ranked candidate rows supplied by the host. */
  readonly candidates = input<readonly HarnessAtFileCandidate[]>([]);
  /** Index of the keyboard-active row. */
  readonly activeIndex = input<number>(0);
  /** Whether the workspace index is still loading. */
  readonly loading = input<boolean>(false);
  /** Index load error message, or `null`. */
  readonly error = input<string | null>(null);
  /** Whether the workspace index hit the server file cap. */
  readonly truncated = input<boolean>(false);

  /** Emits the candidate the user accepted. */
  readonly pick = output<HarnessAtFileCandidate>();
  /** Emits the folder the user chose to navigate into. */
  readonly navigate = output<HarnessAtFileCandidate>();
  /** Emits when the user dismisses the picker. */
  readonly dismiss = output<void>();

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );
  /** Active row index clamped to the current candidate list, or `-1` when empty. */
  protected readonly safeActiveIndex = computed(() => {
    const length = this.candidates().length;
    if (length === 0) return -1;
    return Math.min(Math.max(this.activeIndex(), 0), length - 1);
  });
  /** Whether the panel is playing its leave animation before emitting `pick` or `dismiss`. */
  protected readonly leaving = signal(false);
  /** Per-instance id of the listbox element. */
  readonly listId = computed(() => `${this.uid()}-listbox`);
  /** Per-instance id of the active option, or `null` when none is active. */
  readonly activeOptionId = computed(() => {
    const index = this.safeActiveIndex();
    return index < 0 ? null : this.optionId(index);
  });

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    this.destroyRef.onDestroy(() => {
      if (this.leaveTimer) clearTimeout(this.leaveTimer);
    });
  }

  /**
   * @description Accept the active candidate, if any.
   * @returns {void}
   */
  pickActive(): void {
    const candidate = this.candidates()[this.safeActiveIndex()];
    if (candidate) this.choose(candidate);
  }

  /**
   * @description Navigate into the active candidate when it is a directory.
   * @returns {void}
   */
  navigateActive(): void {
    const candidate = this.candidates()[this.safeActiveIndex()];
    if (candidate) this.navigateCandidate(candidate);
  }

  /**
   * @description Emit the accepted candidate after the panel's leave animation.
   * @param {HarnessAtFileCandidate} candidate - the selected row.
   * @returns {void}
   */
  choose(candidate: HarnessAtFileCandidate): void {
    this.finish(() => this.pick.emit(candidate));
  }

  /**
   * @description Accept a row on a single click; repeated clicks of a double click are ignored.
   * @param {MouseEvent} event - the row click event.
   * @param {HarnessAtFileCandidate} candidate - the selected row.
   * @returns {void}
   */
  rowClicked(event: MouseEvent, candidate: HarnessAtFileCandidate): void {
    if (event.detail > 1) return;
    this.choose(candidate);
  }

  /**
   * @description Dismiss the picker after the panel's leave animation.
   * @returns {void}
   */
  handleDismiss(): void {
    this.finish(() => this.dismiss.emit());
  }

  /**
   * @description Play the leave animation once, then emit the terminal event.
   * @param {() => void} emit - event emission executed after the leave duration.
   * @returns {void}
   */
  private finish(emit: () => void): void {
    if (this.leaving()) return;
    this.leaving.set(true);
    this.leaveTimer = setTimeout(emit, 100);
  }

  /**
   * @description Enter a folder from its trailing browse button without picking the row.
   * @param {HarnessAtFileCandidate} candidate - the directory row.
   * @param {Event} event - the click event, stopped so the row's click never runs.
   * @returns {void}
   */
  browse(candidate: HarnessAtFileCandidate, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if ((event as MouseEvent).detail > 1) return;
    this.navigateCandidate(candidate);
  }

  /**
   * @description Emit folder navigation for a directory candidate.
   * @param {HarnessAtFileCandidate} candidate - the directory row.
   * @returns {void}
   */
  navigateCandidate(candidate: HarnessAtFileCandidate): void {
    if (candidate.kind !== "dir" || this.leaving()) return;
    this.navigate.emit(candidate);
  }

  /**
   * @description Row classes for one candidate.
   * @param {number} index - zero-based row index.
   * @return {string} Complete row class string.
   */
  protected rowClass(index: number): string {
    return index === this.safeActiveIndex()
      ? this.theme.rowActive
      : this.theme.row;
  }

  /**
   * @description DOM id of one option row.
   * @param {number} index - zero-based row index.
   * @return {string} Per-instance option id.
   */
  protected optionId(index: number): string {
    return `${this.uid()}-option-${index}`;
  }
}
