# Harness modal checks

Build: npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .; npx eslint --no-error-on-unmatched-pattern src/ui/harness/modal src/ui/harness/public-api.ts
Run unit: NO_COLOR=1 npm run test:frontend -- '../ui/harness/modal/**/*.spec.ts'
Run suitepath: NO_COLOR=1 npm run test:frontend -- '../../ui/harness/modal/**/*.spec.ts'
Run regression: NO_COLOR=1 npm run test:frontend -- '../ui/harness/workspaces/harness-new-workspace-dialog/*.spec.ts'
Plan: workdocs/ai/specs/features/harness-modal/plan.md

36 checks in 4 slices · 2 one-way doors · 0 open, of which 0 block

Test titles start with the check id: `it('[C1] ...')`. `Run unit` finds the specs only after S4
adds their glob to `src/frontend/tsconfig.spec.json`; until then use the interim command of
`IMPLEMENTER-PROMPT.md`.

## Checks

### S1 - Open, close and layering

**C1** - While `open` is `false` no element with `role="dialog"` is in the DOM (AC 1)
Proof: run unit | ✓ [C1]

**C2** - Opening renders one `role="dialog"` with `aria-modal="true"` and `aria-label` equal to `title`, inside a `popover="manual"` overlay on which `showPopover()` was called once; in a real browser that overlay matches `:popover-open` (AC 2)(door 2)
Proof: run unit | ✓ [C2]
Proof: walk - open the probe page, open the modal and read `document.querySelector('[popover]').matches(':popover-open')` as `true`

**C3** - Close button, Escape and mask click each set `open` to `false` and emit `closeEvent` exactly 1 time; a click inside the dialog emits 0 times and `open` stays `true` (AC 3)
Proof: run unit | ✓ [C3]

**C4** - An Escape with `defaultPrevented` leaves `open` `true` and emits 0 events (AC 4)
Proof: run unit | ✓ [C4]

**C5** - With two modals open one Escape closes only the one opened last; the first stays open (AC 5)
Proof: run unit | ✓ [C5]

**C6** - Opening focuses the first `[data-modal-autofocus]` element, or the dialog element when there is none (AC 6)
Proof: run unit | ✓ [C6]

**C7** - Tab on the last focusable element focuses the first and Shift+Tab on the first focuses the last, only in the topmost modal (AC 7)
Proof: run unit | ✓ [C7]

**C8** - Closing focuses the element that had focus before opening when it is still connected, and throws nothing when it was removed (AC 8)
Proof: run unit | ✓ [C8]

**C9** - `shortcutModal="x"` renders `data-shortcut-modal="x"` on the dialog; unset, the attribute is absent (AC 9)
Proof: run unit | ✓ [C9]

**C10** - The mask carries the theme's blur utility by default and no `backdrop-blur` utility when `backdropBlur` is `false` (AC 10)
Proof: run unit | ✓ [C10]

**C11** - After fullscreen or a dragged size, close and reopen gives `aria-pressed="false"`, the preset class and no inline width or height (AC 11)
Proof: run unit | ✓ [C11]

**C29** - Destroying an open modal removes it from the layer stack: the modal below reacts to the next Escape, and the stack is empty after both are gone
Proof: run unit | ✓ [C29]

**C31** - The component exposes the `IDecafComponent` surface (`className`, `uid`, `locale`, `refreshing`, `enableDarkMode`) and its host toggles the dark palette class with `NgxMediaService`, not when `enableDarkMode` is `false`
Proof: run unit | ✓ [C31]

### S2 - Header, body and footer projection

**C12** - `title` renders as the `h2` of the header with `titleClassName` applied, after the `[dcfModalTitleIcon]` content (AC 12)
Proof: run unit | ✓ [C12]

**C13** - Header controls render in the order projected `[dcfModalActions]`, fullscreen toggle, close button (AC 13)
Proof: run unit | ✓ [C13]

**C14** - A non-empty `description` renders under the title; `undefined` and `''` render no description element (AC 14)
Proof: run unit | ✓ [C14]

**C15** - Default content renders in the body region with `contentClassName`; with nothing projected the body region is absent from the DOM (AC 15)
Proof: run unit | ✓ [C15]

**C16** - `[dcfModalFooter]` content renders in a footer row after the body; with none projected the footer row is absent from the DOM (AC 16)
Proof: run unit | ✓ [C16]

**C17** - The close button `aria-label` is the translation of `harness.modal.close`, or `closeLabel` exactly as given (AC 17)
Proof: run unit | ✓ [C17]

**C18** - `headless` renders the default content directly in the dialog with 0 headers, close buttons, body regions, footer rows and resize handles, while the C2, C3 (Escape and mask), C4 and C6 behaviour still holds (AC 18)
Proof: run unit | ✓ [C18]

