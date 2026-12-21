# Fix proposals — workspace sidebar and chat footer deviations

## Scope and shared picture

Four defects are confirmed in `BUG-21-12-2026-17-workspace-sidebar-and-chat-footer-adjust`:

1. A static `workspace-footer-local` span renders the "Local" label in the workspace chat footer.
2. In icons actions mode the expanded workspace header renders `app-shell-menu-actions` inside the logo row, where it overlaps the pin.
3. Collapsed route and workspace rails disagree on icon centring, control widths and insets, horizontal alignment, vertical rhythm, and the footer language button size.
4. The collapse toggle layout and behaviour differ from upstream dsh: the expanded route header stacks the toggle below the logo, the expanded workspace list-mode pin sits next to the logo, the collapsed toggle has its own row, and `DcfIMenuComponent` auto-expands the unpinned rail on `mouseenter` and `focusin`.

Items 2, 3 and 4 share the same integration seam: the shell wraps the read-only `@decaf-ts/for-angular` `ngx-decaf-imenu`, whose desktop header rules come from `node_modules/@decaf-ts/for-angular/assets/theme/overrides/ionic.scss`, whose hover/focus handlers are in `DcfIMenuComponent`, whose icon host sizing is fixed, and whose language toggle ships `!w-10 !h-10` utility classes. Item 1 is independent of that seam: it is static template content with no sidebar coupling. Every proposal below includes Item 1 so all four items are covered; the proposals differ only in how Items 2–4 are addressed. No proposal is selected here.

---

## P1 — Minimal and local

**Lens:** smallest change at each visible symptom, mostly in the existing shell, footer and menu styles, with no new shared abstraction.

**Where it changes**

- **Item 1 (independent):** remove the `workspace-footer-local` span from `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html`. Remove the `harness.workspace.footer.local` key from `src/frontend/src/assets/i18n/en.json` and `src/frontend/src/assets/i18n/pt.json`, and update the footer and gotcha text in `src/ui/harness/workspaces/harness-workspace-chat/README.md` and the workspace-footer description in `DESIGN.md`. This part is identical under P2 and P3 because there is no data or boundary decision behind the static label.
- **Item 2:** in `src/frontend/src/app/components/shell/root-shell.component.html`, move `app-shell-menu-actions` out of `menuHeaderRow` for the expanded/pinned state so it renders on its own row below the logo row and above the page left header, matching the existing list-mode placement; keep the rail actions in the rail stack. Adjust `actionsListMode` and `menuHeaderRail` in `root-shell.component.ts` so the branch condition is explicit, and adjust `menuHeaderRow`, `menuActions` and `menuPinButton` in `src/frontend/src/app/components/shell/theme.ts` so the pin sits at the row end via `justify-between` or a trailing margin. `ShellMenuActionsComponent` still selects icon/list presentation internally.
- **Item 3:** add local overrides in `src/ui/harness/styles/menu.css` to centre the `ngx-decaf-icon` host inside menu header, leaf, dropdown and footer controls, and to align the collapsed header/nav/footer content on the 36 px control box without the current 35 px content-box overflow; keep the existing `ngx-decaf-icon` SVG sizing rules. In `src/frontend/src/app/components/shell/theme.ts` and `root-shell.component.html`, resize the workspace rail header stack so the logo slot is 36 x 36, the pin is overlaid in that slot, and the actions stack uses the same 4 px gap/40 px pitch as the rest of the rail. In `src/frontend/src/app/components/menu-footer/shell-menu-footer.component.html` and `.ts`, pass a theme override to `ngx-decaf-lang-toggle-button` that replaces the library `langToggleTheme.icon` classes carrying `!w-10 !h-10`, so the language button is 36 x 36; normalise any remaining `size-10` collapsed slots in `src/frontend/src/app/components/menu-footer/theme.ts` to 36 px.
- **Item 4:** in `src/ui/harness/styles/menu.css`, add a desktop media override for `ngx-decaf-imenu`'s `.dcf-menu-header`: expanded state is a row with the brand at the start and the library collapse button at the row end, replacing the `ionic.scss` column rule; collapsed state centres a 36 x 36 logo slot, overlays the collapse button on it, hides the button at rest and reveals it on header hover and button `:focus-visible`, hiding the logo while revealed. In `root-shell.component.html` and `theme.ts`, apply the same overlay treatment to the custom workspace logo/pin slot (including expanded list-mode pin at the row end) so both menu families follow the same local pattern. In `root-shell.component.ts`, add a documented, shell-instance workaround that neutralises the read-only `DcfIMenuComponent.handlePanelMouseEnter` and `handlePanelFocusIn` auto-expansion for the shell menu, for example by obtaining the rendered imenu instance and replacing those handlers or by stopping those events in a capture listener on the panel before the library listener runs. Update `src/frontend/src/app/components/shell/root-shell.component.spec.ts` and add focused specs/measurements for the footer label, header composition, rail geometry, language button size and no-auto-expand behaviour.

