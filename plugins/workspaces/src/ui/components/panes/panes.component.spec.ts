/**
 * @module harness-workspaces/ui/components/panes/panes.component.spec
 * @summary Two conversations side by side, with the real services, chats, router and page stack.
 */
import { Location } from '@angular/common';
import { EnvironmentInjector, computed, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { getNgxToast } from '@decaf-ts/for-angular';
import {
  DcfHarnessComposerInsertService,
  registerWorkspaceComposerMicEntry,
  workspaceComposerMicExpanded,
} from '@decaf-ts/harness-core/ui/common';
import { registerRightPanelLeaveGuard } from '@decaf-ts/harness-side-panel/ui/registry';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { DEFAULT_VOICE_SETTINGS } from '../../../../../voice/src/shared/models/VoiceSettings';
import { DcfHarnessVoiceMicButtonComponent } from '../../../../../voice/src/ui/components/mic-button/mic-button.component';
import { fakeBrowser } from '../../../../../voice/src/ui/helpers/fakes';
import { VOICE_SETTINGS_TRANSPORT, VOICE_TRANSPORT } from '../../../../../voice/src/ui/transport/voice.client';
import { WorkspacePage } from './testing';
import { harnessWorkspacesPanesTheme } from './theme';

describe('two conversations side by side', () => {
  let app: WorkspacePage;

  /** `a` alone, then `b` beside it with the focus. */
  const openTwo = async (second = 'b', workspaceId?: string): Promise<void> => {
    await app.open('/workspace/w1?sessionId=a');
    await app.page.openSplit(second, undefined, workspaceId);
    await app.settle();
  };
  const regions = () => [...app.root.querySelectorAll<HTMLElement>('[role="region"]')];
  const button = (id: string) => app.find(`[data-testid="${id}"] button`);
  const focus = async (index: number): Promise<void> => {
    app.area(index).focus();
    await app.settle();
  };
  const shortcut = (target: EventTarget, init: KeyboardEventInit = { ctrlKey: true, altKey: true }): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    app = new WorkspacePage();
  });
  afterEach(() => {
    app.close();
    vi.restoreAllMocks();
  });

  it('C21 the focus follows the click and the keyboard', async () => {
    await openTwo();
    // A click on the text: the keyboard is nowhere.
    (document.activeElement as HTMLElement).blur();
    regions()[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await app.settle();
    expect(app.page.activeSessionId()).toBe('a');
    await focus(1);
    expect(app.page.activeSessionId()).toBe('b');
  });

  it('C22 says which pane has the focus', async () => {
    await openTwo();
    expect(regions().map((region) => region.getAttribute('aria-label'))).toEqual(['T-a', 'T-b']);
    expect(regions().map((region) => region.getAttribute('aria-current'))).toEqual([null, 'true']);
    expect(['0', '1'].map((index) => button(`workspace-pane-close-${index}`)?.getAttribute('aria-label'))).toEqual([
      'harness.workspace.split.close: T-a',
      'harness.workspace.split.close: T-b',
    ]);
    await focus(0);
    expect(regions().map((region) => region.getAttribute('aria-current'))).toEqual(['true', null]);
  });

  it('C22b the page signals of the active conversation follow the focus to the other pane', async () => {
    await openTwo();
    const active = computed(() => app.page.activeSessionId());
    expect(active()).toBe('b');
    await app.panes.focusPane(0);
    await app.settle();
    expect(active()).toBe('a');
  });

  it('C22c the page signals of the active conversation follow closing the focused pane', async () => {
    await app.open('/workspace/w1?sessionId=a');
    await app.page.openSplit('a');
    await app.settle();
    const active = computed(() => app.page.activeSessionId());
    expect(active()).toBe('a');
    await app.page.closePane(1);
    await app.settle();
    expect(active()).toBeNull();
  });

  it('C23 the other heading keeps 4.5 to 1', () => {
    const classes = harnessWorkspacesPanesTheme.titleOther;
    expect(classes).toContain('--dcf-harness-fg-muted');
    expect(classes).not.toMatch(/opacity-|text-\[var\(--dcf-harness-fg-muted\)\]\/\d/);
    const luminance = (hex: string): number => {
      const value = hex.replace('#', '');
      const channels = [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
      const linear = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    // oklch(0.48 0 0) has zero chroma; its cube is the relative luminance of the muted token.
    expect(contrast(luminance('#fafafa'), 0.48 ** 3)).toBeGreaterThanOrEqual(4.5);
    // dark: oklch(0.72 0.002 250) on #18191a
    expect(contrast(0.72 ** 3, luminance('#18191a'))).toBeGreaterThanOrEqual(4.5);
  });

  it('C25 one pane draws nothing new', async () => {
    await app.open('/workspace/w1?sessionId=a');
    expect(app.chats).toHaveLength(1);
    expect(regions()).toEqual([]);
    expect(app.find('[data-testid="workspace-panes-divider"]')).toBeNull();
    expect(app.find('[data-testid^="workspace-pane-close"]')).toBeNull();
    for (let element = app.chats[0].parentElement!; element !== app.root; element = element.parentElement!) {
      expect(element.className).toBe('contents');
    }
  });

  it('C25b in two panes each chat fills its own pane', async () => {
    await openTwo();
    expect(regions()).toHaveLength(2);
    for (const region of regions()) {
      const chat = region.querySelector('[data-testid="workspace-chat"]');
      expect(chat).not.toBeNull();
      let holder: HTMLElement | null = chat!.parentElement;
      while (holder && holder !== region && !holder.classList.contains('relative')) holder = holder.parentElement;
      expect(holder && holder !== region).toBe(true);
    }
  });

  it('C25c the two panes fill the positioned page, not a height chain of library wrappers', async () => {
    await openTwo();
    const region = app.find('[data-testid="workspace-panes"]')!;
    const classes = region.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['absolute', 'inset-0']));
    expect(classes).not.toContain('h-full');
  });

  describe('splitting', () => {
    it('moves a conversation open in the only pane to the second pane, with the focus, and opens a new one in the first', async () => {
      await app.open('/workspace/w1?sessionId=a');
      await app.type(0, 'of a');
      await app.page.openSplit('a');
      await app.settle();
      expect(app.panes.count()).toBe(2);
      expect(app.panes.paneInfos().map((pane) => ({ sessionId: pane.sessionId, focused: pane.focused }))).toEqual([
        { sessionId: null, focused: false },
        { sessionId: 'a', focused: true },
      ]);
      expect(app.url).toBe('/workspace/w1?split=a');
      expect(app.written).toEqual(['', 'of a']);
      expect(app.panes.conversationAt(0).activeWorkspaceId()).toBe('w1');
      expect(app.panes.conversationAt(0).activeSessionId()).toBeNull();
      expect(app.panes.conversationAt(0).draftSessionId()).toBeTruthy();
      expect(app.panes.conversationAt(1).activeSessionId()).toBe('a');
    });

    it('opens a conversation chosen while another is open side by side', async () => {
      await app.open('/workspace/w1?sessionId=a');
      await app.page.openSplit('b');
      await app.settle();
      expect(app.panes.paneInfos().map((pane) => pane.sessionId)).toEqual(['a', 'b']);
      expect(app.panes.focusedIndex()).toBe(1);
      expect(app.url).toBe('/workspace/w1?sessionId=a&split=b');
    });

    it('only takes the focus when two panes exist and the conversation is in one of them', async () => {
      await openTwo();
      await app.page.openSplit('a');
      await app.settle();
      expect(app.panes.count()).toBe(2);
      expect(app.panes.focusedIndex()).toBe(0);
      expect(app.panes.paneInfos().map((pane) => pane.sessionId)).toEqual(['a', 'b']);
    });
  });

  describe('the width', () => {
    /** Part of the width each pane asks for. */
    const shares = () => regions().map((region) => Math.round(Number(region.style.flexGrow) * 10) / 10);
    const press = async (key: string): Promise<void> => {
      const handle = app.find('[data-testid="workspace-panes-divider"] [role="separator"]')!;
      handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await app.settle(4);
    };

    it('C26 the divider keeps 360 px for each', async () => {
      app.region = 1001;
      await openTwo();
      expect(shares()).toEqual([50, 50]);
      await press('ArrowRight');
      expect(shares()).toEqual([51.6, 48.4]);
      await press('End');
      expect(shares()).toEqual([64, 36]);
      await press('Home');
      expect(shares()).toEqual([36, 64]);
      app.region = 801;
      await app.settle();
      expect(shares()).toEqual([45, 55]);
      await app.page.closePane(1);
      await app.settle();
      await app.page.openSplit('b');
      await app.settle();
      expect(shares()).toEqual([50, 50]);
    });

    it('C27 shows one pane when there is no room', async () => {
      app.region = 721;
      await openTwo();
      expect(app.chats).toHaveLength(2);
      app.region = 720;
      await app.settle();
      expect(regions().map((region) => region.getAttribute('aria-label'))).toEqual(['T-b']);
      expect(shares()).toEqual([100]);
      await app.click(button('workspace-panes-show-other'));
      expect(regions().map((region) => region.getAttribute('aria-label'))).toEqual(['T-a']);
      expect(document.activeElement).toBe(app.area(0));
      app.region = 721;
      await app.settle();
      expect(app.chats).toHaveLength(2);
    });
  });

  it('opens a second pane beside the first, whose chat goes on, after a narrow split was closed', async () => {
    app.region = 600;
    await openTwo();
    await app.page.closePane(1);
    app.region = 1000;
    await app.settle();
    const chat = app.chats[0];
    await app.page.openSplit('b');
    await app.settle();
    expect(app.chats).toHaveLength(2);
    expect(app.chats[0]).toBe(chat);
  });

  it('writes and answers in two workspaces side by side, also by the address', async () => {
    await openTwo('x', 'w2');
    expect(app.url).toBe('/workspace/w1?sessionId=a&split=x&splitWorkspace=w2');
    await app.send(1, 'to x');
    await app.send(0, 'to a');
    await app.goTo('/home');
    await app.goTo('/workspace/w1?sessionId=a&split=y&splitWorkspace=w2');
    await app.send(1, 'to y');
    expect(app.runs.map((run) => [run.sessionId, run.text])).toEqual([['x', 'to x'], ['a', 'to a'], ['y', 'to y']]);
  });

  describe('what is not sent', () => {
    it('stays when the other pane opens and closes', async () => {
      await app.open('/workspace/w1?sessionId=a');
      await app.type(0, 'of a');
      await app.file('paste', 'a.txt', app.area(0));
      const chat = app.chats[0];
      await app.page.openSplit('b');
      await app.settle();
      expect(app.chats[0]).toBe(chat);
      await app.type(1, 'of b');
      await app.file('drop', 'b.txt', app.area(1));
      expect([app.written, app.attached('a.txt'), app.attached('b.txt')]).toEqual([['of a', 'of b'], [true, false], [false, true]]);
      const second = app.chats[1];
      await app.page.closePane(0);
      await app.settle();
      expect(app.chats).toEqual([second]);
      expect([app.written, app.attached('b.txt')]).toEqual([['of b'], [true]]);
      await app.page.openSplit('a');
      await app.settle();
      expect([app.written, app.attached('a.txt')]).toEqual([['of b', 'of a'], [false, true]]);
    });

    it('stays when the first pane goes to another workspace, and when the person comes back', async () => {
      await openTwo();
      await app.type(1, 'of b');
      await app.file('drop', 'b.txt', app.area(1));
      await app.panes.focusPane(0);
      await app.page.selectWorkspace('w2');
      await app.settle(20);
      expect([app.written, app.attached('b.txt')]).toEqual([['', 'of b'], [false, true]]);
      await app.type(1, 'of b, more');
      TestBed.inject(Location).back();
      await app.settle(24);
      expect(app.url).toBe('/workspace/w1?sessionId=a&split=b');
      expect([app.written, app.attached('b.txt')]).toEqual([['', 'of b, more'], [false, true]]);
    });

    it('stays when the first pane closes and the other is of another workspace', async () => {
      await openTwo('x', 'w2');
      await app.type(0, 'of a');
      await app.type(1, 'of x');
      await app.file('drop', 'x.txt', app.area(1));
      await app.page.closePane(0);
      await app.settle(20);
      expect(app.url).toBe('/workspace/w2?sessionId=x');
      expect([app.written, app.attached('x.txt')]).toEqual([['of x'], [true]]);
      expect(document.activeElement).toBe(app.area(0));
      await app.send(0, 'to x');
      expect(app.runs.map((run) => [run.sessionId, run.text])).toEqual([['x', 'to x']]);
    });

    it('stays while the pane has no room, and on another page', async () => {
      await openTwo();
      await app.type(0, 'of a');
      await app.file('drop', 'a.txt', app.area(0));
      await app.type(1, 'of b');
      await focus(1);
      app.region = 600;
      await app.settle();
      expect(app.written).toEqual(['of b']);
      app.region = 1000;
      await app.settle();
      expect([app.written, app.attached('a.txt')]).toEqual([['of a', 'of b'], [true, false]]);
      await app.goTo('/home');
      await app.goTo('/workspace/w1?sessionId=a&split=b');
      expect([app.written, app.attached('a.txt')]).toEqual([['of a', 'of b'], [true, false]]);
    });

    for (const how of ['session-removed', 'session-deleted']) {
      for (const gone of [0, 1]) {
        it(`goes to the new conversation of its workspace when the pane ${gone} ends by ${how}`, async () => {
          await openTwo();
          await app.type(0, 'of 0');
          await app.type(1, 'of 1');
          await app.file('drop', 'kept.txt', app.area(gone));
          await focus(1 - gone);
          app.notify({ type: how, sessionId: 'ab'[gone] });
          await app.settle();
          expect(app.url).toBe(`/workspace/w1?sessionId=${'ab'[1 - gone]}`);
          expect([app.written, app.attached('kept.txt')]).toEqual([[`of ${1 - gone}`], [false]]);
          expect(getNgxToast().success).toHaveBeenCalledOnce();
          await app.goTo('/workspace/w1');
          expect([app.written, app.attached('kept.txt')]).toEqual([[`of ${gone}`], [true]]);
        });
      }
    }

    it('joins what is already written in the new conversation on screen', async () => {
      await app.open('/workspace/w1');
      await app.type(0, 'of the new one');
      await app.page.openSplit('b');
      await app.settle();
      await app.type(1, 'of b');
      app.page.forgetArchivedSession('b');
      await app.settle();
      expect(app.written).toEqual(['of the new one\n\nof b']);
      await app.goTo('/workspace/w1?sessionId=c');
      await app.goTo('/workspace/w1');
      expect(app.written).toEqual(['of the new one\n\nof b']);
    });

    it('sends nothing to a conversation deleted while its file was on the way', async () => {
      await openTwo();
      let done!: () => void;
      app.upload = new Promise((resolve) => (done = resolve));
      await app.file('drop', 'b.txt', app.area(1));
      await app.send(1, 'with a file');
      app.notify({ type: 'session-deleted', sessionId: 'b' });
      await app.settle();
      done();
      await app.settle();
      expect(app.runs).toEqual([]);
      await app.goTo('/workspace/w1');
      expect([app.written, app.attached('b.txt')]).toEqual([['with a file'], [true]]);
    });

    it('goes to its own conversation when the pane closes while a file is on the way', async () => {
      await openTwo();
      let done!: () => void;
      app.upload = new Promise((resolve) => (done = resolve));
      await app.file('drop', 'b.txt', app.area(1));
      await app.send(1, 'with a file');
      await app.page.closePane(1);
      done();
      await app.settle(16);
      expect(app.runs.map((run) => [run.sessionId, run.text])).toEqual([['b', 'with a file']]);
      await app.page.openSplit('b');
      await app.settle();
      expect(app.written).toEqual(['', '']);
    });
  });

  describe('a message whose file is on the way while its pane ends', () => {
    /** Takes the pane of `b` away, and gives it back. */
    const ways: Record<string, [away: () => Promise<unknown>, back: () => Promise<unknown>]> = {
      'at Home': [() => app.goTo('/home'), () => app.goTo('/workspace/w1?sessionId=a&split=b')],
      closed: [() => app.page.closePane(1), () => app.page.openSplit('b')],
      'without room': [async () => (app.region = 600), async () => (app.region = 1000)],
    };
    const queueOf = (id: string) => JSON.parse(localStorage.getItem(`dcf-harness-workspace-queue:${id}`) ?? '[]') as { text: string }[];
    const texts = () => app.runsOf('b').map((run) => run.text);
    /** Ends each answer, until nothing else is sent. */
    const answerAll = async (): Promise<void> => {
      for (let sent = -1; sent !== app.runs.length; ) {
        sent = app.runs.length;
        for (const run of app.runs) run.end();
        await app.settle(70);
      }
    };
    /** Sends a text with a file that goes up until the returned function is called; the focus is left in `a`. */
    const sendHeld = async (text: string): Promise<() => void> => {
      let done!: () => void;
      app.upload = new Promise((resolve) => (done = resolve));
      await app.file('drop', 'late.txt', app.area(1));
      await app.send(1, text);
      await focus(0);
      return done;
    };

    for (const [way, [away, back]] of Object.entries(ways)) {
      for (const woke of [true, false]) {
        it(`leaves the queue once: ${way}, ${woke ? 'back before' : 'back after'} the file is up`, async () => {
          await openTwo();
          await app.send(1, 'first');
          await app.send(1, 'q1');
          const done = await sendHeld('q2');
          await away();
          await app.settle();
          if (woke) {
            await back();
            await app.settle(70);
            expect(texts()).toEqual(['first', 'q1']);
          }
          done();
          await app.settle();
          if (!woke) {
            expect(queueOf('b').map((entry) => entry.text)).toEqual(['q1', 'q2']);
            await back();
          }
          await answerAll();
          expect(texts()).toEqual(['first', 'q1', 'q2']);
          expect(queueOf('b')).toEqual([]);
          expect([app.written, app.attached('late.txt')]).toEqual([['', ''], [false, false]]);
        }, 20000);

        it(`leaves the composer clean: ${way}, ${woke ? 'back before' : 'back after'} the file is up`, async () => {
          await openTwo();
          const done = await sendHeld('direct');
          await away();
          await app.settle();
          if (woke) await back();
          await app.settle();
          done();
          await app.settle(16);
          if (!woke) await back();
          await app.settle(16);
          expect(texts()).toEqual(['direct']);
          expect([app.written, app.attached('late.txt')]).toEqual([['', ''], [false, false]]);
        });
      }
    }

    it('keeps what was typed after the pane came back', async () => {
      await openTwo();
      const done = await sendHeld('direct');
      app.region = 600;
      await app.settle();
      app.region = 1000;
      await app.settle();
      await app.type(1, 'direct, and more');
      await focus(0);
      app.region = 600;
      await app.settle();
      done();
      await app.settle(16);
      app.region = 1000;
      await app.settle();
      expect(texts()).toEqual(['direct']);
      expect(app.written).toEqual(['', 'direct, and more']);
    });
  });

  it('a dictation ends when the focus leaves its pane, and the next press begins one in the other', async () => {
    const browser = fakeBrowser();
    const server = {
      status: async () => ({
        enabled: true, backend: 'parakeet', resolved: 'parakeet', engines: [{ id: 'parakeet', usable: true }],
        limits: { silenceSeconds: 0, noiseGate: 0.01 }, shortcut: 'F8', shortcutMode: 'toggle',
      }),
      settings: async () => ({ ...DEFAULT_VOICE_SETTINGS, silenceSeconds: 0 }),
      transcribe: async () => ({ text: 'SPOKEN', engine: 'parakeet' }),
    };
    await app.open('/workspace/w1?sessionId=a');
    const injector = createEnvironmentInjector(
      [{ provide: VOICE_TRANSPORT, useValue: server }, { provide: VOICE_SETTINGS_TRANSPORT, useValue: server }],
      TestBed.inject(EnvironmentInjector)
    );
    const off = registerWorkspaceComposerMicEntry({
      id: 'voice.mic', component: DcfHarnessVoiceMicButtonComponent, injector, hostInputs: ['sessionId', 'focused'],
    });
    onTestFinished(() => {
      off();
      workspaceComposerMicExpanded.set(false);
    });
    await app.page.openSplit('b');
    await app.settle(16);
    const press = async (): Promise<void> => {
      for (const kind of ['keydown', 'keyup']) {
        document.body.dispatchEvent(new KeyboardEvent(kind, { bubbles: true, cancelable: true, code: 'F8' }));
      }
      await app.settle(14);
    };
    const state = () => ({
      bars: app.chats.map((chat) => chat.querySelectorAll('[data-testid="voice-capture-bar"]').length),
      open: browser.tracks.filter((track: { stop: { mock: { calls: unknown[] } } }) => !track.stop.mock.calls.length).length,
      row: workspaceComposerMicExpanded(),
      focus: app.panes.focusedIndex(),
    });
    await press();
    expect(state()).toEqual({ bars: [0, 1], open: 1, row: true, focus: 1 });
    // The focus leaves by a click on the text of the other pane, where nothing takes the keyboard.
    (document.activeElement as HTMLElement | null)?.blur();
    regions()[0].dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await app.settle();
    expect(state()).toEqual({ bars: [0, 0], open: 0, row: false, focus: 0 });
    await press();
    expect(state()).toEqual({ bars: [1, 0], open: 1, row: true, focus: 0 });
  });

  describe('C31 the keys close the pane with the focus', () => {
    it('and the button too, and the composer that stays takes the keyboard', async () => {
      await openTwo();
      await focus(1);
      expect(shortcut(app.area(1)).defaultPrevented).toBe(true);
      await app.settle();
      expect([app.url, document.activeElement === app.area(0)]).toEqual(['/workspace/w1?sessionId=a', true]);
      // The keyboard was in the composer of the first, and goes with the focus.
      await app.page.openSplit('b');
      await app.settle();
      expect(document.activeElement).toBe(app.area(1));
      await focus(0);
      shortcut(app.area(0));
      await app.settle();
      expect([app.url, document.activeElement === app.area(0)]).toEqual(['/workspace/w1?sessionId=b', true]);
      await app.page.openSplit('a');
      await app.settle();
      button('workspace-pane-close-0')!.focus();
      await app.click(button('workspace-pane-close-0'));
      expect([app.url, document.activeElement === app.area(0)]).toEqual(['/workspace/w1?sessionId=a', true]);
      expect(shortcut(app.area(0)).defaultPrevented).toBe(false);
      expect(app.chats).toHaveLength(1);
    });

    it('not in a dialog, a menu or a terminal, nor with AltGr, nor from another page', async () => {
      await openTwo();
      for (const html of ['<div role="dialog"><i></i></div>', '<div role="menu"><i></i></div>', '<div class="xterm"><i></i></div>']) {
        const box = document.createElement('div');
        box.innerHTML = html;
        document.body.appendChild(box);
        expect(shortcut(box.querySelector('i')!).defaultPrevented).toBe(false);
        box.remove();
      }
      const graph = new KeyboardEvent('keydown', { code: 'KeyW', ctrlKey: true, altKey: true, modifierAltGraph: true, cancelable: true, bubbles: true });
      document.body.dispatchEvent(graph);
      expect(graph.defaultPrevented).toBe(false);
      await app.goTo('/home');
      expect(shortcut(document.body).defaultPrevented).toBe(false);
      expect(app.panes.count()).toBe(2);
    });
  });

  describe('C28 a pane out of the screen costs nothing', () => {
    /** Conversations whose approvals are asked for in the next 3.2 s: two looks of a pane that goes on. */
    const asked = async (): Promise<string[]> => {
      app.api.sessionApprovals.mockClear();
      await new Promise((resolve) => setTimeout(resolve, 3200));
      return [...new Set<string>(app.api.sessionApprovals.mock.calls.map((call: string[]) => call[0]))];
    };

    for (const focused of [0, 1]) {
      it(`on another page, with the focus in the pane ${focused}`, async () => {
        await openTwo();
        await app.send(0, 'to a');
        await app.send(1, 'to b');
        await app.settle();
        await focus(focused);
        await app.goTo('/home');
        const rest = 1 - focused;
        expect(app.panes.paneInfos().map((pane) => pane.hasObjects)).toEqual([focused === 0, focused === 1]);
        expect(await asked()).toEqual(['ab'[focused]]);
        expect(app.api.cancelTurn).not.toHaveBeenCalled();
        await app.goTo('/workspace/w1?sessionId=a&split=b');
        expect(app.chats).toHaveLength(2);
        expect(app.panes.focusedIndex()).toBe(focused);
        expect(app.panes.paneInfos()[rest].hasObjects).toBe(true);
      }, 20000);

      it(`without room, with the focus in the pane ${focused}`, async () => {
        await openTwo();
        await focus(focused);
        app.region = 600;
        await app.settle();
        expect(await asked()).toEqual(['ab'[focused]]);
        const written = { type: 'user/message', sessionId: 'ab'[1 - focused], id: 'e1', seq: 1, ts: 1, payload: { id: 'u1', role: 'user', content: 'written meanwhile' } };
        app.api.history.mockImplementation(async (id: string) => (id === written.sessionId ? [written] : []));
        app.region = 1000;
        await app.settle(16);
        expect(app.said(1 - focused)).toEqual(['user:written meanwhile']);
      }, 20000);
    }

    it('with its queue, which leaves when it is back', async () => {
      await openTwo();
      await app.send(0, 'first');
      await app.send(0, 'queued');
      await focus(1);
      app.region = 600;
      await app.settle();
      app.region = 1000;
      await app.settle(70);
      expect(app.runsOf('a').map((run) => run.text)).toEqual(['first', 'queued']);
    });
  });

  describe('a conversation that is gone', () => {
    for (const how of ['session-removed', 'session-deleted']) {
      it(`leaves the address while its pane is at rest: ${how}`, async () => {
        await openTwo();
        await app.type(0, 'of a');
        await focus(1);
        app.region = 600;
        await app.settle();
        app.notify({ type: how, sessionId: 'a' });
        await app.settle();
        expect([app.panes.count(), app.url]).toEqual([1, '/workspace/w1?sessionId=b']);
        await app.goTo('/workspace/w1');
        expect(app.written).toEqual(['of a']);
      });
    }

    it('leaves the address when the connection comes back and the server does not have it, also at rest', async () => {
      await openTwo();
      await app.type(0, 'of a');
      await focus(1);
      app.region = 600;
      await app.settle();
      const known = app.api.getSession;
      app.api.getSession = async (id: string) => {
        if (id === 'a') throw Object.assign(new Error('gone'), { code: 404 });
        return known(id);
      };
      app.reconnect();
      await app.settle();
      expect([app.panes.count(), app.url]).toEqual([1, '/workspace/w1?sessionId=b']);
      await app.goTo('/workspace/w1');
      expect(app.written).toEqual(['of a']);
    });

    it('closes the pane without the focus when it is archived in the menu', async () => {
      await openTwo();
      app.page.forgetArchivedSession('a');
      await app.settle();
      expect([app.panes.count(), app.url]).toEqual([1, '/workspace/w1?sessionId=b']);
    });

    it('takes nobody away from another page', async () => {
      await openTwo();
      await app.goTo('/home');
      app.notify({ type: 'session-deleted', sessionId: 'a' });
      await app.settle();
      expect([app.panes.count(), app.url]).toEqual([1, '/home']);
    });

    for (const [gone, address] of [['w1', '/workspace/w2?sessionId=x'], ['w2', '/workspace/w1?sessionId=a']]) {
      for (const region of [1000, 600]) {
        it(`closes the pane of the removed workspace ${gone}, in ${region} px`, async () => {
          app.region = region;
          await openTwo('x', 'w2');
          await app.panes.focusPane(gone === 'w1' ? 1 : 0);
          await app.settle();
          app.notify({ type: 'workspace-removed', workspaceId: gone });
          await app.settle(20);
          expect([app.panes.count(), app.url, app.chats.length]).toEqual([1, address, 1]);
          expect(app.area(0).disabled).toBe(false);
        });
      }
    }
  });

  it('asks about unsaved files when the first pane leaves its workspace, whichever has the focus', async () => {
    await openTwo('x', 'w2');
    const ask = vi.fn(async () => false);
    onTestFinished(registerRightPanelLeaveGuard(ask));
    expect(await app.goTo('/workspace/w2?sessionId=y')).toBe(false);
    expect(ask).toHaveBeenCalledOnce();
    expect(app.url).toBe('/workspace/w1?sessionId=a&split=x&splitWorkspace=w2');
  });

  it('closes one pane when its close is asked twice', async () => {
    await openTwo('x', 'w2');
    const answers: ((leave: boolean) => void)[] = [];
    onTestFinished(registerRightPanelLeaveGuard(() => new Promise((resolve) => answers.push(resolve))));
    const closes = [app.page.closePane(1), app.page.closePane(1)];
    await app.settle(2);
    for (const answer of answers) answer(true);
    await Promise.all(closes);
    await app.settle();
    expect(app.url).toBe('/workspace/w1?sessionId=a');
  });

  it('two answers go on at once, and closing a pane stops neither', async () => {
    await openTwo();
    await app.send(0, 'to a');
    await app.send(1, 'to b');
    app.runsOf('a')[0].push('A1');
    app.runsOf('b')[0].push('B1');
    await app.settle();
    await app.page.closePane(0);
    app.runsOf('b')[0].push('B2');
    await app.settle();
    expect(app.said(0)).toEqual(['user:to b', 'assistant:B1B2']);
    expect(app.api.cancelTurn).not.toHaveBeenCalled();
  });

  it('C16 follows the browser back and forward', async () => {
    await openTwo();
    await app.type(1, 'of b');
    TestBed.inject(Location).back();
    await app.settle(20);
    expect([app.url, app.chats.length]).toEqual(['/workspace/w1?sessionId=a', 1]);
    TestBed.inject(Location).forward();
    await app.settle(20);
    expect([app.url, app.written]).toEqual(['/workspace/w1?sessionId=a&split=b', ['', 'of b']]);
    await app.goTo('/workspace/w1?sessionId=a&split=a');
    expect([app.url, app.chats.length]).toEqual(['/workspace/w1?sessionId=a', 1]);
    await app.goTo('/workspace/w1?sessionId=a&split=b&splitWorkspace=nope');
    expect([app.url, app.chats.length]).toEqual(['/workspace/w1?sessionId=a', 1]);
  });

  it('a text from outside goes to the pane with the focus', async () => {
    await openTwo();
    await focus(0);
    TestBed.inject(DcfHarnessComposerInsertService).insert('from outside');
    await app.settle();
    expect(app.written).toEqual(['from outside', '']);
  });
});
