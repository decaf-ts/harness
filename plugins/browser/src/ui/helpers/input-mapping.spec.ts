import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addressValue,
  buttonOf,
  canvasToPage,
  createImeTracker,
  createResizeFollower,
  measure,
  modsOf,
  resizeMessage,
  selectListPosition,
  showTabStrip,
  tabLabel,
  textMessage,
  zoomFactor,
} from './input-mapping';

describe('input mapping', () => {
  it('maps canvas coordinates to page coordinates', () => {
    const rect = { left: 10, top: 20, width: 640, height: 360 };
    expect(canvasToPage(110, 20, rect, { w: 1280, h: 720 })).toEqual({ x: 200, y: 0 });
    expect(canvasToPage(650, 380, rect, { w: 1280, h: 720 })).toEqual({ x: 1280, y: 720 });
  });

  it('computes the CDP modifier bitmask and pointer buttons', () => {
    const none = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
    expect(modsOf(none)).toBe(0);
    expect(modsOf({ ...none, altKey: true })).toBe(1);
    expect(modsOf({ ...none, ctrlKey: true })).toBe(2);
    expect(modsOf({ ...none, metaKey: true })).toBe(4);
    expect(modsOf({ ...none, shiftKey: true })).toBe(8);
    expect(modsOf({ altKey: true, ctrlKey: true, metaKey: true, shiftKey: true })).toBe(15);
    expect([buttonOf(0), buttonOf(1), buttonOf(2), buttonOf(3)]).toEqual(['left', 'middle', 'right', 'none']);
  });

  it('serializes text, resize and measures the panel', () => {
    expect(textMessage('hello')).toBe('{"t":"text","text":"hello"}');
    expect(measure({ width: 640.4, height: 360 }, 3)).toEqual({ w: 640, h: 360, dpr: 2 });
    expect(measure({ width: 100, height: 100 }, 0)).toEqual({ w: 100, h: 100, dpr: 1 });
    expect(resizeMessage({ w: 800, h: 600, dpr: 1 }, undefined)).toBe('{"t":"resize","w":800,"h":600,"dpr":1,"fixed":false}');
    expect(resizeMessage({ w: 800, h: 600, dpr: 2 }, { w: 390, h: 844 })).toBe(
      '{"t":"resize","w":390,"h":844,"dpr":2,"fixed":true}'
    );
  });

  it('tracks IME composition and emits one text on end', () => {
    const sent: string[] = [];
    const ime = createImeTracker((message) => sent.push(message));
    ime.start();
    expect(ime.isComposing({})).toBe(true);
    ime.end('café');
    expect(ime.isComposing({})).toBe(false);
    expect(sent).toEqual(['{"t":"text","text":"café"}']);
    expect(ime.isComposing({ isComposing: true })).toBe(true);
    expect(ime.isComposing({ keyCode: 229 })).toBe(true);
    ime.end('');
    expect(sent).toHaveLength(1);
  });

  describe('resize follower', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('tells a drag from its end, sending nothing in between', () => {
      const log: string[] = [];
      const follower = createResizeFollower(() => log.push('start'), () => log.push('end'));
      follower.changed();
      expect(log).toEqual(['start']);
      for (let index = 0; index < 20; index += 1) {
        vi.advanceTimersByTime(8);
        follower.changed();
      }
      expect(log).toEqual(['start']);
      vi.advanceTimersByTime(159);
      expect(log).toEqual(['start']);
      vi.advanceTimersByTime(1);
      expect(log).toEqual(['start', 'end']);
      vi.advanceTimersByTime(2000);
      expect(log).toEqual(['start', 'end']);
      follower.changed();
      expect(log).toEqual(['start', 'end', 'start']);
    });

    it('cancels a drag without ending it', () => {
      const log: string[] = [];
      const follower = createResizeFollower(() => log.push('start'), () => log.push('end'));
      follower.changed();
      follower.cancel();
      vi.advanceTimersByTime(1000);
      expect(log).toEqual(['start']);
    });
  });

  it('computes toolbar and preview rules', () => {
    expect(addressValue('about:blank')).toBe('');
    expect(addressValue('about:blank#x')).toBe('');
    expect(addressValue(undefined)).toBe('');
    expect(addressValue('https://a.dev/page?q=1#top')).toBe('https://a.dev/page?q=1#top');
    expect([0, 1, 2, 3].map(showTabStrip)).toEqual([false, false, true, true]);
    expect(tabLabel({ title: 'Home', url: 'https://a.dev/' }, 'New tab')).toBe('Home');
    expect(tabLabel({ title: '', url: 'https://a.dev/x' }, 'New tab')).toBe('https://a.dev/x');
    expect(tabLabel({ title: '', url: 'about:blank' }, 'New tab')).toBe('New tab');
    expect(tabLabel({ title: 'about:blank', url: 'about:blank' }, 'New tab')).toBe('New tab');
    expect(zoomFactor('fit', { w: 1280, h: 800 }, { w: 640, h: 480 })).toBe(0.5);
    expect(zoomFactor('fit', { w: 320, h: 200 }, { w: 640, h: 480 })).toBe(1);
    expect(zoomFactor('150', { w: 320, h: 200 }, { w: 640, h: 480 })).toBe(1.5);
    expect(selectListPosition({ x: 10, y: 20, width: 100, height: 30 }, { w: 1000, h: 500 }, { left: 5, top: 15, width: 500, height: 250 }, { left: 0, top: 0 })).toEqual({
      left: 10,
      top: 40,
      minWidth: 50,
    });
  });
});
