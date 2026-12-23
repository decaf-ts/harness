/**
 * @module harness-ui/chat/skill-row/theme
 * @description Visual slots of the skill row of the chat.
 * @summary A borderless line (icon, "Skill", name, chevron), like the tool rows beside it, and the
 * card it opens: the skill name in a chip over the text of the skill, in a terminal look. Every
 * colour is a `var(--dcf-harness-*)` token, which flips with the palette by itself.
 */

/** Layout and type shared by the name and by the error line that replaces it. */
const nameBase = "min-w-0 truncate font-mono text-sm";

/** Layout and type shared by the text of the skill and by the text of a failed call. */
const bodyBase =
  "m-0 max-h-52 overflow-auto whitespace-pre-wrap wrap-anywhere px-4 pb-3 font-mono text-sm leading-[1.5] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]";

/**
 * @description Class map of the skill row.
 * @property {string} root - Column holding the line and the card.
 * @property {string} trigger - Borderless line that opens and closes the card.
 * @property {string} icon - Box of the skill icon.
 * @property {string} label - "Skill" text of the line.
 * @property {string} name - Skill name of the line.
 * @property {string} nameError - First error line; replaces `name` when the call failed.
 * @property {string} highlight - Pulse of the name while the call runs.
 * @property {string} status - Visually hidden state text.
 * @property {string} chevron - Box of the chevron.
 * @property {string} chevronOpen - Rotation of the chevron while the card is open.
 * @property {string} card - Card with the text of the skill.
 * @property {string} cardHeader - Top of the card: "Skill" and the chip.
 * @property {string} chip - Skill name inside the card.
 * @property {string} body - Scrollable text of the skill.
 * @property {string} bodyError - Text of a failed call; replaces `body`.
 * @interface IHarnessChatSkillRowTheme
 * @memberOf module:harness-ui/chat/skill-row/theme
 */
export interface IHarnessChatSkillRowTheme {
  readonly root: string;
  readonly trigger: string;
  readonly icon: string;
  readonly label: string;
  readonly name: string;
  readonly nameError: string;
  readonly highlight: string;
  readonly status: string;
  readonly chevron: string;
  readonly chevronOpen: string;
  readonly card: string;
  readonly cardHeader: string;
  readonly chip: string;
  readonly body: string;
  readonly bodyError: string;
}

/**
 * @description Theme of the skill row of the chat.
 * @const harnessChatSkillRowTheme
 * @type {IHarnessChatSkillRowTheme}
 * @memberOf module:harness-ui/chat/skill-row/theme
 */
export const harnessChatSkillRowTheme = {
  root: "flex min-w-0 flex-col gap-2",
  trigger:
    "flex max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border-0 py-0.5 pr-1 pl-0 text-left text-sm text-[var(--dcf-harness-fg-muted)] transition-colors hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-default disabled:hover:text-[var(--dcf-harness-fg-muted)] motion-reduce:transition-none",
  icon: "inline-flex size-4 shrink-0 items-center justify-center",
  label: "shrink-0",
  name: nameBase,
  nameError: `${nameBase} text-[var(--dcf-harness-color-text-danger)]`,
  highlight: "animate-pulse motion-reduce:animate-none",
  status: "sr-only",
  chevron:
    "inline-flex size-4 shrink-0 items-center justify-center transition-transform duration-150 motion-reduce:transition-none",
  chevronOpen: "rotate-90",
  card: "flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)]",
  cardHeader:
    "flex min-w-0 items-center gap-2 px-4 pt-3 pb-2 text-sm text-[var(--dcf-harness-fg-muted)]",
  chip: "min-w-0 truncate rounded-md bg-[var(--dcf-harness-bg-2)] px-2 py-1 font-mono text-[var(--dcf-harness-fg)]",
  body: `${bodyBase} text-[var(--dcf-harness-fg-muted)]`,
  bodyError: `${bodyBase} text-[var(--dcf-harness-color-text-danger)]`,
} as const satisfies IHarnessChatSkillRowTheme;
