/**
 * @module harness-core/ui/components/text-editor/theme
 * @description Theme of the shared Markdown/code text editor.
 */

/** Height presets of the editor body. */
export type TextEditorHeight = "xs" | "sm" | "md" | "lg" | "xl" | "fill";

/**
 * @description Class slots of the text editor
 * @interface IHarnessTextEditorTheme
 * @property {string} root - the field: label line, box, error and help.
 * @property {string} head - label line with the modes at the right.
 * @property {string} label - the label inside the head.
 * @property {string} controls - the Edit and Preview buttons.
 * @property {string} toggle - one mode, unselected.
 * @property {string} toggleOn - one mode, selected.
 * @property {string} frame - the bordered box; takes the focus ring.
 * @property {string} invalid - border of a box with an error.
 * @property {string} resizable - added while the person may drag the box taller.
 * @property {string} host - CodeMirror mount area.
 * @property {string} preview - scrollable Markdown preview.
 * @property {string} error - the message under the box.
 * @property {string} help - the help text under the box.
 * @property {Readonly<Record<TextEditorHeight, string>>} heights - height of the box by preset.
 */
export interface IHarnessTextEditorTheme {
  readonly root: string;
  readonly head: string;
  readonly label: string;
  readonly controls: string;
  readonly toggle: string;
  readonly toggleOn: string;
  readonly frame: string;
  readonly invalid: string;
  readonly resizable: string;
  readonly host: string;
  readonly preview: string;
  readonly error: string;
  readonly help: string;
  readonly heights: Readonly<Record<TextEditorHeight, string>>;
}

export const harnessTextEditorTheme = {
  root: "flex min-w-0 flex-col gap-1.5 text-sm text-[var(--dcf-harness-fg)]",
  head: "flex min-w-0 items-center justify-between gap-2 empty:hidden",
  label: "mb-0! text-[var(--dcf-harness-fg)]",
  controls: "flex shrink-0 items-center gap-1",
  toggle:
    "cursor-pointer rounded border-0 bg-transparent px-1.5 py-0.5 text-xs text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50",
  toggleOn:
    "cursor-pointer rounded border-0 bg-[var(--dcf-harness-interactive-active)] px-1.5 py-0.5 text-xs text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50",
  frame:
    "flex min-w-0 flex-col overflow-hidden rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-card-background)] focus-within:ring-2 focus-within:ring-[var(--dcf-harness-color-brand-primary)]",
  invalid: "border-[var(--dcf-harness-color-text-danger)]!",
  resizable: "resize-y",
  host: "min-h-0 flex-1 overflow-hidden",
  preview: "min-h-0 flex-1 overflow-auto px-3 py-2 text-sm",
  error: "m-0 text-xs break-words text-[var(--dcf-harness-color-text-danger)]",
  help: "m-0 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]",
  heights: {
    xs: "h-24",
    sm: "h-32",
    md: "h-44",
    lg: "h-64",
    xl: "h-96",
    fill: "min-h-0 flex-1",
  },
} as const satisfies IHarnessTextEditorTheme;
