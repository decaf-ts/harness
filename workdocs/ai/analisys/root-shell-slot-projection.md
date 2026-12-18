# Root shell slot projection: limits and alternatives

Date: 2026-12-17. Scope: `src/frontend/src/components/root-shell` (read only) and
`src/frontend/src/app/app.component.html`. Angular `^21.2.17` (installed 21.2.27).

## 1. Target design (owner)

- One nomenclature: `sidebarLeft`/`sidebarRight` become `left`/`right` everywhere
  (slots, models, inputs, data attributes, store keys, `app-shell-sidebar-right` selector/folder).
- Horizontal regions `top`, `header`, `bottom`, `footer` each expose three slots: `left`, `main`, `right`.
- Vertical regions `main`, `left`, `right` expose the same slots as the shell itself:
  `top`, `header`, `main`, `bottom`, `footer`, `left`, `right`, `absolute`. In theory, another shell inside.
- `left` is a slot again. Today it is the library `ngx-decaf-imenu` with no projection point.
  Option to evaluate: imenu as default content when nothing is projected.

## 2. Current state (what the code does)

Root shell template (`root-shell.component.html`) projects one level only:

| Shell slot | Selector | Region component | Region `ng-content` |
|:--|:--|:--|:--|
| top | `[top]` | `app-shell-top` | one default |
| header | `[header]` | `app-shell-header` | `[headerStart]`, default (wrapped in `headerSlot` div), `[headerEnd]` |
| main | `[main]` + default | `app-shell-main` | one default |
| bottom | `[bottom]` | `app-shell-bottom` | one default |
| footer | `[footer]` | `app-shell-footer` | one default |
| right | `[sidebarRight]` | `app-shell-sidebar-right` | one default (inside `theme.body`) |
| absolute | `[absolute]` | `app-shell-absolute` | one default |
| left | none | `ngx-decaf-imenu` inside `ion-split-pane` | none (only `menuHeader` logo, set by the shell) |

Observations that matter for the target:

- The header already mixes two mechanisms: the shell injects its own toggles through
  `headerStart`/`headerEnd` (selector-matched on the region) and forwards the consumer `[header]` into the
  region default slot. `headerStart`/`headerEnd` are in fact the proto `left`/`right` of the header, but
  are owned by the shell, not the consumer.
- The footer region is the only one with `@if` logic around its content (resize handle), not around `ng-content`.
- The shell owns state (visibility, size, position) as `model()`s bound two-way to each region. This is the
  coupling that makes option (a) below costly.
- Keyboard: `@HostListener('document:keydown')` for Ctrl+Shift+] is on the shell class.
- Persistence: `shellLayoutStore.create()` with the single key `harness.shell-layout.v1`.

## 3. Angular facts

Confirmed with Context7 (`/websites/angular_dev`, page "Content projection with ng-content"):

- `<ng-content select="...">` takes a CSS selector; one `<ng-content>` without `select` collects everything
  that matched no selector.
- Fallback content: child content placed inside `<ng-content>` is shown when no matching content is
  projected. Available in the Angular 21 docs (the feature appeared in Angular 18).
- `ngProjectAs="selector"` replaces the node identity used for matching. Only a static value; it cannot be bound.
- Do not wrap `<ng-content>` in `@if`/`@for`/`@switch`: Angular always instantiates the projected content and
  creates its DOM nodes, even if the placeholder is hidden. The docs point to template fragments
  (`ng-template`) for conditional content.

Not returned by Context7 in the queries I ran (stated here from Angular's long-standing behavior and from
reading this shell, not confirmed in this session):

- `select` matches only the direct children of the host's content (nested attributes are invisible).
- A projected node is placed in exactly one `<ng-content>`; with several matching placeholders, the first wins
  (for non-wildcard selectors, declaration order).
- Fallback content cannot be used when the `<ng-content>` also needs `ngProjectAs` tricks (not tested).

## 4. The limitations

### 4.1 `select` sees only direct children

```html
<app-root-shell>
  <div header>
    <span left>logo</span>   <!-- nested: root-shell cannot see [left] -->
    <span main>title</span>
  </div>
</app-root-shell>
```

The shell sees one node: `<div header>`. It matches `[header]`. The `<span left>` is inside it and is never
a candidate for any `select`. For the shell to put `left` into the header's left slot, the consumer would
have to write `left` as a sibling of `header`, which loses the grouping and clashes with the shell's own `left` (4.3).

### 4.2 One place per node; instantiation is not conditional

- A projected node renders in one placeholder. Showing the same `left` content in the header and in a
  drawer needs a second instance, i.e. content written twice.
- The parent (here `AppComponent`) creates the projected component tree when the shell is created. Hidden
  regions (`visibility = hidden`, footer closed, right sidebar closed, `layoutHidden` while expanded)
  still run constructors, effects and `ion-router-outlet` in `main`. This already holds today.
  `@if` around `<ng-content>` does not help; it only moves nodes.
