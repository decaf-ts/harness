import { describe, expect, it } from 'vitest';
import { chatMessageBody } from './chat-message-body';

describe('chatMessageBody', () => {
  it('forwards the selected provider, model and reasoning effort', () => {
    expect(
      chatMessageBody('hello', { provider: 'local', model: 'demo-reasoning', reasoningEffort: 'deep' })
    ).toEqual({
      content: 'hello',
      provider: 'local',
      model: 'demo-reasoning',
      reasoningEffort: 'deep',
    });
  });

  it('omits the selection fields when no selection or only partial fields are set', () => {
    expect(chatMessageBody('hello')).toEqual({ content: 'hello' });
    expect(chatMessageBody('hello', { model: 'demo' })).toEqual({ content: 'hello', model: 'demo' });
  });

  it('forwards attachment ids only, never browser metadata or bytes', () => {
    expect(
      chatMessageBody('look', undefined, [{ id: 'att-1' }, { id: 'att-2' }] as never)
    ).toEqual({
      content: 'look',
      attachments: [{ id: 'att-1' }, { id: 'att-2' }],
    });
  });
});
