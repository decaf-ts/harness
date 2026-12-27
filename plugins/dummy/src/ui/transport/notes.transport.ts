/**
 * @module harness-dummy/ui/transport/notes
 * @description How the list of notes reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import type { DummyNotesTransport } from "../../shared/notes";
import { DummyNotesClient } from "./notes.client";

/**
 * @description The transport of the notes
 * @summary The client on the address and token the application gives; provide another one to replace it.
 * @const DUMMY_NOTES_TRANSPORT
 */
export const DUMMY_NOTES_TRANSPORT = new InjectionToken<DummyNotesTransport>("DUMMY_NOTES_TRANSPORT", {
  providedIn: "root",
  factory: () => new DummyNotesClient(inject(HARNESS_UI_API_BASE), inject(HARNESS_UI_API_TOKEN, { optional: true }) ?? undefined),
});
