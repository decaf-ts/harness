/**
 * @module harness-chat/ui/components/greeting/greeting.component
 * @description Empty-state greeting or informational card shown before a conversation starts.
 * @summary Preserves the upstream content, variant and optional call-to-action contracts.
 */
/* MIGRATION NOTES
 * DcfButtonComponent.clickEvent is typed as Event while the upstream linkClick output is MouseEvent.
 * The button's native click handler forwards the original browser event; this keeps the upstream output type.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Signal,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  Dynamic,
  generateRandomValue,
  NgxMediaService,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { ChatGreetingVariant } from './theme';
import { HarnessInnerAriaDirective } from '@decaf-ts/harness-core/ui/common';
import { chatGreetingTheme } from './theme';
import type { IChatGreetingTheme } from './theme';

/**
 * @description Computes the title of the greeting of an empty conversation, translated again when the language changes.
 * @summary Uses the text key the host gives, else the hero headline, else `null` for the default title.
 * @param {() => string | null | undefined} emptyText - text key of the host for an empty conversation.
 * @param {TranslateService | null} translate - translation service, when the chat has one.
 * @param {() => string | null} fallback - headline shown when the host gives no key.
 * @returns {Signal<string | null>} the translated title, the headline, or `null`.
 */
export function emptyGreetingTitleOf(
  emptyText: () => string | null | undefined,
  translate: TranslateService | null,
  fallback: () => string | null
): Signal<string | null> {
  const language = toSignal(translate?.onLangChange ?? EMPTY);
  return computed(() => {
    language();
    const key = emptyText() ?? null;
    return key ? (translate?.instant(key) ?? key) : fallback();
  });
}

/**
 * Empty-state greeting or informational card shown before a conversation starts,
 * with an optional call-to-action link.
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-greeting',
  standalone: true,
  imports: [CommonModule, TranslatePipe, DcfButtonComponent, DcfIconComponent, HarnessInnerAriaDirective],
  templateUrl: './greeting.component.html',
  styleUrl: './greeting.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatGreetingComponent implements IDecafComponent {
  /** Optional theme override merged over {@link chatGreetingTheme}. */
  readonly theme = input<Partial<IChatGreetingTheme>>();
  /** Effective theme map: component default merged with the `theme` override. */
  readonly resolvedTheme = computed<IChatGreetingTheme>(() =>
    mergeTheme<IChatGreetingTheme>(chatGreetingTheme, this.theme())
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Visual variant: greeting hero or informational panel. */
  readonly variant = input<ChatGreetingVariant>('greeting');
  /** Optional heading override. */
  readonly title = input<string | null>(null);
  /** Optional badge rendered beside the heading when non-empty. */
  readonly badge = input<string | null>(null);
  /** Optional body copy override. */
  readonly message = input<string | null>(null);
  /** Icon name rendered in the info variant. */
  readonly icon = input<string>('sparkles');
  /** Pixel size of the info icon. */
  readonly iconSize = input<number>(28);
  /** Destination of the optional call-to-action link. */
  readonly linkHref = input<string | null>(null);
  /** Label of the optional call-to-action link. */
  readonly linkLabel = input<string | null>(null);
  /** Whether the greeting animates in. */
  readonly animated = input<boolean>(true);
  /** Whether the body message paragraph is rendered; defaults to rendering it. */
  readonly showMessage = input<boolean>(true);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-chat-greeting-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);
  /** Emits the click event of the call-to-action link. */
  readonly linkClick = output<MouseEvent>();

  /** Trimmed badge text, or an empty string when no badge renders. */
  readonly resolvedBadge = computed(() => (this.badge() ?? '').trim());
  /** Validated visual variant, falling back to the greeting presentation. */
  readonly resolvedVariant = computed<ChatGreetingVariant>(() =>
    this.variant() === 'info' || this.variant() === 'greeting' ? this.variant() : 'greeting'
  );
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => {
    const theme = this.resolvedTheme();
    return `${theme.root} ${theme.variant[this.resolvedVariant()]} ${this.animated() ? theme.animated : ''} ${this.className()}`.trim();
  });

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
  }

  /** Forwards a link click to consumers while preserving the browser event. */
  handleLinkClick(event: Event): void {
    this.linkClick.emit(event as MouseEvent);
  }
}
