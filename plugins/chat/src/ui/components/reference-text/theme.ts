/**
 * @module harness-chat/ui/components/reference-text/theme
 * @description Visual slots of the chat reference text component.
 * @summary Holds the interface and the class map that belong only to the reference text: the root
 * text wrapper, the plain text run, the typed mention link, its hover/focus action state, and the
 * skill pill surface with its truncating label and accent. File and folder mentions use the
 * brand-primary shade token as coloured inline text with no box; a skill keeps the pill.
 * @property {string} root - Root text wrapper classes (preserved whitespace and word wrapping).
 * @property {string} run - Plain text run classes.
 * @property {string} link - Typed mention text classes (brand-primary shade, breaks long paths).
 * @property {string} linkAction - Extra interactive mention classes (button reset, cursor, hover
 * underline and focus outline).
 * @property {string} chip - Skill pill surface classes (inline layout, palette surface, border and
 * monospace type).
 * @property {string} chipAction - Extra interactive chip classes for the skill chip button
 * (pointer cursor and focus outline).
 * @property {string} label - Chip label classes (single-line ellipsis).
 * @property {string} skill - Accent classes of the skill pill.
 * @interface IChatReferenceTextTheme
 * @memberOf module:harness-chat/ui/components/reference-text/theme
 */
export interface IChatReferenceTextTheme {
  readonly root: string;
  readonly run: string;
  readonly link: string;
  readonly linkAction: string;
  readonly chip: string;
  readonly chipAction: string;
  readonly label: string;
  readonly skill: string;
}

/**
 * @description Concrete theme of the chat reference text component.
 * @summary `as const satisfies` keeps the class strings literal. File and folder mentions carry
 * only the brand-primary shade colour and break long paths, without a border, surface, padding,
 * icon or monospace font; a skill keeps the pill and its icon.
 * @const chatReferenceTextTheme
 * @type {IChatReferenceTextTheme}
 * @memberOf module:harness-chat/ui/components/reference-text/theme
 */
export const chatReferenceTextTheme = {
  root: 'dcf-chat-reference-text whitespace-pre-wrap break-words wrap-anywhere',
  run: 'whitespace-pre-wrap',
  link: 'whitespace-pre-wrap wrap-anywhere text-[var(--dcf-harness-color-brand-primary-shade)]',
  linkAction:
    'inline cursor-pointer rounded-sm p-0 underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  chip: 'inline-flex items-center gap-1 mx-0.5 max-w-80 overflow-hidden rounded-md border bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 font-mono text-xs',
  chipAction:
    'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  label: 'overflow-hidden text-ellipsis whitespace-nowrap',
  skill: 'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)]',
} as const satisfies IChatReferenceTextTheme;
