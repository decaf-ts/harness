/**
 * @module harness-workspaces/ui/components/view/view.component
 * @description The other view of the side menu of the Workspace (`ngx-decaf-harness-workspaces-view`).
 * @summary Draws the component a plugin registered for the slot `workspace.sidebar.view`, the file tree today,
 * one for each workspace, with its loading line and its failure with Retry and Close. It passes the repository title as
 * `treeTitle` and the optional `focusRequest` it is given (only a press of the toggle button raises it), and listens
 * to the `closeEvent` output of the mounted component to emit its own.
 * @class DcfHarnessWorkspacesViewComponent
 * @memberOf module:harness-workspaces/ui/components/view/view.component
 */
import { CommonModule, NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChildren,
} from '@angular/core';
import { DcfButtonComponent, Dynamic, mergeTheme } from '@decaf-ts/for-angular';
import { TranslatePipe } from '@ngx-translate/core';
import { componentFailed, componentOf, requestComponent, retryComponent } from '@decaf-ts/harness-core/ui/common';
import type { WorkspaceSidebarViewEntry } from '../list/view.registry';
import { workspacesViewTheme } from './theme';
import type { IWorkspacesViewTheme } from './theme';

/** What a mounted view may carry for the close of its frame. */
interface CloseableView {
  readonly closeEvent?: { subscribe: (callback: () => void) => { unsubscribe(): void } };
}

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspaces-view',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, TranslatePipe],
  templateUrl: './view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesViewComponent {
  private readonly injector = inject(Injector);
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
  /** Title of the repository, drawn once in the first line of the tree. */
  readonly title = input('');
  /** Sequence asking the mounted tree to open its search field; `null` on load and on a reload of the page. */
  readonly focusRequest = input<number | string | null>(null);
  /** Emitted when the mounted view or the Close button of its loading or failure message asks to be closed. */
  readonly closeEvent = output<void>();

  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  /** The workspace as a list, so a change of it creates the component again. */
  protected readonly workspaces = computed(() => [this.workspaceId()]);
  /** Outlets that mount the component, for its `closeEvent` output. */
  private readonly outlets = viewChildren(NgComponentOutlet);

  /** Inputs of the mounted component: the host values its entry names. */
  protected readonly inputs = computed<Record<string, unknown>>(() => {
    const values: Record<string, unknown> = {
      workspaceId: this.workspaceId(),
      workspacePath: this.workspacePath(),
      treeOnly: true,
      treeTitle: this.title(),
      focusRequest: this.focusRequest(),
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
    effect((onCleanup) => {
      const type = componentOf(this.entry());
      const workspaceId = this.workspaceId();
      if (!type) return;
      let active = true;
      let subscription: { unsubscribe(): void } | undefined;
      afterNextRender(
        () => {
          if (!active) return;
          const instance = this.outlets()[0]?.componentInstance as CloseableView | undefined;
          subscription = instance?.closeEvent?.subscribe(() => this.closeEvent.emit());
        },
        { injector: this.injector }
      );
      onCleanup(() => {
        active = false;
        subscription?.unsubscribe();
      });
      return workspaceId;
    });
  }
}
