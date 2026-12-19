/** @module agent/components/chat-artifact-skeleton/theme @description Tailwind slots for artifact loading placeholders. */
export type ChatArtifactSkeletonVariant = 'full' | 'inline';

/** @description Classes rendered by the artifact skeleton. */
export interface IChatArtifactSkeletonTheme {
  readonly root: string;
  readonly header: string;
  readonly body: string;
  readonly bar: string;
  readonly badge: string;
  readonly title: string;
  readonly action: string;
  readonly line: string;
  readonly inlineBar: string;
  readonly label: string;
  readonly variant: Readonly<Record<ChatArtifactSkeletonVariant, string>>;
  readonly full: string;
  readonly inline: string;
}

/** @description Tailwind classes for full-panel and inline artifact loading placeholders. */
export const chatArtifactSkeletonTheme = {
  root: 'dcf-agent-artifact-skeleton text-gray-600 dark:text-gray-300',
  full: 'flex min-h-48 flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas]',
  inline: 'flex items-center gap-2',
  header: 'flex items-center gap-2',
  body: 'flex flex-col gap-2',
  bar: 'block rounded bg-linear-to-r from-transparent via-current/20 to-transparent bg-[length:200%_100%] motion-safe:animate-pulse motion-reduce:animate-none',
  badge: 'h-4 w-13',
  title: 'h-3 flex-1',
  action: 'h-4 w-6',
  line: 'h-3',
  inlineBar: 'h-3 w-10',
  label: 'mt-auto text-xs text-gray-500 dark:text-gray-400',
  variant: {
    full: 'flex-col',
    inline: 'items-center',
  },
} as const satisfies IChatArtifactSkeletonTheme;
