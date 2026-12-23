/** Visual variants supported by the chat greeting. */
export type ChatGreetingVariant = 'greeting' | 'info';

/**
 * @description Tailwind class slots rendered by the chat greeting.
 * @property {string} root - Shared host geometry and text palette.
 * @property {Readonly<Record<ChatGreetingVariant, string>>} variant - Mutually exclusive greeting and information layouts.
 * @property {string} animated - Entrance animation and reduced-motion behavior.
 * @property {string} iconContainer - Decorative icon container.
 * @property {string} icon - Icon size and semantic color.
 * @property {string} titleRow - Row grouping the heading and its optional badge.
 * @property {string} title - Greeting heading typography.
 * @property {string} titleInfo - Informational heading typography.
 * @property {string} badge - Badge beside the heading (primary tint, AA in both palettes).
 * @property {string} message - Body copy typography and readable width.
 * @property {Readonly<Record<ChatGreetingVariant, string>>} content - Projected content layout per variant.
 * @property {string} link - Accessible link hit target and focus outline.
 * @property {string} linkIcon - Decorative link direction icon.
 * @interface IChatGreetingTheme
 * @memberOf module:agent/components/chat-greeting/theme
 */
export interface IChatGreetingTheme {
  readonly root: string;
  readonly variant: Readonly<Record<ChatGreetingVariant, string>>;
  readonly animated: string;
  readonly iconContainer: string;
  readonly icon: string;
  readonly titleRow: string;
  readonly title: string;
  readonly titleInfo: string;
  readonly badge: string;
  readonly message: string;
  readonly content: Readonly<Record<ChatGreetingVariant, string>>;
  readonly link: string;
  readonly linkIcon: string;
}

/** @description Tailwind classes consumed by the greeting template. @const chatGreetingTheme @type {IChatGreetingTheme} */
export const chatGreetingTheme = {
  root: 'dcf-chat-greeting min-w-0 text-[var(--dcf-harness-fg)]',
  variant: {
    greeting: 'flex flex-col items-center justify-center gap-2 p-6 text-center',
    info: 'flex flex-col items-start justify-center gap-2 rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-4 text-left forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
  },
  animated:
    'animate-[dcf-chat-greeting-enter_320ms_ease-out_both] motion-reduce:animate-none',
  iconContainer:
    'inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
  icon: 'block',
  titleRow: 'flex min-w-0 flex-wrap items-center justify-center gap-2',
  title: 'm-0 text-lg font-semibold text-[var(--dcf-harness-fg)]',
  titleInfo:
    'm-0 text-base font-semibold text-[var(--dcf-harness-fg)]',
  badge:
    'inline-flex items-center whitespace-nowrap rounded-lg border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] px-2 py-0.5 text-xs font-medium text-[var(--dcf-harness-fg)] forced-colors:border-[Highlight] forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
  message: 'm-0 max-w-xl text-sm leading-[calc(var(--dcf-font-size)*24/14)] text-[var(--dcf-harness-fg-muted)]',
  content: {
    greeting: 'flex min-w-0 flex-col items-center gap-2',
    info: 'flex min-w-0 flex-col items-start gap-2',
  },
  link: 'dcf-touch-target inline-flex min-h-11 min-w-[24px] items-center justify-center gap-1 rounded-sm px-2 text-sm font-medium text-[var(--dcf-harness-fg)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  linkIcon: 'h-4 w-4 -rotate-90',
} as const satisfies IChatGreetingTheme;
