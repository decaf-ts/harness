# Guidelines for a composed screen

Rules for combining library components into a screen. Each section points to the owning skill
instead of repeating its full rules. Component API and gotchas live in the component READMEs.

## Heading order

Pages have exactly one heading level 1 (the page title); section headings use `ariaLevel="2"`
and lower, never a skipped level. Use `ngx-decaf-card-title` for page and section headings
(it renders heading semantics; never pass `role`). In a Decaf page model, page titles are
rendered by the default page shell; do not add a second h1. Details:
`decaf-angular-pages` ("Page content: our components first") and `accessibility-audit`.

## Translated text

Every user-visible string is an i18n key resolved by the app catalogs: page, menu and app
strings go in `src/assets/i18n/en.json` and `pt.json` together, never in the component
catalog `src/lib/i18n/data/*.json`. Fixed component strings (labels, placeholders, empty
messages) use their translation-key inputs with `translatable="true"` where the component
supports it. Interpolation uses single braces `{param}`, never `{{param}}`. See
`decaf-angular-pages` (i18n row) and `decaf-angular-component` (i18n everywhere).

## Contrast

Text and meaningful icons must meet WCAG 2.2 AA contrast (4.5:1 for normal text, 3:1 for
large text and UI boundaries). Use the library palette and dark-mode pairs; never raw hex
values or invented colour utilities. Solid semantic surfaces keep their fill in both palettes.
Do not rely on `text-gray-400` for small text; muted text pairs `text-gray-500
dark:text-gray-400`. Full palette, dark mode and contrast rules: `decaf-angular-styling`.

## Focus on open and close

When a dialog, modal, offcanvas, dropdown or panel opens, focus moves into it (or to its
first focusable control) and Escape closes it when the component allows it; when it closes,
focus returns to the trigger that opened it. Confirm dismissals and overlays follow the
component's own contract (`ngx-decaf-modal`, `ngx-decaf-offcanvas`, `ngx-decaf-dropdown`,
`ngx-decaf-modal-confirm`). Every focusable control has a visible focus indicator; never
remove an outline from buttons, tabs, checkboxes, links or menu items. See
`decaf-angular-component` ("Accessibility contract") and `accessibility-audit` (focus),
and `decaf-angular-styling` (text-field focus pattern).

## Not colour alone

Never communicate state, error, selection or status through colour alone. Pair colour with
text, an icon or a badge (`ngx-decaf-badge`, `ngx-decaf-alert`, `ngx-decaf-toast`); form fields
wire their error element (`role="alert"`, `aria-invalid`, `aria-describedby`) through the
field components. Selected and active states also expose `aria-current`, `aria-selected`,
`aria-pressed` or `aria-expanded` as the component documents. See `decaf-angular-component`
("Accessibility contract") and `accessibility-audit` (use of colour).

## Control size tokens

Control heights and sizes follow `--dcf-control-height` (36px; 42px on coarse pointers) and
the derived `--text-*` scale; `--dcf-size-touch` (42px) is the touch floor. Use component
size inputs (`small` / `default` / `large`) instead of fixed pixel heights, never raw fixed
height utilities on screens. Consumers override the tokens on `:root` instead of resizing
components one by one. Details: `decaf-angular-styling` ("Control size and font tokens") and
`decaf-angular-overrides` (Sizing tokens).

## Spacing

Use the Tailwind spacing scale and the shared tokens (`--dcf-spacement-*`, `gap-*`, `p-*`,
`m-*`); layout composition uses `ngx-decaf-container`, `ngx-decaf-section`, `ngx-decaf-grid`,
`ngx-decaf-col`, `ngx-decaf-layout` and `ngx-decaf-flex` instead of hand-positioned boxes.
Wrap content in `ngx-decaf-card` instead of hand-rolled bordered, rounded, background boxes
(`decaf-code-smells` S1). Spacing token names and values: `decaf-angular-styling`
("Design system spec" and "Tokens and dark mode").

## Tooltips

Help text on hover and keyboard focus uses the `[ngx-decaf-tooltip]` attribute directive
(`{ text, position, color, announce }`). It opens on hover and on keyboard focus, closes
when focus leaves, and Escape dismisses it; it names a host that has none of its own and
leaves authored roles and names alone (`announce: false` writes no `role`, `aria-label` or
`aria-describedby`, for cells and wrappers that already carry a name). It has no component
guide: read `src/lib/directives/tooltip/README.md` for the balloon and host contracts.
