---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# BUG: global visual polish - primary button contrast, toggles, label offset, sidebar aria-label

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## Symptom (all *(live)*, not re-measured while filing)

1. Dark palette primary buttons ("Start Session", "Sign In", "Update") have a pale-grey fill with
   white text: low contrast.
2. Settings toggles are hard to read: on = light track with a dark knob.
3. The "Custom skill root" label is about 6 px off and dimmer than its sibling labels.
4. The mobile sidebar toggle `aria-label` says "Collapse sidebar" while the sidebar is closed.

## Evidence

- 3: `plugins/memory/src/shared/models/MemorySettings.ts:155-160` - `skillsCustomRoot` is the only
  `type: "text"` field among `switcher: true` fields (`:78-150`), so it likely takes the text-input
  label styling instead of the toggle row styling.
- 4: `src/frontend/src/assets/i18n/en.json:1835-1836` has `agent.sidebar.collapse`/`expand`;
  `src/ui/agent/components/agent-sidebar/agent-sidebar.component.ts:99`
  (`collapseLabelFallback`). Which toggle renders on mobile and how it picks the label was not
  traced.
- 1, 2: tokens/theme of the button and toggle components not traced while filing.

## Suggested fix

Frontend. Measure each in the browser (both palettes, desktop and mobile), fix through the
`--dcf-harness-*` tokens and `theme.ts` class maps (no hex, `dark:` pairs), WCAG 2.2 AA contrast
4.5:1 for text and 3:1 for the toggle state, label bound to the open/closed state.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
