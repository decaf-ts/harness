import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfSpinnerComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { AgentTranslateFallbackPipe } from '../../helpers/agent-translate-fallback.pipe';
import { DcfHarnessSkillPreviewService } from '../../services/harness-skill-preview.service';
import { DcfHarnessChatCodeBlockComponent } from '../code-block/code-block.component';
import { harnessSkillSourcePreviewTheme } from './theme';
import type { IHarnessSkillSourcePreviewTheme } from './theme';

/** Load state of the previewed skill source. */
export type HarnessSkillSourcePreviewState = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * @description Right-panel preview of one skill's raw `SKILL.md` source
 * @summary Reads the bounded raw source of the skill named by the `name` input through
 * {@link DcfHarnessSkillPreviewService} (and so through `AGENT_SKILL_TRANSPORT`) and renders it
 * with the shared `ngx-decaf-harness-chat-code-block` without interpreting the text. Loading, failed and
 * truncated states are explicit; changing `name` reloads the source so clicking another skill chip
 * while the tab is open updates its text. Fails closed to the failed state when no transport is
 * provided. The host palette follows {@link NgxMediaService}.
 * @class DcfHarnessChatSkillSourcePreviewComponent
 * @example
 * ```html
 * <ngx-decaf-harness-chat-skill-source-preview name="review-pr" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-skill-source-preview',
  standalone: true,
  imports: [DcfSpinnerComponent, DcfHarnessChatCodeBlockComponent, AgentTranslateFallbackPipe],
  templateUrl: './skill-source-preview.component.html',
  styleUrl: './skill-source-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatSkillSourcePreviewComponent implements IDecafComponent {
  /** Theme slots of the skill source preview. */
  readonly theme: IHarnessSkillSourcePreviewTheme = harnessSkillSourcePreviewTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly preview = inject(DcfHarnessSkillPreviewService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-skill-source-preview-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service dark palette. */
  readonly enableDarkMode = input(true);
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${harnessSkillSourcePreviewTheme.root} ${this.className()}`.trim()
  );

  /** Name of the skill whose source is previewed. */
  readonly name = input<string>('');
  /** Current load state of the preview. */
  readonly state = signal<HarnessSkillSourcePreviewState>('idle');
  /** Raw source text of the loaded skill. */
  readonly content = signal('');
  /** Whether the loaded source was cut at the size limit. */
  readonly truncated = signal(false);

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          dark
        )
      );
    });
    effect((onCleanup) => {
      const name = this.name().trim();
      let active = true;
      onCleanup(() => {
        active = false;
      });
      if (!name) {
        this.state.set('idle');
        this.content.set('');
        this.truncated.set(false);
        return;
      }
      this.state.set('loading');
      this.content.set('');
      this.truncated.set(false);
      this.preview
        .source(name)
        .then((view) => {
          if (!active) return;
          this.content.set(view.content);
          this.truncated.set(view.truncated === true);
          this.state.set('ready');
        })
        .catch(() => {
          if (!active) return;
          this.state.set('failed');
        });
    });
  }
}
