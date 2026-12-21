import type { AgentChatVisibilityMode } from '../../types';

export interface IChatMessageActionsTheme {
  readonly root: string;
  readonly visibility: Readonly<Record<AgentChatVisibilityMode, string>>;
  readonly action: string;
  readonly actionLabeled: string;
  readonly danger: string;
  readonly overflow: string;
  readonly backdrop: string;
  readonly menu: string;
  readonly menuItem: string;
  readonly menuItemDanger: string;
  readonly menuLabel: string;
  readonly state: { readonly active: string };
}

export const chatMessageActionsTheme = {
  root: 'dcf-chat-message-actions flex items-center gap-1 text-neutral-600 dark:text-neutral-400',
  visibility: {
    always: '',
    hover:
      'opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none',
    never: 'hidden',
  },
  action:
    'inline-flex min-h-11 min-w-[24px] items-center justify-center rounded-md border border-transparent bg-transparent p-2 text-current transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-neutral-800 motion-reduce:transition-none forced-colors:border-[ButtonText]',
  actionLabeled:
    'inline-flex min-h-11 min-w-[24px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-transparent px-2 text-current transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-neutral-800 motion-reduce:transition-none forced-colors:border-[ButtonText]',
  danger: 'text-error-700 dark:text-error-300',
  overflow: 'relative inline-flex',
  backdrop: 'fixed inset-0 z-10 bg-transparent',
  menu: 'absolute right-0 top-[calc(100%+0.25rem)] z-[11] flex min-w-48 flex-col rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-800 dark:bg-gray-900',
  menuItem:
    'flex w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-inherit hover:bg-gray-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-gray-800 motion-reduce:transition-none',
  menuItemDanger: 'text-error-700 dark:text-error-300',
  menuLabel: 'truncate',
  state: {
    active: 'text-primary-700 dark:text-primary-300',
  },
} as const satisfies IChatMessageActionsTheme;
