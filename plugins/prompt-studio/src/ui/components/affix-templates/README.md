# affix-templates

`ngx-decaf-harness-prompt-studio-affix-templates` (`DcfHarnessPromptStudioAffixTemplatesComponent`)
draws the affixation templates of a dataset as buttons. `kind` picks the set: `inline` (the
default) draws the eight wrapping pairs and `block` draws the four block markers
(`PROMPT_STUDIO_INLINE_AFFIXES` and `PROMPT_STUDIO_BLOCK_AFFIXES` in `theme.ts`).

## API

- `kind: input<"inline" | "block">` - which templates to draw.
- `disabled: input<boolean>` - disables the buttons.
- `pickEvent: output<{ prefix: string; suffix: string }>` - the template chosen; the owner fills and
  stores the dataset prefix and suffix. Block templates carry a newline before or after the marker
  so the marker sits on its own line.

## Behaviour

The component keeps no state: the dataset stores the chosen affix. Labels come from
`harness.promptStudio.affix.*` in both `en.json` and `pt.json`; every button carries
`data-testid="prompt-studio-affix-<id>"`.

## Gotchas

- Do not render inline and block templates in the same instance; the dataset page draws one
  component per section.
- Contrast follows the palette tokens (`--dcf-harness-fg`, `--dcf-harness-bg-1`), so the buttons
  stay readable in the dark theme.

## Test

`npx vitest run plugins/prompt-studio/src/ui/components/affix-templates --root .` or
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/affix-templates/*.spec.ts'`.
