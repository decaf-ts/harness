/**
 * @module harness-slack/backend/services/slack-client
 * @description The Slack client seam of the plugin: one poster per key.
 * @summary The default client wraps `@decaf-ts/integrations/comms/slack`; tests
 * give a client of their own through {@link SlackClientFactory}.
 */
import { SlackService } from "@decaf-ts/integrations/comms/slack";

/** One message to post to a channel. */
export interface SlackPostInput {
  /** Channel id or `#name`. */
  channel: string;
  /** Plain text of the message. */
  text: string;
  /** Whether link previews are enabled. */
  unfurlLinks?: boolean;
  /** Whether media previews are enabled. */
  unfurlMedia?: boolean;
}

/** What the plugin asks of a Slack client. */
export interface SlackPoster {
  /** Posts one message; rejects when Slack refuses it or cannot be reached. */
  postMessage(input: SlackPostInput): Promise<unknown>;
}

/** Builds the client of one key; the key is never logged nor stored. */
export type SlackClientFactory = (token: string) => SlackPoster | Promise<SlackPoster>;

/**
 * @description Builds the default client of a Slack app key
 * @summary Initializes the Slack service with the given key and hands it as
 * the poster. The key goes only to Slack.
 * @param {string} token - the Slack app key.
 * @return {Promise<SlackPoster>} the initialized client.
 * @function defaultSlackClient
 * @category Plugins
 */
export async function defaultSlackClient(token: string): Promise<SlackPoster> {
  const service = new SlackService();
  await service.initialize({ token });
  return service;
}
