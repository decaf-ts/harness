/**
 * @module agent/components/chat-message/theme
 * @description Visual slots of the chat message component.
 * @summary Holds the interface and the class map that belong only to the message: the article,
 * the avatar, the body surface and meta row, the streaming caret, the nested part surfaces, the
 * tool card and the attachment/action chips. Every slot is a documented Tailwind palette utility
 * with its `dark:` counterpart in the same string; the `state`, `bodyState` and `toolState` maps
 * are keyed by the role/tool unions so a new role or tool status fails the compile until styled.
 */
import type { AgentChatRole, AgentChatToolPartStatus } from '../../types';

/**
 * @description Class map describing the visual contract of the chat message.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-chat-message` hook, while structure is exposed to templates and tests through
 * `data-slot` attributes. Palette-dependent surfaces carry their `dark:` counterparts in the
 * same string, so light and dark never drift apart. The permanent code surface (`toolJson`)
 * keeps the same fill in both palettes, as the code block does.
 * @property {string} root - Root article classes (layout and base text colour).
 * @property {string} avatar - Decorative role avatar surface classes.
 * @property {string} body - Default body bubble classes (layout, surface, border and width);
 * a role/busy state from `bodyState` replaces it instead of adding to it, so no two competing
 * surface utilities ever sit on the same element.
 * @property {string} meta - Meta header row classes.
 * @property {string} role - Role label classes (uppercase tracking, muted).
 * @property {string} time - Timestamp classes (muted small text).
 * @property {string} streaming - Streaming label classes (success accent).
 * @property {string} content - Content stack classes.
 * @property {string} text - Text paragraph classes (preserved whitespace).
 * @property {string} textUser - Extra user-role text paragraph classes; empty keeps `text` (preserved whitespace).
 * @property {string} textStreaming - Extra text paragraph classes while the part streams.
 * @property {string} caret - Streaming caret classes (pulse, reduced motion respected).
 * @property {string} part - Nested part card classes (dashed border, secondary text).
 * @property {string} toolHeader - Tool card header row classes.
 * @property {string} toolName - Tool name classes (strong text).
 * @property {string} toolStatus - Tool status classes (uppercase layout only); the `toolState`
 * accent owns the status colour.
 * @property {string} toolError - Tool error paragraph classes.
 * @property {string} toolDetails - Tool details disclosure classes.
 * @property {string} toolSummary - Tool details summary classes (24px target, muted).
 * @property {string} toolJson - Tool input/output JSON classes (permanent code surface).
 * @property {string} attachment - Attachment chip classes (warning surface and border).
 * @property {string} attachmentMeta - Attachment meta classes (muted small text).
 * @property {string} attachments - Attachment list classes.
 * @property {string} actions - Action list classes.
 * @property {string} actionChip - Action chip classes (warning surface and border).
 * @property {string} rolePending - Complete role label classes while the message is pending
 * (replaces `role`, so the two text colours never compete).
 * @property {string} metaUser - Extra meta row classes for the user role.
 * @property {string} listsUser - Extra list classes for the user role.
 * @property {string} toolGroup - Tool group wrapper classes (hover group included).
 * @property {string} toolGroupButton - Tool group summary trigger classes.
 * @property {string} toolGroupLabel - Tool group summary text classes.
 * @property {string} toolGroupChevron - Tool group chevron classes.
 * @property {string} toolGroupChevronOpen - Extra chevron classes while the group is open.
 * @property {string} toolGroupList - Tool group list container classes.
 * @property {Readonly<Record<AgentChatRole | 'pending' | 'active', string>>} state - Article
 * state classes: only `user` carries a layout utility (`flex-row-reverse`); the other role and
 * busy states carry no extra utility and are exposed through the `data-role`, `data-pending`
 * and `data-streaming` attributes; a new member of {@link AgentChatRole} must be added here.
 * @property {Readonly<Record<'user' | 'system' | 'error' | 'pending', string>>} bodyState - Body
 * bubble classes per role/busy state. `user`, `system` and `error` are complete replacements for
 * `body` (layout plus surface) selected by the role; `pending` is the only additive entry and
 * carries `border-dashed`, a property no other slot sets and one that keeps body text AA-safe.
 * @property {Readonly<Record<Exclude<AgentChatToolPartStatus, 'queued'>, string>>} toolState -
 * Status accent of each finished/running tool status; `queued` reads as `running`.
 * @interface IChatMessageTheme
 * @memberOf module:agent/components/chat-message/theme
 */
export interface IChatMessageTheme {
  readonly root: string;
  readonly avatar: string;
  readonly body: string;
  readonly meta: string;
  readonly role: string;
  readonly time: string;
  readonly streaming: string;
  readonly content: string;
  readonly text: string;
  readonly textUser: string;
  readonly textStreaming: string;
  readonly caret: string;
  readonly part: string;
  readonly toolHeader: string;
  readonly toolName: string;
  readonly toolStatus: string;
  readonly toolError: string;
  readonly toolDetails: string;
  readonly toolSummary: string;
  readonly toolJson: string;
  readonly attachment: string;
  readonly attachmentMeta: string;
  readonly attachments: string;
  readonly actions: string;
  readonly actionChip: string;
  readonly rolePending: string;
  readonly metaUser: string;
  readonly listsUser: string;
  readonly toolGroup: string;
  readonly toolGroupButton: string;
  readonly toolGroupLabel: string;
  readonly toolGroupChevron: string;
  readonly toolGroupChevronOpen: string;
  readonly toolGroupList: string;
  readonly state: Readonly<Record<AgentChatRole | 'pending' | 'active', string>>;
  readonly bodyState: Readonly<Record<'user' | 'system' | 'error' | 'pending', string>>;
  readonly toolState: Readonly<Record<Exclude<AgentChatToolPartStatus, 'queued'>, string>>;
}

