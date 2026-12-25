/**
 * @module harness-chat/ui/components/reference-text/theme
 * @description Visual slots of the chat reference text component.
 * @summary Holds the interface and the class map that belong only to the reference text: the root
 * text wrapper, the plain text run, the chip surface, the truncating label and the per-kind chip
 * accents. Every slot is a documented Tailwind palette utility with its `dark:` counterpart in
 * the same string; the `chips` map is keyed by {@link ReferenceTokenKind} so a new reference kind
 * fails the compile until it is styled.
 */
import type { ReferenceTokenKind } from './reference-tokens';

/**
 * @description Class map describing the visual contract of the chat reference text.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-chat-reference-text` hook, while structure is exposed through `data-slot` attributes.
 * Palette-dependent surfaces carry their `dark:` counterparts in the same string, so light and
 * dark never drift apart. Chips keep the raw spelling in `title`/`aria-label` while the label
 * slot truncates the visible path.
 * @property {string} root - Root text wrapper classes (preserved whitespace and word wrapping).
 * @property {string} run - Plain text run classes.
 * @property {string} chip - Chip surface classes (inline layout, palette surface, border and
 * monospace type).
 * @property {string} chipAction - Extra interactive chip classes for the skill chip button
 * (pointer cursor and focus outline).
 * @property {string} label - Chip label classes (single-line ellipsis).
 * @property {Readonly<Record<ReferenceTokenKind, string>>} chips - Accent class of each reference
 * kind; a new member of {@link ReferenceTokenKind} must be added here.
 * @interface IChatReferenceTextTheme
 * @memberOf module:harness-chat/ui/components/reference-text/theme
 */
export interface IChatReferenceTextTheme {
  readonly root: string;
  readonly run: string;
  readonly chip: string;
  readonly chipAction: string;
  readonly label: string;
  readonly chips: Readonly<Record<ReferenceTokenKind, string>>;
}

/**
 * @description Concrete theme of the chat reference text component.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every {@link ReferenceTokenKind} is covered by `chips`.
 * @const chatReferenceTextTheme
 * @type {IChatReferenceTextTheme}
 * @memberOf module:harness-chat/ui/components/reference-text/theme
 */
export const chatReferenceTextTheme = {
  root: 'dcf-chat-reference-text whitespace-pre-wrap break-words',
  run: 'whitespace-pre-wrap',
  chip: 'inline-flex items-center gap-1 mx-0.5 max-w-80 overflow-hidden rounded-md border bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 font-mono text-xs',
  chipAction:
    'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  label: 'overflow-hidden text-ellipsis whitespace-nowrap',
  chips: {
    file: 'border-[var(--dcf-harness-color-success)] text-[var(--dcf-harness-color-brand-primary-shade)]',
    folder: 'border-dashed border-[var(--dcf-harness-color-border)] text-[var(--dcf-harness-color-brand-primary-shade)]',
    skill:
      'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)]',
  },
} as const satisfies IChatReferenceTextTheme;
