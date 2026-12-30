import type { IHarnessAtFilePickerTheme } from '../at-file-picker/theme';
import type { IChatAttachmentInputTheme } from '../attachment-input/theme';
import type { IChatCodeBlockTheme } from '@decaf-ts/harness-core/ui';
import type { IHarnessCommandPopupSelectTheme } from '../command-popup-select/theme';
import type { IChatComposerTheme } from '../composer/theme';
import type { IChatConversationTheme } from '../conversation/theme';
import type { IHarnessChatGoalBarTheme } from '../goal-bar/theme';
import type { IChatGreetingTheme } from '../greeting/theme';
import type { IChatSlashCommandsTheme } from '../slash-commands/theme';
import type { IHarnessMarkdownTheme } from '@decaf-ts/harness-core/ui/markdown';
import type { IChatMessageActionsTheme } from '../message-actions/theme';
import type { IChatMessageTheme } from '../message/theme';
import type { IChatThinkingMessageTheme } from '../thinking-message/theme';
import type { IChatToolTheme } from '../tool/theme';

/**
 * @module harness-chat/ui/components/chat/theme
 * @description Tailwind class map of the chat: conversation, composer and the composer selector row.
 * @summary The root is a named-width query container (`@container`) the children measure against, so the
 * transcript column and the composer card follow the chat region width instead of the viewport. The root
 * height subtracts the shell header and page paddings (`134px` wide, `198px` under the narrow shell
 * breakpoint) so the transcript scrolls inside the region and the docked composer stays on screen.
 */
export interface IHarnessWorkspaceChatTheme {
  readonly root: string;
  readonly rootEmpty: string;
  readonly error: string;
  readonly transcriptArea: string;
  readonly transcriptAreaEmpty: string;
  readonly widthHandles: string;
  readonly conversation: string;
  readonly conversationEmpty: string;
  readonly messageColumn: string;
  readonly userTurn: string;
  readonly assistantTurn: string;
  readonly userActions: string;
  readonly assistantActions: string;
  readonly timestamp: string;
  readonly timestampAssistant: string;
  readonly queuedBubble: string;
  readonly dockStack: string;
  readonly dockBox: string;
  readonly dockBoxList: string;
  readonly dockEnter: string;
  readonly dockLeave: string;
  readonly dockScroll: string;
  readonly approvalCard: string;
  readonly questionCard: string;
  readonly approvalWarning: string;
  readonly secretForm: string;
  readonly secretInput: string;
  readonly secretSubmit: string;
  readonly errorBlock: string;
  readonly errorTitleRow: string;
  readonly errorTitle: string;
  readonly errorMessage: string;
  readonly errorRetry: string;
  readonly commandRow: string;
  readonly commandHeader: string;
  readonly commandName: string;
  readonly commandInput: string;
  readonly commandStatus: string;
  readonly commandText: string;
  readonly commandError: string;
  readonly trigger: string;
  readonly triggerHeader: string;
  readonly triggerIcon: string;
  readonly triggerTitle: string;
  readonly triggerTime: string;
  readonly triggerChevron: string;
  readonly triggerChevronOpen: string;
  readonly triggerBody: string;
  readonly triggerExplanation: string;
  readonly triggerContent: string;
  readonly empty: string;
  readonly composer: string;
  readonly composerSettled: string;
  readonly composerStack: string;
  readonly composerStrip: string;
  readonly composerCardWrap: string;
  readonly composerCardOverlap: string;
  readonly composerCard: string;
  readonly composerChips: string;
  readonly composerPlus: string;
  readonly selectors: string;
  readonly endSelectors: string;
  readonly mockNotice: string;
  readonly noProvider: string;
}

/**
 * Surface of the dock above the composer, shared by the workspace-row strip and every box that
 * opens above the composer: rounded top corners of the composer, straight bottom, the surface of
 * the existing tokens, with no border and no shadow.
 */