- Fallback content (Angular 18+) covers "imenu when nothing is projected" without any `@if`: put
  `<ngx-decaf-imenu ...>` inside `<ng-content select="[left]">`. The imenu is then created only
  when no `[left]` is projected. Limit: the fallback is all-or-nothing and is decided by presence, not by
  `sidebarLeftOn()`. The visibility `@if` has to stay around the whole region, not around `ng-content`.
- Mixed case: `imenu` needs `contentId`, `[(collapsed)]`, `[(fixed)]` and the logo; as fallback it stays
  in the shell template, so the bindings still work. Any projected replacement must live without them.

### 4.3 Name collision with nested shells

Every level uses the same attribute vocabulary (`header`, `main`, `left`...). With a shell inside `main`:

```html
<app-root-shell>
  <div main>
    <app-root-shell>
      <div header>inner header</div>   <!-- belongs to the inner shell -->
    </app-root-shell>
  </div>
  <div header>outer header</div>
</app-root-shell>
```

Because `select` sees direct children only, this accidentally works: the inner `[header]` is a direct child
of the inner shell, the outer shell never sees it. The collision appears as soon as the outer shell
re-projects (4.4): after re-projecting `[header]` into `main`'s inner shell, the same attribute names mean
"outer's" at one level and "inner's" at the next. Also, `left`/`right` are overloaded: horizontal slot
`header > left` vs region `left`. A flat `[left]` cannot say which one is meant.

### 4.4 Re-projection with `ngProjectAs`

```html
<!-- root-shell template, passing a shell slot down to a region -->
<app-shell-header>
  <ng-container ngProjectAs="[left]"><ng-content select="[header-left]" /></ng-container>
</app-shell-header>
```

What it gives: the shell can forward its own slot into a region slot with a different name, so prefixed
names at the shell level (`header-left`) map to plain names at the region level (`left`).

Limits:

- It re-projects nodes; it does not clone them. The node still lands in one place.
- `ngProjectAs` is static: the target slot cannot depend on a signal or input.
- One more level means one more `<ng-container ngProjectAs>` per slot. 8 shell slots x 3 sub-slots for
  the three horizontal regions is 12 forwarding lines, plus 8 for each vertical region (24) if the
  vertical regions also host a shell.
- The wrapper `ng-container` always projects, even when the inner `ng-content` matched nothing
  (empty containers can defeat fallback content in the region; test before relying on it).
- The shell's own markup inside regions (`headerStart`/`headerEnd` buttons) must be placed in the same
  region as the forwarded slots, with explicit order.

## 5. Alternatives

### (a) Composition: the consumer uses region components directly

```html
<app-root-shell>
  <app-shell-header>
    <div left>...</div><div main>...</div><div right>...</div>
  </app-shell-header>
  <app-shell-main>...</app-shell-main>
</app-root-shell>
```

The shell projects whole region components (`select="app-shell-header"`); each region resolves its own
`left`/`main`/`right` against its own direct children, so 4.1 is not hit and there are no prefixes.

- Pro: no re-projection chain; one level of names; a region is testable alone; fits "region = component".
- Pro: the nested shell is just `app-root-shell` in `app-shell-main`, no collision (direct children differ).
- Con: the shell today owns visibility/size models and toggles per region (`[(visibility)]`, `layoutHidden`,
  `headerStart/headerEnd` buttons). With consumer-instantiated regions, the shell must read them back
  (`contentChild(ShellHeaderComponent)`) and write state onto them, or regions inject the shell.
- Con: the shell loses control of order and presence (a consumer can forget `app-shell-main`); the
  inspector/footer gating by inputs needs a runtime check.
- Con: shell-injected controls (toggles) must go through a service/injected parent, not template slots.

### (b) Prefixed attribute selectors per level

Consumer writes `<div header-left>`, `<div main-header>`, `<div left-footer>`.
Root shell re-projects with `ngProjectAs` (4.4).

- Pro: keeps today's flat, direct-children API; stays inside Angular, no new concepts.
- Pro: unambiguous names across levels (the prefix is the path).
- Con: name count grows (12 + 3x8 = 36 selectors if all verticals host shells); selectors are static, so
  deeper nesting needs a deeper prefix (`main-header-left`) or a stop at one level.
- Con: no fallback-friendly forwarding (the wrapper always projects); verbose template; easy to typo with no error.
- Con: still one place per node, still instantiated when hidden.

### (c) `ng-template` + `ngTemplateOutlet`, slots as directives

```html
<app-root-shell>
  <ng-template shellSlot="header.left"> ... </ng-template>
  <ng-template shellSlot="main.header"> ... </ng-template>
</app-root-shell>
```

The shell uses `contentChildren(ShellSlotDirective)` (or `contentChild` per name), builds a map by key and renders
`<ng-container *ngTemplateOutlet="slot('header.left')" />` inside any region.

