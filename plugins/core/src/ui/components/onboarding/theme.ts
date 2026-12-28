/**
 * @module harness-core/ui/components/onboarding/theme
 * @description Tailwind class slots of the onboarding window and the theme of its library wizard.
 * @summary Classes only: no colour, radius or shadow of its own; the tokens of the harness flip with the dark
 * palette. Movement is only the spinner of the wizard, stopped by the global reduced-motion rule.
 */

/** Theme of the onboarding window. */
export interface IHarnessOnboardingTheme {
  /** The page: the whole window over the shell, always dark, scrolling inside when taller than the window, with no scrollbar ever drawn. */
  readonly page: string;
  /** Page column, at least as tall as the page; on a big window it centres the column of the tallest step. */
  readonly pageInner: string;
  /** Column with brand, card and footer; its minimum height on a big window keeps the top the same in every step and leaves room for the page padding, borders and rounding. */
  readonly pageColumn: string;
  /** Brand inside the card, above the step bar: logo over the name, centred; one line in all steps when the window is low or narrow. */
  readonly brand: string;
  /** Logo of the brand: 56 px; 32 px in the one-line brand of a short window. */
  readonly brandLogo: string;
  /** Name of the brand: 24 px, semibold. */
  readonly brandName: string;
  /** Card that holds the wizard. */
  readonly card: string;
  /** Wrapper of the spinner shown in the card while the window decides and the steps load. */
  readonly loading: string;
  /** Language and theme below the card. */
  readonly footer: string;
  /** Small clear button of the footer. */
  readonly footerButton: string;
  /** Region for actions between Back and Next. */
  readonly actions: string;
  /** With Skip: the region takes the end of the row. */
  readonly actionsEnd: string;
  /** With an extra button: the region takes its own line at 390. */
  readonly actionsExtra: string;
  /** Status line of a step. */
  readonly status: string;
  /** Status line when the step finished well. */
  readonly statusOk: string;
  /** Status line while the step works. */
  readonly statusBusy: string;
  /** Wrapper of the alert shown when the end of the onboarding could not be stored. */
  readonly endError: string;
  /** Wrapper of the alert shown when a language choice could not be stored. */
  readonly languageError: string;
}

/** Class map of the onboarding window. */
export const harnessOnboardingTheme = {
  page: "dcf-palette-dark fixed inset-0 overflow-y-auto bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden! [color-scheme:dark]",
  pageInner:
    "flex min-h-full flex-col items-center px-4 py-8 [@media(min-width:640px)_and_(min-height:900px)]:justify-center",
  pageColumn:
    "flex w-full flex-col items-center gap-4 [@media(min-width:640px)_and_(min-height:900px)]:min-h-[51.5rem] [@media(min-width:2400px)_and_(min-height:992px)]:min-h-[57.5rem]!",
  brand:
    "m-0 mb-7 flex flex-col items-center justify-center gap-3 text-[var(--dcf-harness-fg)] [@media(max-height:880px)]:flex-row [@media(max-height:880px)]:gap-2",
  brandLogo: "size-14 shrink-0 [@media(max-height:880px)]:size-8",
  brandName: "text-2xl font-semibold leading-6",
  card: "w-full max-w-[42.5rem] rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-card-background)] p-5 sm:p-7 [box-shadow:var(--dcf-harness-shadow-theme-sm)]",
  loading: "flex items-center justify-center py-10",
  footer: "flex flex-wrap items-center justify-center gap-1 text-xs text-[var(--dcf-harness-fg-muted)]",
  footerButton:
    "dcf-button inline-flex h-[calc(var(--dcf-control-height)-0.5rem)] cursor-pointer items-center justify-center gap-1 rounded-md border-0 bg-transparent px-2 text-xs font-normal normal-case! text-[var(--dcf-harness-fg-muted)] transition-colors hover:bg-transparent motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:focus-visible:ring-primary-tint focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900",
  actions: "flex min-w-0 flex-auto flex-wrap items-center gap-3 [&_button]:normal-case!",
  actionsEnd: "justify-end",
  actionsExtra: "max-sm:basis-full",
  status: "text-xs",
  statusOk: "text-[var(--dcf-harness-color-text-success)]",
  statusBusy: "text-[var(--dcf-harness-fg-muted)]",
  endError: "mt-4",
  languageError: "w-full max-w-[42.5rem]",
} as const satisfies IHarnessOnboardingTheme;

/** Theme of the library wizard: only the slots the design fixes; the others keep the default. */
export interface IHarnessOnboardingWizardTheme {
  readonly steps: string;
  readonly step: string;
  readonly stepBadge: string;
  readonly stepActive: string;
  readonly stepPassed: string;
  readonly stepUpcoming: string;
  readonly stepConnector: string;
  readonly stepConnectorPassed: string;
  readonly stepDescription: string;
  readonly stepInfo: string;
  readonly stepTitle: string;
  readonly currentStep: string;
  readonly currentStepTitle: string;
  readonly currentStepDescription: string;
  readonly buttonsContainer: string;
  readonly backButton: string;
  readonly nextButton: string;
}

/**
 * @description Theme of the wizard for the page shown
 * @summary The bar becomes badges without connectors; the step names stay for a screen reader. Back is hidden on
 * the first page; every button of the wizard keeps the case of its word (`normal-case!`).
 * @param {number} page - one-based page shown.
 * @return {IHarnessOnboardingWizardTheme} the slots of the wizard theme.
 * @function onboardingWizardTheme
 */
export function onboardingWizardTheme(page: number): IHarnessOnboardingWizardTheme {
  const passed = "bg-[var(--dcf-harness-color-primary)] forced-colors:bg-[Highlight]";
  return {
    steps: "mb-6 flex gap-2",
    step: "min-w-0 flex-1",
    stepBadge: "h-1 overflow-hidden rounded-full text-[0px]",
    stepActive: passed,
    stepPassed: passed,
    stepUpcoming: "bg-black/15 dark:bg-white/15 forced-colors:bg-[GrayText]",
    stepConnector: "hidden",
    stepConnectorPassed: "hidden",
    stepDescription: "hidden",
    stepInfo: "sr-only",
    stepTitle: "",
    currentStep: "mb-5 flex flex-col gap-1",
    currentStepTitle: "m-0 text-xl font-semibold text-[var(--dcf-harness-fg)]",
    currentStepDescription: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
    buttonsContainer: "mt-6 flex flex-wrap items-center gap-2",
    backButton: page <= 1 ? "hidden!" : "[&_button]:normal-case!",
    nextButton: "ms-auto [&_button]:normal-case!",
  };
}

/** Theme of the region that mounts the content of a step. */
export interface IHarnessOnboardingStepTheme {
  /** Region that holds the content of the step: focused on a move, with no outline of its own. */
  readonly region: string;
}

/** Class map of the step host. */
export const harnessOnboardingStepTheme = {
  region: "flex flex-col gap-4 outline-none",
} as const satisfies IHarnessOnboardingStepTheme;
