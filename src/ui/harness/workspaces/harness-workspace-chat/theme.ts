import type {
  IChatAttachmentInputTheme,
  IChatCodeBlockTheme,
  IChatComposerTheme,
  IChatConversationTheme,
  IChatGreetingTheme,
  IChatMarkdownTheme,
  IChatMessageActionsTheme,
  IChatMessageTheme,
  IChatThinkingMessageTheme,
  IChatToolTheme,
} from '@harness/agent';

/**
 * @module harness-ui/workspaces/harness-workspace-chat/theme
 * @description Tailwind class map of the workspace chat: conversation, composer and the composer selector row.
 * @summary The root is a named-width query container (`@container`) the children measure against, so the
 * transcript column and the composer card follow the chat region width instead of the viewport. The root
 * height subtracts the shell header and page paddings (`134px` wide, `198px` under the narrow shell
 * breakpoint) so the transcript scrolls inside the region and the docked composer stays on screen.
 */
export interface IHarnessWorkspaceChatTheme {
  readonly root: string;
  readonly error: string;
  readonly transcriptArea: string;
  readonly conversation: string;
  readonly messageColumn: string;
  readonly userTurn: string;
  readonly assistantTurn: string;
  readonly userActions: string;
  readonly assistantActions: string;
  readonly timestamp: string;
  readonly timestampAssistant: string;
  readonly queuedBubble: string;
  readonly approvalDock: string;
  readonly approvalCard: string;
  readonly approvalWarning: string;
  readonly tokenForm: string;
  readonly tokenInput: string;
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
  readonly empty: string;
  readonly composer: string;
  readonly composerCard: string;
  readonly composerPlus: string;
  readonly selectors: string;
  readonly endSelectors: string;
  readonly footer: string;
  readonly footerItem: string;
  readonly footerIcon: string;
  readonly footerLabel: string;
  readonly footerCounterLabel: string;
  readonly footerCounterValue: string;
  readonly footerBranch: string;
  readonly mockNotice: string;
  readonly noProvider: string;
}

