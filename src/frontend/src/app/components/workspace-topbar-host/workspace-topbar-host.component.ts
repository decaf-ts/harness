/**
 * @module app/components/workspace-topbar-host/workspace-topbar-host.component
 * @description Host of the Workspace page top slot.
 * @summary Mounted as the `top` shell slot entry of `WorkspacePageModel`. Renders
 * `ngx-decaf-harness-workspace-topbar` and projects every registered topbar action
 * (`workspaceTopbarEntries()`) after the new-session button, forwarding the active workspace id,
 * its folder path, the stored `defaultEditor`, the API base URL and the optional API token.
 * @class WorkspaceTopbarHostComponent
 * @memberOf module:app/components/workspace-topbar-host/workspace-topbar-host.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Dynamic } from '@decaf-ts/for-angular';
import { HARNESS_UI_API_BASE, HarnessPreferencesService, HarnessWorkspaceTopbarComponent, WorkspaceService } from '@harness/ui';
import { workspaceTopbarEntries } from '../../plugins/workspace-topbar.registration';
import type { WorkspaceTopbarEntry } from '../../plugins/workspace-topbar.registration';
import { resolveHarnessApiBase, resolveHarnessApiToken } from '../../services/harness-api.client';
import { workspaceTopbarHostTheme } from './theme';
import type { IWorkspaceTopbarHostTheme } from './theme';

@Dynamic()
@Component({
  selector: 'app-workspace-topbar-host',
  standalone: true,
  imports: [CommonModule, HarnessWorkspaceTopbarComponent],
  templateUrl: './workspace-topbar-host.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceTopbarHostComponent {
  /** Tailwind class slots of the host wrapper. */
  readonly theme: IWorkspaceTopbarHostTheme = workspaceTopbarHostTheme;
  private readonly page = inject(WorkspaceService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly apiBaseUrl =
    inject(HARNESS_UI_API_BASE, { optional: true }) ?? resolveHarnessApiBase();

  /** Registered topbar actions, sorted by order. */
  protected readonly entries = workspaceTopbarEntries;

  /** Host context values available to projected actions. */
  private readonly hostValues = computed<Record<string, unknown>>(() => ({
    workspaceId: this.page.activeWorkspaceId(),
    workspacePath: this.page.activeWorkspace()?.path ?? '',
    defaultEditor: this.preferences.workspace().defaultEditor,
    apiBaseUrl: this.apiBaseUrl,
    apiToken: resolveHarnessApiToken(),
  }));

  /**
   * Inputs forwarded to a topbar action: its static `data` merged with the host values named in
   * `hostInputs`.
   * @param {WorkspaceTopbarEntry} entry - registered action entry.
   * @returns {Record<string, unknown>} the component inputs.
   */
  protected inputsFor(entry: WorkspaceTopbarEntry): Record<string, unknown> {
    const inputs: Record<string, unknown> = { ...(entry.data ?? {}) };
    if (!entry.hostInputs?.length) return inputs;
    const context = this.hostValues();
    for (const name of entry.hostInputs) {
      if (name in context) inputs[name] = context[name];
    }
    return inputs;
  }
}
