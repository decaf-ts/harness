---
author: claude/sonnet-5.6
session: 31c535ba-dab7-4290-851a-e51e2941e786
date: 2027-01-01
---

# TICKET: "Import Forge Project" in Prompt Studio (deferred)

## What is missing

Acceptance criterion 24 of `workdocs/ai/specs/features/prompt-studio-dashboard-export/plan.md` (checks C59 and C69): import a project exported by Promptmetheus Forge.

## Why it was deferred

The export format is unknown and no sample file exists. The plan requires proving the format from a real export. The owner asked to leave it pending for the final round (2027-01-01).

## Where the requirement comes from

`workdocs/ai/analisys/assets/promptmetheus/docs/home-01.jpg`: the empty project screen offers to start "by importing a Forge project".

## What unblocks it

One export file from `forge.promptmetheus.com` with at least one prompt, one dataset and one variable. The web app asks to accept its terms of service before use.

## Done when

C59 and C69 pass. Until then the spec 6 gate reports these two checks as not passing, and the "Import Forge Project" button is not shown.
