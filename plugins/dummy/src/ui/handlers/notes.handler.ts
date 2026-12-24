/**
 * @module harness-dummy/ui/handlers/notes
 * @description How the list of notes is read and changed.
 */
import { inject } from "@angular/core";
import { HarnessSettingsHandler } from "@decaf-ts/harness-core/ui";
import type { DummyNote } from "../models";
import { DUMMY_NOTES_TRANSPORT } from "../transport/notes.transport";

/** One change of the list. */
export type DummyNoteChange = { readonly add: string } | { readonly remove: string };

/**
 * The handler of a list: `load` gives every record, `save` makes one change and answers the list as it became. The component asks
 * with `submit`, and draws `values`, `error`, `busy` and `on`; it never calls the transport.
 */
export class DummyNotesHandler extends HarnessSettingsHandler<DummyNote[], DummyNoteChange> {
  private readonly transport = inject(DUMMY_NOTES_TRANSPORT);

  load(): Promise<DummyNote[]> {
    return this.transport.list();
  }

  save(_api: unknown, change: DummyNoteChange): Promise<DummyNote[]> {
    return "add" in change ? this.transport.add(change.add) : this.transport.remove(change.remove);
  }
}
