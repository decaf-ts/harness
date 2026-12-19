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
import { agentSessionHeaderTheme } from './theme';
import type { IAgentSessionHeaderTheme } from './theme';
import { AgentTranslateFallbackPipe } from '../../i18n/agent-translate-fallback.pipe';
import { HarnessInnerAriaDirective } from '../../../harness/shell/harness-rail/harness-inner-aria.directive';

/** Session lifecycle status shown by the header status chip. */
export type AgentSessionStatus = 'idle' | 'running' | 'done' | 'error';

@Dynamic()
@Component({
  selector: 'ngx-decaf-agent-session-header',
  templateUrl: './agent-session-header.component.html',
  styleUrl: './agent-session-header.component.scss',
  imports: [DcfButtonComponent, AgentTranslateFallbackPipe, HarnessInnerAriaDirective],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfAgentSessionHeaderComponent implements IDecafComponent {
  /** Tailwind class map of the header slots. */
  readonly theme: IAgentSessionHeaderTheme = agentSessionHeaderTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-agent-session-header-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service dark palette. */
  readonly enableDarkMode = input(true);
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${agentSessionHeaderTheme.root} ${this.className()}`.trim());

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  readonly title = input<string>('');
  readonly titleKey = input<string>('');
  readonly titleFallback = input<string>('Session');
  readonly subtitle = input<string>('');
  readonly status = input<AgentSessionStatus>('idle');
  readonly showStatus = input<boolean>(true);
  readonly showMenu = input<boolean>(false);
  readonly menuLabelKey = input<string>('agent.session.menu');
  readonly menuLabelFallback = input<string>('Session actions');

  readonly menu = output<void>();

  readonly statusLabelKey = computed(() => `agent.session.status.${this.status()}`);
  readonly statusLabelFallback = computed(() => {
    switch (this.status()) {
      case 'running':
        return 'Running';
      case 'done':
        return 'Done';
      case 'error':
        return 'Error';
      default:
        return 'Idle';
    }
  });
}
