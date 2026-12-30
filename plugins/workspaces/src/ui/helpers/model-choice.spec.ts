/**
 * @module harness-workspaces/ui/helpers/model-choice.spec
 * @summary The order a new conversation follows to pick its model: in use, project, folder, saved default.
 */
import { describe, expect, it } from 'vitest';
import type { AgentChatModel } from '@decaf-ts/harness-chat/shared';
import { startingModel } from './model-choice';

const model = (providerId: string, id: string): AgentChatModel => ({
  id,
  name: id,
  provider: providerId.toUpperCase(),
  providerId,
});

const models: AgentChatModel[] = [
  model('p', 'used'),
  model('p', 'project'),
  model('q', 'workspace'),
  model('q', 'saved'),
  model('p', 'first'),
];

describe('startingModel', () => {
  it('the order is the model in use, the project, the folder, the saved one', () => {
    const all = {
      used: { provider: 'p', model: 'used' },
      project: { provider: 'p', model: 'project' },
      workspace: { provider: 'q', model: 'workspace' },
      saved: { provider: 'q', model: 'saved' },
    };
    expect(startingModel(models, all)?.id).toBe('used');
    expect(startingModel(models, { ...all, used: null })?.id).toBe('project');
    expect(startingModel(models, { ...all, used: null, project: null })?.id).toBe('workspace');
    expect(startingModel(models, { ...all, used: null, project: null, workspace: null })?.id).toBe(
      'saved'
    );
  });

  it('a model of the project that is not offered gives the one of the folder', () => {
    const picked = startingModel(models, {
      project: { provider: 'missing', model: 'gone' },
      workspace: { provider: 'q', model: 'workspace' },
      saved: { provider: 'q', model: 'saved' },
    });
    expect(picked?.id).toBe('workspace');
  });
});