**Blast radius**

- `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html`, the two i18n catalogues and the workspace-chat `README.md` plus `DESIGN.md`.
- `RootShellComponent` template, component and theme; `ShellMenuFooterComponent` template/component/theme; `src/ui/harness/styles/menu.css`.
- All routes that render the shared `ngx-decaf-imenu` (route menu and workspace menu, desktop rail/expanded states, and potentially the mobile drawer where selectors are not media-scoped); workspace chat footer; shell footer.
- Tests under `src/frontend/src/app/components/shell/` and any browser/measurement verification following the repro geometry.

**Pros**

- Smallest possible diff per symptom; quick to implement and easy to verify visually.
- Keeps the existing shell architecture and library component contract intact.
- No new components, services or public APIs; each change is easy to locate from its symptom.
- Item 1 remains a one-line template deletion plus catalogue/doc cleanup.

**Cons**

- Accumulates selector specificity, `!important` rules and dependence on library DOM classes (`dcf-menu-header`, `dcf-menu-collapse-button`, `ngx-decaf-icon`, `dcf-menu-footer`).
- Route menu and workspace menu keep two separate header implementations that must be kept visually in sync by hand.
- Neutralising `handlePanelMouseEnter`/`handlePanelFocusIn` relies on a read-only library implementation detail and will break silently if the library internals change.
- Hover/focus reveal and keyboard focus handling are spread across component theme classes and global menu CSS, which makes accessibility states harder to audit.
- Tests are likely to be mostly DOM/class or geometry assertions over brittle selectors.

**Risk:** Medium. The layout changes are CSS-heavy and touch shared menu selectors, so regression in other menu states or the mobile drawer is plausible; library upgrades could reintroduce the bugs. Runtime data risk is low.

---

## P2 — At the boundary

**Lens:** fix where the shell's menu configuration, theme and events enter the library, and where the footer content is declared, rather than overriding rendered symptoms from global CSS.

**Where it changes**

