// Proxy decision rule from Q13 (docs/s2-findings.md).
//
// PROPOSED THRESHOLDS: these numbers were proposed by the user in the Q10–Q24
// task list (2026-12-15). They are not measured limits; change them here if real
// phone clips or the Mac show otherwise.

export interface DecodeMeasurements {
  /** Average random seek on a 4K clip, in milliseconds. */
  seek4kMeanMs: number;
  /** Sequential decode + draw rate, frames per second. */
  sequentialFps: number;
}

export interface ProxyThresholds {
  maxSeek4kMeanMs: number;
  minSequentialFps: number;
}

/** Proposed by the user (Q13); not measured limits. */
export const PROXY_THRESHOLDS: ProxyThresholds = { maxSeek4kMeanMs: 150, minSequentialFps: 30 };

/** Measured by S2 on the ZBook (Windows 11, Chromium 156), synthetic clips. */
export const S2_ZBOOK_MEASUREMENTS: DecodeMeasurements = { seek4kMeanMs: 83.5, sequentialFps: 132 };

export type ProxyMode = 'mandatory' | 'optional';

export interface ProxyPolicy {
  mode: ProxyMode;
  /** Plain-language reason, for status and diagnostics. */
  reason: string;
}

export function decideProxyPolicy(m: DecodeMeasurements, t: ProxyThresholds = PROXY_THRESHOLDS): ProxyPolicy {
  const reasons: string[] = [];
  if (m.seek4kMeanMs > t.maxSeek4kMeanMs) reasons.push(`4K seek ${m.seek4kMeanMs} ms is above ${t.maxSeek4kMeanMs} ms`);
  if (m.sequentialFps < t.minSequentialFps) reasons.push(`sequential decode ${m.sequentialFps} fps is below ${t.minSequentialFps} fps`);
  if (reasons.length > 0) {
    return { mode: 'mandatory', reason: `Proxies are required: ${reasons.join('; ')}.` };
  }
  return {
    mode: 'optional',
    reason: `Proxies are optional: 4K seek ${m.seek4kMeanMs} ms ≤ ${t.maxSeek4kMeanMs} ms and decode ${m.sequentialFps} fps ≥ ${t.minSequentialFps} fps.`,
  };
}

/** Clips taller or wider than 1080p (in either orientation) are "above 1080p". */
export function isAbove1080p(width: number, height: number): boolean {
  return Math.min(width, height) > 1080 || Math.max(width, height) > 1920;
}

/**
 * Whether preview should use a proxy for this clip. In both modes only clips
 * above 1080p get proxies; in 'optional' mode the user's setting decides.
 */
export function previewUsesProxy(policy: ProxyPolicy, width: number, height: number, proxySettingOn: boolean): boolean {
  if (!isAbove1080p(width, height)) return false;
  return policy.mode === 'mandatory' || proxySettingOn;
}

/** The policy for this build: from the S2 numbers recorded on the ZBook. */
export const CURRENT_PROXY_POLICY: ProxyPolicy = decideProxyPolicy(S2_ZBOOK_MEASUREMENTS);
