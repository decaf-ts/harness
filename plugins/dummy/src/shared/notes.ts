import type { DummyNote } from "./models/DummyNote.js";

/** Longest text of a note, in characters. */
export const DUMMY_NOTE_MAX_LENGTH = 200;
/** Most notes the server keeps. */
export const DUMMY_NOTES_LIMIT = 100;

/** What the screen asks the server about the notes; every call answers the whole list. */
export interface DummyNotesTransport {
  list(): Promise<DummyNote[]>;
  add(text: string): Promise<DummyNote[]>;
  remove(id: string): Promise<DummyNote[]>;
}
