/**
 * @module harness-chat/ui/components/message/theme
 * @description Visual slots of the chat message component.
 * @summary Holds the interface and the class map that belong only to the message: the article,
 * the avatar, the body surface and meta row, the streaming caret, the nested part surfaces, the
 * tool card and the attachment/action chips. Every slot is a documented Tailwind palette utility
 * with its `dark:` counterpart in the same string; the `state`, `bodyState` and `toolState` maps
 * are keyed by the role/tool unions so a new role or tool status fails the compile until styled.
 */
import type { AgentChatRole, AgentChatToolPartStatus } from '../../../shared/types';

/**
 * @description Class map describing the visual contract of the chat message.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-chat-message` hook, while structure is exposed to templates and tests through
 * `data-slot` attributes. Palette-dependent surfaces carry their `dark:` counterparts in the
 * same string, so light and dark never drift apart. The code surface (`toolJson`) uses the
 * `alias-code-bg` and `alias-code-text` tokens, so it follows the palette, as the code block does.
 * @property {string} root - Root article classes (layout and base text colour).
 * @property {string} avatar - Decorative role avatar surface classes.
 * @property {string} body - Default body bubble classes (layout, surface, border and width);
 * a role/busy state from `bodyState` replaces it instead of adding to it, so no two competing
 * surface utilities ever sit on the same element.
 * @property {string} meta - Meta header row classes.
 * @property {string} role - Role label classes (uppercase tracking, muted).
 * @property {string} time - Timestamp classes (muted small text).
 * @property {string} streaming - Streaming label classes (success accent).
 * @property {string} interrupted - Interrupted answer label classes (warning accent).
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
 * @property {string} toolJson - Tool input/output JSON classes (palette code surface).
 * @property {string} attachment - Attachment chip classes (warning surface and border).
 * @property {string} attachmentMeta - Attachment meta classes (muted small text).
 * @property {string} attachments - Attachment list classes.
 * @property {string} actions - Action list classes.
 * @property {string} actionChip - Action chip classes (warning surface and border).
 * @property {string} rolePending - Complete role label classes while the message is pending
 * (replaces `role`, so the two text colours never compete).
 * @property {string} metaUser - Extra meta row classes for the user role.
 * @property {string} metaAction - Wrapper of the name-line action, pushed to the right end of the meta row.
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
 * @memberOf module:harness-chat/ui/components/message/theme
 */
export interface IChatMessageTheme {
  readonly root: string;
  readonly avatar: string;
  readonly body: string;
  readonly meta: string;
  readonly role: string;
  readonly time: string;
  readonly streaming: string;
  readonly interrupted: string;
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
  readonly metaAction: string;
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
 * @memberOf module:harness-chat/ui/components/message/theme
 */
export const chatMessageTheme = {
  root: 'dcf-chat-message flex min-w-0 items-start gap-2 text-[var(--dcf-harness-fg)]',
  avatar:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg-muted)]',
  body: `${bodyLayout} border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]`,
  meta: 'flex flex-wrap items-baseline gap-1.5',
  role: 'text-[length:calc(var(--dcf-font-size)*10.88/14)] uppercase tracking-widest text-[var(--dcf-harness-fg-muted)]',
  time: 'text-[length:calc(var(--dcf-font-size)*10.56/14)] text-[var(--dcf-harness-fg-muted)]',
  streaming: 'text-[length:calc(var(--dcf-font-size)*10.56/14)] text-[var(--dcf-harness-color-text-success)]',
  interrupted: 'text-[length:calc(var(--dcf-font-size)*10.56/14)] text-[var(--dcf-harness-color-warning)]',
  content: 'flex min-w-0 flex-col gap-1',
  text: 'm-0 whitespace-pre-wrap break-words text-sm leading-[calc(var(--dcf-font-size)*24/14)]',
  textUser: '',
  textStreaming: 'text-[var(--dcf-harness-fg)]',
  caret:
    'inline-block h-4 w-2 animate-pulse rounded-sm bg-[var(--dcf-harness-color-primary)] motion-reduce:animate-none',
  part: 'rounded-md border border-dashed border-[var(--dcf-harness-color-border)] p-2 text-xs text-[var(--dcf-harness-fg-muted)]',
  toolHeader: 'flex items-center gap-1',
  toolName: 'font-semibold text-[var(--dcf-harness-fg)]',
  toolStatus: 'ml-auto text-[length:calc(var(--dcf-font-size)*10.4/14)] uppercase tracking-wide',
  toolError: 'mt-1 text-xs text-[var(--dcf-harness-color-text-danger)]',
  toolDetails: 'mt-1',
  toolSummary:
    'inline-flex min-h-6 min-w-6 cursor-pointer items-center text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  toolJson:
    'my-1 overflow-auto rounded-md bg-[var(--dcf-harness-alias-code-bg)] p-2 font-mono text-xs text-[var(--dcf-harness-alias-code-text)]',
  attachment:
    'inline-flex items-center gap-1 rounded-lg border border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-xs text-[var(--dcf-harness-color-warning)]',
  attachmentMeta: 'text-[length:calc(var(--dcf-font-size)*10.4/14)] text-[var(--dcf-harness-fg-muted)]',
  attachments: 'm-0 flex list-none flex-wrap gap-1 p-0',
  actions: 'm-0 flex list-none flex-wrap gap-1 p-0',
  actionChip:
    'rounded-lg border border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-bg-2)] px-2 py-1 text-xs text-[var(--dcf-harness-color-warning)]',
  rolePending:
    'text-[length:calc(var(--dcf-font-size)*10.88/14)] uppercase tracking-widest text-[var(--dcf-harness-fg)]',
  metaUser: 'justify-end',
  metaAction: 'ml-auto',
  listsUser: 'justify-end',
  toolGroup: 'group/toolgroup flex min-w-0 flex-col',
  toolGroupButton:
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm text-[var(--dcf-harness-fg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  toolGroupLabel: 'shrink-0 whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)]',
  toolGroupChevron:
    'inline-flex size-4 shrink-0 items-center justify-center transition-[opacity,transform] duration-150 motion-reduce:transition-none',
  toolGroupChevronOpen: '[transform:rotate(90deg)]',
  toolGroupList: 'min-w-0',
  state: {
    user: 'flex-row-reverse',
    assistant: '',
    system: '',
    error: '',
    command: '',
    pending: '',
    active: '',
  },
  bodyState: {
    user: `${bodyLayout} border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)]`,
    system: `${bodyLayout} border-dashed border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]`,
    error: `${bodyLayout} border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)]`,
    pending: 'border-dashed',
  },
  toolState: {
    succeeded: 'text-[var(--dcf-harness-color-text-success)]',
    failed: 'text-[var(--dcf-harness-color-text-danger)]',
    running: 'text-[var(--dcf-harness-color-warning)]',
  },
} as const satisfies IChatMessageTheme;