export const harnessWorkspaceChatTheme = {
  root: '@container relative flex h-full min-h-0 w-full flex-col gap-3 overflow-hidden',
  error:
    'rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] px-3 py-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  transcriptArea: 'relative flex min-h-0 flex-1 flex-col',
  conversation: 'min-h-0 flex-1',
  messageColumn:
    'mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-[var(--dcf-harness-space-4_5)]',
  userTurn: 'group/message flex min-w-0 flex-col gap-1',
  assistantTurn: 'group/message flex min-w-0 flex-col gap-1',
  userActions: 'flex h-7 items-center justify-end gap-2',
  assistantActions: '-ml-1.5 flex h-7 items-center gap-0.5',
  timestamp:
    'px-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*16.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)] opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 motion-reduce:transition-none motion-reduce:duration-0! whitespace-nowrap',
  timestampAssistant:
    'px-1 text-[length:calc(var(--dcf-font-size)*11/14)] leading-[calc(var(--dcf-font-size)*16.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)] opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 motion-reduce:transition-none motion-reduce:duration-0! whitespace-nowrap',
  queuedBubble:
    'w-fit max-w-[min(78%,560px)] self-end rounded-[10px] border border-dashed border-[var(--dcf-harness-color-border)] bg-transparent px-3 py-2.5 text-sm leading-[1.55] text-[var(--dcf-harness-fg-muted)]',
  approvalDock:
    'mx-auto w-full min-w-0 max-w-[744px] rounded-[14px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)]/85 px-1 py-[2px] backdrop-blur-sm',
  approvalCard: 'bg-transparent! dark:bg-transparent! shadow-none!',
  approvalWarning:
    'flex flex-col gap-1 break-words px-3 py-2 text-sm text-[var(--dcf-harness-color-danger)]',
  tokenForm:
    'mx-auto flex w-full min-w-0 max-w-[744px] flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-200',
  tokenInput:
    'min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-gray-900 focus-visible:outline-2 focus-visible:outline-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100',
  errorBlock: 'mt-[-6px] flex w-full min-w-0 flex-col items-start gap-1.5',
  errorTitleRow: 'inline-flex items-center gap-1.5 text-[var(--dcf-harness-color-danger)]',
  errorTitle: 'text-xs font-medium leading-[calc(var(--dcf-font-size)*16/14)]',
  errorMessage:
    'm-0 w-full whitespace-pre-wrap break-words rounded-[8px] bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  errorRetry:
    'inline-flex h-7 w-fit items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-xs leading-none text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] forced-colors:border-[ButtonText]',
  commandRow:
    'flex w-full min-w-0 flex-col gap-1 rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-2',
  commandHeader: 'flex min-w-0 flex-wrap items-center gap-2 text-xs leading-[calc(var(--dcf-font-size)*16/14)]',
  commandName: 'shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-[var(--dcf-harness-fg)]',
  commandInput: 'min-w-0 flex-1 truncate font-mono text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  commandStatus: 'ml-auto shrink-0 whitespace-nowrap text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  commandText:
    'm-0 whitespace-pre-wrap break-words text-xs leading-[1.55] text-[var(--dcf-harness-fg)]',
  commandError:
    'm-0 whitespace-pre-wrap break-words text-xs leading-[1.55] text-[var(--dcf-harness-color-text-danger)]',
  empty: 'flex min-w-0 flex-1 items-center justify-center px-4 py-6 text-center',
  composer: '@container flex w-full shrink-0 flex-col items-center gap-2 px-4 pb-1 pt-2',
  composerCard: 'mx-auto w-full min-w-0 max-w-[768px]',
  composerPlus:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  selectors: 'flex min-w-0 items-center gap-0.5',
  endSelectors: 'flex min-w-0 items-center justify-end gap-1.5',
  footer:
    'mx-auto flex min-h-6 w-full min-w-0 max-w-[768px] flex-wrap items-center gap-x-5 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)]',
  footerItem: 'inline-flex min-w-0 items-center gap-2',
  footerIcon: 'inline-flex size-3.5 shrink-0 items-center justify-center',
  footerLabel: 'whitespace-nowrap',
  // Icon and value only when the composer is 468px wide or less; the label stays for screen readers.
  footerCounterLabel: '@max-[469px]:sr-only whitespace-nowrap',
  footerCounterValue: 'hidden whitespace-nowrap @max-[469px]:inline',
  footerBranch: 'min-w-0 overflow-hidden whitespace-nowrap',
  // In flow below the footer, so it never covers it; the empty live region cancels the column gap.
  mockNotice: 'flex w-full justify-end empty:-mt-2',
  noProvider:
    'flex w-full flex-wrap items-center justify-end gap-2 text-sm text-gray-600 empty:-mt-2 dark:text-gray-300',
} as const satisfies IHarnessWorkspaceChatTheme;

/**
 * Composer theme override passed by the workspace chat (the pixel-parity card look).
 * `background.default` carries the harness card fill: elevated with hairline and shadow in light,
 * the secondary surface without shadow in dark.
 */
export const harnessWorkspaceComposerTheme: Partial<IChatComposerTheme> = {
  root: 'dcf-chat-composer flex w-full flex-col gap-[6px] rounded-[var(--dcf-harness-radius-chat-composer)] p-3 transition-colors',
  input:
    'block min-h-[72px] max-h-36 w-full resize-none border-0! rounded-none! bg-transparent! p-0! text-base! leading-relaxed text-[var(--dcf-harness-fg)] shadow-none! ring-0! outline-none! focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! disabled:shadow-none! disabled:ring-0! disabled:outline-none! disabled:cursor-not-allowed',
  actions: 'flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1',
  start: 'flex min-w-0 items-center gap-0.5',
  end: 'flex min-w-0 items-center justify-end gap-1.5',
  send:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] outline-hidden hover:opacity-90 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50',
  stop:
    'dcf-touch-target-hit inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)] outline-hidden hover:opacity-90 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50',
  background: {
    default:
      'bg-[var(--dcf-harness-color-bg-elevated)] dark:bg-[var(--dcf-harness-color-bg-secondary)] [box-shadow:var(--dcf-harness-shadow-chat-composer)]',
  },
  sendGlyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/arrow-up.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
};

/**
 * Composer theme while the microphone seat has the whole row: the selectors and Send are hidden,
 * still in the page with their state, and the end slot takes the width. Stop stays: a running agent
 * can be stopped during a recording.
 */
