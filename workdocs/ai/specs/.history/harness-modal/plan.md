# Harness modal

**Approved**: 2026-12-21 - user: "Aprovo o plano"

## Problem

The harness has no shared modal. Every dialog builds its own overlay, scrim, focus handling and
Escape handling: `harness-new-workspace-dialog` uses a `popover="manual"` overlay with its own
focus return and Escape order, `harness-rewind-confirm` uses a backdrop button with its own Tab
loop, and `harness-command-palette` uses a third shape. Each new dialog repeats that work,
the three behave differently (only one is in the top layer, only one restores focus), and none
offers header actions, a fullscreen toggle, resize or width presets. The only library option,
`ngx-decaf-modal` in `@decaf-ts/for-angular`, wraps `ion-modal`. It renders through the renderer
or `inlineContent` and has no header-action slot, footer slot, resize or width presets. Evidence:
the three components above; the owner's dsh `Modal` (`saaskit/harness/dsh/src/web-components/Modal.tsx`)
is the functional reference for the missing contract.

When this ships, a developer writes one `ngx-decaf-harness-modal`, projects any content into it,
and gets the same open/close, focus, layering, header actions, fullscreen, resize and width
behaviour in every dialog.

## Shape

This reuses the top-layer overlay pattern of `harness-new-workspace-dialog` (`popover="manual"`
plus `showPopover()`), the shortcut runtime's modal scope (`data-shortcut-modal`), the kit's
`ngx-decaf-button` and icon components, and the `ElementSizes` vocabulary of
`@decaf-ts/ui-decorators`, instead of `ion-modal`. Every rule that changes an outcome (which layer
owns Escape, the resize clamp, which controls render in which mode) runs in the component class or
a pure helper beside it, reached by its `*.spec.ts` through `npm run test:frontend`.

1. a caller template binds `[(open)]` and projects body, `[dcfModalActions]`, `[dcfModalFooter]`
   and `[dcfModalTitleIcon]` content -> `DcfHarnessModalComponent` (door 1) - renders the
   chrome the inputs ask for and projects the content into its slots
2. `DcfHarnessModalComponent` (door 1) - on open shows its overlay in the top layer, pushes itself
   on the modal layer stack (new) and moves focus to `[data-modal-autofocus]` or the dialog
3. `modal layer stack` (new) - decides that only the topmost open modal reacts to Escape and owns
   the focus trap
4. the keyboard runtime `src/frontend/src/app/runtime/shortcuts/dom.ts` (exists) reads
   `data-shortcut-modal` of the topmost `[role="dialog"]` and scopes application shortcuts
5. out: on close the component sets `open` to `false`, emits `closeEvent` once, pops the stack and
   returns focus to the element that had it before opening

```mermaid
sequenceDiagram
    participant C as Caller template
    participant M as DcfHarnessModalComponent
    participant L as modal layer stack
    participant K as shortcuts/dom.ts
    C->>M: 1. [(open)]=true + projected content
    M->>M: 2. showPopover(), focus autofocus target
    M->>L: 3. push (topmost owns Escape and Tab)
    K->>M: 4. read data-shortcut-modal of top dialog
    M-->>C: 5. open=false, closeEvent, focus restored
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing - "modal" has no domain meaning in the harness |
| stored data | nothing to migrate |
| readers | `shortcuts/dom.ts` already treats any `[role="dialog"]` as a modal scope; the new dialog sets `data-shortcut-modal` only when the caller passes `shortcutModal` (criterion 9) |

Data: none - a UI component that stores nothing.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open : open set true
    Open --> Fullscreen : fullscreen toggle
    Fullscreen --> Open : fullscreen toggle
    Open --> Resizing : pointerdown on handle
    Resizing --> Open : pointerup / pointercancel
    Open --> Closed : close button, Escape, mask click, open set false
    Fullscreen --> Closed : close button, Escape, mask click, open set false
```

## Surface