const composerDockSurface =
  'relative min-w-0 rounded-[var(--dcf-harness-radius-chat-composer)_var(--dcf-harness-radius-chat-composer)_0_0] bg-[var(--dcf-harness-bg-2)] dark:bg-[color-mix(in_oklch,var(--dcf-harness-bg-2)_35%,var(--dcf-harness-bg)_65%)]';

/** Padding of the new-conversation strip: its present height and look, overlapped by the composer radius. */
const composerStripPadding =
  'px-3 pt-[var(--dcf-harness-alias-space-1)] pb-[calc(var(--dcf-harness-radius-chat-composer)+var(--dcf-harness-alias-space-1))]';

/**
 * Padding of a card-like dock box: 16px at the sides and 12px at the top clear the 20px corners, and
 * 12px stay visible above the composer line once the radius is tucked behind it.
 */
const composerBoxPadding =
  'px-4 pt-3 pb-[calc(var(--dcf-harness-radius-chat-composer)+12px)]';

/**
 * Padding of a list dock box (the `@` picker, `/` commands and command popup): comfortable but
 * smaller than a card, with the same 12px visible above the composer line once the radius is tucked.
 */
const composerListPadding =
  'px-3 pt-2 pb-[calc(var(--dcf-harness-radius-chat-composer)+12px)]';

