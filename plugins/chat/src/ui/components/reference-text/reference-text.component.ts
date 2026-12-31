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
  DcfTooltipDirective,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { chatReferenceTextTheme } from './theme';
import type { IChatReferenceTextTheme } from './theme';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { DcfHarnessSkillPreviewService } from '../../services/harness-skill-preview.service';
import { DcfHarnessComposerInsertService, HarnessInnerAriaDirective } from '@decaf-ts/harness-core/ui/common';
import { parseReferenceTokens, resolveAgentReferences, type ReferenceChipToken, type ReferenceToken } from './reference-tokens';
import { HARNESS_CHAT_AGENTS } from '../../tokens/agent-mentions.tokens';

/**
 * @description Render user-authored text with inline file, folder, agent and skill references
 * @summary Splits a user message into plain text runs and reference links. A
 * `@relative/path` or `@folder/` mention is drawn as the typed coloured link (quoted
 * `@"my docs/a.md"` keeps its quotes), in the message font and the brand-primary shade
 * token, with no pill, border or icon; a long path wraps. A known `@agent:<call name>`
 * from `HARNESS_CHAT_AGENTS` shows the agent display name; an unknown agent stays raw
 * text. A file mention is a library button that opens the file in the Files tab through
 * the composer insert service, with hover underline and a visible focus ring; Enter and
 * Space open it once (the native click is cancelled); a folder mention stays coloured text.
 * A `/skill` token keeps the existing pill: a skill whose exact name is a catalog skill
 * with a path, when the `AGENT_SKILL_TRANSPORT` and `AGENT_SKILL_PREVIEW_OPENER` tokens
 * are provided, is an `ngx-decaf-button` (a native button) that asks the shell to open
 * the skill source preview; every other skill pill (unknown, without a path, or without
 * the tokens) stays a plain label. The original spelling is exposed as the title and
 * accessible name so the exact referenced path survives truncation.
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
  imports: [DcfHarnessChatIconComponent, DcfButtonComponent, HarnessInnerAriaDirective, NgTemplateOutlet, DcfTooltipDirective],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatReferenceTextComponent implements IDecafComponent {
  /** Theme class slots consumed by the template. */
  readonly theme: IChatReferenceTextTheme = chatReferenceTextTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly skillPreview = inject(DcfHarnessSkillPreviewService);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService, { optional: true });
  private readonly agentSource = inject(HARNESS_CHAT_AGENTS, { optional: true });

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
    effect(() => {
      const text = this.text();
      if (!text.includes('@agent:') || !this.agentSource || this.agentSource.loaded()) return;
      void this.agentSource.load().catch(() => undefined);
    });
  }

  /** User-authored text to split into text runs and reference chips. */
  readonly text = input<string>('');

  /** Parsed text/reference segments with known agents resolved to their display names. */
  readonly tokens = computed<ReferenceToken[]>(() => {
    const agents = new Map(
      (this.agentSource?.agents() ?? []).map((agent) => [agent.callName, agent])
    );
    return resolveAgentReferences(parseReferenceTokens(this.text()), agents);
  });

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

  /**
   * @description Open one sent file mention in the Files tab
   * @summary Only file mentions open; a folder mention stays plain coloured text and asks
   * nothing of the shell. The opener is the host's registered file opener on
   * {@link DcfHarnessComposerInsertService}; without one the click is a no-op.
   * @param {ReferenceChipToken} token - Parsed mention token.
   * @return {void}
   */
  protected openReference(token: ReferenceChipToken): void {
    if (token.reference !== 'file') return;
    this.composerInsert?.openFile(token.value);
  }

  /**
   * @description Activate one file mention from the keyboard
   * @summary Enter and Space open the file once and cancel the native button click that would
   * otherwise fire a second time in a browser; any other key is left to the button.
   * @param {KeyboardEvent} event - The keydown event of the link button.
   * @param {ReferenceChipToken} token - Parsed mention token.
   * @return {void}
   */
  protected onLinkKeydown(event: KeyboardEvent, token: ReferenceChipToken): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.openReference(token);
  }
}
