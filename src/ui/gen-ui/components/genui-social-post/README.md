# GenuiSocialPostComponent (`ngx-decaf-genui-social-post`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `x-post` and `linkedin-post` renderer of the gen-ui entry (`src/gen-ui`,
`@decaf-ts/for-angular/gen-ui`). One component serves both social kinds: an X/Twitter post or
numbered thread with `twitter-text` weighted character rings, verified badge and auto-linked
URLs, and a LinkedIn feed preview with an estimated fold, a desktop/mobile layout switch and an
over-limit note. All text and media are sanitized before rendering. The component takes its
Tailwind class slots from `genuiSocialPostTheme` (`theme.ts`), implements `IDecafComponent`,
carries `@Dynamic()` and follows the media service's dark palette; its stylesheet keeps the host
geometry and compiles the entry's `_genui-palette.scss` dark mixin.

## Consumer API

```html
<ngx-decaf-genui-social-post [node]="node" [state]="state" />
```

| Member                                                                               | Default                             | Contract                                                                                                        |
| ------------------------------------------------------------------------------------ | ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `node`                                                                               | required                            | Input `GenuiNode`; the `x-post` or `linkedin-post` payload.                                                     |
| `state`                                                                              | required                            | Input `GenuiBlockState`; the shared block state of the fence.                                                   |
| `deviceOverride`                                                                     | `null`                              | Public signal; runtime LinkedIn layout chosen through the device switch.                                        |
| `expanded`                                                                           | `false`                             | Public signal; whether the LinkedIn fold is expanded.                                                           |
| `devices`                                                                            | `['desktop', 'mobile']`             | Selectable LinkedIn feed layouts.                                                                               |
| `linkedInLimit`                                                                      | `3000`                              | LinkedIn code-point limit exposed to the template.                                                              |
| `isX`, `xPost`, `linkedIn`                                                           | Computed                            | Kind flag and the node narrowed to its `GenuiXPost`/`GenuiLinkedInPost` shape.                                  |
| `xLimit`                                                                             | Computed                            | Effective X weighted budget: node `limit` floored and clamped to `[1, 25000]`, `280` when absent or not finite. |
| `xPosts`, `xHandle`, `xRejected`                                                     | Computed                            | Thread posts capped by `GENUI_LIMITS.maxXThreadPosts`, display handle, count of rejected posts.                 |
| `device`, `fold`, `linkedInTotal`                                                    | Computed                            | Effective LinkedIn layout, estimated fold, code-point body length.                                              |
| `t(key, params?)`                                                                    | -                                   | Localizes a gen-ui chrome key.                                                                                  |
| `mediaSrc`, `mediaSources`, `avatar`, `avatarBackground`, `avatarInitials`           | -                                   | Sanitized media sources and the deterministic initials-avatar fill/text.                                        |
| `handle`, `xImages`, `linkedInImages`, `textParts`                                   | -                                   | Handle formatting, capped image lists and the entity/url text tokenizer.                                        |
| `charStatus`, `charLabel`, `charText`, `charDash`, `charCircumference`, `xUrlWeight`, `counterClass`, `counterFillClass` | -                                   | X weighted counter state, state slot selection and ring geometry.                                               |
| `linkedInFoldNote`, `linkedInOver`                                                   | -                                   | Fold budget note and over-limit predicate.                                                                      |
| `setDevice(device)`, `toggleExpanded()`                                              | -                                   | Layout switch (collapses the fold) and fold toggle.                                                             |
| `className`                                                                          | `''`                                | Caller classes appended to the root slot.                                                                       |
| `uid`                                                                                | `dcf-genui-social-post-<generated>` | `IDecafComponent` instance id.                                                                                  |
| `locale`                                                                             | `''`                                | Shared `IDecafComponent` locale model.                                                                          |
| `refreshing`                                                                         | `false`                             | Shared `IDecafComponent` refresh model.                                                                         |
| `enableDarkMode`                                                                     | `true`                              | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.                               |
| `elementClass`                                                                       | Computed                            | Root slot, active full variant slot (`rootX` for X, `rootLinkedIn` for LinkedIn) and caller classes.            |

