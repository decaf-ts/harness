/**
 * @module ui/harness/workspaces/bottom/bottom.component
 * @description Bottom part of the Workspace page.
 * @summary Mounted as the `footer` shell slot of `WorkspacePageModel`, which the shell shows and hides.
 * Draws the component a plugin registered (`workspaceBottomEntry`), the terminal today. The shell builds
 * its regions even while they are hidden, so nothing is loaded or mounted before the part has a size.
 * After that the component stays mounted while the part is hidden, and a change of workspace while
 * hidden waits until it is shown.
 * @class DcfHarnessWorkspacesBottomComponent
 * @memberOf module:ui/harness/workspaces/bottom/bottom.component
 */
import { CommonModule, DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { DcfButtonComponent, Dynamic, mergeTheme } from '@decaf-ts/for-angular';
import { TranslatePipe } from '@ngx-translate/core';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from '../../api/harness-api.service';
import {
  componentFailed,
  componentOf,
  requestComponent,
  retryComponent,
} from '../../right-panel/harness-right-panel/lazy-component';
import { isPluginActive } from '../../right-panel/harness-right-panel/plugin-activity';
import { WorkspaceService } from '../workspace.service';
import { WORKSPACE_BOTTOM_KEY, workspaceBottomEntry } from './bottom.registry';
import type { WorkspaceBottomEntry } from './bottom.registry';
import { workspacesBottomTheme } from './theme';
import type { IWorkspacesBottomTheme } from './theme';

@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspaces-bottom',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, TranslatePipe],
  templateUrl: './bottom.component.html',
  styleUrl: './bottom.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesBottomComponent implements AfterViewInit {
  /** Consumer theme override. */
  readonly theme = input<Partial<IWorkspacesBottomTheme>>();
  /** Theme in force. */
  protected readonly resolvedTheme = computed(() =>
    mergeTheme<IWorkspacesBottomTheme>(workspacesBottomTheme, this.theme())
  );

  private readonly page = inject(WorkspaceService);
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  protected readonly entry = workspaceBottomEntry;
  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  /** Whether the shell shows the part: a hidden one has no size. */
  protected readonly shown = signal(false);
  /** Workspace of the mounted component: the last one seen while the part was shown. */
  private readonly workspaceId = linkedSignal<{ shown: boolean; id: string | null }, string | null>({
    source: () => ({ shown: this.shown(), id: this.page.activeWorkspaceId() }),
    computation: ({ shown, id }, previous) => (shown ? id : (previous?.value ?? null)),
  });
  /** That workspace as a list, so a change of it creates the component again. */
  protected readonly workspaces = computed(() => {
    const id = this.workspaceId();
    return id ? [id] : [];
  });

  /** Inputs of the mounted component: the host values its entry names. */
  protected readonly inputs = computed<Record<string, unknown>>(() => {
    const id = this.workspaceId();
    const values: Record<string, unknown> = {
      workspaceId: id ?? undefined,
      sessionId: this.page.activeSessionId() ?? this.page.draftSessionId?.() ?? undefined,
      apiBaseUrl: this.apiBaseUrl,
      apiToken: this.apiToken?.(),
      instanceKey: `${WORKSPACE_BOTTOM_KEY}${id}`,
      takeFocus: this.askedFor(),
    };
    return Object.fromEntries(
      (this.entry()?.hostInputs ?? []).filter((name) => name in values).map((name) => [name, values[name]])
    );
  });

  constructor() {
    effect(() => {
      const entry = this.entry();
      if (entry && this.workspaceId() && this.isAvailable(entry)) untracked(() => requestComponent(entry));
    });
  }

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    const box = this.box().nativeElement;
    const observer = new ResizeObserver(() => this.shown.set(box.clientHeight > 0));
    observer.observe(box);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  /** Whether the plugin of the entry is on. */
  protected isAvailable(entry: WorkspaceBottomEntry): boolean {
    return isPluginActive(entry.pluginId);
  }

  /** Settings address of a plugin that is off. */
  protected settingsHref(entry: WorkspaceBottomEntry): string {
    return `/settings/${encodeURIComponent(entry.settingsKey ?? entry.pluginId ?? '')}`;
  }

  /** Follows the "Enable to use" link through the router when there is one. */
  protected handleEnableLink(event: MouseEvent, entry: WorkspaceBottomEntry): void {
    if (!this.router) return;
    event.preventDefault();
    void this.router.navigateByUrl(this.settingsHref(entry));
  }

  /** Whether the focus is on the button that shows this part, and not in the composer or nowhere after a reload. */
  private askedFor(): boolean {
    const region = this.box().nativeElement.closest('[id]')?.id;
    return !!region && this.document.activeElement?.getAttribute('aria-controls') === region;
  }
}
