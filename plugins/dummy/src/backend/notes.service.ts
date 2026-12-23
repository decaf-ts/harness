import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { BadRequestError, ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { DummyNote } from "../shared/models/DummyNote.js";
import { DUMMY_NOTE_MAX_LENGTH, DUMMY_NOTES_LIMIT } from "../shared/notes.js";

/** Reads and writes the notes; every method answers the whole list, oldest first. */
@service("harness-dummy-notes")
export class DummyNotesService extends Service {
  private persistence?: ModelService<DummyNote>;
  /** The last change: the next one counts the notes only after it. */
  private changing: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /** The notes, oldest first. */
  async list(...args: MaybeContextualArg<any>): Promise<DummyNote[]> {
    const { ctxArgs } = (await this.logCtx(args, "list", true)).for(this.list);
    try {
      const rows = (await this.repo().select().execute(...ctxArgs)) as DummyNote[];
      return rows.sort((left, right) => left.order - right.order);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return [];
      throw error;
    }
  }

  /** Keeps a note `{ text }`; refuses with 400 a text that is not valid and with 409 one past the limit. */
  async add(body: unknown, ...args: MaybeContextualArg<any>): Promise<DummyNote[]> {
    const { log, ctxArgs } = (await this.logCtx(args, "add", true)).for(this.add);
    const { text, ...rest } = isPlainObject(body) ? body : ({} as Record<string, unknown>);
    if (Object.keys(rest).length) throw new BadRequestError(`Unknown field "${Object.keys(rest)[0]}"`);
    if (typeof text !== "string" || !text.trim() || text.trim().length > DUMMY_NOTE_MAX_LENGTH)
      throw new BadRequestError(`text must be a text of 1 to ${DUMMY_NOTE_MAX_LENGTH} characters`);
    return this.change(async () => {
      const notes = await this.list(...ctxArgs);
      if (notes.length >= DUMMY_NOTES_LIMIT) throw new ConflictError(`There can be at most ${DUMMY_NOTES_LIMIT} notes`);
      const order = (notes.at(-1)?.order ?? 0) + 1;
      await this.repo().create(new DummyNote({ id: randomUUID(), text: text.trim(), order }), ...ctxArgs);
      log.info("Added a dummy note");
      return this.list(...ctxArgs);
    });
  }

  /** Deletes a note; 404 when there is none with this id. */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<DummyNote[]> {
    const { log, ctxArgs } = (await this.logCtx(args, "remove", true)).for(this.remove);
    return this.change(async () => {
      // Looked up in the list: the persistence would take a name such as `constructor` for a stored id.
      if (!(await this.list(...ctxArgs)).some((note) => note.id === id)) throw new NotFoundError("There is no such note");
      await this.repo().delete(id, ...ctxArgs);
      log.info("Deleted a dummy note");
      return this.list(...ctxArgs);
    });
  }

  /** Runs one change at a time. */
  private change<T>(run: () => Promise<T>): Promise<T> {
    const done = this.changing.then(run);
    this.changing = done.catch(() => undefined);
    return done;
  }

  private repo(): ModelService<DummyNote> {
    this.persistence ??= ModelService.forModel<DummyNote, ModelService<DummyNote>>(DummyNote);
    return this.persistence;
  }
}
