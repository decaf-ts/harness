/**
 * @module harness-core/ui/components/harness-modal/modal-layer-stack
 * @description Ordered stack of the open harness modals.
 * @summary Module-level because the modals of one page are unrelated component instances: the last
 * entry is the topmost modal and the only one that reacts to Escape and Tab.
 */

/**
 * @description One open modal on the stack.
 * @property {HTMLElement | null} returnFocus - Element that had focus before the modal opened.
 * @interface IModalLayer
 * @memberOf module:harness-core/ui/components/harness-modal/modal-layer-stack
 */
export interface IModalLayer {
  returnFocus: HTMLElement | null;
}

const layers: IModalLayer[] = [];

/**
 * @description Put a modal on top of the stack.
 * @summary A layer already on the stack is moved to the top.
 * @param {IModalLayer} layer - the modal that opened.
 * @returns {void}
 * @function pushModalLayer
 * @memberOf module:harness-core/ui/components/harness-modal/modal-layer-stack
 */
export function pushModalLayer(layer: IModalLayer): void {
  const index = layers.indexOf(layer);
  if (index >= 0) layers.splice(index, 1);
  layers.push(layer);
}

/**
 * @description Take a modal off the stack and tell where focus must go.
 * @summary Focus only moves when the topmost modal leaves. When a lower one leaves, the modal above
 * it inherits its return target, so focus is not stolen now and still ends on the first opener.
 * @param {IModalLayer} layer - the modal that closed or was destroyed.
 * @returns {HTMLElement | null} The element to focus, or `null` when there is nothing to restore.
 * @function removeModalLayer
 * @memberOf module:harness-core/ui/components/harness-modal/modal-layer-stack
 */
export function removeModalLayer(layer: IModalLayer): HTMLElement | null {
  const index = layers.indexOf(layer);
  if (index < 0) return null;
  layers.splice(index, 1);
  const above = layers[index];
  if (!above) return layer.returnFocus;
  above.returnFocus = layer.returnFocus;
  return null;
}

/**
 * @description Whether a modal is the topmost open one.
 * @param {IModalLayer} layer - the modal to test.
 * @returns {boolean} `true` only for the last modal pushed and not yet removed.
 * @function isTopModalLayer
 * @memberOf module:harness-core/ui/components/harness-modal/modal-layer-stack
 */
export function isTopModalLayer(layer: IModalLayer): boolean {
  return layers.length > 0 && layers[layers.length - 1] === layer;
}

/**
 * @description Number of open modals.
 * @returns {number} The stack size.
 * @function modalLayerCount
 * @memberOf module:harness-core/ui/components/harness-modal/modal-layer-stack
 */
export function modalLayerCount(): number {
  return layers.length;
}

/**
 * @description Empty the stack.
 * @summary For specs: the stack is module state and survives a `TestBed` reset.
 * @returns {void}
 * @function resetModalLayers
 * @memberOf module:harness-core/ui/components/harness-modal/modal-layer-stack
 */
export function resetModalLayers(): void {
  layers.length = 0;
}
