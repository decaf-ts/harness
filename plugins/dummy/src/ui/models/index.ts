/**
 * @module harness-dummy/ui/models
 * @description The models of the database the screens of the plugin draw, and nothing else.
 * @summary The classes are in `src/shared/models/`, because the server stores the same ones and cannot import from `ui/`; this file
 * is where every file of `ui/` takes them from. Never declare a second class here, nor a field.
 */
export { DEFAULT_DUMMY_SETTINGS, DUMMY_LETTERS, DummySettings, type DummyLetters } from "../../shared/models/DummySettings";
export {
  DUMMY_NOTE_MAX_LENGTH,
  DUMMY_NOTES_LIMIT,
  DummyNote,
  type DummyNotesTransport,
} from "../../shared/models/DummyNote";
