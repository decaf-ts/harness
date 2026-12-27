/**
 * @module harness-core/ui/components/harness-resize-handle/resize-handle.component.spec
 * @description Coverage for {@link ShellResizeHandleComponent}: separator semantics and names, keyboard
 * steps and bounds, pointer drag by edge and scale, the glow and the corner's two axes.
 */
import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ShellResizeHandleComponent } from './resize-handle.component';
import { shellResizeHandleTheme } from './theme';

const classSet = (value: string | null | undefined): string[] =>
  (value ?? '').split(/\s+/).filter(Boolean).sort();

function create(edge: 'start' | 'end' | 'top' | 'bottom' | 'corner', value = 300) {
  const fixture = TestBed.createComponent(ShellResizeHandleComponent);
  fixture.componentRef.setInput('edge', edge);
  fixture.componentRef.setInput('min', 100);
  fixture.componentRef.setInput('max', 400);
  fixture.componentInstance.value.set(value);
  fixture.detectChanges();
  const sep = fixture.nativeElement.querySelector('[role="separator"]') as HTMLElement;
  return { fixture, sep, cmp: fixture.componentInstance };
}

const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('ShellResizeHandleComponent', () => {
  it('exposes separator semantics per edge', () => {
    for (const edge of ['start', 'end', 'top', 'bottom'] as const) {
      const { sep } = create(edge);
      expect(classSet(sep.className)).toEqual(classSet(shellResizeHandleTheme.edge[edge]));
      expect(sep.getAttribute('aria-orientation')).toBe(edge === 'start' || edge === 'end' ? 'vertical' : 'horizontal');
      expect(sep.getAttribute('aria-valuenow')).toBe('300');
      expect(sep.getAttribute('aria-valuemin')).toBe('100');
      expect(sep.getAttribute('aria-valuemax')).toBe('400');
      expect(sep.tabIndex).toBe(0);
    }
  });

  it('names the separator with its label: Resize by default, the caller text when given', () => {
    const { fixture, sep } = create('end');
    expect(sep.getAttribute('aria-label')).toBe('Resize');
    fixture.componentRef.setInput('label', 'Poignée de la barre latérale');
    fixture.detectChanges();
    expect(sep.getAttribute('aria-label')).toBe('Poignée de la barre latérale');
  });

  it('grows toward the center for each edge and emits one commit per key', () => {
    const grow = { end: 'ArrowRight', start: 'ArrowLeft', bottom: 'ArrowDown', top: 'ArrowUp' } as const;
    for (const edge of ['start', 'end', 'top', 'bottom'] as const) {
      const { sep, cmp } = create(edge);
      const commits: number[] = [];
      cmp.commitEvent.subscribe((v) => commits.push(v));
      key(sep, grow[edge]);
      expect(cmp.value(), edge).toBe(316);
      expect(commits).toEqual([316]);
    }
  });

  it('multiplies the pointer travel by scale', () => {
    const { fixture, sep, cmp } = create('start', 200);
    fixture.componentRef.setInput('scale', 2);
    fixture.detectChanges();
    const move = (type: string, clientX: number) =>
      sep.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, button: 0, bubbles: true }), { pointerId: 1 }));
    move('pointerdown', 500);
    move('pointermove', 450);
    move('pointerup', 450);
    expect(cmp.value()).toBe(300);
  });

  it('keeps the glow under the pointer and centres it when the pointer leaves', () => {
    const { fixture, sep } = create('end');
    fixture.componentRef.setInput('glow', true);
    fixture.detectChanges();
    const pointer = (type: string, clientY: number) =>
      sep.dispatchEvent(Object.assign(new MouseEvent(type, { clientY, button: 0, bubbles: true }), { pointerId: 1 }));
    const y = () => sep.style.getPropertyValue('--dcf-resize-glow-y');
    pointer('pointerenter', 40);
    expect(y()).toBe('40px');
    pointer('pointermove', 60);
    expect(y()).toBe('60px');
    pointer('pointerdown', 60);
    pointer('pointermove', 90);
    pointer('pointerleave', 90);
    expect(y()).toBe('90px');
    pointer('pointerup', 90);
    pointer('pointerleave', 90);
    expect(y()).toBe('');
  });

  it('clamps to min and max', () => {
    const { sep, cmp } = create('end', 395);
    key(sep, 'ArrowRight');
    expect(cmp.value()).toBe(400);
    key(sep, 'Home');
    expect(cmp.value()).toBe(100);
    key(sep, 'ArrowLeft');
    expect(cmp.value()).toBe(100);
  });

  it('resizes both axes from the corner by keyboard and pointer', () => {
    const { fixture, sep, cmp } = create('corner');
    fixture.componentRef.setInput('crossMin', 50);
    fixture.componentRef.setInput('crossMax', 250);
    cmp.crossValue.set(200);
    fixture.detectChanges();
    expect(sep.getAttribute('aria-orientation')).toBeNull();
    expect(sep.getAttribute('aria-valuetext')).toBe('300 × 200');
    key(sep, 'ArrowRight');
    key(sep, 'ArrowDown');
    expect(cmp.value()).toBe(316);
    expect(cmp.crossValue()).toBe(216);
    const pointer = (type: string, x: number, y: number) =>
      Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }), { pointerId: 1 });
    sep.dispatchEvent(pointer('pointerdown', 0, 0));
    sep.dispatchEvent(pointer('pointermove', -500, 500));
    sep.dispatchEvent(pointer('pointerup', -500, 500));
    expect(cmp.value()).toBe(100);
    expect(cmp.crossValue()).toBe(250);
  });
});