## X post behavior

- One card per thread post (`GENUI_LIMITS.maxXThreadPosts` cap), each with its own weighted
  counter ring and `data-thread="continues"` on every post but the last.
- Counting uses the official `twitter-text` v3 parser (`social-text.ts`): URL = 23, emoji/CJK = 2,
  other characters = 1. The counter exposes `data-level` (`ok`/`near`/`over`/`invalid`) and
  `data-valid`, and its `title`/`aria-label` carry the localized label.
- The model-supplied `limit` is floored and clamped to `[1, 25000]`; a missing, `NaN` or infinite
  value falls back to `280`.
- A verified author renders the check badge; the quote block renders the quoted author and text;
  `@mentions`, `#hashtags` and URLs become entity spans (`theme.entity`, `data-url` on URLs).
- A thread with more than one post and at least one rejected post renders the summary line
  (`social.threadTotal`).

## LinkedIn post behavior

- The fold is an estimate (`social-text.ts`): ≈210 characters desktop / ≈140 mobile, also capped
  at 3 rendered lines. While folded, the body renders the visible slice plus the "…see more"
  button (`aria-expanded="false"`); expanded, it renders the full text and "show less"
  (`aria-expanded="true"`).
- The device switch renders Desktop/Mobile segments with `aria-pressed`; switching resets the
  fold. `data-device` on the wrapper reflects the effective layout.
- The fold bar note reports the budget (`social.foldFits`/`social.foldCut` with the cut reason);
  a body over the 3000 code-point limit renders the `data-level="over"` note
  (`social.linkedinOver`).
- The action row is decorative (`aria-hidden="true"`), matching the platform preview.

## Sanitizer and limits

- Avatars and images pass `safeMediaSrc`: `http(s)` and relative URLs only, control characters
  rejected. An unsafe avatar falls back to the initials avatar; an unsafe image is dropped.
- At most `GENUI_LIMITS.maxSocialImages` (4) images are rendered per post.
- Initials avatars take their fill from the `AVATAR_COLORS` token list
  (`var(--dcf-static-<name>, var(--dcf-color-<token>))`): no literal hex, and every fallback keeps
  the white initials at 4.5:1 or better (proved in the spec against
  `src/assets/theme/variables.scss`).

## i18n keys

Every visible string resolves through the `social.*` keys (`social.xPost`, `xThread`,
`postPosition`, `verified`, `images`, `quote`, `charCount`, `charOver`, `charOverOne`,
`charInvalid`, `charEmpty`, `threadTotal`, `linkedinPost`, `seeMore`, `seeLess`, `like`,
`comment`, `repost`, `send`, `desktop`, `mobile`, `device`, `foldFits`, `foldCut`, `foldByLines`,
`foldByChars`, `linkedinOver`). No new key, no raw enum on screen.

## Theme and data hook contract (do not regress)

`theme.ts` holds Tailwind class slots (palette utilities with `dark:` pairs). State and
variant slots are full replacement strings (`rootX`, `rootLinkedIn`, `xPostFollow`,
`counterNear`, `counterError`, `counterFillNear`, `counterFillError`,
`deviceOptionActive`, `mediaImageSingle`). The component stylesheet keeps only the host
geometry and the dark palette mixin.

