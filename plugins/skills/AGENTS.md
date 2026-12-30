# AGENTS.md - skills

`@decaf-ts/harness-skills`: the Settings > Skills screen (v2 plugin, id `skills`, on by default, can be turned off).

## Boundaries

- `src/ui/` holds the screen: `layout/`, `components/` (preferences, list), `transport/` and the texts.
- `src/backend/` only puts the plugin in the server catalogue.
- The `SkillSettings` model, its row (`harness_skill_settings`), the skill registry, the filesystem provider, the
  `/name` invocation and the `/skills/library` routes stay in core: the agent needs them while this plugin is off.

## Tests

The specs in `src/ui` with `npm run test:frontend -- '../../../plugins/skills/src/ui/**/*.spec.ts'`;
`tests/integration/server/skills-library.test.ts` for the folder routes.
