/**
 * @module shared
 * @description Framework-free contracts shared by the harness runtime, the
 * for-nest server, plugin packages, and the Angular frontend
 * @summary Pure TypeScript only: no `node:*`, no `@nestjs/*`, no `@angular/*`.
 * The harness root and the `@decaf-ts/harness/shared` subpath re-export this
 * module, so the frontend and plugins consume the same error hierarchy, session
 * models, token/statistics projections, and LLM provider decoration surface
 * without importing the Node runtime.
 */
export * from "./errors";
export * from "./environment";
export * from "./constants";
export * from "./commands";
export * from "./updates";
export * from "./notices";
export * from "./goal";
export * from "./session/models";
export * from "./session/info";
export * from "./session/page";
export type * from "./session/lastUsed";
export * from "./session/projections/constants";
export * from "./session/projections/types";
export * from "./session/projections/interfaces";
export * from "./session/projections/tokens";
export * from "./session/projections/stats";
export * from "./session/projections/turns";
export * from "./session/projections/commands";
export * from "./llm/decorators";
export * from "./llm/models";
export * from "./settings";
export * from "./home";
export * from "./skills";
export * from "./agents";
export * from "./externals";
export * from "./tasks/activity";
export * from "./tasks/cost";
export * from "./task-events";
export * from "./projects";
export * from "./redaction";
export * from "./workflowForm";
export * from "./workflowGate";
export * from "./file-link";
