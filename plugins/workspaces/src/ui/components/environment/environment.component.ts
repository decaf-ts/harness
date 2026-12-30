/**
 * @module harness-workspaces/ui/components/environment/environment.component
 * @description The Environment group of the session info box.
 * @summary The folder of the conversation, the instruction files that entered it and the lines the plugins give to the
 * `environment` place. A program installed on this computer (`*-cli`) does not receive the files, so none is asked for.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import type { SessionInstructionFile } from "@decaf-ts/harness/shared";
import { isCliProvider } from "@decaf-ts/harness-chat/shared";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { WORKSPACE_FILES_TABS } from "@decaf-ts/harness-files/ui/shell";
import { WorkspaceService } from "../../services/workspace.service";
import { isPluginActive } from "@decaf-ts/harness-core/ui/common";
import { TranslatePipe } from "@ngx-translate/core";
import type { SessionInfoTransport } from "../../transport/session-info.transport";
import { useSessionInfoTransport } from "../../transport/use-transport";
import { DcfHarnessWorkspacesInfoEntriesComponent } from "../info-entries/info-entries.component";
import { INFO_BOX } from "../info/info.registry";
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
  private readonly files = inject(WORKSPACE_FILES_TABS, { optional: true });
  private readonly box = inject(INFO_BOX, { optional: true });
  private readonly transport: () => SessionInfoTransport = useSessionInfoTransport(
    () => this.apiBaseUrl(),
    () => this.apiToken()
  );
  protected readonly instructions = signal<readonly SessionInstructionFile[]>([]);
  protected readonly failed = signal(false);
  protected readonly isCli = computed(() => isCliProvider(this.provider()));
  private reading = 0;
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

  constructor() {
    effect(() => {
      if (this.sessionId() && !this.isCli()) untracked(() => void this.load());
    });
  }

  /** Whether Files can open a file of the folder. */
  protected canOpen(): boolean {
    return !!this.files && isPluginActive("files");
  }

  protected handleOpen(path: string): void {
    this.files?.openFile(path);
    this.box?.close();
  }

  protected async load(): Promise<void> {
    const reading = ++this.reading;
    this.failed.set(false);
    try {
      const { files } = await this.transport().instructions(this.sessionId()!);
      if (reading === this.reading) this.instructions.set(files);
    } catch {
      if (reading === this.reading) this.failed.set(true);
    }
  }
}
