# AGENTS.md - slack

`@decaf-ts/harness-slack` (id `slack`): tells a Slack channel when a card or a workflow waits
for the person, ends, fails or has something to say. Not on by default. Layout and rules: skill
`harness-plugin`; settings page: skill `harness-settings`.

## Boundaries

- `src/shared/`: the `SlackSettings` row (`harness_slack_settings`, singleton `slack`), the message
  composition (`composeSlackText`, `prepareSlackText` masks secrets and escapes `&`, `<`, `>`;
  1,000-character cap), the failure reading (`classifySlackFailure`), the constants of the dedupe,
  rate and retry windows, and the `SlackError` hierarchy. No `node:*`, Nest or Angular import.
- `src/backend/`: `bundle.ts` registers the model, the controller and the notices service, and
  `registerAlways` keeps `SlackSettings` and `SlackSettingsController` (`GET`/`PUT /slack/settings`)
  answering while the plugin is off. `services/SlackSettingsService.ts` (`harness-slack-settings`)
  validates the save, tests the connection when the key or the channel is new and stores a raw key
  only in the encrypted vault (`HARNESS_SLACK_TOKEN`, row keeps only the `${credential:...}`
  reference); `services/SlackNoticesService.ts` (`harness-slack-notices`) listens to
  `harness-tasks` `onTask` and `workflow/run` and delivers from an in-memory queue;
  `services/slack-client.ts` is the poster seam (`SlackClientFactory`, default over
  `@decaf-ts/integrations/comms/slack`). `src/ui` never imports `src/backend`.
- `src/ui/`: `SlackPlugin` (`HarnessPlugin`, `settings = SlackSettings`, `settingsGroup = "agents"`),
  the texts in `i18n/{en,pt}.json` and `public-api.ts` (re-exports `shared`). The section at
  `/settings/slack` is drawn by the model; its order `212` in `decaf.plugin.settings` places it after
  "Board sources".

## Behaviour

- Saving is the test: with a key and a channel, and one of the two new, `PUT` first posts
  `This channel hears the harness now.`; Slack refuses it -> `400` with the reason in words and
  nothing is stored, the old key included. The key is in no answer, log or row.
- Told for a card with no parent: `beganToWaitForPerson` in `in_review` or `blocked` -> `waits`;
  `blocked` with `waiting.on` `external` -> `failed` (not `waits` too); status became `done` ->
  `done`. Workflows: `awaiting_human` and `workflow/gate-late` -> `waits`; `succeeded` -> `done`;
  `failed`/`blocked` -> `failed`; block Notify -> `notify` with its text. A run with
  `variables.taskId` is told only by the card, except for `notify`.
- Message: `<what>: <title>`, then the reason after a line break; `<what>` is `Waiting for you`,
  `Done`, `Failed` or the workflow name; `unfurlLinks: false`, `unfurlMedia: false`.
- Same card or run and state within 60 seconds is one message. At most 20 messages a minute; the
  rest are joined into one that says how many were left out. Network failures and `429` retry after
  10 seconds, 1 minute and 5 minutes; `invalid_auth`, `not_in_channel` and `channel_not_found` do
  not. The last answer of Slack is `state`. Slack never holds or fails a card; the queue is lost
  with the server, while the board and the inbox remain the record.
- The plugin only tells; it receives no command from Slack.

## Tests

`tests/unit/slack-notices.test.ts`: a client is given and the clock is faked; no message reaches
the real Slack. `tests/integration/server/slack.test.ts`: the routes, the refused save (a client of
the test is attached to `harness-slack-settings`), and the key answered nowhere.
