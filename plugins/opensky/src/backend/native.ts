/**
 * @description Native platform desktop runner entrypoint.
 * @summary Re-exports the public command and bridge contracts together with
 * the platform runner factory and control hint builder.
 * @module harness-opensky/backend/native
 * @category OpenSky
 */
export type { CommandResult, CommandExecutor } from "./native-core.js";
export * from "./native-runner.js";
export {
  assignNumbers,
  cleanName,
  layoutNumbers,
  numberCommand,
} from "../shared/controls.js";