- Pro: the path is a string key, so any depth and any `left`/`right` meaning works (no collision, no selector limit).
- Pro: lazy; nothing is created until rendered, so hidden regions cost nothing and `@if` works.
- Pro: a template can render more than once (drawer + pane) and with a context (`let-region`).
- Pro: direct children rule still applies, but only to the `ng-template` hosts, which are always direct.
- Con: new directive, a registry of keys and a vocabulary to maintain; a typo yields an empty slot.
- Con: templates are declared in the consumer's scope (consumer injector, consumer change detection); fine,
  but state read from the shell must be passed as context.
- Con: `ion-router-outlet` in `main` must be created once; render `main` template exactly once.
- Con: static imenu default is easy: `slot('left') ?? defaultImenu`.

### (d) Runtime registry, like `<decaf-slot slot="x">`

Reference only (`src/frontend/src/app/plugins/decaf-slot.component.ts`, read only): a slot outlet that
renders contributions from a `ContributionRegistry`, ordered by `order`/`weight`, each in its own error
boundary, position-independent.

- Pro: right fit for plugin contributions: plugins do not edit any template and know only a slot name.
- Pro: many contributors per slot, ordering, error isolation, catalog-driven.
- Con: wrong fit for the static application layout (the app's own header title or router outlet): it
  makes layout data-driven for no gain, and loses compile-time template checks.
- Con: needs the vocabulary (`slot-vocabulary`) kept in step with the shell's slot paths; the same
  rename (`sidebarRight` to `right`) hits plugin slot ids.

### (e) Recursive shell (`app-root-shell` inside `main`/`left`/`right`)

Not a mechanism for the slots, but a consequence of the target design. Implications:

- Persistence: `shellLayoutStore.create()` and the key `harness.shell-layout.v1` are per class, so two
  instances would read and write the same snapshot and overwrite each other. Needs a scope key per instance
  (input `scope`, key `harness.shell-layout.v1:<scope>`; the root keeps the bare key for migration), or
  nested shells declared non-persistent. Debounced writes of two shells to one key lose data silently.
- Keyboard: `@HostListener('document:keydown')` for Ctrl+Shift+] runs in every instance and toggles
  `sidebarRightExpanded` in all. Needs a rule: act only if the focus is within this shell's host
  (`root.contains(document.activeElement)`), or only the outermost shell handles it, or register shortcuts in
  a service with a focus-scope stack.
- Other globals: the `ion-split-pane` and `contentId` (`root-shell-content`) are fixed; two shells give a
  duplicate id. The `uid`-based ids (`footerId`, `sidebarRightId`) already derive from `uid()`. imenu belongs
  to the outermost shell only (split pane, 290px, route-driven menu); a nested shell must not render it.
- `shellSize`/`ResizeObserver` and `matchMedia` watchers are per instance: fine, but the NARROW/MENU
  queries are viewport-based, so a nested shell in a narrow `left` pane should size from its host, not the
  viewport (container queries or measured width instead of `matchMedia`).
- Absolute layer and floating right sidebar are `position` based on the shell; nested instances need an
  explicit containing block or they overlay the wrong box.

## 6. Recommendation

- Static application layout (what `app.component.html` does today): keep selector projection for the flat
  shell-level slots, rename `sidebarRight` to `right` and add `left`; for the three-slot horizontal regions use
  (c) `ng-template` slots, or (a) if the regions are meant to be used on their own. (b) only if the owner
  wants zero new concepts and accepts the prefix growth.
- Plugin contributions: (d) a registry outlet, one `<decaf-slot>` per leaf slot path, never projection.
- Nested shell: allow it only after the instance scope (store key, shortcut focus scope, ids, no imenu in
  nested instances) exists; until then treat a vertical region hosting a shell as unsupported.
- `left` default: use imenu as fallback content of the `[left]` placeholder (Angular 21 supports it) with
  the visibility `@if` kept around the region.

## 7. Open questions for the owner

1. Is a nested shell a real requirement, or is it "in theory"? It decides whether (e) scope work is in scope.
2. Should the shell keep owning header toggles (`headerStart`/`headerEnd`), or become plain `left`/`right`
   slots filled by the app (the toggles then belong to the app or a registry contribution)?
3. When `left` is projected, should the imenu be dropped, or should the projection go into the imenu
   `menuHeader`/body? Fallback is all-or-nothing.
4. Is eager instantiation of hidden regions acceptable (current behavior), or must hidden `footer`/`right`
   content be lazy? Lazy requires (c) or (d).
5. Must plugin slot ids follow the same rename (`sidebarRight` to `right`), and is a compatibility alias
   wanted? Persisted layout keys (`sidebarLeft`, `sidebarRight`) need a store version bump or a migration.
6. Slot path syntax for (c)/(d): dotted (`header.left`) or nested attributes (`header` + `left`)?
