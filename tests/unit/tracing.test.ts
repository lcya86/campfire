import { describe, expect, it } from 'vitest';
import { CHARS_BY_ID } from '../../src/content';
import {
  TRACE_START_TOL,
  assistTrace,
  completedCount,
  createTrace,
  nextStroke,
  resampleStroke,
  strokeCoverage,
  traceDown,
  traceMove,
  traceProgress,
  traceUp,
  type Pt,
  type TraceState,
} from '../../src/core';

const HUO = CHARS_BY_ID.huo.strokes as Pt[][];
const MU = CHARS_BY_ID.mu.strokes as Pt[][];
const NUAN = CHARS_BY_ID.nuan.strokes as Pt[][];

/** 沿着一笔的所有采样点“描”过去（可带抖动），模拟孩子拖鼠标/手指。 */
function traceStroke(trace: TraceState, stroke: number, jitter = 0): number | null {
  const s = resampleStroke(trace.strokes[stroke]);
  let completed: number | null = null;
  const first = s.pts[0];
  let r = traceDown(trace, first[0] + jitter, first[1] - jitter);
  if (r.completed !== null) completed = r.completed;
  for (const p of s.pts) {
    r = traceMove(trace, p[0] + jitter, p[1] + jitter);
    if (r.completed !== null) completed = r.completed;
    if (r.finished) break;
  }
  traceUp(trace);
  return completed;
}

describe('描红判定（纯逻辑，宽容、可乱序、可代笔）', () => {
  it('重采样：每笔按 ~4 单位采样，点/短撇标记为 short', () => {
    const dot = resampleStroke(HUO[0]);
    expect(dot.short).toBe(true);
    expect(dot.pts.length).toBeGreaterThanOrEqual(3);
    const long = resampleStroke(MU[1]);
    expect(long.short).toBe(false);
    expect(long.pts[0]).toEqual([50, 8]);
    expect(long.pts[long.pts.length - 1]).toEqual([50, 92]);
  });

  it('创建描红状态：笔画数、未完成、下一笔为第 0 笔', () => {
    const t = createTrace('huo', HUO);
    expect(t.samples.length).toBe(4);
    expect(t.finished).toBe(false);
    expect(completedCount(t)).toBe(0);
    expect(nextStroke(t)).toBe(0);
    expect(traceProgress(t)).toBe(0);
  });

  it('顺着第一笔描过去（带 ±4 抖动）就能完成该笔', () => {
    const t = createTrace('shui', CHARS_BY_ID.shui.strokes as Pt[][]);
    const c = traceStroke(t, 0, 4);
    expect(c).toBe(0);
    expect(t.done[0]).toBe(true);
    expect(t.finished).toBe(false);
    expect(nextStroke(t)).toBe(1);
    expect(traceProgress(t)).toBeGreaterThan(0);
  });

  it('可以乱序描：先描第 3 笔也接受', () => {
    const t = createTrace('huo', HUO);
    const c = traceStroke(t, 2);
    expect(c).toBe(2);
    expect(t.done).toEqual([false, false, true, false]);
    // 再描第 0 笔（点画）：点一下就完成
    const sp = resampleStroke(t.strokes[0]).pts;
    const mid = sp[Math.floor(sp.length / 2)];
    const r = traceDown(t, mid[0], mid[1]);
    expect(r.completed).toBe(0);
    expect(t.done[0]).toBe(true);
  });

  it('点画（点/短撇）在笔画中间“点一下”即可完成', () => {
    const t = createTrace('huo', HUO);
    const sp = resampleStroke(t.strokes[1]).pts;
    const mid = sp[Math.floor(sp.length / 2)];
    const r = traceDown(t, mid[0], mid[1]);
    expect(r.completed).toBe(1);
    traceUp(t);
    expect(t.done[1]).toBe(true);
  });

  it('离笔画很远的地方乱划：不激活、不完成、不崩溃', () => {
    const t = createTrace('mu', MU);
    const r0 = traceDown(t, 2, 2);
    expect(r0.stroke).toBeNull();
    for (let i = 0; i < 30; i++) {
      const r = traceMove(t, 2 + i * 0.5, 3);
      expect(r.completed).toBeNull();
    }
    traceUp(t);
    expect(completedCount(t)).toBe(0);
    expect(t.finished).toBe(false);
    // 恰好比起点容差远一点：也不激活
    expect(traceDown(t, 5, 5).stroke).toBeNull();
    void TRACE_START_TOL;
  });

  it('只描了开头一小段（不到 62%）：不完成，但已描进度被保留', () => {
    const t = createTrace('mu', MU);
    const s = resampleStroke(t.strokes[0]);
    const cut = Math.floor(s.pts.length * 0.35);
    traceDown(t, s.pts[0][0], s.pts[0][1]);
    for (let i = 1; i <= cut; i++) traceMove(t, s.pts[i][0], s.pts[i][1]);
    traceUp(t);
    expect(t.done[0]).toBe(false);
    expect(strokeCoverage(t, 0)).toBeGreaterThan(0.2);
    expect(strokeCoverage(t, 0)).toBeLessThan(0.6);
    // 接着从 35% 描到结尾 → 完成
    traceDown(t, s.pts[cut][0], s.pts[cut][1]);
    let completed: number | null = null;
    for (let i = cut + 1; i < s.pts.length; i++) {
      const r = traceMove(t, s.pts[i][0], s.pts[i][1]);
      if (r.completed !== null) completed = r.completed;
    }
    traceUp(t);
    expect(completed).toBe(0);
    expect(t.done[0]).toBe(true);
  });

  it('描完「火」全部 4 笔 → finished，进度 1，之后移动无效', () => {
    const t = createTrace('huo', HUO);
    for (let i = 0; i < 4; i++) {
      expect(traceStroke(t, i)).toBe(i);
    }
    expect(t.finished).toBe(true);
    expect(completedCount(t)).toBe(4);
    expect(traceProgress(t)).toBe(1);
    expect(nextStroke(t)).toBe(-1);
    const r = traceMove(t, 50, 50);
    expect(r.completed).toBeNull();
    expect(t.finished).toBe(true);
    expect(traceDown(t, 50, 50).finished).toBe(true);
  });

  it('字灵代笔：把剩下的笔画全部补完（已描过的不会重复计入）', () => {
    const t = createTrace('mu', MU);
    traceStroke(t, 0);
    const res = assistTrace(t);
    expect(res.completed).toEqual([1, 2, 3]);
    expect(res.finished).toBe(true);
    expect(t.finished).toBe(true);
    expect(traceProgress(t)).toBe(1);
    // 再调用一次：没有新完成
    expect(assistTrace(t).completed).toEqual([]);
  });

  it('进度随描画单调增加（同一状态不会倒退）', () => {
    const t = createTrace('nuan', NUAN);
    let prev = 0;
    for (let i = 0; i < 6; i++) {
      traceStroke(t, i);
      const p = traceProgress(t);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    expect(t.done.slice(0, 6)).toEqual([true, true, true, true, true, true]);
    expect(t.finished).toBe(false);
  });

  it('「暖」13 笔：可全部描完，且有可用的代笔兜底', () => {
    const t = createTrace('nuan', NUAN);
    expect(t.samples.length).toBe(13);
    assistTrace(t);
    expect(t.finished).toBe(true);
    expect(completedCount(t)).toBe(13);
  });
});