export const harnessWorkspaceCaptureComposerTheme: Partial<IChatComposerTheme> = {
  ...harnessWorkspaceComposerTheme,
  start: 'hidden',
  end: 'flex min-w-0 flex-1 items-center justify-end gap-1.5',
  send: 'hidden!',
};

/** Attachment-input theme override: the 28 px ghost-circle attach button of the workspace toolbar. */
export const harnessWorkspaceAttachmentInputTheme: Partial<IChatAttachmentInputTheme> = {
  root: 'dcf-chat-attachment-input relative inline-flex items-center',
  trigger:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
};


/** Conversation theme override for the reference transcript surface (transparent, no toolbar chrome). */
export const harnessWorkspaceConversationTheme: Partial<IChatConversationTheme> = {
  root: 'dcf-chat-conversation relative flex h-full min-h-0 min-w-0 flex-col bg-transparent text-[var(--dcf-harness-fg)]',
  transcript:
    'flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pt-5 pb-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] focus-visible:outline-offset-[-2px] forced-colors:focus-visible:outline-[Highlight]',
  scrollHost: 'flex w-full justify-center',
  scroll:
    'mb-3 mt-2 z-10 flex size-7 min-h-0 min-w-0 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-border-1)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)] shadow-[var(--dcf-harness-shadow-theme-xs)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] forced-colors:focus-visible:outline-[Highlight]',
  empty: 'flex min-w-0 flex-1 items-center justify-center px-4 py-6 text-center',
};

/** Greeting theme override: the 672 px centred heading of an empty session. */
export const harnessWorkspaceGreetingTheme: Partial<IChatGreetingTheme> = {
  root: 'dcf-chat-greeting mx-auto min-w-0 w-full max-w-2xl text-[var(--dcf-harness-fg)]',
  title:
    'm-0 text-[length:calc(var(--dcf-font-size)*28/14)] font-medium leading-tight text-[var(--dcf-harness-fg)]',
  badge:
    'inline-flex items-center whitespace-nowrap rounded-full border border-[var(--dcf-harness-border-1)] bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-xs font-medium text-[var(--dcf-harness-fg-muted)]',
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
      'flex w-fit min-w-0 max-w-[min(78%,560px)] flex-col rounded-[10px] bg-[var(--dcf-harness-bg-2)] px-3 py-2.5 text-[var(--dcf-harness-fg)]',
    system: 'flex w-full min-w-0 flex-col text-[var(--dcf-harness-fg)]',
    error: 'flex w-full min-w-0 flex-col text-[var(--dcf-harness-fg)]',
    pending: '',
  },
  content: 'flex min-w-0 flex-col',
  text: 'm-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] leading-[1.58] text-[var(--dcf-harness-fg)]',
  textUser: 'm-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] leading-[1.55] text-[var(--dcf-harness-fg)]',
  toolGroup: 'group/toolgroup flex min-w-0 flex-col',
  toolGroupButton:
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-[6px] border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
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
    'inline-flex size-7 min-h-0 min-w-0 shrink-0 items-center justify-center rounded-[8px] border-0 bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] transition-colors motion-reduce:duration-0! hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none forced-colors:border-[ButtonText]',
  actionLabeled:
    'inline-flex h-7 min-h-0 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] border-0 bg-transparent px-2 text-[length:calc(var(--dcf-font-size)*12/14)] leading-none text-[var(--dcf-harness-fg-muted)] transition-colors motion-reduce:duration-0! hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none forced-colors:border-[ButtonText]',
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
export const harnessWorkspaceMarkdownTheme: Partial<IChatMarkdownTheme> = {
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
    'my-2 max-w-full overflow-x-auto rounded-[8px] border border-[var(--dcf-harness-color-border)]',
  table: 'w-full border-collapse text-[0.857em] leading-[1.34]',
  tableRow: 'border-b border-[var(--dcf-harness-color-border)] last:border-b-0',
  tableHead:
    'px-2.5 py-1.5 text-left font-medium whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  tableCell:
    'px-2.5 py-1.5 align-top whitespace-nowrap text-[var(--dcf-harness-fg)]',
  inlineCode:
    'rounded-[4px] bg-[var(--dcf-harness-bg-1)] px-[5px] py-[2px] font-mono text-[0.857em] leading-[1.34] text-[var(--dcf-harness-color-brand-tertiary)]',
  strong: 'font-semibold',
  em: 'italic',
  link: 'cursor-pointer text-[var(--dcf-harness-color-brand-tertiary)] underline underline-offset-2 hover:text-[var(--dcf-harness-color-text-markdown-link-hover)]',
  hr: 'my-2 border-0 border-t border-[var(--dcf-harness-color-border)]',
  caret:
    'ml-0.5 inline-block h-4 w-[3px] translate-y-0.5 animate-pulse rounded-full bg-[var(--dcf-harness-fg-muted)] align-middle motion-reduce:animate-none',
};

