import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { GraphCanvas } from "@decaf-ts/for-angular/harness-ui";

/**
 * @description Task-graph route of the harness client
 * @summary Mounts the real `GraphCanvas` from `@decaf-ts/for-angular/harness-ui`
 * at `/graph` and `/graph/:rootTaskId`. The canvas loads the task-DAG
 * projection from `GET /graph` (optionally scoped to a project) and validates
 * cycles through `POST /graph/validate`; this page only binds the route context
 * into the component. With component input binding enabled, a `:rootTaskId`
 * path parameter and a `?projectId=` query parameter bind straight to the
 * inputs, and the canvas restricts the drawn graph to that task's subtree when
 * a root is present.
 * @class GraphPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-graph-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GraphCanvas],
  template: `
    <ngx-decaf-graph-canvas
      [projectId]="projectId()"
      [rootTaskId]="rootTaskId()"
      [height]="height()"
      [autoSelect]="true"
    />
  `,
})
export class GraphPage {
  /** Project selected through the `?projectId=` query parameter. */
  readonly projectId = input<string | null>(null);
  /** Subtree root selected through the `:rootTaskId` route parameter. */
  readonly rootTaskId = input<string | null>(null);
  /** Declared canvas viewport height, in pixels. */
  readonly height = input(560);
}
