/**
 * @module harness-projects/ui/panels
 * @description What the projects plugin adds to the orchestration page: the view Graph.
 * @summary `ProjectsPlugin` lists the class and the board draws the slot `orchestration.view`.
 * `components` holds the loader of the component the class names, so the screen is downloaded when
 * it is first drawn. Nothing here may import a component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The graph of the work: tasks, needs, the critical path, cost and the plan again window. */
@panel({
  id: "projects.orchestration-graph",
  pluginId: "projects",
  slot: "orchestration.view",
  title: "harness.projects.graph.view",
  order: 20,
  component: "GraphCanvas",
})
export class ProjectsOrchestrationGraphPanel {
  static readonly components = {
    GraphCanvas: () =>
      import("./components/graph-canvas/graph-canvas.component").then(
        (m) => m.GraphCanvas
      ),
  };
}