/** Code-block theme override matching the reference card, header controls and token colours. */
export const harnessWorkspaceCodeBlockTheme: Partial<IChatCodeBlockTheme> = {
  root: 'dcf-chat-code-block group/code m-0 my-[10px] min-w-0 overflow-hidden rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] text-[var(--dcf-harness-fg)]',
  header: 'flex min-h-[38px] items-center gap-2 px-3 py-1.5',
  title:
    'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  actions:
    'ml-auto flex items-center gap-0.5 opacity-0 transition-opacity duration-150 ease-out group-hover/code:opacity-100 group-focus-within/code:opacity-100 motion-reduce:transition-none motion-reduce:duration-0!',
  copy: 'inline-flex h-7 min-h-0 min-w-0 items-center justify-center gap-1.5 rounded-[8px] border-0 bg-transparent px-2.5 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] transition-colors motion-reduce:transition-none motion-reduce:duration-0! forced-colors:border-[ButtonText]',
  wrap: 'inline-flex size-7 min-h-0 min-w-0 shrink-0 items-center justify-center rounded-[8px] border-0 bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] transition-colors motion-reduce:transition-none motion-reduce:duration-0! forced-colors:border-[ButtonText]',
  wrapActive: 'bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]',
  pre: 'm-0 max-h-96 overflow-auto px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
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


/** Tool-row theme override matching the reference inline rows and expanded bodies. */
export const harnessWorkspaceToolTheme: Partial<IChatToolTheme> = {
  row: 'group/activity flex min-w-0 flex-col',
  rowButton:
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-[6px] border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]',
  rowIcon: 'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  rowLabel: 'shrink-0 whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg)]',
  rowTarget:
    'min-w-0 truncate whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  rowRunning: 'shrink-0 whitespace-nowrap text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  rowFailed: 'shrink-0 whitespace-nowrap text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-color-danger)]',
  rowChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)] opacity-0 transition-[opacity,transform] duration-150 ease-out group-hover/activity:opacity-100 group-focus-within/activity:opacity-100 motion-reduce:transition-none',
  rowChevronOpen: '[transform:rotate(90deg)] opacity-100',
  rowBody: 'min-w-0 pl-0 pt-1',
  bodyCard:
    'my-1 min-w-0 overflow-hidden rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)]',
  bodyHeader:
    'border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-1.5 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  bodyCode:
    'm-0 max-h-80 overflow-auto px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre-wrap text-[var(--dcf-harness-fg)]',
  bodyLabel: 'mt-2 mb-1 text-xs font-medium text-[var(--dcf-harness-fg-muted)]',
  bodyJson:
    'm-0 max-h-80 overflow-auto rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  diffHeader:
    'flex items-center justify-between gap-2 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-1.5',
  diffPath: 'min-w-0 truncate font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  diffCounts: 'shrink-0 whitespace-nowrap font-mono text-xs',
  diffCountAdd: 'text-[var(--dcf-harness-color-text-success)]',
  diffCountRemove: 'text-[var(--dcf-harness-color-danger)]',
  diffLine: 'px-3 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre',
  diffAdd: 'bg-[var(--dcf-harness-alias-code-diff-added)] text-[var(--dcf-harness-fg)]',
  diffRemove: 'bg-[var(--dcf-harness-alias-code-diff-deleted)] text-[var(--dcf-harness-fg)]',
  subagentRow: 'group/activity flex min-w-0 flex-col',
  subagentIcon: 'inline-flex size-5 shrink-0 items-center justify-center text-[var(--dcf-harness-color-warning)]',
  subagentName: 'shrink-0 whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg)]',
  subagentTask:
    'min-w-0 truncate whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  subagentStatus: 'ml-auto shrink-0 whitespace-nowrap text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
};
