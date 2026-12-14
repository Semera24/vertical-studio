import { describe, expect, it } from 'vitest';
import { median, performanceMarkdown, verdict, ZBOOK_TARGET_S, type BenchRunRow, type MachineInfo } from '../src/bench/report';

const row = (run: number, exportS: number): BenchRunRow => ({ run, exportS, bytes: 8e6, frames: 900, framesPerS: 900 / exportS, peakHeapMB: 80 });
const machine: MachineInfo = { date: '2026-12-15', label: 'Test laptop', cpu: 'Test CPU', cores: 8, ramGB: 16, os: 'Test OS', browser: 'msedge 159', gpu: 'Test GPU' };

describe('benchmark report (Q23)', () => {
  it('uses the 3-minute ZBook target from the requirements', () => {
    expect(ZBOOK_TARGET_S).toBe(180);
  });

  it('median handles odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });

  it('the slowest run decides the verdict', () => {
    expect(verdict([row(1, 10), row(2, 12), row(3, 11)], 30)).toMatchObject({ met: true, worstS: 12, medianS: 11 });
    const slow = verdict([row(1, 10), row(2, 200)], 30);
    expect(slow.met).toBe(false);
    expect(slow.text).toContain('NOT MET');
    expect(verdict([row(1, 180)], 30).met).toBe(false);
  });

  it('never claims the target for no runs or a video shorter than 30 s', () => {
    expect(verdict([], 30)).toMatchObject({ met: false });
    expect(verdict([], 30).text).toContain('Not measured');
    const short = verdict([row(1, 1)], 10);
    expect(short.met).toBe(false);
    expect(short.text).toContain('NOT COMPARABLE');
  });

  it('the markdown names the machine and browser, lists every run and makes no Mac claim', () => {
    const md = performanceMarkdown(machine, 30, [row(1, 9.5), { ...row(2, 10), peakHeapMB: null }], ['log one', 'log two']);
    for (const s of ['2026-12-15', 'Test laptop', 'Test CPU', 'msedge 159', 'Test GPU', '| 1 | 9.50 |', '| 2 | 10.00 | 8.00 | 900 | 90.0 | n/a |', 'MET on this machine', 'log two']) {
      expect(md).toContain(s);
    }
    expect(md).toContain('has not been measured');
    expect(md).not.toMatch(/M1[^\n]*\b(MET|met|meets)\b/);
  });
});