export const harnessWorkspaceChatTheme = {
  // gap-2 and the composer's pt-2 leave 16px between the conversation and the box.
  root: '@container relative flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden',
  rootEmpty: '@container relative flex h-full min-h-0 w-full flex-col justify-center gap-4 overflow-hidden',
  error:
    'rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] px-3 py-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  transcriptArea: 'relative flex min-h-0 flex-1 flex-col',
  transcriptAreaEmpty: 'relative flex min-h-0 flex-none flex-col',
  conversation: 'min-h-0 flex-1',
  conversationEmpty: 'min-h-0',
  // Centred frame around the column; it only places the two handles on its sides.
  widthHandles: 'pointer-events-none absolute inset-y-0 left-1/2 z-10 -translate-x-1/2',
  messageColumn:
    'mx-auto flex w-full max-w-[var(--dcf-chat-width,48rem)] min-w-0 flex-col gap-[var(--dcf-harness-space-4_5)]',
  userTurn: 'group/message flex min-w-0 flex-col gap-1',
  assistantTurn: 'group/message flex min-w-0 flex-col gap-1',
  userActions: 'flex h-7 items-center justify-end gap-2',
  assistantActions: '-ml-1.5 flex h-7 items-center gap-0.5',
  timestamp:
    'px-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*16.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)] opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 motion-reduce:transition-none motion-reduce:duration-0! whitespace-nowrap',
  timestampAssistant:
    'px-1 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*16.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)] opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 motion-reduce:transition-none motion-reduce:duration-0! whitespace-nowrap',
  queuedBubble:
    'w-fit max-w-[min(78%,560px)] self-end rounded-[var(--dcf-harness-radius)] border border-dashed border-[var(--dcf-harness-color-border)] bg-transparent px-3 py-2.5 text-sm leading-[1.55] text-[var(--dcf-harness-fg-muted)]',
  // Boxes above the composer, stacked: each one rises from behind the composer and overlaps the one
  // below it (or the composer card) by the composer radius, which its empty bottom padding absorbs.
  dockStack: 'flex min-w-0 w-full flex-col',
  dockBox: `${composerDockSurface} ${composerBoxPadding} -mb-[var(--dcf-harness-radius-chat-composer)]`,
  dockBoxList: `${composerDockSurface} ${composerListPadding} -mb-[var(--dcf-harness-radius-chat-composer)]`,
  dockEnter: 'animate-[dcf-dock-rise_200ms_ease-out_both] motion-reduce:animate-none',
  dockLeave: 'animate-[dcf-fade-out_100ms_ease-out_both] motion-reduce:animate-none',
  dockScroll: 'max-h-[60dvh] min-w-0 overflow-x-hidden overflow-y-auto',
  approvalCard: 'min-w-0 break-words border-0! rounded-none! bg-transparent! px-0! py-0!',
  questionCard:
    'min-w-0 break-words border-0! rounded-none! bg-transparent! px-0! py-0! max-h-[60dvh] overflow-x-hidden overflow-y-auto',
  approvalWarning:
    'flex flex-col gap-1 break-words px-0 py-2 text-sm text-[var(--dcf-harness-color-danger)]',
  secretForm:
    'flex w-full min-w-0 flex-wrap items-center gap-2 text-sm text-[var(--dcf-harness-fg)]',
  secretInput:
    'min-w-0 flex-1 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] px-2 py-1 text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  secretSubmit: 'ml-auto',
  errorBlock: 'mt-[-6px] flex w-full min-w-0 flex-col items-start gap-1.5',
  errorTitleRow: 'inline-flex items-center gap-1.5 text-[var(--dcf-harness-color-danger)]',
  errorTitle: 'text-xs font-medium leading-[calc(var(--dcf-font-size)*16/14)]',
  errorMessage:
    'm-0 max-h-52 w-full overflow-auto whitespace-pre-wrap wrap-anywhere rounded-md bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  errorRetry:
    'inline-flex h-7 w-fit items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-xs leading-none text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:border-[ButtonText]',
  commandRow:
    'flex w-full min-w-0 flex-col gap-1 rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-2',
  commandHeader: 'flex min-w-0 flex-wrap items-center gap-2 text-xs leading-[calc(var(--dcf-font-size)*16/14)]',
  commandName: 'shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-[var(--dcf-harness-fg)]',
  commandInput: 'min-w-0 flex-1 truncate font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  commandStatus: 'ml-auto shrink-0 whitespace-nowrap text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  commandText:
    'm-0 whitespace-pre-wrap break-words text-xs leading-[1.55] text-[var(--dcf-harness-fg)]',
  commandError:
    'm-0 whitespace-pre-wrap break-words text-xs leading-[1.55] text-[var(--dcf-harness-color-text-danger)]',
  trigger:
    'flex w-full min-w-0 flex-col rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] transition-colors hover:bg-[var(--dcf-harness-interactive-hover)] motion-reduce:transition-none',
  triggerHeader:
    'flex w-full min-w-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--dcf-harness-fg-muted)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  triggerIcon: 'inline-flex shrink-0 items-center',
  triggerTitle:
    'min-w-0 flex-1 break-words text-sm leading-[calc(var(--dcf-font-size)*20/14)]',
  triggerTime:
    'ml-auto shrink-0 text-[length:calc(var(--dcf-font-size)*11/14)] tabular-nums text-[var(--dcf-harness-fg-muted)]',
  triggerChevron:
    'inline-flex size-3 shrink-0 items-center justify-center transition-transform duration-150 motion-reduce:transition-none',
  triggerChevronOpen: 'rotate-180',
  triggerBody: 'flex min-w-0 flex-col gap-2 px-3 pb-3 sm:pl-10',
  triggerExplanation:
    'm-0 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  triggerContent:
    'm-0 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-[var(--dcf-harness-bg-1)] p-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  empty: 'flex min-w-0 flex-1 items-center justify-center px-4 py-6 text-center',
  composer: '@container flex w-full shrink-0 flex-col items-center gap-2 px-4 pb-1 pt-2',
  composerSettled: 'animate-[dcf-chat-composer-settle_180ms_ease-out_both] motion-reduce:animate-none',
  composerStack: 'relative mx-auto w-full min-w-0 max-w-[var(--dcf-chat-width,768px)]',
  composerStrip: `${composerDockSurface} ${composerStripPadding}`,
  composerCardWrap: 'relative z-10',
  composerCardOverlap: '-mt-[var(--dcf-harness-radius-chat-composer)]',
  composerCard: 'mx-auto w-full min-w-0 max-w-[var(--dcf-chat-width,768px)]',
  composerChips: 'flex min-w-0 max-w-full flex-wrap items-center gap-2',
  composerPlus:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  selectors: 'flex min-w-0 items-center gap-0.5',
  endSelectors: 'flex min-w-0 items-center justify-end gap-1.5',
  // In flow below the footer, so it never covers it; the empty live region cancels the column gap.
  mockNotice: 'flex w-full justify-end empty:-mt-2',
  noProvider:
    'flex w-full flex-wrap items-center justify-end gap-2 text-sm text-[var(--dcf-harness-fg)] empty:-mt-2',
} as const satisfies IHarnessWorkspaceChatTheme;

