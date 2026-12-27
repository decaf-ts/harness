/**
 * @module harness-chat/ui/provide
 * @description The wiring of the chat in the application.
 * @summary Provided in the application, outside the injector of the plugin: the transports are the application's,
 * and the service of the Workspace page reaches the running chat from there.
 */
import { type EnvironmentProviders, makeEnvironmentProviders, type Provider, type Type } from "@angular/core";
import type { SkillTransport } from "@decaf-ts/harness/shared";
import { HARNESS_CHAT_ENGINE } from "./services/chat-engine";
import type { AgentChatTransport } from "../shared/types";
import { AgentChatService } from "./services/AgentChatService";
import { DcfHarnessClientCommandsService } from "./services/harness-client-commands.service";
import { DcfHarnessCommandDirectoryService } from "./services/harness-command-directory.service";
import {
  AGENT_CHAT_TRANSPORT,
  AGENT_COMMAND_TRANSPORT,
  type AgentCommandTransport,
  HARNESS_CHAT_PARTS,
} from "./tokens/agent-chat.tokens";
import { AGENT_SKILL_PREVIEW_OPENER, AGENT_SKILL_TRANSPORT } from "./tokens/agent-skill.tokens";

/** What the application gives the chat. */
export interface HarnessChatProviderOptions {
  /** Class of the service that sends the messages and reads the stream. */
  readonly transport: Type<AgentChatTransport>;
  /** Class of the service that runs the slash commands. */
  readonly commands: Type<AgentCommandTransport>;
  /** Class of the service that reads the skills. */
  readonly skills: Type<SkillTransport>;
  /** Opens the source of a skill when its `/name` chip is clicked. */
  readonly openSkill: (name: string) => void;
}

/**
 * @description Providers of the chat plugin in the application
 * @param {HarnessChatProviderOptions} options - the transports and the skill opener of the application.
 * @returns {EnvironmentProviders} the four `AGENT_*` tokens, `AgentChatService`, `HARNESS_CHAT_ENGINE` and
 * `HARNESS_CHAT_PARTS`, the providers of one chat.
 * @function provideHarnessChat
 */
export function provideHarnessChat({ transport, commands, skills, openSkill }: HarnessChatProviderOptions): EnvironmentProviders {
  // A transport is listed as itself: a class provided in the root is then made again for each chat.
  const chat: readonly Provider[] = [
    transport,
    { provide: AGENT_CHAT_TRANSPORT, useExisting: transport },
    commands,
    { provide: AGENT_COMMAND_TRANSPORT, useExisting: commands },
    AgentChatService,
    { provide: HARNESS_CHAT_ENGINE, useExisting: AgentChatService },
    DcfHarnessCommandDirectoryService,
    DcfHarnessClientCommandsService,
  ];
  return makeEnvironmentProviders([
    { provide: AGENT_CHAT_TRANSPORT, useExisting: transport },
    { provide: AGENT_COMMAND_TRANSPORT, useExisting: commands },
    { provide: AGENT_SKILL_TRANSPORT, useExisting: skills },
    { provide: AGENT_SKILL_PREVIEW_OPENER, useValue: openSkill },
    AgentChatService,
    { provide: HARNESS_CHAT_ENGINE, useExisting: AgentChatService },
    { provide: HARNESS_CHAT_PARTS, useValue: chat },
  ]);
}