| Slot group (`theme.ts`)                                              | Element                                                                  |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `root` / `rootX` / `rootLinkedIn`                                    | Article root (`dcf-genui-social` hook) and its complete variant slots.   |
| `xPost` / `xPostFollow` / `xGutter` / `avatar*` / `threadLine`       | Thread card, gutter, avatar (image or initials) and connector line.      |
| `xBody` / `xHeader` / `xName` / `verified` / `xMeta` / `xText`      | X card body pieces.                                                      |
| `media` / `xMedia` / `liMedia` / `mediaImage*` / `mediaPlaceholder`  | Attachment grid (`data-count` templates), frames and image cells.        |
| `xQuote` / `xQuoteText` / `xFooter`                                  | Quote block and card footer.                                             |
| `counter*` / `counterTrack` / `counterText`                          | Weighted counter (`role="status"`) and its neutral/near/error variants.  |
| `summary`                                                            | Thread rejection summary.                                                |
| `liWrap` / `liHeader` / `liAuthor` / `liName` / `liHeadline` / `liMeta` / `globe` | LinkedIn wrapper (`group` + `data-device`), header and pieces. |
| `liText` / `liInline` / `seeMore` / `liActions`                      | LinkedIn body, fold toggle (`ngx-decaf-button`) and action row.          |
| `foldBar` / `foldNote` / `deviceSwitch` / `deviceOption*`            | Fold bar, note (`data-level="over"` error ink) and device switch.        |
| `entity`                                                             | Auto-linked mention, hashtag or URL span.                                |

Data hooks: `data-genui-x-post`, `data-genui-linkedin-post`, `data-thread`, `data-count`,
`data-level`, `data-valid`, `data-device`, `data-truncated`, `data-url`,
`data-genui-see-more`, `data-genui-device-switch`, `data-avatar` (`image`/`initials`) and
the `data-slot` hooks `x-meta`, `x-media`, `x-quote`, `summary`, `li-text`, `li-media`,
`fold-note`. Avatars and attachment images render through `ngx-decaf-image`. Avatars
override the library rounding with `rounded-full!`; attachment media images clear the
library `imageBase` rounding with `[theme]="{ imageBase: '' }"` so the grid tiles and the
LinkedIn frame stay square (only the X media frame clips its corners).

## Gotchas

- **Never rename the stable slots and data hooks.** The component spec, the story `play`
  functions and consumers select on the theme slots and `data-genui-*` / `data-slot` hooks.
- **Colours live in the palette utilities of `theme.ts`.** Every slot is a Tailwind class
  string with its `dark:` pair; a literal hex/rgb/oklch in a slot is a palette violation. The
  stylesheet keeps only host geometry and `_genui-palette.scss`. The avatar fills are the one
  token expression carried in code (`AVATAR_COLORS`), also hex-free.
- **The verified badge is the library `ngx-decaf-icon`** (`rosette-discount-check`, 18px, named by
  `social.verified`); the `verified` slot sits on the icon host. The character counter ring is a
  drawing and stays an SVG.
- **The LinkedIn visibility globe is the library `ngx-decaf-icon`** (`world`, 12px, inheriting the
  `liMeta` muted ink); do not re-inline the SVG path. The `globe` slot sits on the icon host.
- **The see-more toggle flows inline.** Its `ngx-decaf-button` host carries
  `class="inline [&>div]:inline"` so the inner wrapper and button stay inline in the post text;
  keep that pairing when touching the button.
- **No `ChangeDetectionStrategy` is added** (program policy).
- **The renderer does not fetch or persist.** `node` and `state` are caller supplied; the caps
  clamp render-time only.

## Spec

```bash
npm run test:fast -- --include='**/genui-social-post*.spec.ts' --include='**/genui-palette.spec.ts'
```

`genui-social-post.component.spec.ts` proves the X thread counters, limit clamp, rejection
summary, LinkedIn fold and device switch, the media sanitizer, the avatar token palette and
contrast floor, every theme slot through the DOM, the `IDecafComponent` surface, the dark palette
reaction, the fold-bar error ink pair, the palette-only stylesheet and the
`DcfHarnessGenUiBlockComponent` dispatch. `genui-palette.spec.ts`
proves this component's compiled stylesheet defines all 12 dark `--decaf-*` tokens under
`.dcf-palette-dark` and none outside it.