/**
 * Composer theme override passed by the workspace chat (the pixel-parity card look).
 * `background.default` carries the harness card fill: elevated with hairline and shadow in light,
 * the secondary surface without shadow in dark.
 */
export const harnessWorkspaceComposerTheme: Partial<IChatComposerTheme> = {
  root: 'dcf-chat-composer flex w-full flex-col gap-[6px] rounded-[var(--dcf-harness-radius-chat-composer)] border border-[var(--dcf-harness-border-1)] p-3 transition-colors focus-within:border-[var(--dcf-harness-alias-border-focus)] motion-reduce:transition-none',
  input:
    'block min-h-[72px] max-h-36 w-full resize-none border-0! rounded-none! bg-transparent! p-0! text-base! leading-relaxed text-[var(--dcf-harness-fg)] shadow-none! ring-0! outline-none! focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! disabled:shadow-none! disabled:ring-0! disabled:outline-none! disabled:cursor-not-allowed',
  actions: 'flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1',
  start: 'flex min-w-0 items-center gap-0.5',
  end: 'flex min-w-0 items-center justify-end gap-1.5',
  send:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] outline-hidden hover:opacity-90 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  stop:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] outline-hidden hover:opacity-90 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50',
  background: {
    default:
      'bg-[var(--dcf-harness-color-bg-elevated)] dark:bg-[var(--dcf-harness-color-bg-secondary)] [box-shadow:var(--dcf-harness-shadow-chat-composer)]',
  },
  sendGlyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/arrow-up.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
};

/**
 * Composer theme while the microphone seat has the whole row: the selectors are hidden, still in the
 * page with their state, and the end slot takes the width. Send stays, and so does
 * Stop: a running agent can be stopped during a recording.
 */
export const harnessWorkspaceCaptureComposerTheme: Partial<IChatComposerTheme> = {
  ...harnessWorkspaceComposerTheme,
  start: 'hidden',
  end: 'flex min-w-0 flex-1 items-center justify-end gap-1.5',
};

/**
 * Dock look of the `@` file picker: the shared dock box owns the surface, corners and motion, so the
 * picker drops its own card, its enter animation and its horizontal padding, and scrolls its list
 * vertically only.
 */
export const harnessWorkspaceAtFilePickerTheme: Partial<IHarnessAtFilePickerTheme> = {
  root: 'flex w-full min-w-0 flex-col overflow-hidden bg-transparent text-[var(--dcf-harness-fg)]',
  header: 'flex items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-0 py-1.5',
  list: 'm-0 flex max-h-[min(60dvh,16rem)] list-none flex-col overflow-x-hidden overflow-y-auto p-0',
  name: 'min-w-0 flex-1 break-words',
  description:
    'min-w-0 break-words text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  panelEnter: '',
  panelLeave: '',
};

/**
 * Dock look of the slash-command menu: the shared dock box owns the surface, so the list drops its
 * own card and padding and scrolls vertically only.
 */
export const harnessWorkspaceSlashCommandsTheme: Partial<IChatSlashCommandsTheme> = {
  list: 'flex max-h-[min(60dvh,24rem)] flex-col gap-0.5 overflow-x-hidden overflow-y-auto rounded-none border-0 bg-transparent p-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  emptyList:
    'flex max-h-[min(60dvh,16rem)] flex-col overflow-x-hidden overflow-y-auto rounded-none border-0 bg-transparent p-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  description:
    'break-words text-left text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
};

/**
 * Dock look of the command popup select: the shared dock box owns the surface, so the popup drops
 * its own card and horizontal padding and scrolls its list vertically only.
 */
