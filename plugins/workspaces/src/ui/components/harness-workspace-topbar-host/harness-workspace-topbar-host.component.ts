/**
 * @module harness-workspaces/ui/components/harness-workspace-topbar-host/harness-workspace-topbar-host.component
 * @description Host of the Workspace page top slot.
 * @summary Mounted as the `top` shell slot entry of `WorkspacePageModel`. Renders
 * `ngx-decaf-harness-workspace-topbar` and projects every registered topbar action
 * (`workspaceTopbarEntries()`) after the new-session button, forwarding the active workspace id,
 * its folder path, the stored `defaultEditor`, the API base URL and the optional API token.
 * Each action loads its component when the entry arrives and draws it once it is there; while it
 * loads, or when it fails, nothing is drawn.
 * @class HarnessWorkspaceTopbarHostComponent
 * @memberOf module:harness-workspaces/ui/components/harness-workspace-topbar-host/harness-workspace-topbar-host.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { Dynamic } from '@decaf-ts/for-angular';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from '@decaf-ts/harness-core/ui/common';
import { componentOf, requestComponent } from '@decaf-ts/harness-core/ui/common';
import { HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { HarnessWorkspaceTopbarComponent } from '../harness-workspace-topbar/harness-workspace-topbar.component';
import { WorkspaceService } from '../../services/workspace.service';
import { workspaceTopbarEntries } from './workspace-topbar.registry';
import type { WorkspaceTopbarEntry } from './workspace-topbar.registry';
import { harnessWorkspaceTopbarHostTheme } from './theme';
import type { IHarnessWorkspaceTopbarHostTheme } from './theme';

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspace-topbar-host',
  standalone: true,
  imports: [CommonModule, HarnessWorkspaceTopbarComponent],
  templateUrl: './harness-workspace-topbar-host.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Without it the host is an inline flex item and the topbar shrinks to its content.
  host: { class: 'contents' },
})
export class HarnessWorkspaceTopbarHostComponent {
  /** Tailwind class slots of the host wrapper. */
  readonly theme: IHarnessWorkspaceTopbarHostTheme = harnessWorkspaceTopbarHostTheme;
  private readonly page = inject(WorkspaceService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });

  /** Registered topbar actions, sorted by order. */
  protected readonly entries = workspaceTopbarEntries;
  protected readonly componentOf = componentOf;

  /** Host context values available to projected actions. */
  private readonly hostValues = computed<Record<string, unknown>>(() => ({
    workspaceId: this.page.activeWorkspaceId(),
    workspacePath: this.page.activeWorkspace()?.path ?? '',
    defaultEditor: this.preferences.workspace().defaultEditor,
    apiBaseUrl: this.apiBaseUrl,
    apiToken: this.apiToken?.(),
  }));

  constructor() {
    effect(() => {
      for (const entry of this.entries()) untracked(() => requestComponent(entry));
    });
  }

  /**
   * Inputs forwarded to a topbar action: the host values named in `hostInputs`.
   * @param {WorkspaceTopbarEntry} entry - registered action entry.
   * @returns {Record<string, unknown>} the component inputs.
   */
  protected inputsFor(entry: WorkspaceTopbarEntry): Record<string, unknown> {
    if (!entry.hostInputs?.length) return {};
    const context = this.hostValues();
    const inputs: Record<string, unknown> = {};
    for (const name of entry.hostInputs) {
      if (name in context) inputs[name] = context[name];
    }
    return inputs;
  }
}
