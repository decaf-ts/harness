import { Component, input } from "@angular/core";
import { DecafPageOutletComponent } from "../../plugins/decaf-page-outlet.component";

/**
 * @description Route host for a contributed page selected by id.
 * @summary The `:pageId` route parameter is bound as an input through the
 * router's component input binding; the page outlet resolves and mounts the
 * matching contribution.
 * @class PluginPageHostComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-plugin-page-host",
  standalone: true,
  imports: [DecafPageOutletComponent],
  template: `<decaf-page-outlet [pageId]="pageId()" />`,
})
export class PluginPageHostComponent {
  /** Page contribution id from the route. */
  readonly pageId = input<string | undefined>(undefined);
}
