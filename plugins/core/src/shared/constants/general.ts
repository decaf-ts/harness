/**
 * @module harness-core/shared/constants/general
 * @description Allowed values and limits of the general settings.
 */

/** Approval mode a new session starts in; empty keeps the one of the server. */
export const SESSION_PERMISSION_MODES = ["", "agent", "edits", "auto", "full"] as const;
/** Languages of the interface; empty keeps the one the browser has. */
export const INTERFACE_LANGUAGES = ["", "en", "pt"] as const;
/** Stored value of the empty language: the one of the browser. */
export const BROWSER_LANGUAGE = "default";
/** How much of the tool calls the conversation shows. */
export const WORK_DETAILS = ["standard", "detailed", "verbose"] as const;
/** What sending does while the agent is running. */
export const BUSY_SEND_BEHAVIOURS = ["queue", "interrupt"] as const;

/** How the side menu of every page opens: by its button, over the page with the pointer, or always open. */
export const SIDE_MENU_MODES = ["button", "hover", "open"] as const;

export type SessionPermissionMode = (typeof SESSION_PERMISSION_MODES)[number];
/** Stored value of the empty mode: a row always names one. */
export const SERVER_SESSION_PERMISSION = "server";
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
export type WorkDetail = (typeof WORK_DETAILS)[number];
export type BusySendBehaviour = (typeof BUSY_SEND_BEHAVIOURS)[number];
export type SideMenuMode = (typeof SIDE_MENU_MODES)[number];

/** Limits of both text sizes of the application, in pixels. */
export const MIN_CONVERSATION_FONT_SIZE = 10;
export const MAX_CONVERSATION_FONT_SIZE = 24;

/** Maximum hero headline length, in characters. */
export const HERO_HEADLINE_MAX_LENGTH = 80;

/** Value of `onboarding` once the window was finished or skipped. */
export const ONBOARDING_DONE = "done";

/**
 * Shape of a stored onboarding progress: empty, `done`, or the id of the panel of a step to continue at.
 * Lowercase letters, digits, dots and dashes, starting with a letter, at most 64 characters.
 */
export const ONBOARDING_PROGRESS_PATTERN = /^[a-z][a-z0-9.-]{0,63}$/;
