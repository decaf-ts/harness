import { Component } from "@angular/core";
import { AppShellComponent } from "./shell/app-shell.component";

/**
 * @description Root component of the harness web client
 * @summary Standalone host component mounted on `<ngx-harness-root>`; it renders
 * the application shell, which owns the session sidebar and the routed main
 * surface.
 * @class AppComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-root",
  imports: [AppShellComponent],
  template: "<ngx-harness-shell />",
  standalone: true,
})
export class AppComponent {}
