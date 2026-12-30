/**
 * @module harness-chat/ui/components/skill-row/theme
 * @description Visual slots of the skill row of the chat.
 * @summary A borderless line (icon, "Skill", name, chevron), like the tool rows beside it, and the
 * card it opens: the skill name in a chip over the text of the skill, in a terminal look. Every
 * colour is a `var(--dcf-harness-*)` token, which flips with the palette by itself.
 */

import { chatBlock, chatCard, chatCardHost, chatLine } from "../../theme/line";

/** Layout and type shared by the name and by the error line that replaces it. */
const nameBase = "min-w-0 truncate font-mono text-sm";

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
 * @property {string} cardHost - Host of the library card with the text of the skill.
 * @property {string} card - Surface of that card.
 * @property {string} cardContent - Column of the header and the text.
 * @property {string} cardHeader - Top of the card: "Skill" and the chip.
 * @property {string} chip - Wrapper of the library badge with the skill name; the badge paints it.
 * @property {string} chipText - Skill name inside the badge.
 * @property {string} body - Scrollable text of the skill.
 * @property {string} bodyError - Text of a failed call; replaces `body`.
 * @interface IHarnessChatSkillRowTheme
 * @memberOf module:harness-chat/ui/components/skill-row/theme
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
  readonly cardHost: string;
  readonly card: string;
  readonly cardContent: string;
  readonly cardHeader: string;
  readonly chip: string;
  readonly chipText: string;
  readonly body: string;
  readonly bodyError: string;
}

/**
 * @description Theme of the skill row of the chat.
 * @const harnessChatSkillRowTheme
 * @type {IHarnessChatSkillRowTheme}
 * @memberOf module:harness-chat/ui/components/skill-row/theme
 */
export const harnessChatSkillRowTheme = {
  root: "flex min-w-0 flex-col gap-2",
  trigger: chatLine,
  icon: "inline-flex size-4 shrink-0 items-center justify-center",
  label: "shrink-0",
  name: nameBase,
  nameError: `${nameBase} text-[var(--dcf-harness-color-text-danger)]`,
  highlight: "animate-pulse motion-reduce:animate-none",
  status: "sr-only",
  chevron:
    "inline-flex size-4 shrink-0 items-center justify-center transition-transform duration-150 motion-reduce:transition-none",
  chevronOpen: "rotate-90",
  cardHost: chatCardHost,
  card: chatCard,
  cardContent: "flex min-w-0 flex-col",
  cardHeader:
    "flex min-w-0 items-center gap-2 px-4 pt-3 pb-2 text-sm text-[var(--dcf-harness-fg-muted)]",
  chip: "min-w-0 *:block *:max-w-full *:truncate",
  chipText: "font-mono",
  body: `${chatBlock} text-[var(--dcf-harness-fg-muted)]`,
  bodyError: `${chatBlock} text-[var(--dcf-harness-color-text-danger)]`,
} as const satisfies IHarnessChatSkillRowTheme;
