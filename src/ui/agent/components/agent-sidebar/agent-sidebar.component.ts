import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  input,
  output,
  ChangeDetectionStrategy,
  ElementRef,
  effect,
  inject,
  model,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { agentSidebarTheme } from './theme';
import type { IAgentSidebarTheme } from './theme';
import { AgentTranslateFallbackPipe } from '../../i18n/agent-translate-fallback.pipe';
import { HarnessInnerAriaDirective } from '../../../harness/shell/harness-rail/harness-inner-aria.directive';

/** Plugin lifecycle state shown in the sidebar status list. */
export type AgentSidebarPluginState = 'active' | 'inactive' | 'error';

/** Descriptor of one plugin status row. */
export interface AgentSidebarPluginStatus {
  id: string;
  label: string;
  state: AgentSidebarPluginState;
  detail?: string;
}

@Dynamic()
@Component({
  selector: 'ngx-decaf-agent-sidebar',
  templateUrl: './agent-sidebar.component.html',
  styleUrl: './agent-sidebar.component.scss',
  imports: [CommonModule, DcfButtonComponent, AgentTranslateFallbackPipe, HarnessInnerAriaDirective],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfAgentSidebarComponent implements IDecafComponent {
  /** Tailwind class map of the sidebar slots. */
  readonly theme: IAgentSidebarTheme = agentSidebarTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-agent-sidebar-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service dark palette. */
  readonly enableDarkMode = input(true);

  readonly collapsed = input<boolean>(false);
  readonly collapsible = input<boolean>(true);

  /** Root theme classes joined with caller classes and the active width variant. */
  readonly elementClass = computed(
    () =>
      `${agentSidebarTheme.root} ${agentSidebarTheme.variant[this.collapsed() ? 'collapsed' : 'expanded']} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  readonly title = input<string>('');
  readonly titleKey = input<string>('');
  readonly titleFallback = input<string>('Harness');

  readonly newSessionLabelKey = input<string>('agent.sidebar.newSession');
  readonly newSessionLabelFallback = input<string>('New session');
  readonly newSessionDisabled = input<boolean>(false);

  readonly plugins = input<AgentSidebarPluginStatus[]>([]);
  readonly showPluginStatus = input<boolean>(true);

  readonly ariaLabelKey = input<string>('');
  readonly ariaLabelFallback = input<string>('Sidebar');
  readonly sessionsLabelKey = input<string>('agent.sidebar.sessions');
  readonly sessionsLabelFallback = input<string>('Sessions');
  readonly pluginsLabelKey = input<string>('agent.sidebar.plugins');
  readonly pluginsLabelFallback = input<string>('Plugin status');

  readonly collapseLabelKey = input<string>('agent.sidebar.collapse');
  readonly collapseLabelFallback = input<string>('Collapse sidebar');
  readonly expandLabelKey = input<string>('agent.sidebar.expand');
  readonly expandLabelFallback = input<string>('Expand sidebar');

  readonly newSession = output<void>();
  readonly pluginOpen = output<AgentSidebarPluginStatus>();
  readonly collapseChange = output<boolean>();

  /** Sidebar element id derived from the component `uid`. */
  readonly sidebarId = computed(() => `${this.uid()}-sidebar`);
  /** Sessions region id derived from {@link sidebarId}. */
  readonly sessionsId = computed(() => `${this.sidebarId()}-sessions`);

  readonly toggleLabelKey = computed(() => (this.collapsed() ? this.expandLabelKey() : this.collapseLabelKey()));
  readonly toggleLabelFallback = computed(() =>
    this.collapsed() ? this.expandLabelFallback() : this.collapseLabelFallback()
  );

  toggleCollapsed(): void {
    if (!this.collapsible()) return;
    this.collapseChange.emit(!this.collapsed());
  }

  pluginStateKey(state: AgentSidebarPluginState): string {
    return `agent.sidebar.plugin.${state}`;
  }

  pluginStateFallback(state: AgentSidebarPluginState): string {
    switch (state) {
      case 'active':
        return 'Active';
      case 'error':
        return 'Error';
      default:
        return 'Inactive';
    }
  }
}
