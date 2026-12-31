---
author: claude-code/neutron[1m]
date: 2026-12-27
status: open
---

# Ticket: only weights 300, 400 and 500 of Montserrat are shipped

- **Date**: 2026-12-27
- **Found while**: implementing the approved Agents drawing (section 10, outside this screen).

## What is wrong

The application ships only the 300, 400 and 500 weights of Montserrat. Every title using 600 or
700 is a false bold, smeared in the browser. The drawing uses 600 for titles and names.

## Fix

Ship the 600 and 700 weights in the font build, or change the title tokens to the shipped
weights once the owner chooses.
