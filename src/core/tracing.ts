/**
 * 描红（书写升级）的纯判定逻辑：不依赖 DOM / Canvas，可单测。
 * 设计原则：宽容 —— 大容差、可乱序、可点画、可代笔；不评分、不惩罚。
 * 坐标统一在 0–100 的方框内（与 content/chars.json 的 strokes 一致）。
 */

export type Pt = readonly [number, number];

export interface TraceSample {
  pts: Pt[];
  length: number;
  /** 短笔画（点、短撇、点画）：允许“点一下”完成。 */
  short: boolean;
}

export interface TraceState {
  charId: string;
  key: string;
  strokes: Pt[][];
  samples: TraceSample[];
  done: boolean[];
  covered: boolean[][];
  active: number | null;
  finished: boolean;
  /** 累计移动事件数（用于 UI 判断“点一下”还是“描”）。 */
  moves: number;
}

export const TRACE_START_TOL = 24;
export const TRACE_TOL = 12;
export const TRACE_COVERAGE = 0.62;
export const TRACE_SAMPLE_STEP = 4;
export const TRACE_SHORT_LEN = 24;

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

/** 把折线按 ~4 单位重采样（保留首尾点）。 */
export function resampleStroke(stroke: Pt[]): TraceSample {
  const pts: Pt[] = [];
  let length = 0;
  if (stroke.length === 0) return { pts, length: 0, short: true };
  pts.push([stroke[0][0], stroke[0][1]]);
  let remaining = TRACE_SAMPLE_STEP;
  for (let i = 1; i < stroke.length; i++) {
    const [x0, y0] = stroke[i - 1];
    const [x1, y1] = stroke[i];
    const seg = dist(x0, y0, x1, y1);
    if (seg === 0) continue;
    length += seg;
    let d = 0;
    while (d + remaining <= seg) {
      d += remaining;
      const t = d / seg;
      pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      remaining = TRACE_SAMPLE_STEP;
    }
    remaining -= seg - d;
  }
  const last = stroke[stroke.length - 1];
  const tail = pts[pts.length - 1];
  if (pts.length === 1 || dist(tail[0], tail[1], last[0], last[1]) > 0.75) {
    pts.push([last[0], last[1]]);
  }
  return { pts, length, short: length <= TRACE_SHORT_LEN };
}

export function createTrace(charId: string, strokes: Pt[][], key: string = charId): TraceState {
  const samples = strokes.map((s) => resampleStroke(s));
  return {
    charId,
    key,
    strokes,
    samples,
    done: strokes.map(() => false),
    covered: samples.map((s) => s.pts.map(() => false)),
    active: null,
    finished: strokes.length === 0,
    moves: 0,
  };
}

export function nextStroke(trace: TraceState): number {
  for (let i = 0; i < trace.done.length; i++) if (!trace.done[i]) return i;
  return -1;
}

export function completedCount(trace: TraceState): number {
  return trace.done.filter(Boolean).length;
}

function nearestUnfinished(trace: TraceState, x: number, y: number): { stroke: number; d: number } {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < trace.samples.length; i++) {
    if (trace.done[i]) continue;
    for (const p of trace.samples[i].pts) {
      const d = dist(x, y, p[0], p[1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { stroke: best, d: bestD };
}

function cover(trace: TraceState, stroke: number, x: number, y: number, tol: number = TRACE_TOL): number {
  const s = trace.samples[stroke];
  const cov = trace.covered[stroke];
  if (!s || !cov) return 0;
  let hit = 0;
  for (let i = 0; i < s.pts.length; i++) {
    if (cov[i] || dist(x, y, s.pts[i][0], s.pts[i][1]) <= tol) {
      cov[i] = true;
    }
    if (cov[i]) hit += 1;
  }
  return s.pts.length ? hit / s.pts.length : 1;
}

function checkComplete(trace: TraceState, stroke: number, fraction: number): boolean {
  const s = trace.samples[stroke];
  const cov = trace.covered[stroke];
  if (!s || !cov) return true;
  const lastCovered = cov[cov.length - 1];
  if (fraction >= 0.86) return true;
  return fraction >= TRACE_COVERAGE && !!lastCovered;
}

function markDone(trace: TraceState, stroke: number): void {
  trace.done[stroke] = true;
  trace.active = null;
  trace.finished = trace.done.every(Boolean);
}

export interface TraceStepResult {
  /** 当前激活的笔画（按下时确定；松开/完成后为 null）。 */
  stroke: number | null;
  /** 本次事件刚好完成的笔画（没有则 null）。 */
  completed: number | null;
  finished: boolean;
}

/** 指针按下：就近选中一条未完成笔画（允许乱序），点画可直接完成。 */
export function traceDown(trace: TraceState, x: number, y: number): TraceStepResult {
  if (trace.finished) return { stroke: null, completed: null, finished: true };
  const near = nearestUnfinished(trace, x, y);
  if (near.stroke < 0 || near.d > TRACE_START_TOL) {
    trace.active = null;
    return { stroke: null, completed: null, finished: trace.finished };
  }
  trace.active = near.stroke;
  const frac = cover(trace, near.stroke, x, y);
  const s = trace.samples[near.stroke];
  if (s.short && frac >= 0.66) {
    markDone(trace, near.stroke);
    return { stroke: near.stroke, completed: near.stroke, finished: trace.finished };
  }
  if (checkComplete(trace, near.stroke, frac)) {
    markDone(trace, near.stroke);
    return { stroke: near.stroke, completed: near.stroke, finished: trace.finished };
  }
  return { stroke: near.stroke, completed: null, finished: trace.finished };
}

/** 指针移动：给当前笔画“上色”，覆盖足够多即完成。 */
export function traceMove(trace: TraceState, x: number, y: number): TraceStepResult {
  trace.moves += 1;
  if (trace.finished || trace.active === null) return { stroke: trace.active, completed: null, finished: trace.finished };
  const st = trace.active;
  const frac = cover(trace, st, x, y);
  if (checkComplete(trace, st, frac)) {
    markDone(trace, st);
    return { stroke: st, completed: st, finished: trace.finished };
  }
  return { stroke: st, completed: null, finished: trace.finished };
}

/** 指针松开：结束当前笔画（未完成也不清零，已描过的部分保留）。 */
export function traceUp(trace: TraceState): void {
  trace.active = null;
}

/** 字灵代笔：把剩下的笔画全部补完（不惩罚、不区别对待）。 */
export function assistTrace(trace: TraceState): { completed: number[]; finished: boolean } {
  const completed: number[] = [];
  for (let i = 0; i < trace.done.length; i++) {
    if (!trace.done[i]) {
      completed.push(i);
      trace.done[i] = true;
      trace.covered[i] = trace.covered[i].map(() => true);
    }
  }
  trace.active = null;
  trace.finished = true;
  return { completed, finished: true };
}

/** 某一笔当前被“描亮”的比例（渲染已描部分用）。 */
export function strokeCoverage(trace: TraceState, stroke: number): number {
  const cov = trace.covered[stroke];
  if (!cov || cov.length === 0) return 0;
  return cov.filter(Boolean).length / cov.length;
}

/** 进度 0..1（按已完成的“笔画长度 + 覆盖比例”加权）。 */
export function traceProgress(trace: TraceState): number {
  let total = 0;
  let got = 0;
  for (let i = 0; i < trace.samples.length; i++) {
    const w = Math.max(1, trace.samples[i].length);
    total += w;
    got += trace.done[i] ? w : w * strokeCoverage(trace, i);
  }
  return total > 0 ? Math.min(1, got / total) : 1;
}
