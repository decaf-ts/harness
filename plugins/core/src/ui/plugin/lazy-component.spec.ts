import { describe, expect, it, vi } from 'vitest';
import { Component } from '@angular/core';
import { componentFailed, componentOf, requestComponent, retryComponent } from './lazy-component';

@Component({ selector: 'dcf-lazy-body', template: '' })
class BodyComponent {}

describe('lazy panel component', () => {
  it('asks its loader once, keeps a failure and asks again on retry', async () => {
    const loadComponent = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(BodyComponent);
    const entry = { loadComponent };
    requestComponent(entry);
    requestComponent(entry);
    expect(componentOf(entry)).toBeUndefined();
    await vi.waitFor(() => expect(componentFailed(entry)).toBe(true));
    requestComponent(entry);
    expect(loadComponent).toHaveBeenCalledTimes(1);
    retryComponent(entry);
    await vi.waitFor(() => expect(componentOf(entry)).toBe(BodyComponent));
    expect(componentFailed(entry)).toBe(false);
    expect(loadComponent).toHaveBeenCalledTimes(2);
  });
});
