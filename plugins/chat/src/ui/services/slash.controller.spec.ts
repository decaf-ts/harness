/**
 * @module harness-chat/ui/services/slash.controller.spec
 * @summary The `/` commands of the composer on a chat with a host written in the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_COMMAND_DEFINITION_IDS, CUSTOM_COMMAND_DEFINITION_ID } from '@decaf-ts/harness/shared';
import { getNgxToast } from '@decaf-ts/for-angular';
import { setupChat } from '../components/chat/testing';
import { DcfHarnessCommandDirectoryService } from './harness-command-directory.service';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DcfHarnessChatConversationComponent } from '../components/conversation/conversation.component';

const builtin = (name: string, hint?: string) => {
  const definitionId = (BUILTIN_COMMAND_DEFINITION_IDS as unknown as Record<string, string>)[name];
  return { id: definitionId, name, definitionId, enabled: true, available: true, ...(hint ? { input: { hint } } : {}) };
};

describe('DcfHarnessChatSlashController', () => {
  let chat: Awaited<ReturnType<typeof setupChat>>;
  const find = <T extends Element = HTMLElement>(selector: string) => chat.root().querySelector<T>(selector);
  const menu = () => find('[data-testid="chat-slash-commands"]');

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never);
    vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    chat = await setupChat({
      fn: vi.fn,
      commands: [
        builtin('compact'),
        builtin('feedback', '<text>'),
        builtin('model', '<model>'),
        builtin('permission', '<preset>'),
        { id: 'custom-hello', name: 'hello', definitionId: CUSTOM_COMMAND_DEFINITION_ID, enabled: true, available: true },
      ],
      host: (host) => host.models.set([{ id: 'm', name: 'M', providerId: 'p' }]),
    });
  });

  afterEach(() => {
    chat.destroy();
    vi.restoreAllMocks();
  });

  it('C30 the slash menu works with the keyboard', async () => {
    chat.type('/');
    await chat.flush();
    expect(menu()).not.toBeNull();
    const active = () => chat.textarea().getAttribute('aria-activedescendant');
    const first = active();
    chat.key('ArrowDown');
    await chat.flush();
    expect(active()).not.toBe(first);
    chat.key('ArrowUp');
    await chat.flush();
    expect(active()).toBe(first);
    chat.key('Escape');
    await chat.flush();
    expect(menu()).toBeNull();
    chat.type('/compact');
    await chat.flush();
    chat.key('Enter');
    await chat.flush();
    expect(chat.transport.execute).toHaveBeenCalledExactlyOnceWith('adopted', { line: '/compact' });
  });

  it('C31 every kind of command reaches its action', async () => {
    const pick = async (line: string) => {
      chat.type(line);
      await chat.flush();
      chat.key('Enter');
      await chat.flush();
    };
    const option = async (id: string) => {
      find(`[data-option-id="${id}"]`)!.click();
      await chat.flush();
    };

    await pick('/model');
    await option('p/m');
    expect(chat.host.selectModel).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'm' }));

    await pick('/permission');
    await option('auto');
    expect(chat.host.selectApprovalMode).toHaveBeenCalledExactlyOnceWith('auto');

    await pick('/feedback');
    find('[data-testid="harness-feedback-submit"] button')!.click();
    await chat.flush();
    expect(chat.transport.recordFeedback).toHaveBeenCalledExactlyOnceWith('adopted', {});

    chat.skills.push({ name: 'review-pr', description: 'Review', source: 'workspace', invocation: { modelInvocable: true, userInvocable: true } });
    await TestBed.inject(DcfHarnessCommandDirectoryService).refresh();
    await chat.flush();
    await pick('/review-pr now');
    expect(chat.host.sendMessage).toHaveBeenCalledExactlyOnceWith('/review-pr now', [], false);
    expect(chat.transport.execute).not.toHaveBeenCalled();

    await pick('/compact ');
    expect(chat.transport.execute).toHaveBeenCalledExactlyOnceWith('adopted', { line: '/compact' });
    expect(chat.host.refreshCommandTranscript).toHaveBeenCalledWith('adopted');
    expect(chat.host.adoptSession).toHaveBeenCalledTimes(2);
  });

  it('resumes following after a custom command sends its expanded prompt', async () => {
    Object.assign(chat.transport, { expand: vi.fn(async () => ({ prompt: 'EXPANDED' })) });
    const conversation = chat.fixture.debugElement.query(By.directive(DcfHarnessChatConversationComponent))
      .componentInstance as DcfHarnessChatConversationComponent;
    const follow = vi.spyOn(conversation, 'followLatest');
    chat.type('/hello');
    await chat.flush();
    chat.key('Enter');
    await chat.flush();
    expect(chat.host.sendMessage).toHaveBeenCalledExactlyOnceWith('EXPANDED', []);
    expect(follow).toHaveBeenCalledTimes(1);
  });

  it('reloads the catalogue when the session or the place of the page changes', async () => {
    const calls = chat.transport.list.mock.calls.length;
    chat.host.catalogScope.set('other');
    await chat.flush();
    expect(chat.transport.list.mock.calls.length).toBeGreaterThan(calls);
  });
});