- **Item 1 (independent):** the same removal of the `workspace-footer-local` span, the `harness.workspace.footer.local` catalogue entries and the README/DESIGN descriptions. The footer already gets its dynamic values from `WorkspaceService.activeWorkspace()` and `WorkspaceService.branch()`; "Local" has no data source, so deletion at the template source is the boundary-correct change and is not affected by the sidebar design.
- **Item 2:** introduce one explicit shell-menu layout state at the shell/library boundary — a computed layout model in `RootShellComponent` derived from `menuService.collapsed()`, `menuService.fixed()`, `menuHeaderRail()` and the workspace `sidebarActions` preference — and make `menuHeaderLogo` render from that single model instead of separate `actionsListMode`/`!actionsListMode` branches. `app-shell-menu-actions` occupies one canonical expanded region below the logo row (above the projected page header) and one rail region below the logo/toggle slot; `ShellMenuActionsComponent` owns only icon/list presentation. The pin position comes from the same layout model, eliminating the icons/list placement drift.
- **Item 3:** move harness-specific menu presentation from broad `ngx-decaf-imenu` selectors in `src/ui/harness/styles/menu.css` to a shell-owned menu integration boundary. Define a shell menu theme/configuration object passed through the library's public `theme` inputs for the imenu and `ngx-decaf-lang-toggle-button` (header, brand, collapse button, item icon, footer controls, language icon mode), and use shared rail metrics/tokens and one shell control/icon slot contract for both route and workspace menus. Keep only the unavoidable read-only reset for `ngx-decaf-icon` host centring and any library selector precedence in one shell-scoped stylesheet. Normalise footer collapsed sizes in `shell-menu-footer.component.html/.ts` and `menu-footer/theme.ts`; remove the language button's `!w-10 !h-10` by replacing its theme slot rather than fighting it with another important rule. Align header/nav/footer insets to the 47 px content box so all 36 px controls centre on x = 23.5.
- **Item 4:** put the shell's interaction policy in one shell-owned adapter/wrapper around `ngx-decaf-imenu` (for example a small `ShellMenuHost`/directive in `src/frontend/src/app/components/shell/`, owned by `RootShellComponent`), with an explicit shell contract for expanded logo/toggle row layout, collapsed logo/toggle overlay reveal on hover and keyboard focus, and `autoExpandOnHover/Focus = false`. The adapter contains the single documented workaround for `handlePanelMouseEnter`/`handlePanelFocusIn` because the library exposes no input for this policy. Route header layout is supplied through the theme/config boundary; workspace header uses the same logo/toggle slot contract and signalled pin action. Keep the library `ngx-decaf-imenu` as the navigation/state renderer rather than replacing it.

**Blast radius**

- `RootShellComponent` template/component/theme and both `ngx-decaf-imenu` call sites, plus a small shell menu adapter/wrapper if externalised.
- `ShellMenuActionsComponent`, `ShellMenuFooterComponent`, their templates/themes; shared shell menu configuration/theme types.
- `src/ui/harness/styles/menu.css` shrinks to narrow resets; `src/frontend/src/global.scss` remains app-level only; possible token additions in the harness styles folder for rail metrics.
- All route and workspace menu states and the shell footer; tests for root shell, actions, footer and layout-state transitions, plus browser verification of both menu families. No server, persistence or workspace page data changes.

**Pros**

- Fixes the branch condition and integration policy at their source instead of patching each rendered instance.
- One layout model and one adapter make route and workspace menus behave consistently and reduce future drift.
- Uses the library's public theme inputs and scopes changes to the shell instead of affecting every `ngx-decaf-imenu` globally.
- Centralises the auto-expand workaround and documents the library gap in one place.
- Easier to remove the workaround later if the library gains an input for hover/focus policy.

**Cons**

- Medium refactor touching several shell components/themes and requiring a clear internal contract.
- Still depends on read-only library DOM for icon centring and the auto-expand workaround; some scoped CSS remains.
- Theme class strings may not beat all library `ionic.scss` or utility rules without a small reset, so the boundary is not completely CSS-free.
- Must preserve mobile drawer behaviour, keyboard navigation, active-route tracking and sidebar state transitions while introducing the adapter.

**Risk:** Medium. Main risk is behavioural regression in menu state/focus/mobile paths or partial migration leaving duplicate styling; tests and the existing repro measurements reduce this. Less brittle than P1, but a larger diff than P1.

---

## P3 — Structural

**Lens:** remove the class of failure by making the shell own sidebar structure, geometry and interaction policy instead of repeatedly adapting the library imenu's fixed header, icon, footer and auto-expand behaviour.

**Where it changes**

