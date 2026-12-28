/**
 * @module harness-workspaces/ui/components/view/view.component
 * @description The other view of the side menu of the Workspace (`ngx-decaf-harness-workspaces-view`).
 * @summary Draws the component a plugin registered for the slot `workspace.sidebar.view`, the file tree today,
 * one for each workspace, with its loading line and its failure with Retry.
 * @class DcfHarnessWorkspacesViewComponent
 * @memberOf module:harness-workspaces/ui/components/view/view.component
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, untracked } from '@angular/core';
import { DcfButtonComponent, Dynamic, mergeTheme } from '@decaf-ts/for-angular';
import { TranslatePipe } from '@ngx-translate/core';
import { componentFailed, componentOf, requestComponent, retryComponent } from '@decaf-ts/harness-core/ui/common';
import type { WorkspaceSidebarViewEntry } from '../list/view.registry';
import { workspacesViewTheme } from './theme';
import type { IWorkspacesViewTheme } from './theme';

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspaces-view',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, TranslatePipe],
  templateUrl: './view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesViewComponent {
  /** Consumer theme override. */
  readonly theme = input<Partial<IWorkspacesViewTheme>>();
  /** Theme in force. */
  protected readonly resolvedTheme = computed(() =>
    mergeTheme<IWorkspacesViewTheme>(workspacesViewTheme, this.theme())
  );

  /** The registered view. */
  readonly entry = input.required<WorkspaceSidebarViewEntry>();
  /** Workspace shown. */
  readonly workspaceId = input.required<string>();
  /** Root folder of that workspace. */
  readonly workspacePath = input('');

  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  /** The workspace as a list, so a change of it creates the component again. */
  protected readonly workspaces = computed(() => [this.workspaceId()]);

  /** Inputs of the mounted component: the host values its entry names. */
  protected readonly inputs = computed<Record<string, unknown>>(() => {
    const values: Record<string, unknown> = {
      workspaceId: this.workspaceId(),
      workspacePath: this.workspacePath(),
      treeOnly: true,
    };
    return Object.fromEntries(
      (this.entry().hostInputs ?? []).filter((name) => name in values).map((name) => [name, values[name]])
    );
  });

  constructor() {
    effect(() => {
      const entry = this.entry();
      untracked(() => requestComponent(entry));
    });
  }
}
