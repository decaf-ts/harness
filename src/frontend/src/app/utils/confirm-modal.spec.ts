import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { installConfirmModalFocus } from './confirm-modal';

describe('confirmation modals', () => {
  let dispose: () => void;
  let trigger: HTMLButtonElement;

  const modal = (className: string): HTMLElement & { dismiss: Mock } => {
    // Outside the HTML namespace: a spec that ran before may have defined the real `ion-modal`, which
    // would upgrade the element and mark it hidden.
    const element = Object.assign(document.createElementNS('urn:dcf-test', 'ion-modal') as HTMLElement, {
      dismiss: vi.fn(),
    });
    element.setAttribute('class', className);
    document.body.append(element);
    return element;
  };
  const emit = (element: Element, name: string): void => {
    element.dispatchEvent(new CustomEvent(name, { bubbles: true }));
  };

  beforeEach(() => {
    dispose = installConfirmModalFocus(document);
    trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
  });

  afterEach(() => {
    dispose();
    document.body.innerHTML = '';
  });

  it('closes a confirmation with Escape and gives the focus back to what asked', () => {
    // A menu row asked: it is removed before the question opens.
    const row = document.createElement('button');
    document.body.append(row);
    row.focus();
    row.remove();
    const confirm = modal('dcf-modal-confirm dcf-delete');
    emit(confirm, 'ionModalWillPresent');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(confirm.dismiss).toHaveBeenCalledWith(undefined, 'cancel');
    const inside = document.createElement('button');
    confirm.append(inside);
    inside.focus();
    confirm.remove();
    emit(document.body.appendChild(confirm), 'ionModalDidDismiss');
    expect(document.activeElement).toBe(trigger);
  });

  it('leaves other modals and a focus the user moved alone', () => {
    const other = modal('dcf-modal-form');
    emit(other, 'ionModalWillPresent');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(other.dismiss).not.toHaveBeenCalled();
    const confirm = modal('dcf-modal-confirm');
    emit(confirm, 'ionModalWillPresent');
    const next = document.createElement('input');
    document.body.append(next);
    next.focus();
    emit(confirm, 'ionModalDidDismiss');
    expect(document.activeElement).toBe(next);
  });
});
