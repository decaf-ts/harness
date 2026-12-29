---
author: claude-code/neutron[1m]
date: 2026-12-27
status: open
---

# Ticket: side menu says Fornecedores and Controlo remoto; the pages say Provedores

- **Date**: 2026-12-27
- **Found while**: implementing the approved Agents drawing (section 10, outside this screen).

## What is wrong

The side menu says "Fornecedores" and "Controlo remoto" (European Portuguese) while the pages say
"Provedores" and the drawing uses the Brazilian words. The Agents texts were written in Brazilian
Portuguese; the menu entries belong to the application catalogue.

## Fix

Change the menu entries of `src/frontend/src/assets/i18n/pt.json` to the Brazilian words.