export const harnessWorkspaceCommandPopupTheme: Partial<IHarnessCommandPopupSelectTheme> = {
  root: 'flex w-full min-w-0 flex-col overflow-hidden bg-transparent text-[var(--dcf-harness-fg)]',
  search: 'border-b border-[var(--dcf-harness-color-border)] px-0 py-1.5',
  list: 'm-0 flex max-h-[min(60dvh,18rem)] list-none flex-col overflow-x-hidden overflow-y-auto p-0',
  optionLabel: 'break-words text-xs font-medium text-[var(--dcf-harness-fg)]',
  optionDetail:
    'break-words text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
};

/**
 * Dock look of the goal strip: the shared dock box owns the surface, so the goal bar drops its own
 * card, width and horizontal padding, and lets the objective wrap whole.
 */
export const harnessWorkspaceGoalBarTheme: Partial<IHarnessChatGoalBarTheme> = {
  dock: 'h-auto! w-full min-w-0',
  card: 'h-auto! w-full min-w-0 overflow-hidden! rounded-none! border-0! bg-transparent! shadow-none!',
  bar: 'flex min-h-9 min-w-0 items-center gap-2.5 px-0 py-0 text-[length:calc(var(--dcf-font-size)*13/14)]',
  editBar:
    'flex min-h-9 w-full min-w-0 items-end gap-2.5 px-0 py-0 text-[length:calc(var(--dcf-font-size)*13/14)]',
};

/** Attachment-input theme override: the 28 px ghost-circle attach button of the workspace toolbar. */
export const harnessWorkspaceAttachmentInputTheme: Partial<IChatAttachmentInputTheme> = {
  root: 'dcf-chat-attachment-input relative inline-flex items-center',
  overlay:
    'pointer-events-none absolute inset-0 z-[950] flex items-center justify-center bg-[var(--dcf-harness-alias-surface-scrim)] p-6 backdrop-blur-sm motion-reduce:backdrop-blur-none',
  trigger:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
};


/** Conversation theme override for the reference transcript surface (transparent, no toolbar chrome). */
export const harnessWorkspaceConversationTheme: Partial<IChatConversationTheme> = {
  root: 'dcf-chat-conversation relative flex h-full min-h-0 min-w-0 flex-col bg-transparent text-[var(--dcf-harness-fg)]',
  transcript:
    'flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pt-5 pb-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  scrollHost:
    'pointer-events-none absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[var(--dcf-chat-width,48rem)] justify-end px-4 transition-opacity duration-150 starting:opacity-0 motion-reduce:transition-none',
  scroll:
    'dcf-touch-target-hit pointer-events-auto relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-border-1)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)] shadow-[var(--dcf-harness-shadow-theme-xs)] transition-colors hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:focus-visible:outline-[Highlight]',
  empty: 'flex min-w-0 flex-1 items-center justify-center px-4 py-6 text-center',
};

/** Greeting theme override: the 672 px centred heading of an empty session. */
export const harnessWorkspaceGreetingTheme: Partial<IChatGreetingTheme> = {
  root: 'dcf-chat-greeting mx-auto min-w-0 w-full max-w-2xl text-[var(--dcf-harness-fg)]',
  title:
    'm-0 text-[length:calc(var(--dcf-font-size)*28/14)] font-medium leading-tight text-[var(--dcf-harness-fg)]',
  badge:
    'inline-flex items-center whitespace-nowrap rounded-lg border border-[var(--dcf-harness-border-1)] bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-xs font-medium text-[var(--dcf-harness-fg-muted)]',
};

/** Thinking theme override: the compact muted status row shown while no text streamed yet. */
export const harnessWorkspaceThinkingTheme: Partial<IChatThinkingMessageTheme> = {
  inline:
    'dcf-chat-thinking-message flex min-w-0 items-center gap-2 text-sm leading-[calc(var(--dcf-font-size)*22.12/14)] text-[var(--dcf-harness-fg-muted)]',
  inlineIcon: 'inline-flex size-4 shrink-0 items-center justify-center',
  inlineLabel: 'whitespace-nowrap',
};

