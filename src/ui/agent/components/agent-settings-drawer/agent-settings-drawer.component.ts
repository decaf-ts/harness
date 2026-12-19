import {
  Component,
  ElementRef,
  Type,
  computed,
  effect,
  input,
  output,
  viewChild,
  ChangeDetectionStrategy,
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
import { agentSettingsDrawerTheme } from './theme';
import type { IAgentSettingsDrawerTheme } from './theme';
import { Model } from '@decaf-ts/decorator-validation';
import { DcfRendererComponent } from '@decaf-ts/for-angular';
import { AgentTranslateFallbackPipe } from '../../i18n/agent-translate-fallback.pipe';
import { HarnessInnerAriaDirective } from '../../../harness/shell/harness-rail/harness-inner-aria.directive';

/** Model accepted by the settings drawer renderer. */
export type AgentSettingsModel = string | Model | Type<Model>;

@Dynamic()
@Component({
  selector: 'ngx-decaf-agent-settings-drawer',
  templateUrl: './agent-settings-drawer.component.html',
  styleUrl: './agent-settings-drawer.component.scss',
  imports: [DcfRendererComponent, DcfButtonComponent, AgentTranslateFallbackPipe, HarnessInnerAriaDirective],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onDocumentKeydown($event)',
  },
})
export class DcfAgentSettingsDrawerComponent implements IDecafComponent {
  /** Tailwind class map of the drawer slots. */
  readonly theme: IAgentSettingsDrawerTheme = agentSettingsDrawerTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-agent-settings-drawer-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service dark palette. */
  readonly enableDarkMode = input(true);
  /** Root theme classes joined with caller classes and the active variant classes. */
  readonly elementClass = computed(
    () =>
      `${agentSettingsDrawerTheme.root} ${agentSettingsDrawerTheme.variant[this.variant()]} ${this.className()}`.trim()
  );

  readonly open = input<boolean>(false);
  readonly models = input<AgentSettingsModel[]>([]);
  readonly variant = input<'drawer' | 'panel'>('drawer');
  readonly titleKey = input<string>('agent.settings.title');
  readonly titleFallback = input<string>('Settings');
  readonly emptyKey = input<string>('agent.settings.empty');
  readonly emptyFallback = input<string>('No settings available');
  readonly closeLabelKey = input<string>('agent.settings.close');
  readonly closeLabelFallback = input<string>('Close settings');

  readonly openChange = output<boolean>();
  readonly dismiss = output<void>();

  /** Template ref to the close button host; focus moves to its inner button on open. */
  readonly closeButton = viewChild('closeButton', { read: ElementRef });

  readonly renderables = computed<(string | Model)[]>(() => this.models().map((model) => this.toRenderable(model)));
  readonly hasModels = computed(() => this.renderables().length > 0);

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    effect(() => {
      if (this.open() && this.closeButton()) {
        const button = this.closeButton()?.nativeElement.querySelector('button') as HTMLButtonElement | null;
        button?.focus();
      }
    });
  }

  closeDrawer(): void {
    this.openChange.emit(false);
    this.dismiss.emit();
  }

  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !this.open()) return;
    event.preventDefault();
    this.closeDrawer();
  }

  private toRenderable(model: AgentSettingsModel): string | Model {
    if (typeof model === 'string') return model;
    if (model instanceof Model) return model;
    try {
      return new (model as new (arg?: unknown) => Model)({});
    } catch {
      return (model as Type<Model>).name;
    }
  }
}