- **Item 1 (independent):** the same footer cleanup as P1/P2. Optionally, if the workspace chat footer is touched more broadly, represent its entries as typed folder/optional-branch items so no unbacked static label can be reintroduced; this is optional and not required to fix the reported label.
- **Items 2–4 together:** replace the shell's direct dependency on `ngx-decaf-imenu`'s header/collapse behaviour with a shell-owned sidebar/navigation shell component (for example under `src/frontend/src/app/components/shell/` or `src/ui/harness/`) that owns the header, logo/toggle slot, actions region, nav container, footer and collapse/hover/focus policy. Use library primitives where they fit — route menu item construction, `ngx-decaf-menu-list` or equivalent navigation rendering, buttons, logo, dropdowns, and the library's off-desktop drawer mechanics if retained — but do not rely on the library's desktop header layout, hover/focus auto-expansion, or raw icon host alignment. Both the route menu and the workspace menu render through one shared header/rail contract: expanded logo row with toggle at the row end, expanded actions on their own row, collapsed 36 x 36 logo/toggle overlay revealed on hover and keyboard focus, actions and nav items on the 40 px centre-to-centre rhythm, all controls centred on the rail axis x = 23.5. Use one shell icon wrapper/slot that normalises the 16 px glyph inside the 24 px host and one control primitive for all 36 x 36 rail/footer buttons. Footer language and other controls consume shell theme classes directly, so the library `!w-10 !h-10` language override disappears. The collapsed rail has no hover/focus auto-expand path at all because the shell owns the state policy. If the owner can change `for-angular`, an equivalent structural option is to add first-class library inputs for auto-expand policy, header/toggle projection, icon host alignment and control sizing, then consume them from the shell; from this repository the structural implementation must remain shell-owned because the library is read-only.

**Blast radius**

- Very broad: `RootShellComponent` and both imenu branches, `MenuService`/`NgxMenuService` interaction, route menu construction and projection, `WorkspaceSidebarHostComponent` and workspace sessions list integration, `ShellMenuActionsComponent`, `ShellMenuFooterComponent`, their themes, `src/ui/harness/styles/menu.css` and menu-related rules in `src/frontend/src/global.scss`.
- Shell layout coupling with `ion-split-pane` (`SHELL_CONTENT_ID`, `elementClass`, rail width/margin rules), desktop/narrow/mobile drawer states, keyboard navigation, active-route handling and sidebar state persistence.
- Many route-menu consumers and all workspace sidebar states; substantial new tests/specs and visual verification. Server, persistence and workspace data are out of scope.

**Pros**

- Removes the root causes together: no competing header implementations, no library auto-expand workaround, no brittle icon-host or language-button overrides, and no route/workspace geometry drift.
- One geometry and accessibility contract for the sidebar; layout invariants (36 x 36 controls, 4 px gaps/40 px pitch, x = 23.5 axis, overlay toggle states) can be tested directly.
- Reduces dependence on read-only library internals and makes future library upgrades less likely to break the shell.
- Cleaner long-term ownership boundary between shell presentation/policy and library navigation primitives.

**Cons**

- Largest diff and highest delivery cost; duplicates or reimplements sidebar capabilities the library currently provides (mobile drawer behaviour, route active tracking, keyboard navigation, collapse/pin state, footer projection).
- Risk of subtle parity regressions or divergence from future library updates; a shell-owned sidebar can become a fork unless the library is aligned.
- Requires careful migration of `ion-split-pane`, route menu builders, workspace sessions-list hosting and shell width calculations.
- If upstream `for-angular` can be changed, the library-level variant is cleaner than maintaining a shell duplicate, but that crosses this repository's read-only boundary and needs a package release.

**Risk:** High. Broad behavioural surface (navigation, mobile drawer, keyboard access, sidebar state, workspace host lifecycle) and potential feature drift; mitigation requires incremental extraction, strong contract/geometry tests and full browser verification of both menu families and narrow layouts. This is the only lens that removes the auto-expand and two-header failure classes instead of containing them.
