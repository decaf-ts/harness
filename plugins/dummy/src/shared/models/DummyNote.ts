import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { DUMMY_NOTES_TABLE } from "../constants/tables.js";

/** Longest text of a note, in characters. */
export const DUMMY_NOTE_MAX_LENGTH = 200;
/** Most notes the server keeps. */
export const DUMMY_NOTES_LIMIT = 100;

/**
 * One note of the list, the example of a record: a list is its own model with one row for each item, never a field of the
 * settings. The server stores this class and the screen draws it; only `DummyNotesService` writes it.
 * A copy with no list deletes it, with `backend/notes.*` and `ui/components/{notes,delete-dialog}/`.
 */
@table(DUMMY_NOTES_TABLE)
@model()
export class DummyNote extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Notes of the example plugin.";

  constructor(data?: ModelArg<DummyNote>) {
    super(data);
  }

  /** Made by the server. */
  @pk()
  id!: string;

  @required()
  @prop()
  text!: string;

  /** Place in the list, ascending. */
  @required()
  @prop()
  order!: number;
}

/** What the screen asks the server about the notes; every call answers the whole list. */
export interface DummyNotesTransport {
  list(): Promise<DummyNote[]>;
  add(text: string): Promise<DummyNote[]>;
  remove(id: string): Promise<DummyNote[]>;
}
