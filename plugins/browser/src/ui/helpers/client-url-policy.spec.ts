import { describe, expect, it } from 'vitest';
import { harnessPortOf, isAllowedLoopbackUrl, normalizeBrowserUrl } from './client-url-policy';

describe('client URL policy', () => {
  const self = 'http://127.0.0.1:3480';

  it('adds https to bare hosts and keeps explicit http(s)', () => {
    expect(normalizeBrowserUrl('example.com', self)).toEqual({ kind: 'ok', url: 'https://example.com/' });
    expect(normalizeBrowserUrl('example.com:8080/x', self)).toEqual({ kind: 'ok', url: 'https://example.com:8080/x' });
    expect(normalizeBrowserUrl('http://example.com/a', self)).toEqual({ kind: 'ok', url: 'http://example.com/a' });
  });

  it('refuses invalid input and forbidden schemes', () => {
    expect(normalizeBrowserUrl('   ', self)).toEqual({ kind: 'invalid' });
    expect(normalizeBrowserUrl('http://', self)).toEqual({ kind: 'invalid' });
    expect(normalizeBrowserUrl('javascript:alert(1)', self)).toEqual({ kind: 'blocked', reason: 'scheme' });
    expect(normalizeBrowserUrl('data:text/plain,hi', self)).toEqual({ kind: 'blocked', reason: 'scheme' });
    expect(normalizeBrowserUrl('ftp://example.com/file', self)).toEqual({ kind: 'blocked', reason: 'scheme' });
  });

  it('blocks loopback spellings of the harness port first', () => {
    expect(normalizeBrowserUrl('http://127.0.0.1:3480', self)).toEqual({ kind: 'blocked', reason: 'harness' });
    expect(normalizeBrowserUrl('http://localhost:3480/x', self)).toEqual({ kind: 'blocked', reason: 'harness' });
    expect(normalizeBrowserUrl('http://[::1]:3480', self)).toEqual({ kind: 'blocked', reason: 'harness' });
    expect(normalizeBrowserUrl('http://0.0.0.0:3480', self)).toEqual({ kind: 'blocked', reason: 'harness' });
  });

  it('allows loopback literals and localhost on other ports', () => {
    expect(normalizeBrowserUrl('http://localhost:5173', self)).toEqual({ kind: 'ok', url: 'http://localhost:5173/' });
    expect(normalizeBrowserUrl('http://127.0.0.1:5173', self)).toEqual({ kind: 'ok', url: 'http://127.0.0.1:5173/' });
    expect(normalizeBrowserUrl('http://[::1]:5173', self)).toEqual({ kind: 'ok', url: 'http://[::1]:5173/' });
    expect(normalizeBrowserUrl('http://0.0.0.0:5173', self)).toEqual({ kind: 'ok', url: 'http://0.0.0.0:5173/' });
  });

  it('requires the allowlist for other loopback-shaped authorities', () => {
    expect(normalizeBrowserUrl('http://foo.localhost:8080', self)).toEqual({ kind: 'blocked', reason: 'loopback' });
    expect(normalizeBrowserUrl('http://foo.localhost:8080', self, 'foo.localhost')).toEqual({
      kind: 'ok',
      url: 'http://foo.localhost:8080/',
    });
    expect(normalizeBrowserUrl('http://localtest.me:8080', self)).toEqual({
      kind: 'ok',
      url: 'http://localtest.me:8080/',
    });
  });

  it('allows the GUI itself on a non-loopback deployment', () => {
    const origin = 'https://harness.example.com';
    expect(normalizeBrowserUrl('https://harness.example.com/page', origin)).toEqual({
      kind: 'ok',
      url: 'https://harness.example.com/page',
    });
  });

  it('decides loopback sandbox allowance and harness port', () => {
    expect(harnessPortOf('http://127.0.0.1:3480')).toBe(3480);
    expect(harnessPortOf('not an origin')).toBeUndefined();
    expect(isAllowedLoopbackUrl('http://127.0.0.1:5173', '', 3480)).toBe(true);
    expect(isAllowedLoopbackUrl('http://127.0.0.1:3480', '', 3480)).toBe(false);
    expect(isAllowedLoopbackUrl('http://foo.localhost:8080', 'foo.localhost', 3480)).toBe(true);
    expect(isAllowedLoopbackUrl('http://localtest.me:8080', 'localtest.me', 3480)).toBe(false);
    expect(isAllowedLoopbackUrl('https://example.com', '', 3480)).toBe(false);
    expect(isAllowedLoopbackUrl('not a url', '', 3480)).toBe(false);
  });
});
