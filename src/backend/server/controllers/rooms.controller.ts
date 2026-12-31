import "reflect-metadata";
import { Body, Controller, Headers, Param, Patch, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { ComputerOnlyError } from "../../../shared/errors";
import type { Session } from "../../../shared/session/models";
import { requestIsLimitedDevice } from "../auth/approval-access";
import {
  SessionsApiService,
  type CreateRoomBody,
  type UpdateRoomBody,
} from "../services/SessionsApiService";

/**
 * @description REST surface of a room: a conversation of the person with several agents
 * @summary Mounted at `/rooms`. A limited remote device opens and changes no room.
 * @class RoomsController
 * @category Server
 */
@Controller("rooms")
export class RoomsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Open an empty room in a workspace.
   * @param {CreateRoomBody} body - workspace id and optional title.
   * @param {ApprovalAccessHeaders} [headers] - headers of the request.
   * @returns {Promise<Session>} the room.
   */
  @Post()
  create(
    @Body() body: CreateRoomBody,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<Session> {
    if (requestIsLimitedDevice(headers)) {
      throw new ComputerOnlyError(
        "This action is not open to a remote device"
      );
    }
    return Service.get<SessionsApiService>("harness-session-api").createRoom(
      body,
      this.context
    );
  }

  /**
   * @description Change the agents of a room and its lead.
   * @param {string} id - room conversation id.
   * @param {UpdateRoomBody} body - agents to add and take out, and the lead.
   * @param {ApprovalAccessHeaders} [headers] - headers of the request.
   * @returns {Promise<Session>} the updated room.
   */
  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateRoomBody,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<Session> {
    if (requestIsLimitedDevice(headers)) {
      throw new ComputerOnlyError(
        "This action is not open to a remote device"
      );
    }
    return Service.get<SessionsApiService>("harness-session-api").updateRoom(
      id,
      body,
      this.context
    );
  }
}
