---
author: claude/sonnet-5.6
session: 495706334736
date: 2026-12-22
---

# BUG: `write` replaces a link inside the workspace and overwrites a read-only file

- Severity: medium (the user's file is not the one that changes)
- Found by: the review of the slice C fixes

## What happens

`FileSystemService.write` (`src/core/tools/FileSystemService.ts`) writes a temporary file and renames it over the
requested name:

- On a link that points to a file inside the workspace, the link becomes a regular file and its target keeps the old
  content.
- A file with mode `0444` is replaced, since a rename needs write access to the folder only.

## Expected

To decide: write the target of a link that stays inside the workspace (or refuse), and refuse a file without write
permission.

## Test

A link `a -> b`: after `write("a")`, `a` is still a link and `b` has the new content. A `0444` file: `write` fails and
the content is unchanged.
