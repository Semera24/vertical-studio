import { describe, expect, it } from 'vitest';
import {
  CURRENT_PROXY_POLICY,
  decideProxyPolicy,
  isAbove1080p,
  previewUsesProxy,
  PROXY_THRESHOLDS,
} from '../src/media/proxy-policy';

describe('proxy decision rule (Q13)', () => {
  it('uses the proposed thresholds 150 ms and 30 fps', () => {
    expect(PROXY_THRESHOLDS).toEqual({ maxSeek4kMeanMs: 150, minSequentialFps: 30 });
  });

  it('S2 on the ZBook (83.5 ms, 132 fps) makes proxies optional', () => {
    expect(CURRENT_PROXY_POLICY.mode).toBe('optional');
  });

  it('a slow seek or a slow decode makes proxies mandatory', () => {
    expect(decideProxyPolicy({ seek4kMeanMs: 151, sequentialFps: 132 }).mode).toBe('mandatory');
    expect(decideProxyPolicy({ seek4kMeanMs: 80, sequentialFps: 29 }).mode).toBe('mandatory');
    expect(decideProxyPolicy({ seek4kMeanMs: 150, sequentialFps: 30 }).mode).toBe('optional');
  });

  it('only clips above 1080p get proxies, in either orientation', () => {
    expect(isAbove1080p(1920, 1080)).toBe(false);
    expect(isAbove1080p(1080, 1920)).toBe(false);
    expect(isAbove1080p(2160, 3840)).toBe(true);
    expect(isAbove1080p(2560, 1440)).toBe(true);
    const mandatory = decideProxyPolicy({ seek4kMeanMs: 200, sequentialFps: 20 });
    expect(previewUsesProxy(mandatory, 1080, 1920, false)).toBe(false);
    expect(previewUsesProxy(mandatory, 3840, 2160, false)).toBe(true);
    expect(previewUsesProxy(CURRENT_PROXY_POLICY, 3840, 2160, false)).toBe(false);
    expect(previewUsesProxy(CURRENT_PROXY_POLICY, 3840, 2160, true)).toBe(true);
  });
});