None - no route is added or changed. The component's public API (selector, inputs, slot
attributes) is fixed by door 1.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Public API of the shared modal, copied by every future dialog | class `DcfHarnessModalComponent`, selector `ngx-decaf-harness-modal`, folder `src/ui/harness/modal/harness-modal/`, exported from `@harness/ui`; inputs `open` (model), `title`, `description`, `titleClassName`, `contentClassName`, `size: 'small' \| 'default' \| 'large' \| 'xlarge' \| 'expand' \| 'full'` (default `'default'`), `headless`, `fullscreenToggle`, `resizable`, `backdropBlur` (default `true`), `shortcutModal`, `closeLabel`, `expandLabel`, `collapseLabel`; output `closeEvent`; slots `[dcfModalTitleIcon]`, `[dcfModalActions]`, `[dcfModalFooter]` and the default slot; companion `DcfHarnessModalSectionComponent`, selector `ngx-decaf-harness-modal-section` | dsh names `sm`/`md`/`lg`/`xl`/`page` and React props `actions`/`footer`/`titleIcon`: not the decaf `ElementSizes` vocabulary and not Angular content projection |
| 2. Overlay mechanism for harness modals | the overlay element is `popover="manual"` and opened with `showPopover()` (top layer), as `harness-new-workspace-dialog` does | wrapping `ngx-decaf-modal` / `ion-modal`: Ionic re-parents the `<ng-template>` content into its shadow root, so scoped styles and multi-slot `ng-content` projection do not reach it, and it has no resize; a `position: fixed` element: inside an `.ion-page` it anchors to the page and the app header paints above it |

- Nothing else in this change is hard to reverse

## Criteria

### S1: open, close and layering (P1)

A modal opens over everything, takes focus, and closes the same way from every exit.

**Acceptance Criteria**

1. WHILE `open` is `false` the modal SHALL render no element with `role="dialog"`.
2. WHEN `open` becomes `true` THEN the modal SHALL render one element with `role="dialog"`,
   `aria-modal="true"` and `aria-label` equal to `title`, inside an overlay that matches
   `:popover-open`.
3. WHEN the user uses the close button, Escape or the mask THEN the modal SHALL set `open` to
   `false` and emit `closeEvent` exactly once.
   - close button → 1 emission; Escape → 1 emission; click on the mask → 1 emission; click inside
     the dialog → 0 emissions and `open` stays `true`
4. IF Escape arrives with `defaultPrevented` set THEN the modal SHALL stay open and emit nothing
   (a menu or picker inside the dialog already handled it).
5. WHILE two modals are open, WHEN the user presses Escape THEN only the one opened last SHALL
   close; the other SHALL stay open.
6. WHEN the modal opens THEN focus SHALL move to the first element inside it carrying
   `data-modal-autofocus`, or to the dialog element when none does.
7. WHILE the modal is the topmost open modal, Tab and Shift+Tab SHALL keep focus inside the
   dialog, wrapping from the last focusable element to the first and back.
8. WHEN the modal closes THEN focus SHALL return to the element that had focus before it opened,
   when that element is still in the document.
9. WHERE `shortcutModal` is set the dialog SHALL carry `data-shortcut-modal` with that value;
   WHERE it is not set the attribute SHALL be absent.
10. WHERE `backdropBlur` is `false` the mask SHALL carry no backdrop-blur utility; by default it
    SHALL carry the theme's blur utility.
11. WHEN the modal closes and opens again THEN it SHALL open out of fullscreen and at its preset
    size, with any dragged size discarded.

### S2: header, body and footer projection (P1)

Any content can be projected into the same frame, including buttons in the header.

**Acceptance Criteria**

12. The modal SHALL render `title` as an `h2` inside the header, preceded by the content projected
    with `[dcfModalTitleIcon]` when there is one, and SHALL apply `titleClassName` to that `h2`.
13. WHEN content is projected with `[dcfModalActions]` THEN the header SHALL render it before the
    built-in buttons, in the order: projected actions, fullscreen toggle (when enabled), close
    button.
14. WHERE `description` is a non-empty string the modal SHALL render it under the title; WHERE it
    is `undefined` or `''` no description element SHALL render.
15. The modal SHALL project its default content into the body region, which applies
    `contentClassName`, and SHALL render no body region when nothing is projected there.
16. WHEN content is projected with `[dcfModalFooter]` THEN the modal SHALL render it in a footer
    row after the body; WHEN none is projected no footer row SHALL render.
17. The close button SHALL carry the translated `aria-label` of key `harness.modal.close`, unless
    the caller passes `closeLabel`, which SHALL then be used as given.
18. WHERE `headless` is `true` the modal SHALL project its default content directly into the
    dialog, with no header, close button, body region, footer row or resize handle, while
    criteria 2, 3, 4 and 6 still hold.
19. The `ngx-decaf-harness-modal-section` SHALL render its projected content in a block that wraps long
    lines and scrolls only vertically (`overflow-x` hidden), and SHALL accept caller classes
    through `className`.
20. The modal's i18n keys SHALL exist in both the `en` and `pt` dictionaries: `harness.modal.close`,
    `harness.modal.expand` and `harness.modal.collapse`.

### S3: size, fullscreen and resize (P1)