/** Message theme override: user bubble and plain assistant text over the full column. */
export const harnessWorkspaceMessageTheme: Partial<IChatMessageTheme> = {
  root: 'dcf-chat-message flex w-full min-w-0 items-start',
  body: 'flex w-full min-w-0 flex-col text-[var(--dcf-harness-fg)]',
  state: {
    user: 'justify-end',
    assistant: '',
    system: '',
    error: '',
    command: '',
    pending: '',
    active: '',
  },
  bodyState: {
    user:
      'flex w-fit min-w-0 max-w-[min(78%,560px)] flex-col rounded-[var(--dcf-harness-radius)] bg-[var(--dcf-harness-bg-2)] px-3 py-2.5 text-[var(--dcf-harness-fg)]',
    system: 'flex w-full min-w-0 flex-col text-[var(--dcf-harness-fg)]',
    error: 'flex w-full min-w-0 flex-col text-[var(--dcf-harness-fg)]',
    pending: '',
  },
  content: 'flex min-w-0 flex-col',
  text: 'm-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] leading-[1.58] text-[var(--dcf-harness-fg)]',
  textUser: 'm-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] leading-[1.55] text-[var(--dcf-harness-fg)]',
  toolGroup: 'group/toolgroup flex min-w-0 flex-col',
  toolGroupButton:
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-sm border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  toolGroupLabel: 'shrink-0 whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)]',
  toolGroupChevron:
    'inline-flex size-4 shrink-0 items-center justify-center opacity-0 transition-[opacity,transform] duration-150 ease-out group-hover/toolgroup:opacity-100 group-focus-within/toolgroup:opacity-100 motion-reduce:transition-none',
  toolGroupChevronOpen: '[transform:rotate(90deg)] opacity-100',
  toolGroupList: 'flex min-w-0 flex-col',
};

/** Message actions theme override: 28 px ghost copy button matching the reference hover row. */
export const harnessWorkspaceMessageActionsTheme: Partial<IChatMessageActionsTheme> = {
  root: 'dcf-chat-message-actions flex items-center gap-2',
  action:
    'inline-flex size-7 min-h-0 min-w-0 shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] transition-colors motion-reduce:duration-0! hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none forced-colors:border-[ButtonText]',
  actionLabeled:
    'inline-flex h-7 min-h-0 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-0 bg-transparent px-2 text-[length:calc(var(--dcf-font-size)*12/14)] leading-none text-[var(--dcf-harness-fg-muted)] transition-colors motion-reduce:duration-0! hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none forced-colors:border-[ButtonText]',
  state: {
    active: 'text-[var(--dcf-harness-color-text-success)]',
  },
  visibility: {
    always: '',
    hover:
      'opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none motion-reduce:duration-0!',
    never: 'opacity-0 invisible pointer-events-none',
  },
};


