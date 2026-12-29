---
author: claude-code/neutron[1m]
date: 2026-12-27
status: open
---

# Ticket: disabled fields at half opacity are under 4.5:1

- **Date**: 2026-12-27
- **Found while**: implementing the approved Agents drawing (section 10, outside this screen).

## What is wrong

Disabled fields of the library draw at half opacity, so their text and borders fall under the
4.5:1 contrast the project asks for (the drawing measured 4.76:1 as its lowest contrast, with
disabled controls left out). The Faded text decision applies to every text that looks disabled.

## Fix

Replace the half opacity in the disabled state by a token pair that keeps 4.5:1 in light and dark.
