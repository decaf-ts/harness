[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-slack

Slack notifications for the decaf harness: tells a channel when a card or a workflow waits for the person, when something ends well, when something fails and when a workflow has something to say.

## How to make the Slack app

1. Open <https://api.slack.com/apps> and create an app from scratch in the workspace.
2. Under **OAuth & Permissions > Scopes > Bot Token Scopes**, add `chat:write`.
3. Install the app in the workspace and copy the **Bot User OAuth Token** (it begins with `xoxb-`).
4. Invite the app to the channel: run `/invite @<app>` in that channel.
5. Open **Settings > Slack** in the harness, type the channel (`#name` or its id) and the key, and save. Saving sends `This channel hears the harness now.` to prove the connection; a refused key or channel stores nothing.

The key is kept in the encrypted vault under `HARNESS_SLACK_TOKEN` and only its reference is stored.

## What is told

- A card with no parent that begins to wait for the person in review or blocked (`waits`); a card blocked with nobody at work because it waits for something external (`failed`); a card moved to done (`done`).
- A workflow that waits at a human gate (`waits`), ends well (`done`), fails or blocks (`failed`) and each Notify block (`notify`). A run of a workflow that belongs to a card is told only by the card, except for its Notify blocks.

Each notice is one plain message of at most 1,000 characters, masked and escaped for Slack. The same card or run and state within 60 seconds is sent once. At most 20 messages are sent in a minute; the rest are joined into one. A network failure or HTTP 429 is retried after 10 seconds, 1 minute and 5 minutes; `invalid_auth`, `not_in_channel` and `channel_not_found` are not retried. The queue is in memory and is lost when the server stops; the board and the inbox remain the record.

## Settings

One row of `harness_slack_settings` (`id` `slack`): `enabled`, `credential`, `channel`, `waits`, `done`, `failed`, `notify` and the read-only `state` (`Sent, <hour>` or the reason of the last failure). Routes: `GET /slack/settings` and `PUT /slack/settings`, which stay mounted while the plugin is off.
