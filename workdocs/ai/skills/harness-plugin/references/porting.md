# Porting a feature from a reference application

Copy the **behaviour, contract and logic**. Storage, structure, names, components and look are ours.

1. **Look at it running** before reading its source: open the screen, note each control (dropdown,
   dialog, tab, inline), its order, its texts, how it opens and what closes it. When the screen and the
   source disagree, the screen wins. Never decide from memory or from the name of a file.
2. **Read its source completely** for the part being ported, tests and README included. If a rule
   exists there (precedence, scope, limits), port that rule; do not design another.
3. **Search here first.** We may already have the plugin, the component or the service: build on it.
   Do not write a second one.
4. Map each piece to ours before writing:

| There | Here |
|:--|:--|
| Settings file | the plugin's one settings model, [persistence](./persistence.md) |
| JSON or database file with records | a `@table` model, one row per record |
| What it keeps only in memory | memory here too |
| Its dialogs, menus, selectors | the table in `harness-ui-components`, `references/which-component.md` |
| Its colours, sizes, CSS | our tokens and `theme.ts` |
| Remote calls | `shared/` contract, Nest controller, UI transport |
| Global registries, side effects at import | `ctx.effect(...)` in the bundle |

5. Everything it does in the subject must work here. What we already had and is useful stays. Add
   nothing that neither side has.
6. A defect found there is not ported: say it in the report.
7. Nothing versioned names the reference application, its path or its lines, commit messages
   included. Citations go in the final message.