/** Markdown theme override matching the reference conversation typography and block measures. */
export const harnessWorkspaceMarkdownTheme: Partial<IHarnessMarkdownTheme> = {
  root: 'dcf-chat-markdown flex min-w-0 flex-col text-[length:var(--text-sm)] leading-[1.58] text-[var(--dcf-harness-fg)]',
  paragraph: 'my-2 break-words',
  heading: 'font-semibold text-[var(--dcf-harness-fg)]',
  heading1: 'mt-3.5 mb-1.5 text-[length:calc(var(--dcf-font-size)*15/14)] leading-snug',
  heading2: 'mt-3 mb-1 text-[1em] leading-[1.58]',
  heading3: 'mt-3 mb-1 text-[1em] leading-[1.58]',
  quote:
    'my-2.5 border-l border-[var(--dcf-harness-color-border)] pl-3 text-[var(--dcf-harness-fg-muted)]',
  list: 'my-2 flex min-w-0 flex-col gap-1',
  listOrdered: 'list-decimal pl-4',
  listUnordered: 'list-disc pl-4',
  listItem: 'break-words',
  nestedList: 'mt-1',
  tableWrap:
    'my-2 max-w-full overflow-x-auto rounded-md border border-[var(--dcf-harness-color-border)]',
  table: 'w-full border-collapse text-[0.857em] leading-[1.34]',
  tableRow: 'border-b border-[var(--dcf-harness-color-border)] last:border-b-0',
  tableHead:
    'px-2.5 py-1.5 text-left font-medium whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  tableCell:
    'px-2.5 py-1.5 align-top whitespace-nowrap text-[var(--dcf-harness-fg)]',
  inlineCode:
    'rounded-sm bg-[var(--dcf-harness-bg-1)] px-[5px] py-[2px] font-mono text-[0.857em] leading-[1.34] text-[var(--dcf-harness-color-brand-tertiary)]',
  strong: 'font-semibold',
  em: 'italic',
  link: 'cursor-pointer text-[var(--dcf-harness-color-brand-tertiary)] underline underline-offset-2 hover:text-[var(--dcf-harness-color-text-markdown-link-hover)]',
  hr: 'my-2 border-0 border-t border-[var(--dcf-harness-color-border)]',
  caret:
    'ml-0.5 inline-block h-4 w-[3px] translate-y-0.5 animate-pulse rounded-full bg-[var(--dcf-harness-fg-muted)] align-middle motion-reduce:animate-none',
};

/** Code-block theme override matching the reference card, header controls and token colours. */
export const harnessWorkspaceCodeBlockTheme: Partial<IChatCodeBlockTheme> = {
  root: 'dcf-chat-code-block group/code m-0 my-[10px] min-w-0 overflow-hidden rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] text-[var(--dcf-harness-fg)]',
  header: 'flex min-h-[38px] items-center gap-2 px-3 py-1.5',
  title:
    'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  actions:
    'ml-auto flex items-center gap-0.5 opacity-0 transition-opacity duration-150 ease-out group-hover/code:opacity-100 group-focus-within/code:opacity-100 motion-reduce:transition-none motion-reduce:duration-0!',
  copy: 'inline-flex h-7 min-h-0 min-w-0 items-center justify-center gap-1.5 rounded-md border-0 bg-transparent px-2.5 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] transition-colors motion-reduce:transition-none motion-reduce:duration-0! forced-colors:border-[ButtonText]',
  wrap: 'inline-flex size-7 min-h-0 min-w-0 shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] transition-colors motion-reduce:transition-none motion-reduce:duration-0! forced-colors:border-[ButtonText]',
  wrapActive: 'bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]',
  pre: 'm-0 max-h-96 overflow-auto px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  preWrap: 'whitespace-pre-wrap break-words',
  code: 'whitespace-pre font-mono text-[0.857em] leading-[1.84] [tab-size:2] text-[var(--dcf-harness-fg)]',
  token: '',
  tokens: {
    plain: 'text-[var(--dcf-harness-fg)]',
    comment: 'italic text-[var(--dcf-harness-code-comment)]',
    string: 'text-[var(--dcf-harness-code-string)]',
    number: 'text-[var(--dcf-harness-code-number)]',
    keyword: 'text-[var(--dcf-harness-code-keyword)]',
    literal: 'text-[var(--dcf-harness-code-type)]',
    punctuation: 'text-[var(--dcf-harness-fg-muted)]',
  },
};


/**
 * Tool-row theme override of the workspace chat. The line, the card and the text block keep the look
 * of the component; only two slots are overridden:
 * `diffAdd` and `diffRemove`, so that the diff lines keep the tinted added and removed backgrounds
 * of this screen, with the text in the foreground colour.
 */
export const harnessWorkspaceToolTheme: Partial<IChatToolTheme> = {
  diffAdd: 'bg-[var(--dcf-harness-alias-code-diff-added)] text-[var(--dcf-harness-fg)]',
  diffRemove: 'bg-[var(--dcf-harness-alias-code-diff-deleted)] text-[var(--dcf-harness-fg)]',
};