/** Layout tokens shared by the default bubble and its role/busy replacements. */
const bodyLayout =
  'flex min-w-0 max-w-[min(82%,46rem)] flex-col gap-1.5 rounded-lg border px-2.5 py-2';

/**
 * @description Concrete theme of the chat message component.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every role, body state and tool status is covered by its map.
 * @const chatMessageTheme
 * @type {IChatMessageTheme}
 * @memberOf module:agent/components/chat-message/theme
 */
export const chatMessageTheme = {
  root: 'dcf-chat-message flex min-w-0 items-start gap-2 text-neutral-800 dark:text-neutral-100',
  avatar:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  body: `${bodyLayout} border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900`,
  meta: 'flex flex-wrap items-baseline gap-1.5',
  role: 'text-[0.68rem] uppercase tracking-widest text-neutral-600 dark:text-neutral-400',
  time: 'text-[0.66rem] text-neutral-600 dark:text-neutral-400',
  streaming: 'text-[0.66rem] text-success-700 dark:text-success-400',
  content: 'flex min-w-0 flex-col gap-1',
  text: 'm-0 whitespace-pre-wrap break-words text-sm leading-6',
  textUser: '',
  textStreaming: 'text-neutral-900 dark:text-neutral-100',
  caret:
    'inline-block h-4 w-2 animate-pulse rounded-sm bg-primary-600 motion-reduce:animate-none dark:bg-gray-200',
  part: 'rounded-md border border-dashed border-neutral-300 p-2 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-300',
  toolHeader: 'flex items-center gap-1',
  toolName: 'font-semibold text-neutral-900 dark:text-neutral-100',
  toolStatus: 'ml-auto text-[0.65rem] uppercase tracking-wide',
  toolError: 'mt-1 text-xs text-error-700 dark:text-error-300',
  toolDetails: 'mt-1',
  toolSummary:
    'inline-flex min-h-6 min-w-6 cursor-pointer items-center text-[0.72rem] text-neutral-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-neutral-400 dark:focus-visible:outline-primary-300',
  toolJson:
    'my-1 overflow-auto rounded-md bg-neutral-950 p-2 font-mono text-xs text-neutral-100',
  attachment:
    'inline-flex items-center gap-1 rounded-full border border-warning-300 bg-warning-50 px-2 py-1 text-xs text-warning-900 dark:border-warning-800 dark:bg-warning-950 dark:text-warning-100',
  attachmentMeta: 'text-[0.65rem] text-neutral-600 dark:text-neutral-400',
  attachments: 'm-0 flex list-none flex-wrap gap-1 p-0',
  actions: 'm-0 flex list-none flex-wrap gap-1 p-0',
  actionChip:
    'rounded-full border border-warning-300 bg-warning-50 px-2 py-1 text-xs text-warning-900 dark:border-warning-800 dark:bg-warning-950 dark:text-warning-100',
  rolePending:
    'text-[0.68rem] uppercase tracking-widest text-neutral-900 dark:text-neutral-100',
  metaUser: 'justify-end',
  listsUser: 'justify-end',
  toolGroup: 'group/toolgroup flex min-w-0 flex-col',
  toolGroupButton:
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm text-neutral-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:text-neutral-400 dark:focus-visible:outline-primary-300',
  toolGroupLabel: 'shrink-0 whitespace-nowrap text-sm leading-4',
  toolGroupChevron:
    'inline-flex size-4 shrink-0 items-center justify-center opacity-0 transition-[opacity,transform] duration-150 group-hover/toolgroup:opacity-100 group-focus-within/toolgroup:opacity-100 motion-reduce:transition-none',
  toolGroupChevronOpen: 'rotate-90 opacity-100',
  toolGroupList: 'min-w-0',
  state: {
    user: 'flex-row-reverse',
    assistant: '',
    system: '',
    error: '',
    pending: '',
    active: '',
  },
  bodyState: {
    user: `${bodyLayout} border-primary-300 bg-primary-50 dark:border-primary-700 dark:bg-primary-950`,
    system: `${bodyLayout} border-dashed border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800`,
    error: `${bodyLayout} border-error-500 bg-error-50 text-error-900 dark:border-error-400 dark:bg-error-950 dark:text-error-100`,
    pending: 'border-dashed',
  },
  toolState: {
    succeeded: 'text-success-700 dark:text-success-400',
    failed: 'text-error-700 dark:text-error-300',
    running: 'text-warning-600 dark:text-warning-400',
  },
} as const satisfies IChatMessageTheme;
