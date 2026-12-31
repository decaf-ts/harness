/**
 * @module shared/agents
 * @description The agent roster contracts shared by the server, plugins and the frontend.
 * @summary The one `AgentProfile` model, its view, request and runtime types, the field
 * limits, and the pure functions that fill an older row, compose the system text and
 * compute the call name.
 */
export * from "./types";
export * from "./limits";
export * from "./fill";
export * from "./prompt";
export * from "./call-name";
export * from "./pause";
export * from "./author";
export * from "./models";
