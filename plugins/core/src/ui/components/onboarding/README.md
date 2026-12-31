# onboarding

`DcfHarnessOnboardingComponent` (`ngx-decaf-harness-onboarding`): the window of the first-run onboarding, drawn by the route `/onboarding` with no menu and no header.

It shows the card with the brand inside it (logo 56 over the name, centred above the step bar (24 to 32 px above it); one line, logo 32 beside the name, on a window lower than 880 px, for every step together and chosen only by the window size), the column centred in the window at any size, in every step (a step taller than the window starts at the top, 32 px), the wizard of the library with one page for each panel of the slot `onboarding.step` (by `order`) and, below the card, the language (and "Back to Settings" when the window was reopened). While the general settings have not answered the card shows a spinner; a refused language choice is told below the footer. The window is always dark, whatever the theme of the person, and has no theme selector. The page scrolls inside when taller than the window, with no scrollbar ever drawn (the two utilities are `!important` over the global thin scrollbar) The library page behind the window does not scroll either (`--overflow: hidden` in `global.scss`): WebKitGTK paints its scrollbar over the window. The window names no plugin: the pages come from the registry of the slot and each step is mounted by `DcfHarnessOnboardingStepHostComponent` (`ngx-decaf-harness-onboarding-step-host`) in the injector of its plugin. The wizard is changed only by `theme`, `locale` (`onboarding.wizard`), `handlers` and the region `[wizardActions]`:

- `complete()` of the step is the gate of Next; it runs once per press, in the injector of the plugin. While it waits, the wizard disables Back and Next and the host marks its content `inert`. The window is the one owner of the focus when the gate refuses and of Enter in a field for every step: a step names a selector through `DcfHarnessOnboardingService.requestFocus` (the window moves the focus on the next render), and with no request the window gives the focus back to Next. Enter presses Next only from an `input` that is not a button: not while the step works, the key is composing or held, a list is open (`aria-expanded="true"`), or inside a listbox, a menu or a dialog.
- `action()` and `status()` give the extra button (with a 16 px spinner while the action is busy) and the status line between Back and Next; a step with `props.skippable` gets Skip: on a middle step it shows the next page without running the step's `complete()` and stores progress as Next does; on the last step it stores `done` and leaves for the `leave()` of the last non-skipped step, else `/home`; Finish stores `done` and leaves the same way. The wizard's submit button reads "Finish"/"Concluir".
- The focus moves to the content region, named by the title of the step, when a page is shown. Back stays hidden on the first page.
- Language is stored in `language` of the general settings.
- `DcfHarnessOnboardingService` decides the mode and starting page: a first run continues at the stored step and stores the
  first step id before a step acts, each next id when Next (or Skip on a middle step) shows its page (never Back) and `done`
  before leaving (finishing and skipping on the last page). A refused `done` (not 403) keeps the page with its alert and the next press tries only what is missing;
  a 403 never holds the person and blocks Home from leading back in the page load. A reopened window starts at step 1,
  keeps `done`, stores nothing and leaves by "Back to Settings" after `closed()` of every step. Every opening has a
  number (`opening`): a new one closes the steps of the last one, and a step drops answers of an earlier opening. Leaving
  replaces the window in history and a window kept alive starts again when the route returns to `/onboarding`. The step
  rules load with their component (lazy hooks on the panels), not in the light entries, and live in
  `OnboardingStepScope` of the plugin injector, which disposes them when the plugin is turned off. When the
  first decision goes Home before the general settings answer, the guard of Home still opens the window if a
  first run (nothing stored, no provider) answers later in the same page load while the person stayed on Home
  and touched nothing (no click, no typing, no other page); `done` or a stored step never opens it late.

The theme of the window and the slots of the wizard live in `theme.ts` (`harnessOnboardingTheme`, `onboardingWizardTheme`, `harnessOnboardingStepTheme`). The state of the window is `DcfHarnessOnboardingService`.
