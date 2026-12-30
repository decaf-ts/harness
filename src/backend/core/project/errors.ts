import { HarnessError } from "../../../shared/errors";
import type { ProjectStop } from "./ProjectService";

/**
 * @description The text of a project stop
 * @param {Pick<ProjectStop, "reason">} stop - the stop that refused the work.
 * @returns {string} the sentence for a paused or an archived project.
 */
export function projectPausedText(stop: Pick<ProjectStop, "reason">): string {
  return stop.reason === "archived"
    ? "This project is archived. Restore it in Projects."
    : "This project is paused. Resume it in Projects.";
}

/**
 * @description Error raised when a project starts nothing now
 * @summary Built from the {@link ProjectStop} of the project: a paused project
 * says to resume it in Projects and an archived one says to restore it there.
 * @class ProjectPausedError
 * @extends HarnessError
 * @category Projects
 */
export class ProjectPausedError extends HarnessError {
  /**
   * @param {Pick<ProjectStop, "reason">} stop - the stop that refused the work.
   */
  constructor(stop: Pick<ProjectStop, "reason">) {
    super(projectPausedText(stop), "ProjectPausedError", 409);
  }
}
