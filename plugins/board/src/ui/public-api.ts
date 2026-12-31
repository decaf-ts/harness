/**
 * @module harness-board/ui
 * @description Client entry of the plugin (`@decaf-ts/harness-board/ui`).
 */
export { HarnessBoardPage } from "./components/harness-board-page/harness-board-page.component";
export { DcfHarnessBoardColumnsComponent } from "./components/columns/columns.component";
export { DcfHarnessBoardSourcesComponent } from "./components/sources/sources.component";
export { DcfHarnessBoardNewTaskComponent } from "./components/new-task/new-task.component";
export { DcfHarnessBoardViewsComponent } from "./components/orchestration/views.component";
export { BoardLayoutModel } from "./layout/BoardLayoutModel";
export { BoardSourcesLayoutModel } from "./layout/BoardSourcesLayoutModel";
export {
  OrchestrationBarModel,
  OrchestrationHeadingModel,
  OrchestrationTeamModel,
} from "./layout/OrchestrationBarModel";
export { DcfHarnessBoardOrchestrationService } from "./services/orchestration.service";
export type { OrchestrationTeamOption } from "./services/orchestration.service";