**C19** - The section renders its content in a block with the theme's wrap, `overflow-x-hidden` and vertical scroll utilities plus the caller `className` (AC 19)
Proof: run unit | ✓ [C19]

### S3 - Size, fullscreen and resize

**C21** - Each of the 6 `size` values gives the dialog the class string the theme maps to it; no `size` gives the `default` one (AC 21)
Proof: run unit | ✓ [C21]

**C22** - `fullscreenToggle` renders a button with `aria-pressed` and the translated `harness.modal.expand` or `harness.modal.collapse` label; `expandLabel` and `collapseLabel` override them; without the input no toggle renders (AC 22)
Proof: run unit | ✓ [C22]

**C23** - Activating the toggle swaps the preset class for the fullscreen class and flips `aria-pressed`; activating it again restores both (AC 23)
Proof: run unit | ✓ [C23]

**C24** - While fullscreen the dialog has neither the preset class nor an inline dragged width or height (AC 24)
Proof: run unit | ✓ [C24]

**C25** - `resizable` renders `data-testid="modal-resize-handle"`; `headless`, fullscreen and `size="full"` each render none (AC 25)
Proof: run unit | ✓ [C25]

**C26** - Dragging from 500x400 by +100/+50 gives 600x450; by -1000/-1000 the theme minimum; beyond the viewport the overlay inner box; an inner box below the minimum wins (AC 26)
Proof: run unit | ✓ [C26]

**C27** - `data-resizing` is present during a drag and absent after `pointerup` and after `pointercancel` (AC 27)
Proof: run unit | ✓ [C27]

**C28** - Every colour utility in the modal and section `theme.ts` is a `var(--dcf-harness-*)` token or has its `dark:` pair in the same string (AC 28)
Proof: run unit | ✓ [C28]

**C30** - A resize drag released over the mask leaves `open` `true` and emits 0 `closeEvent`
Proof: run unit | ✓ [C30]

### S4 - Wiring, structure and live page

**C20** - `harness.modal.close`, `harness.modal.expand` and `harness.modal.collapse` are non-empty strings in both `en.json` and `pt.json` (AC 20)
Proof: `node -e "for(const l of ['en','pt']){const m=require('./src/frontend/src/assets/i18n/'+l+'.json').harness.modal;for(const k of ['close','expand','collapse'])if(!m||typeof m[k]!=='string'||!m[k].trim())throw new Error(l+' harness.modal.'+k)}"`

**C32** - `src/ui/harness/modal/` holds exactly the 16 files of the approved tree, none missing and none extra (door 1)
Proof: `python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/harness/modal'); want=set('harness-modal/README.md harness-modal/harness-modal.component.html harness-modal/harness-modal.component.scss harness-modal/harness-modal.component.spec.ts harness-modal/harness-modal.component.ts harness-modal/modal-layer-stack.spec.ts harness-modal/modal-layer-stack.ts harness-modal/modal-resize.spec.ts harness-modal/modal-resize.ts harness-modal/theme.ts harness-modal-section/README.md harness-modal-section/harness-modal-section.component.html harness-modal-section/harness-modal-section.component.scss harness-modal-section/harness-modal-section.component.spec.ts harness-modal-section/harness-modal-section.component.ts harness-modal-section/theme.ts'.split()); got={p.relative_to(r).as_posix() for p in r.rglob('*') if p.is_file()}; sys.exit(0 if want==got else 'STRUCTURE MISMATCH missing=%s extra=%s' % (sorted(want-got), sorted(got-want)))"`

**C33** - Both components have the door 1 class names and selectors, `@Dynamic()`, `OnPush`, `templateUrl`, `styleUrl`, a typed theme and a `public-api.ts` export, with no `styles:`, `style=`, `dsw-`, hex or rgb colour, or `src/frontend` import (door 1)
Proof: `python3 -c "import pathlib,re,sys; r=pathlib.Path('src/ui/harness/modal'); t=lambda p:(r/p).read_text(); m=t('harness-modal/harness-modal.component.ts'); s=t('harness-modal-section/harness-modal-section.component.ts'); a=pathlib.Path('src/ui/harness/public-api.ts').read_text(); need=[(m,'export class DcfHarnessModalComponent'),(s,'export class DcfHarnessModalSectionComponent'),(m,'ngx-decaf-harness-modal'),(s,'ngx-decaf-harness-modal-section'),(t('harness-modal/theme.ts'),'as const satisfies IHarnessModalTheme'),(t('harness-modal-section/theme.ts'),'as const satisfies IHarnessModalSectionTheme'),(a,'./modal/harness-modal/harness-modal.component'),(a,'./modal/harness-modal-section/harness-modal-section.component')]+[(c,k) for c in (m,s) for k in ('@Dynamic()','ChangeDetectionStrategy.OnPush','templateUrl:','styleUrl:')]; bad=['missing '+k for c,k in need if k not in c]; rx=re.compile(r'\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|src/frontend|harness-ui-testing|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\('); bad+=[p.name+': '+h.group(0) for p in r.rglob('*') if p.suffix in ('.ts','.html','.scss') and not p.name.endswith('.spec.ts') for h in [rx.search(p.read_text())] if h]; sys.exit('CONVENTION MISMATCH '+repr(bad) if bad else 0)"`

