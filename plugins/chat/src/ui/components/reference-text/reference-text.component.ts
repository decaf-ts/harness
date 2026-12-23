import {
  Component,
  computed,
  input,
  ChangeDetectionStrategy,
  ElementRef,
  effect,
  inject,
  model,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { chatReferenceTextTheme } from './theme';
import type { IChatReferenceTextTheme } from './theme';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { DcfHarnessSkillPreviewService } from '../../services/harness-skill-preview.service';
import { parseReferenceTokens, type ReferenceChipToken, type ReferenceToken } from './reference-tokens';

/**
 * @description Render user-authored text with inline file, folder and skill references
 * @summary Splits a user message into plain text runs and reference chips so a
 * `@relative/path`, a `@folder/`, or a `/skill` mention is visually distinct from
 * surrounding prose. File and folder chips are non-interactive labels. A skill chip
 * whose exact name is a catalog skill with a path, when the `AGENT_SKILL_TRANSPORT`
 * and `AGENT_SKILL_PREVIEW_OPENER` tokens are provided, is an `ngx-decaf-button` (a
 * native button) that asks the shell to open the skill source preview; every other
 * skill chip (unknown, without a path, or without the tokens) stays a plain label.
 * The original spelling is exposed as the title and accessible name so the exact
 * referenced path survives truncation.
 * @class DcfHarnessChatReferenceTextComponent
 * @example
 * ```html
 * <ngx-decaf-harness-chat-reference-text text="compare @src/index.ts with /summarize" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-reference-text',
  templateUrl: './reference-text.component.html',
  styleUrl: './reference-text.component.scss',
  imports: [DcfHarnessChatIconComponent, DcfButtonComponent, NgTemplateOutlet],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatReferenceTextComponent implements IDecafComponent {
  /** Theme class slots consumed by the template. */
  readonly theme: IChatReferenceTextTheme = chatReferenceTextTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly skillPreview = inject(DcfHarnessSkillPreviewService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-chat-reference-text-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service dark palette. */
  readonly enableDarkMode = input(true);
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${chatReferenceTextTheme.root} ${this.className()}`.trim());

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    effect(() => {
      for (const token of this.tokens()) {
        if (token.kind === 'reference' && token.reference === 'skill') {
          void this.skillPreview.ensureCatalog(token.value);
        }
      }
    });
  }

  /** User-authored text to split into text runs and reference chips. */
  readonly text = input<string>('');

  /** Parsed text/reference segments. */
  readonly tokens = computed<ReferenceToken[]>(() => parseReferenceTokens(this.text()));

  /** Narrows a token to its chip shape for the template. */
  asReference(token: ReferenceToken): ReferenceChipToken {
    return token as ReferenceChipToken;
  }

  /**
   * @description Whether a chip token opens the skill source preview
   * @summary Only a skill token whose exact value is a known catalog skill with a path, when the
   * skill transport and opener tokens are provided, becomes a button; every other chip stays a
   * plain label.
   * @param {ReferenceChipToken} token - Parsed chip token.
   * @return {boolean} `true` when the chip renders as an interactive button.
   */
  canPreview(token: ReferenceChipToken): boolean {
    return token.reference === 'skill' && this.skillPreview.canPreview(token.value);
  }

  /**
   * @description Ask the shell to open the source preview for a skill name
   * @param {string} name - Skill name of the clicked chip.
   * @return {void}
   */
  openSkill(name: string): void {
    this.skillPreview.open(name);
  }
}
