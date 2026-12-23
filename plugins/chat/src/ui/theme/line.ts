/**
 * @module plugins/chat/src/ui/theme/line
 * @description The one look of the rows of the chat: skill, tool and turn telemetry.
 * @summary A borderless line that opens a library card with a monospace text block. The card
 * classes go to `ngx-decaf-card` with `size="blank"`, which is transparent by itself: `chatCardHost`
 * on the host and `chatCard` as `className`.
 */

/** Borderless line that opens and closes a card. */
export const chatLine =
  'flex max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border-0 py-0.5 pr-1 pl-0 text-left text-sm text-[var(--dcf-harness-fg-muted)] transition-colors hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] motion-reduce:transition-none disabled:cursor-default disabled:hover:text-[var(--dcf-harness-fg-muted)]';

/** Monospace text block, scrolling inside a bounded height. Each user adds the text colour. */
export const chatBlock =
  'm-0 max-h-52 overflow-auto whitespace-pre-wrap wrap-anywhere px-4 pb-3 font-mono text-sm leading-[1.5] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]';

/** Host of the card: the application stylesheet forces full height on cards of the chat page. */
export const chatCardHost = 'h-auto! w-full min-w-0';

/** Surface of the card. */
export const chatCard = 'h-auto! min-w-0 overflow-hidden! rounded-xl! bg-[var(--dcf-harness-bg-1)]!';