**C34** - The runner output names each of the 4 new spec files, and they also pass under the path form of the `angular.json` test target (`suitepath`), which an unfiltered run uses
Proof: run unit | ✓ harness-modal/harness-modal.component.spec.ts
Proof: run unit | ✓ harness-modal/modal-layer-stack.spec.ts
Proof: run unit | ✓ harness-modal/modal-resize.spec.ts
Proof: run unit | ✓ harness-modal-section/harness-modal-section.component.spec.ts
Proof: run suitepath | ✓ harness-modal/harness-modal.component.spec.ts [C31]
Proof: run suitepath | ✓ harness-modal/modal-layer-stack.spec.ts
Proof: run suitepath | ✓ harness-modal/modal-resize.spec.ts
Proof: run suitepath | ✓ harness-modal-section/harness-modal-section.component.spec.ts follows the dark palette

**C35** - `harness-new-workspace-dialog`, the existing consumer of `@harness/ui` and of the top-layer pattern, keeps its open and Escape behaviour (regression)
Proof: run regression | ✓ renders nothing while closed and the labelled modal dialog when opened
Proof: run regression | ✓ closes on Escape, closing the folder browser first when it is open

**C36** - The modal compiles with strict AOT templates in a caller and in a real browser the live scenario ends with 0 open modals after two Escapes and focus on the opener
Proof: `cd src/frontend && npx ng build harness-client --browser ../../workdocs/ai/specs/features/harness-modal/evidence/probe/main.ts --ts-config ../../workdocs/ai/specs/features/harness-modal/evidence/probe/tsconfig.json --output-path ../../dist/harness-modal-probe`
Proof: walk - run the live scenario of `IMPLEMENTER-PROMPT.md` on the probe page

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1 inputs (14) | `open` C1 · `title` C12 · `description` C14 · `titleClassName` C12 · `contentClassName` C15 · `size` C21 · `headless` C18 · `fullscreenToggle` C22 · `resizable` C25 · `backdropBlur` C10 · `shortcutModal` C9 · `closeLabel` C17 · `expandLabel` C22 · `collapseLabel` C22 | - |
| door 1 slots (4) | title icon C12 · actions C13 · footer C16 · default C15 | - |
| door 1 companion section (1) | `ngx-decaf-harness-modal-section` C19 | - |
| door 2 overlay (2) | `showPopover()` on a manual popover C2 · `:popover-open` in the browser C36 | - |
| click and key exits, AC 3 (4) | close button C3 · Escape C3 · mask C3 · inside click C3 | - |
| `size` presets (6) | `small` C21 · `default` C21 · `large` C21 · `xlarge` C21 · `expand` C21 · `full` C21 | - |
| resize clamp examples, AC 26 (4) | inside bounds C26 · below minimum C26 · beyond viewport C26 · inner box below minimum C26 | - |
| states without a handle, AC 25 (3) | headless C25 · fullscreen C25 · `full` C25 | - |
| resize end events (2) | `pointerup` C27 · `pointercancel` C27 | - |
| i18n keys by locale (6) | en close C20 · en expand C20 · en collapse C20 · pt close C20 · pt expand C20 · pt collapse C20 | - |

## Swept

- validation: C26
- failure modes: C8
- idempotency: C3
- authorization: n/a - a presentational component with no request or protected data
- concurrency: C5
- data lifecycle: C11, C29
- dependency failure: n/a - no external call
- state transitions: C23, C24, C27, C30
- observability: n/a - no logging requirement for a presentational component

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** C1-C10, C29, C31 closed at `64cd612`; C12, C14-C19 at `6855968`; C11, C13, C21-C28, C30 at `26ca189`; C20 at `25afbbf`; C32-C36 at `f580739`
- **Abandoned:** none
- **Walked:** C2 and C36 on the probe page (`evidence/probe`, script `evidence/scenario.js`), Chromium, 2026-12-21: opened from the opener button, second modal from the first one's footer
