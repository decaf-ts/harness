/**
 * @module harness-workspaces/ui/components/panes/one-pane.spec
 * @summary With one conversation on screen the page does what it did before the split view.
 */
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerNewSessionIsolation } from '@decaf-ts/harness-core/ui/common';
import { WorkspacePage } from './testing';

describe('the Workspace page with one conversation', () => {
  let app: WorkspacePage;

  /** Addresses visited from now on, each new id as `ID`. */
  const visits = (): string[] => {
    const list: string[] = [];
    app.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) list.push(event.urlAfterRedirects.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID'));
    });
    return list;
  };

  beforeEach(() => {
    app = new WorkspacePage();
  });
  afterEach(() => {
    app.close();
    vi.restoreAllMocks();
  });

  it('shows one `+` at the start of the composer', async () => {
    await app.open('/workspace/w1?sessionId=a');
    const bar = app.find('[data-testid="workspace-composer-plus"]')!.parentElement!;
    const shown = [...bar.querySelectorAll('button')].filter((button) => !button.closest('.hidden'));
    expect(shown.map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim())).toEqual([
      'harness.commands.add',
      'm1',
    ]);
  });

  it('writes the address of what the person opens while the conversation of a link is still being read', async () => {
    let read!: () => void;
    const held = new Promise<never[]>((resolve) => (read = () => resolve([])));
    app.api.history.mockImplementation((id: string) => (id === 'a' ? held : Promise.resolve([])));
    await app.open('/workspace/w1?sessionId=b');
    await app.goTo('/workspace/w1?sessionId=a');
    const seen = visits();
    await app.page.openSession('c');
    await app.settle();
    expect(app.url).toBe('/workspace/w1?sessionId=c');
    read();
    await app.settle();
    expect(seen).toEqual(['/workspace/w1?sessionId=c']);
    expect(app.page.activeSessionId()).toBe('c');
  });

  it('tells who moved that the navigation failed', async () => {
    await app.open('/workspace/w1?sessionId=a');
    vi.spyOn(app.router, 'navigate').mockRejectedValueOnce(new Error('no way there'));
    await expect(app.page.selectWorkspace('w2')).rejects.toThrow('no way there');
  });

  it('goes to another workspace with one address, and back', async () => {
    await app.open('/workspace/w1?sessionId=a');
    const seen = visits();
    await app.page.selectWorkspace('w2');
    await app.settle(16);
    expect(seen).toEqual(['/workspace/w2']);
    TestBed.inject(Location).back();
    await app.settle(20);
    expect([app.url, app.page.activeSessionId()]).toEqual(['/workspace/w1?sessionId=a', 'a']);
  });

  it('sends the first message from the worktree with one address for each move', async () => {
    const stop = registerNewSessionIsolation({
      inspect: async () => ({ available: true, defaultEnabled: true }),
      isolate: async () => 'w2',
      discard: async () => undefined,
    } as never);
    await app.open('/workspace/w1');
    const seen = visits();
    await app.send(0, 'first');
    await app.settle(20);
    expect(seen).toEqual(['/workspace/w2', '/workspace/w2?sessionId=ID']);
    expect(app.runs.map((run) => run.text)).toEqual(['first']);
    expect(app.written).toEqual(['']);
    stop();
  });
});
