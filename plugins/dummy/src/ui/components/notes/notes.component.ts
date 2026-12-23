/**
 * @module harness-dummy/ui/components/notes
 * @description The card of a list of records: add, delete after a question, and nothing yet.
 * @summary Every change goes to the server at once, whose answer is the list drawn. A change that fails says why, and what was
 * typed stays.
 */
import { SlicePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  type OnInit,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsDeleteDialogComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  focusAfterDelete,
  harnessSettingsFieldActionTheme,
  harnessSettingsRowTheme,
  withinLimit,
} from "@decaf-ts/harness-core/ui";
import { formatValidationError } from "@decaf-ts/harness/shared";
import { DUMMY_NOTE_MAX_LENGTH } from "../../../shared/notes";
import type { DummyNote } from "../../models";
import { DUMMY_NOTES_TRANSPORT } from "../../transport/notes.transport";

/**
 * @description List of the notes (`ngx-decaf-harness-dummy-notes`)
 * @class DcfHarnessDummyNotesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-notes",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsDeleteDialogComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
    SlicePipe,
  ],
  templateUrl: "./notes.component.html",
  styleUrl: "./notes.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyNotesComponent implements OnInit, IDecafComponent {
  private readonly transport = inject(DUMMY_NOTES_TRANSPORT);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Caller-provided classes, on the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-notes-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the card inside follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly addTheme = harnessSettingsFieldActionTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly maxLength = DUMMY_NOTE_MAX_LENGTH;
  /** The notes, `null` until they are read. */
  protected readonly notes = signal<readonly DummyNote[] | null>(null);
  /** Why the last request failed. */
  protected readonly error = signal("");
  /** Whether a note is being added or deleted. */
  protected readonly busy = signal(false);
  /** Text of the note to add. */
  protected readonly text = signal("");
  /** The note the open question is about. */
  protected readonly asking = signal<DummyNote | null>(null);

  ngOnInit(): void {
    void this.run();
  }

  /** Adds the note typed, which stays in the field when the server refuses it. */
  protected handleAdd(event: Event): void {
    event.preventDefault();
    const text = this.text().trim();
    if (text && !this.busy()) void this.run(() => this.transport.add(text), () => this.text.set(""));
  }

  /** Deletes the note of the question, once it was confirmed. */
  protected async handleDelete(): Promise<void> {
    const note = this.asking();
    if (!note || this.busy()) return;
    const index = this.notes()?.findIndex(({ id }) => id === note.id) ?? 0;
    await this.run(() => this.transport.remove(note.id));
    this.asking.set(null);
    const host = this.host.nativeElement;
    focusAfterDelete(this.injector, host, "dummy-note-delete", index, () => host.querySelector<HTMLElement>('input[name="dummy-note"]'));
  }

  /**
   * One request, whose answer is the list. Without one it reads the list, which is also what Retry does: a change that failed is
   * asked for again by the user, on the list as it is now.
   */
  protected async run(request = (): Promise<DummyNote[]> => this.transport.list(), done?: () => void): Promise<void> {
    this.busy.set(true);
    try {
      this.notes.set(await withinLimit(request()));
      this.error.set("");
      done?.();
    } catch (error: unknown) {
      this.error.set(formatValidationError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
