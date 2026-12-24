/**
 * @module harness-chat/ui/components/navigation/navigation.component.spec
 * @summary The rail of {@link DcfHarnessChatNavigationComponent}: its marks and their preview card.
 */
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatNavigationComponent, type ChatNavigationItem } from './navigation.component';

const ITEMS: ChatNavigationItem[] = [
  { id: 'm1', title: 'First question', preview: 'First reply' },
  { id: 'm2', title: 'Second question', preview: 'Second reply' },
];

describe('DcfHarnessChatNavigationComponent', () => {
  function mount(items: ChatNavigationItem[], activeId: string | null = null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(DcfHarnessChatNavigationComponent);
    fixture.componentRef.setInput('items', items);
    fixture.componentRef.setInput('activeId', activeId);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    const marks = () => Array.from(root.querySelectorAll<HTMLButtonElement>('[data-testid="chat-navigation-mark"]'));
    const wraps = () => Array.from(root.querySelectorAll<HTMLElement>('[data-slot="mark-wrap"]'));
    const card = () => {
      fixture.detectChanges();
      return root.querySelector<HTMLElement>('[data-testid="chat-navigation-preview"]');
    };
    return { fixture, root, marks, wraps, card };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
  });

  it('C54 emits the message of the pressed mark, marks the active one and draws nothing when empty', async () => {
    const { fixture, marks } = mount(ITEMS, 'm2');
    const navigate = vi.fn();
    fixture.componentInstance.navigate.subscribe(navigate);
    await vi.waitFor(() => expect(marks().map((mark) => mark.getAttribute('aria-current'))).toEqual([null, 'true']));
    marks()[0].click();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('m1');
    expect(mount([]).root.querySelector('nav')).toBeNull();
  });

  it('C55 keeps the card while the mark is pointed at or focused', () => {
    const { marks, wraps, card } = mount(ITEMS);
    const point = (type: 'mouseenter' | 'mouseleave') => wraps()[0].dispatchEvent(new MouseEvent(type));
    expect(card()).toBeNull();

    point('mouseenter');
    expect(card()!.textContent).toContain('First question');
    expect(card()!.textContent).toContain('First reply');
    point('mouseleave');
    expect(card()).toBeNull();

    marks()[0].focus();
    expect(card()!.textContent).toContain('First question');
    point('mouseenter');
    point('mouseleave');
    expect(card()).not.toBeNull();
    point('mouseenter');
    marks()[0].blur();
    expect(card()).not.toBeNull();
    point('mouseleave');
    expect(card()).toBeNull();

    const silent = mount([{ id: 'm3', title: 'Unanswered question', preview: '' }]);
    silent.wraps()[0].dispatchEvent(new MouseEvent('mouseenter'));
    expect(silent.card()!.textContent!.trim()).toBe('Unanswered question');
    expect(silent.card()!.querySelector('[data-slot="preview-text"]')).toBeNull();
  });
});
