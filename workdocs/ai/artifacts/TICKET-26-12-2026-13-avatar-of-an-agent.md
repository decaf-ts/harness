---
author: claude-code/claude-opus-5-6
session: cff14cb0-5cf6-4d7b-a733-7cb1a24e9f34
date: 2026-12-26
status: open
---

# Ticket: avatar of an agent

- **Date**: 2026-12-26
- **Found while**: writing the spec `workdocs/ai/specs/features/agents-plugin/plan.md`. The owner keeps the field in the record, hidden, and wants the avatar as a feature with a spec of its own.

## What is missing

An agent has no face to choose. The spec draws the initials of its name everywhere; the record keeps an `avatar` field, always empty and out of the form.

## What is blocked

Nothing. The initials serve until then. This waits for the owner to adjust `mokona`.

## Starting point

The owner chose **`mokona`**. The other one is written here for what it does and `mokona` does not.

- **`mokona`**, the owner's own engine (MIT): one filled silhouette in SVG becomes a character. Some 2,600 lines, no framework, no dependency; gives an SVG text for each instant. It has 6 states, 7 emotions, a look that follows the pointer and reduced motion. It has no catalogue of bodies, no finishes, no uploaded picture and no screen to choose. It is not published, and had changes not committed when it was read.
- **OpenMausBot** (Apache-2.0) with **Open Bot Avatar** (MIT): some 10,900 lines, about 2,100 of them React. It has the bodies (10 shapes, 21 objects and festival ones), 12 colours or a free one, finishes, pinned expressions and many more states. Its notices go with any copy.

To check first: whether the bodies of the second pass the validation of the first, since both are one filled path in the same box. It was not tried.

What the owner already said: who does not choose an avatar keeps the **initials**, never a default character.

Rules that will matter: an uploaded picture is stored by the persistence, as the logo of the application is (AD-011, AD-012); the rule of no colour outside the tokens needs an exception for the drawing.

## State of `mokona` on 2026-12-26

Written again from zero and ready to be tried here: element `<mokona-avatar>` (entry `mokona/element`), 10 bodies, 4 finishes, 19 states, 19 expressions. It ran inside an Angular 21 application with zone.js. It is not on npm and its new repository is still to be created by the owner.

For the integration:
- call `defineMokonaElement({ run: (work) => zone.runOutsideAngular(work) })`; without `run` every frame makes Angular check the page;
- use the element inside one small component with `CUSTOM_ELEMENTS_SCHEMA`;
- the initials go inside the element, which shows them when there is no body;
- check the security policy of the page: velvet needs `img-src blob:`, and without it is drawn as matte;
- store ids and colours only: body, colour, finish, expression.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
