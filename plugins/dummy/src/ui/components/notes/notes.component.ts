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
  computed,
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
} from "@decaf-ts/harness-core/ui";
import { DUMMY_NOTE_MAX_LENGTH } from "../../../shared/notes";
import type { DummyNote } from "../../models";
import { DummyNotesHandler } from "../../handlers/notes.handler";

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
export class DcfHarnessDummyNotesComponent implements IDecafComponent {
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
  /** Reads, changes and tells the user; while the plugin is off it does nothing. */
  protected readonly handler = new DummyNotesHandler();
  /** The buttons answer when nothing is on its way and the plugin is on: the one line a component of a plugin needs for it. */
  protected readonly locked = computed(() => this.handler.busy() || !this.handler.on());
  /** Text of the note to add. */
  protected readonly text = signal("");
  /** The note the open question is about. */
  protected readonly asking = signal<DummyNote | null>(null);

  constructor() {
    this.handler.open();
  }

  /** Adds the note typed, which stays in the field when it was not saved. */
  protected async handleAdd(event: Event): Promise<void> {
    event.preventDefault();
    const text = this.text().trim();
    if (text && !this.locked() && (await this.handler.submit({ add: text }))) this.text.set("");
  }

  /** Deletes the note of the question, once it was confirmed. */
  protected async handleDelete(): Promise<void> {
    const note = this.asking();
    if (!note || this.locked()) return;
    const index = this.handler.values()?.findIndex(({ id }) => id === note.id) ?? 0;
    await this.handler.submit({ remove: note.id });
    this.asking.set(null);
    const host = this.host.nativeElement;
    focusAfterDelete(this.injector, host, "dummy-note-delete", index, () => host.querySelector<HTMLElement>('input[name="dummy-note"]'));
  }
}
