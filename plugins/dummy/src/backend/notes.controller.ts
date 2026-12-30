import "reflect-metadata";
import { Body, Controller, Delete, Get, HttpCode, Param, Post } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { DummyNote } from "../shared/models/DummyNote.js";
import type { DummyNotesService } from "./notes.service.js";

const notes = (): DummyNotesService => Service.get<DummyNotesService>("harness-dummy-notes");

/** The routes of the list: `GET` and `POST /dummy/notes`, `DELETE /dummy/notes/:id`. Each answers the whole list. */
@Controller("dummy/notes")
export class DummyNotesController {
  static readonly description = "Lists, adds and deletes the dummy plugin notes at /dummy/notes.";

  constructor(private readonly context: DecafRequestContext) {}

  @Get()
  list(): Promise<DummyNote[]> {
    return notes().list(this.context);
  }

  @Post()
  @HttpCode(200)
  add(@Body() body: unknown): Promise<DummyNote[]> {
    return notes().add(body, this.context);
  }

  @Delete(":id")
  remove(@Param("id") id: string): Promise<DummyNote[]> {
    return notes().remove(id, this.context);
  }
}
