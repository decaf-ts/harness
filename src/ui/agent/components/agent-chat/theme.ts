/**
 * @module agent/components/agent-chat/theme
 * @description Visual slots of the agent chat composition root.
 * @summary Holds the interface and the class map that belong only to the chat surface: the root
 * shell, the error banner, the two-column body with its history rail and main column, the message
 * bubbles and their role variants, the telemetry, structured-object and composer regions. Every
 * class is a documented Tailwind palette utility with its `dark:` counterpart in the same string.
 */
/**
 * @description Class map describing the visual contract of the agent chat surface.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-agent-chat` hook. Palette-dependent
 * surfaces carry their `dark:` counterparts in the same string, so light and dark never drift
 * apart. The message slots compose: the template joins `message` with one role variant.
 * @property {string} root - Root shell classes (surface, border, padding and text colour).
 * @property {string} banner - Error banner classes shown when the service reports an error.
 * @property {string} body - Two-column body grid holding the history rail and the main column.
 * @property {string} history - History rail surface classes.
 * @property {string} main - Main conversation column classes.
 * @property {string} empty - Empty transcript region classes.
 * @property {string} message - Base message bubble classes shared by every role.
 * @property {string} userMessage - User role variant of the message bubble (aligned end).
 * @property {string} assistantMessage - Assistant role variant of the message bubble.
 * @property {string} errorMessage - Error role variant of the message bubble.
 * @property {string} systemMessage - System role variant of the message bubble.
 * @property {string} messageContent - Message content wrapper classes.
 * @property {string} typing - Thinking indicator classes.
 * @property {string} telemetry - Telemetry panel region classes.
 * @property {string} structured - Structured-object preview surface classes.
 * @property {string} composer - Composer region classes (top border and stack).
 * @property {string} composerSelectors - Model and visibility selector row classes.
 * @interface IAgentChatTheme
 * @memberOf module:agent/components/agent-chat/theme
 */
export interface IAgentChatTheme {
  readonly root: string;
  readonly banner: string;
  readonly body: string;
  readonly history: string;
  readonly main: string;
  readonly empty: string;
  readonly message: string;
  readonly userMessage: string;
  readonly assistantMessage: string;
  readonly errorMessage: string;
  readonly systemMessage: string;
  readonly messageContent: string;
  readonly typing: string;
  readonly telemetry: string;
  readonly structured: string;
  readonly composer: string;
  readonly composerSelectors: string;
}

/**
 * @description Concrete theme of the agent chat composition root.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IAgentChatTheme} is declared.
 * @const agentChatTheme
 * @type {IAgentChatTheme}
 * @memberOf module:agent/components/agent-chat/theme
 */
export const agentChatTheme = {
  root: 'dcf-agent-chat flex h-full min-h-0 min-w-0 flex-col gap-2 rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-3 text-[var(--dcf-harness-fg)]',
  banner:
    'rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] px-3 py-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  body: 'grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-3 min-[901px]:grid-cols-[minmax(12rem,0.28fr)_minmax(0,1fr)]',
  history:
    'min-h-0 overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]',
  main: 'flex min-h-0 min-w-0 flex-col gap-2',
  empty: 'min-w-0',
  message: 'flex min-w-0 max-w-[88%] flex-col gap-1 self-start max-[600px]:max-w-[96%]',
  userMessage: 'self-end',
  assistantMessage: 'min-w-0',
  errorMessage: 'max-w-full',
  systemMessage: 'text-[var(--dcf-harness-fg-muted)]',
  messageContent: 'min-w-0',
  typing: 'self-start',
  telemetry: 'shrink-0',
  structured:
    'max-h-80 shrink-0 overflow-auto rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2',
  composer: 'flex flex-col gap-2 border-t border-[var(--dcf-harness-color-border)] pt-2',
  composerSelectors: 'flex flex-wrap items-center gap-2',
} as const satisfies IAgentChatTheme;
