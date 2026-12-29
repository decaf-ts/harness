---
author: claude-code/claude-opus-5-6
status: resolved
created: 2026-12-29
---

# Three gates are red after the desktop microphone delivery

Found by the closing review of the settings round, at `8095a1fcf`. The files belong to the desktop microphone work, which is being changed in another session, so nothing was corrected here.

| Gate | How to see it | Cause | Correction |
|:--|:--|:--|:--|
| `[C64] ships no code of the desktop carrier` | `npx vitest run tests/unit/plugins/browser/docs.test.ts` | `src/frontend/src/assets/desktop/orb.html` is a copy of `plugins/voice/src/desktop/orb.html` | point the asset entries of `angular.json` at the folder of the plugin and delete the copy |
| native elements in a plugin template | `npx vitest run tests/unit/structure/ui-skill.test.ts` | eight native `<button>` in `plugins/voice/src/ui/components/panel/panel.component.html` | use `ngx-decaf-button`; no new row in `pending.json` |
| `npm run lint` exits 1 | `npx eslint tests/unit/desktop/voice-desktop.test.ts` | `afterEach` is imported at line 16 and never used | remove it from the import |

The other failure of `ui-skill.test.ts` (old generator) is older and is not part of this report.
