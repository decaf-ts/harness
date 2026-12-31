---
author: claude-code/neutron[1m]
date: 2026-12-27
status: open
---

# Ticket: title line: at 390 each button takes a line of its own; at 1440 the button is 4 px lower than the title

- **Date**: 2026-12-27
- **Found while**: implementing the approved Agents drawing (section 10, outside this screen).

## What is wrong

In the heading section every settings page uses (`ngx-decaf-section` with `flexMode`), at 390 each
button takes a line of its own, and at 1440 the button sits 4 px lower than the title. The drawing
shows the buttons aligned with the title and only the block wrap at 390.

## Fix

Align the heading's action column with the title in `sectionTheme`/the heading section of the
library or core, keeping one wrap at 390.
