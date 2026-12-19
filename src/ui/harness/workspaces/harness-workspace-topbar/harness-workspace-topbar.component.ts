/**
 * @module harness-ui/workspaces/harness-workspace-topbar/harness-workspace-topbar.component
 * @description Top part of the Workspace page.
 * @summary Tab bar of the open sessions built on the library `ngx-decaf-tab` and a `+` action
 * that starts a new session.
 * @class HarnessWorkspaceTopbarComponent
 * @memberOf module:harness-ui/workspaces/harness-workspace-topbar/harness-workspace-topbar.component
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTabComponent,
  Dynamic,
} from "@decaf-ts/for-angular";
import { WorkspaceService } from "../workspace.service";
import { harnessWorkspaceTopbarTheme } from "./theme";
import type { IHarnessWorkspaceTopbarTheme } from "./theme";

/** Tab entry shape accepted by the library tab component. */
interface IWorkspaceTabItem {
  title: string;
  icon?: string;
  value?: string;
  url?: string;
  disabled?: boolean;
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-topbar",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTabComponent,
  ],
  templateUrl: "./harness-workspace-topbar.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceTopbarComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessWorkspaceTopbarTheme = harnessWorkspaceTopbarTheme;

  private readonly page = inject(WorkspaceService);

  /** Open session tabs as library tab items. */
  protected readonly tabItems = computed<IWorkspaceTabItem[]>(() =>
    this.page.openTabs().map((tab) => ({
      title: tab.title || "harness.workspace.sidebar.untitled",
    }))
  );

  /** Index of the active session tab, or `-1` when none is active. */
  protected readonly activeIndex = computed(() => {
    const active = this.page.activeSessionId();
    return this.page.openTabs().findIndex((tab) => tab.sessionId === active);
  });

  /** Opens the session of the activated tab. */
  protected handleTabChange(event: {
    index: number;
    item: IWorkspaceTabItem;
  }): void {
    const tab = this.page.openTabs()[event.index];
    if (tab) void this.page.openSession(tab.sessionId, tab.title || undefined);
  }

  /** Starts a new session. */
  protected handleNewSession(): void {
    void this.page.newSession();
  }
}
