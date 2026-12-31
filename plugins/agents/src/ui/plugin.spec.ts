/**
 * @module harness-agents/ui/plugin.spec
 * @summary The agents plugin binds its roster to the chat's agent source.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import { describe, expect, it, vi } from 'vitest';
import type { AgentProfileView } from '@decaf-ts/harness/shared';
import { HARNESS_CHAT_AGENTS, type HarnessChatAgentsSource } from '@decaf-ts/harness-chat/ui/shell';
import { AgentsTalkConversationPanel } from './panels';
import { DcfHarnessAgentsRunConversationComponent } from './components/run/conversation.component';
import { AgentsPlugin } from './plugin';
import { AGENTS_TRANSPORT } from './transport/agents.transport';

const profile = (id: string, callName: string, name: string, description?: string): AgentProfileView => ({
  id,
  name,
  ...(description ? { description } : {}),
  persona: '',
  model: '',
  tools: [],
  revision: 1,
  callName,
  createdAt: 0,
  updatedAt: 0,
});

describe('AgentsPlugin', () => {
  it('gives the conversation of an asked agent to the Workspace window', async () => {
    const plugin = new AgentsPlugin();
    expect(plugin.panels).toContain(AgentsTalkConversationPanel);
    expect(getPluginContributions(AgentsTalkConversationPanel, 'panel')).toEqual([
      expect.objectContaining({
        id: 'agents.talk-conversation',
        pluginId: 'agents',
        slot: 'workspace.conversation',
        title: 'agents.run.conversation.title',
        component: 'DcfHarnessAgentsRunConversationComponent',
      }),
    ]);
    const load = AgentsTalkConversationPanel.components.DcfHarnessAgentsRunConversationComponent;
    expect(await load()).toBe(DcfHarnessAgentsRunConversationComponent);
  });

  it('binds the callable agents to the chat source', async () => {
    const loader = vi.fn(async () => [
      profile('a', 'reviewer', 'Code Reviewer', 'Reviews changes'),
      profile('b', 'ops-helper', 'Ops Helper'),
    ]);
    let bound: (() => Promise<readonly { callName: string; name: string; description?: string }[]>) | null = null;
    const dispose = vi.fn();
    const source: HarnessChatAgentsSource = {
      agents: signal([]).asReadonly(),
      loaded: signal(false).asReadonly(),
      load: vi.fn(async () => []),
      bind: vi.fn((fn) => {
        bound = fn;
        return dispose;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: HARNESS_CHAT_AGENTS, useValue: source },
        { provide: AGENTS_TRANSPORT, useValue: { list: loader } },
      ],
    });
    try {
      TestBed.runInInjectionContext(() => new AgentsPlugin().start());
      expect(source.bind).toHaveBeenCalledTimes(1);
      expect(await bound!()).toEqual([
        { callName: 'reviewer', name: 'Code Reviewer', description: 'Reviews changes' },
        { callName: 'ops-helper', name: 'Ops Helper' },
      ]);
      expect(loader).toHaveBeenCalledTimes(1);
    } finally {
      TestBed.resetTestingModule();
    }
  });
});
