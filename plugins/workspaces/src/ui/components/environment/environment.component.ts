/**
 * @module harness-workspaces/ui/components/environment/environment.component
 * @description The Environment group of the session info box.
 * @summary The folder of the conversation and the lines the plugins give to the `environment` place.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { WorkspaceService } from "@harness/ui";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfHarnessWorkspacesInfoEntriesComponent } from "../info-entries/info-entries.component";
import { harnessWorkspacesEnvironmentTheme } from "./theme";

/**
 * @description Environment of a conversation (`ngx-decaf-harness-workspaces-environment`)
 * @class DcfHarnessWorkspacesEnvironmentComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-environment",
  standalone: true,
  imports: [TranslatePipe, DcfHarnessInfoGroupComponent, DcfHarnessWorkspacesInfoEntriesComponent],
  templateUrl: "./environment.component.html",
  styleUrl: "./environment.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesEnvironmentComponent {
  private readonly page = inject(WorkspaceService);
  protected readonly theme = harnessWorkspacesEnvironmentTheme;
  protected readonly rows = harnessInfoRowTheme;

  readonly sessionId = input<string>();
  readonly workspaceId = input<string>();
  readonly provider = input<string>();
  readonly apiBaseUrl = input<string>("");
  readonly apiToken = input<string>();

  protected readonly folder = computed(() => this.page.workspaces().find(({ workspaceId }) => workspaceId === this.workspaceId()));
  /** What the lines of the plugins may ask for. */
  protected readonly values = computed(() => ({
    sessionId: this.sessionId(),
    workspaceId: this.workspaceId(),
    provider: this.provider(),
    apiBaseUrl: this.apiBaseUrl(),
    apiToken: this.apiToken(),
  }));
}
