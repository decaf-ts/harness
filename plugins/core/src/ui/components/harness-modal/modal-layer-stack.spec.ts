/**
 * @module harness-core/ui/components/harness-modal/modal-layer-stack.spec
 * @summary Order, removal and focus hand-over of the modal layer stack.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import type { IModalLayer } from './modal-layer-stack';
import {
  isTopModalLayer,
  modalLayerCount,
  pushModalLayer,
  removeModalLayer,
  resetModalLayers,
} from './modal-layer-stack';

describe('modal layer stack', () => {
  const layer = (): IModalLayer => ({ returnFocus: document.createElement('button') });

  beforeEach(() => resetModalLayers());

  it('makes only the last pushed layer topmost', () => {
    const first = layer();
    const second = layer();
    expect(isTopModalLayer(first)).toBe(false);
    pushModalLayer(first);
    pushModalLayer(second);
    expect(isTopModalLayer(first)).toBe(false);
    expect(isTopModalLayer(second)).toBe(true);
    pushModalLayer(first);
    expect(isTopModalLayer(first)).toBe(true);
    expect(modalLayerCount()).toBe(2);
  });

  it('returns the focus target of a removed topmost layer, once', () => {
    const only = layer();
    pushModalLayer(only);
    expect(removeModalLayer(only)).toBe(only.returnFocus);
    expect(removeModalLayer(only)).toBeNull();
    expect(modalLayerCount()).toBe(0);
  });

  it('hands the focus target of a removed lower layer to the one above', () => {
    const first = layer();
    const second = layer();
    pushModalLayer(first);
    pushModalLayer(second);
    expect(removeModalLayer(first)).toBeNull();
    expect(isTopModalLayer(second)).toBe(true);
    expect(removeModalLayer(second)).toBe(first.returnFocus);
  });
});
