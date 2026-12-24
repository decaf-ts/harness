# GenuiMermaidComponent (`ngx-decaf-genui-mermaid`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `mermaid` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
A `mermaid` node carries a Mermaid source string (`code`); the component validates the diagram
kind, loads the Mermaid engine lazily, renders the source at `securityLevel: "strict"` and
publishes the engine's SVG as trusted HTML, or a localized message. The component takes its
Tailwind class slots from `genuiMermaidTheme` (`theme.ts`), implements `IDecafComponent`, carries `@Dynamic()`
and follows the media service's dark palette; its stylesheet keeps only the host geometry, the
injected-SVG sizing exception and the `_genui-palette.scss` dark mixin. No template or style is inline.

## Consumer API

```html
<ngx-decaf-genui-mermaid [code]="node.code" />
```

| Member | Default | Contract |
| --- | --- | --- |
| `code` | `''` | Input `string`; the Mermaid source. Blank fails with the localized `mermaid.failed` and never loads the engine. |
| `html` | `null` | Public signal `SafeHtml \| null`; the trusted SVG while rendered. |
| `failed` | `false` | Public signal; whether the last render attempt failed. |
| `failureText` | `mermaid.failed` | Public signal; localized failure message (becomes `mermaid.unsupported` with `{ kind }` for a rejected kind). |
| `loadingText` | `map.loading` | Public field; localized loading message. |
| `resolved` | Computed | `true` iff `html()` is not `null`. |
| `uid` | Generated | `IDecafComponent` instance id, `dcf-genui-mermaid-<value>`. |
| `className` | `''` | Caller classes appended to the root slot. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

## Lazy engine and rendering rules

- **Lazy load:** the engine comes from `GenuiAssetLoaderService.load('mermaid')` on first render
  (fetched from the harness plugin's asset route); nothing is bundled here and concurrent loads
  share the service's cached promise.
- **Kind detection:** `mermaidKind` reads the first meaningful token past a leading YAML
  frontmatter block and `%%` comments/directives; `ensureFlowchartKind` prefixes `graph TD` when a
  headerless source contains a flowchart edge (`-->`, `==>`, `-.->`).
- **Allowlist:** the kind must be a member of `MERMAID_DIAGRAM_KINDS` (`schema.ts`). Anything else
  fails closed with `mermaid.unsupported` carrying `{ kind }` (or `?`); the engine is never asked
  to render it.
- **Sankey:** for `sankey`/`sankey-beta`, `prepareSankeySource` swaps non-ASCII label runs for
  `MSNK<n>X` tokens before rendering (Mermaid 11's lexer is ASCII-only) and restores the original
  labels in the produced SVG.
- **Repair retry:** a render error triggers exactly one retry with `repairMermaidSource`; when the
  repair returns the source unchanged there is no retry, and a second failure ends in
  `mermaid.failed`.

## Security boundary (do not weaken)

- The engine always renders with
  `initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true })`.
- The engine output is trusted **only** after the trimmed string passes the `/^<svg[\s>]/i` root
  check; anything else marks the render failed. The accepted SVG goes through
  `DomSanitizer.bypassSecurityTrustHtml` — there is no other HTML sink.
- Do not route the engine output through the author-SVG allowlist: it strips presentation,
  labels and `<foreignObject>` that Mermaid emits at strict level.

## i18n keys

Every visible string is library-owned: `mermaid.failed` (generic failure), `mermaid.unsupported`
(with `{ kind }`) and `map.loading` (loading message). Both English and Portuguese dictionaries
live in `src/gen-ui/i18n/genui-i18n.ts`; no key is added or renamed here.

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-mermaid` hook and palette utilities; the status paragraph is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-mermaid` + `data-slot="root"` | Success `figure`, joined with `className`.    |
| `empty`           | `data-slot="empty"`   | Loading and failure paragraphs (one shared `empty` slot).     |

The stylesheet keeps only the host geometry, the R7 `::ng-deep svg` sizing rule (the engine injects
its SVG inside `[innerHTML]`) and the dark palette mixin; every other visual lives as palette
utilities in `theme.ts`.

## Gotchas

- **Keep the root hook and the `data-slot` attributes stable.** Consumers, the palette contract
  spec and specs select on `dcf-genui-mermaid` and the `data-slot` values.
- **The dark palette comes from the media service.** The `IDecafComponent` effect toggles
  `dcf-palette-dark` on the host; the utility `dark:` variants follow it and the compiled mixin
  supplies the dark `--decaf-*` vocabulary, which is why the stylesheet must keep
  `@use "../genui-palette"` + `@include genui-palette.dark-palette`.
- **The render id is module-sequential** (`genui-mermaid-<n>`): never pin a literal id in a
  consumer test.
- **`genui.module.ts` does not list this component.** The entry export and `DcfHarnessGenUiNodeComponent`
  import are its consumers; `@Dynamic()` registers the tag for the engine registry.
- **The engine is the trust anchor, not the input.** `securityLevel: 'strict'` treats the source
  as untrusted data; the root check guards the engine's own output.

## Spec

```bash
npm run test:fast -- --include='**/genui-mermaid*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-mermaid.component.spec.ts` is deterministic (stub `GenuiAssetLoaderService`, no real engine
or network) and proves the loading state, trusted SVG render, blank/unsupported failures without
an engine load, kind detection past comments/frontmatter, header inference, the single repair
retry and its no-retry/second-failure branches, non-SVG rejection, sankey encode/restore, strict
engine init, the Portuguese locale, both theme slots, the `IDecafComponent` surface, the dark
reaction and the `@Dynamic()` registration. `genui-palette.spec.ts` proves this component's
compiled stylesheet carries all 12 dark `--decaf-*` tokens under `.dcf-palette-dark`.
