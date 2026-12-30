/**
 * @module harness-dummy/ui/models
 * @description The models of the database the screens of the plugin draw, and nothing else.
 * @summary The classes are in `src/shared/models/`, because the server stores the same ones and cannot import from `ui/`; this file
 * is where every file of `ui/` takes them from. Never declare a second class here, nor a field.
 */
export { DummySettings } from "../../shared/models/DummySettings";
export { DummyNote } from "../../shared/models/DummyNote";