The width follows a preset, the user can maximise it, and can drag it to another size.

**Acceptance Criteria**

21. WHERE `size` is `small`, `default`, `large`, `xlarge`, `expand` or `full` the dialog SHALL
    carry the class string the theme maps to that key; when `size` is not given it SHALL carry the
    `default` one.
22. WHERE `fullscreenToggle` is `true` the header SHALL render a button with `aria-pressed`
    reflecting the fullscreen state and the translated label `harness.modal.expand` when not
    fullscreen or `harness.modal.collapse` when fullscreen (`expandLabel` / `collapseLabel`
    override them).
23. WHEN the user activates the fullscreen button THEN the dialog SHALL toggle between its
    fullscreen class and its preset class, and `aria-pressed` SHALL flip.
24. WHILE fullscreen, the dialog SHALL ignore both the `size` preset and any dragged size.
25. WHERE `resizable` is `true` the dialog SHALL render a handle with
    `data-testid="modal-resize-handle"`; WHERE `headless` is `true`, the dialog is fullscreen, or
    `size` is `full`, no handle SHALL render.
26. WHEN the user drags the resize handle by (dx, dy) THEN the dialog SHALL take width = start
    width + dx and height = start height + dy, each clamped between the theme's minimum and the
    overlay's inner box (its size minus its padding).
    - from 500×400 drag +100/+50 → 600×450; drag -1000/-1000 → the theme minimum on both axes;
      drag beyond the viewport → the overlay inner box; an overlay inner box smaller than the
      minimum → the inner box wins
27. WHILE a resize drag is in progress the dialog SHALL carry `data-resizing`; WHEN the pointer is
    released or the drag is cancelled THEN the attribute SHALL be removed.
28. The modal's `theme.ts` SHALL hold only colour utilities that are a `var(--dcf-harness-*)` token or
    have their `dark:` counterpart in the same class string.

## Out of scope

| Excluded | Why |
| --- | --- |
| Migrating `harness-new-workspace-dialog`, `harness-rewind-confirm` and `harness-command-palette` onto the new modal | each is a change with its own specs; follow-up once the modal ships |
| Dragging the modal to move it | not in the dsh contract |
| `tone: 'warning'` title icon | dropped from the owner's dsh `Modal`; a caller can project an icon with `[dcfModalTitleIcon]` |
| A service that presents the modal programmatically (`presentX(...)`) | callers use it in their templates today; add when a caller needs it |
| Changes to `ngx-decaf-modal` in `@decaf-ts/for-angular` | read-only from this repository |
| The dsh measurements (widths, paddings, min size values) | user: "nao pegue as medidas, quero o contrato de funionalidade"; values come from the kit's Tailwind scale |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Where the component lives | `src/ui/harness/modal/harness-modal/`, exported from `@harness/ui` | product-core UI used across plugins; a new `src/ui/<entry>` needs the owner's word (`harness-ui-components`) | y |
| Size vocabulary | `small`, `default`, `large`, `xlarge`, `expand`, `full` from `ElementSizes`; dsh `page` becomes `full` | decaf vocabulary; user: "os sizes e demais caracteristicas, pq dos nossos padrões com base nas skills do decaf" | y |
| Size values | Tailwind 4 default `max-w-*` scale in `theme.ts`, no new tokens | the for-angular theme defines no width tokens | y |
| Labels | built-in buttons use translated keys by default; `closeLabel`/`expandLabel`/`collapseLabel` only override | decaf i18n rule: every visible string is translated; dsh made them required props | y |
| Projection | attribute selectors `[dcfModalActions]`, `[dcfModalFooter]`, `[dcfModalTitleIcon]` | Angular multi-slot `ng-content` replaces React props | y |
| Overlay | own top-layer overlay, not `ion-modal` | door 2 | y |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the source binds only for behaviour, and every behaviour is a criterion. Visual values are
non-binding (see Sources).

## Sources

- `saaskit/harness/dsh/src/web-components/Modal.tsx` (owner's dsh modal, commits 449bdc73 to
  6585e8ff, 2026-11-12 to 2026-11-19) - binding for behaviour - the functional contract of S1 to S3
- same file and `Modal.module.css` - non-binding for measurements and look - user: "nao pegue as
  medidas, quero o contrato de funionalidade" - visuals follow the decaf skills and the kit
- `src/ui/harness/workspaces/harness-new-workspace-dialog` - analog for the top-layer overlay and
  focus return
- `@decaf-ts/for-angular` `ngx-decaf-modal` README - read to confirm what the library lacks (door 2)
