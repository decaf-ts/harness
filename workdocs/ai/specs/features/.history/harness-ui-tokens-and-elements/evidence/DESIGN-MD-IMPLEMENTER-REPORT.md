# DESIGN.md implementer report

Workdir: `/home/demerson/development/pdm/harness`
Branch: `spec/harness-ui-tokens-and-elements`
Task: generate `DESIGN.md` for the harness application from the `design-builder` skill, with project-root symlink, unit test and `AGENTS.md` note.

## Files written

- `workdocs/ai/design/DESIGN.md` — Google DESIGN.md alpha front matter plus prose sections.
- `DESIGN.md` — relative symlink to `workdocs/ai/design/DESIGN.md` (`ln -s workdocs/ai/design/DESIGN.md DESIGN.md`).
- `tests/unit/design-md.test.ts` — unit test for the symlink, front matter keys, color values against `tokens.css`, and absence of the external design reference name.
- `AGENTS.md` — one line under `## Project docs` stating that `DESIGN.md` is the application design and must be updated with every token or menu change.

## Sources read

- `src/ui/harness/styles/tokens.css` — all `--dcf-harness-*` light and `.dcf-palette-dark` values.
- `src/ui/harness/styles/variables.css` — mapped for-angular/Tailwind token layer.
- `src/ui/harness/styles/menu.css`, `README.md`, and the relevant headings/rows of `TOKENS.md`.
- `src/frontend/src/theme/variables.scss`, `global.scss`, `tailwind.css`, `theme/_brand-font.scss`.
- `AGENTS.md`, `workdocs/ai/project/instructions.md`.
- Component theme maps: `harness-shell`, `harness-rail`, `harness-breadcrumb`, `command-palette`, `harness-rewind-confirm`, `harness-plan-table`, `harness-decisions`, `harness-projects-page`, `harness-project-settings`, `harness-workspace-chat`, `harness-workspace-sidebar`, `workspace-topbar`, `workspaces/theme.ts`, `providers/theme.ts`, `chat-message`, `agent-chat`.
- Format reference only: `/home/demerson/development/saaskit/cleancrew/DESIGN.md`.

## Assumptions (skill form filled from the repository)

- Project name `Harness`; description from `package.json`: `Client-server AI harness built on decaf-ts`.
- The skill's interactive requirements form was not shown to the owner; fields were filled from repository sources.
- Front matter colors keep the real CSS values from `tokens.css` (including `oklch(...)` and `color-mix(...)` strings) instead of converting them to invented hex approximations; hex values in the front matter are copied verbatim from hex literals in `tokens.css`.
- Dark palette follows the format reference: `*-dark` color and component keys in front matter plus a `## Dark mode rule` section.
- Typography family uses the app brand override `Montserrat` from `src/frontend/src/theme/variables.scss`; mono uses the `--dcf-harness-font-mono` stack.
- Rounded/spacing front matter values are selected from real token values (`0.375rem`, `0.625rem`, `0.875rem`, `999px`; `4px`–`40px`).
- Tooltips are documented as the library `ngx-decaf-tooltip` directive because no app-local tooltip token overrides exist in the read sources.
- The external design reference repository/product is never named in `DESIGN.md`; the document refers only to repository tokens/files.

## Validation

- Skill validation step names `npx @google/design.md lint`. The package was not available locally and the task forbids installing anything via `npx`, so validation was a manual structural check against the spec: front matter has `version: alpha`, `name`, `colors`, `typography`, `rounded`, `spacing`, and `components`; prose has the required sections plus layout, motion, iconography, states, accessibility and dark-mode rules.
- `npx eslint tests/unit/design-md.test.ts` → `ESLint: No issues found`.
- `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=4096" npx jest tests/unit/design-md.test.ts --runInBand`:

```text
PASS tests/unit/design-md.test.ts
  DESIGN.md
    ✓ is a symlink resolving to workdocs/ai/design/DESIGN.md (2 ms)
    ✓ has the alpha spec front matter keys (7 ms)
    ✓ uses only color values that exist in tokens.css (5 ms)
    ✓ does not name the external design reference repository or product (1 ms)

Test Suites: 1 passed, 1 total
Tests:       4 passed, 4 total
```

## Commit

Committed only these paths with `git commit --only`: `AGENTS.md`, `DESIGN.md`, `workdocs/ai/design/DESIGN.md`, `tests/unit/design-md.test.ts`, and this report. No push, no stash, no AI attribution.
