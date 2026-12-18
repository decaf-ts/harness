/**
 * @module harness-ui/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component
 * @description Approval-mode selector of the workspace composer.
 * @summary Library dropdown over the {@link WorkspacePageService.approvalMode} state. The backend
 * has no approval-mode field yet, so the choice stays in page state and is reported as a gap.
 * @class HarnessWorkspaceApprovalSelectorComponent
 * @memberOf module:harness-ui/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  DcfButtonComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  Dynamic,
} from '@decaf-ts/for-angular';
import {
  WORKSPACE_APPROVAL_MODES,
  WorkspacePageService,
} from '../workspace-page.service';
import type { WorkspaceApprovalMode } from '../workspace-page.service';
import { harnessWorkspaceApprovalSelectorTheme } from './theme';
import type { IHarnessWorkspaceApprovalSelectorTheme } from './theme';

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspace-approval-selector',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
  ],
  templateUrl: './workspace-approval-selector.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceApprovalSelectorComponent {
  /** Tailwind class slots of the component. */
  protected readonly theme: IHarnessWorkspaceApprovalSelectorTheme = harnessWorkspaceApprovalSelectorTheme;

  private readonly page = inject(WorkspacePageService);

  /** Modes in display order. */
  protected readonly modes = WORKSPACE_APPROVAL_MODES;
  /** Whether the menu is open. */
  protected readonly open = signal(false);
  /** Current approval mode. */
  protected readonly current = this.page.approvalMode;

  /** Translation key of the current mode label. */
  protected readonly currentKey = () => `harness.workspace.approval.mode.${this.current()}`;

  /** Toggles the menu. */
  protected handleToggle(): void {
    this.open.update((open) => !open);
  }

  /** Applies the chosen approval mode. */
  protected handleSelect(mode: WorkspaceApprovalMode): void {
    this.page.selectApprovalMode(mode);
    this.open.set(false);
  }
}
