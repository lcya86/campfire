/**
 * 描红画布（书写升级）：大目标、宽容判定、可乱序、可点画、可代笔、不评分。
 * 判定逻辑全部在 src/core/tracing.ts（可单测）；这里只负责画出来 & 指针映射。
 */
import { CHARS_BY_ID } from '../content';
import {
  TRACE_COVERAGE,
  assistTrace,
  completedCount,
  createTrace,
  nextStroke,
  resampleStroke,
  strokeCoverage,
  traceDown,
  traceMove,
  traceUp,
  type TraceState,
} from '../core';

const INK = '#3a2a22';
const VIEW = 440;
const PAD = 36;
const BOX = VIEW - PAD * 2;
const BACKING = 880;

export interface TraceCallbacks {
  onProgress: (completed: number, total: number) => void;
  onStroke: () => void;
  onStrokeDone: () => void;
  onFinished: (assisted: boolean) => void;
  onHintChange: (dotHint: boolean) => void;
}

export class TracingView {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private charId: string;
  private trace: TraceState = createTrace('huo', []);
  private raf = 0;
  private t0 = 0;
  private drawing = false;
  private trail: { x: number; y: number }[] = [];
  private finished = false;
  private doneFired = false;
  private finishAt = 0;
  private active = false;
  private dotsOnly = false;
  private finishTimer: number | null = null;
  private lastSampleCount = 0;
  private cb: TraceCallbacks;

  constructor(canvas: HTMLCanvasElement, charId: string, cb: TraceCallbacks) {
    this.canvas = canvas;
    this.charId = charId;
    this.ctx = canvas.getContext('2d')!;
    canvas.width = BACKING;
    canvas.height = BACKING;
    this.cb = cb;
    this.reset();
  }

  reset(): void {
    const ch = CHARS_BY_ID[this.charId as keyof typeof CHARS_BY_ID];
    this.trace = createTrace(this.charId, ch.strokes.map((s) => s.map(([x, y]) => [x, y] as [number, number])), this.charId);
    this.finished = false;
    this.doneFired = false;
    this.drawing = false;
    this.trail = [];
    this.active = false;
    this.dotsOnly = (this.trace.strokes ?? []).every((s) => (resampleStroke(s).short));
    this.cb.onProgress(0, this.trace.strokes.length);
    this.cb.onHintChange(this.dotsOnly);
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.t0 = performance.now();
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onUp);
    const loop = (ms: number) => {
      if (!this.active) return;
      this.draw(ms);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.active = false;
    cancelAnimationFrame(this.raf);
    if (this.finishTimer !== null) window.clearTimeout(this.finishTimer);
    this.finishTimer = null;
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
  }

  /** 字灵帮我写：把剩下的笔画全部补完。 */
  assist(): void {
    if (this.finished || !this.active) return;
    this.drawing = false;
    this.trail = [];
    this.cb.onStroke();
    assistTrace(this.trace);
    this.onProgress();
    this.finish(true);
  }

  private onProgress(): void {
    this.cb.onProgress(completedCount(this.trace), this.trace.strokes.length);
    const nextIdx = nextStroke(this.trace);
    const nextShort = nextIdx >= 0 ? this.trace.samples[nextIdx].short : false;
    this.cb.onHintChange(nextShort || this.dotsOnly);
  }

  private toBox(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const lx = ((e.clientX - r.left) / r.width) * VIEW;
    const ly = ((e.clientY - r.top) / r.height) * VIEW;
    return [((lx - PAD) / BOX) * 100, ((ly - PAD) / BOX) * 100];
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.active || this.finished) return;
    e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const [x, y] = this.toBox(e);
    this.drawing = true;
    this.trail = [{ x, y }];
    const r = traceDown(this.trace, x, y);
    if (r.stroke !== null) this.cb.onStroke();
    if (r.completed !== null) {
      this.cb.onStrokeDone();
      this.onProgress();
    }
    if (r.finished) this.finish(false);
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.active || !this.drawing || this.finished) return;
    e.preventDefault();
    const [x, y] = this.toBox(e);
    this.trail.push({ x, y });
    if (this.trail.length > 26) this.trail.shift();
    const r = traceMove(this.trace, x, y);
    if (r.completed !== null) {
      this.cb.onStrokeDone();
      this.onProgress();
    }
    if (r.finished) this.finish(false);
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.drawing) return;
    e.preventDefault();
    this.drawing = false;
    this.trail = [];
    traceUp(this.trace);
  };

  private finish(assisted: boolean): void {
    if (this.finished) return;
    this.finished = true;
    this.drawing = false;
    this.finishAt = performance.now();
    this.cb.onStrokeDone();
    if (this.finishTimer !== null) window.clearTimeout(this.finishTimer);
    this.finishTimer = window.setTimeout(() => {
      if (this.doneFired) return;
      this.doneFired = true;
      this.cb.onFinished(assisted);
    }, assisted ? 900 : 820);
  }

  /* ------------------------------ 绘制 ------------------------------ */

  private draw(ms: number): void {
    const ctx = this.ctx;
    const t = (ms - this.t0) / 1000;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    // 底：奶油纸卡片
    ctx.clearRect(0, 0, VIEW, VIEW);
    const bg = ctx.createLinearGradient(0, 0, 0, VIEW);
    bg.addColorStop(0, '#fffaf0');
    bg.addColorStop(1, '#f9ecd4');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(0, 0, VIEW, VIEW, 24);
    ctx.fill();
    // 纸张颗粒（轻）
    ctx.save();
    ctx.globalAlpha = 0.5;
    const rng = (() => {
      let a = 99;
      return () => {
        a = (a * 16807) % 2147483647;
        return a / 2147483647;
      };
    })();
    ctx.strokeStyle = 'rgba(150,120,80,0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 70; i++) {
      const x = rng() * VIEW;
      const y = rng() * VIEW;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng() * 14 - 7, y + rng() * 6 - 3);
      ctx.stroke();
    }
    ctx.restore();

    // 米字格
    ctx.save();
    ctx.strokeStyle = 'rgba(190,120,104,0.34)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 9]);
    ctx.beginPath();
    ctx.moveTo(VIEW / 2, PAD - 6);
    ctx.lineTo(VIEW / 2, VIEW - PAD + 6);
    ctx.moveTo(PAD - 6, VIEW / 2);
    ctx.lineTo(VIEW - PAD + 6, VIEW / 2);
    ctx.moveTo(PAD - 6, PAD - 6);
    ctx.lineTo(VIEW - PAD + 6, VIEW - PAD + 6);
    ctx.moveTo(VIEW - PAD + 6, PAD - 6);
    ctx.lineTo(PAD - 6, VIEW - PAD + 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(190,120,104,0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(PAD - 10, PAD - 10, BOX + 20, BOX + 20, 20);
    ctx.stroke();
    ctx.restore();

    const next = nextStroke(this.trace);
    const toX = (x: number) => PAD + (x / 100) * BOX;
    const toY = (y: number) => PAD + (y / 100) * BOX;

    // 1) 底字（浅色字帖）
    for (let i = 0; i < this.trace.strokes.length; i++) {
      const s = resampleStroke(this.trace.strokes[i]);
      if (s.pts.length < 2) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = this.trace.done[i] ? 'rgba(58,42,34,0.16)' : 'rgba(196,160,112,0.6)';
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(toX(s.pts[0][0]), toY(s.pts[0][1]));
      for (let k = 1; k < s.pts.length; k++) ctx.lineTo(toX(s.pts[k][0]), toY(s.pts[k][1]));
      ctx.stroke();
      ctx.restore();
    }

    // 2) 下一笔引导（虚线 + 移动的亮笔尖）
    if (!this.finished && next >= 0) {
      const s = this.trace.samples[next];
      // 外发光
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,170,60,0.32)';
      ctx.lineWidth = 26;
      ctx.beginPath();
      ctx.moveTo(toX(s.pts[0][0]), toY(s.pts[0][1]));
      for (let k = 1; k < s.pts.length; k++) ctx.lineTo(toX(s.pts[k][0]), toY(s.pts[k][1]));
      ctx.stroke();
      ctx.strokeStyle = '#ff9a34';
      ctx.lineWidth = 5;
      ctx.setLineDash([13, 13]);
      ctx.lineDashOffset = -t * 34;
      ctx.beginPath();
      ctx.moveTo(toX(s.pts[0][0]), toY(s.pts[0][1]));
      for (let k = 1; k < s.pts.length; k++) ctx.lineTo(toX(s.pts[k][0]), toY(s.pts[k][1]));
      ctx.stroke();
      ctx.setLineDash([]);
      // 起点圆环
      const sx = toX(s.pts[0][0]);
      const sy = toY(s.pts[0][1]);
      const pulse = 1 + 0.16 * Math.sin(t * 6);
      ctx.strokeStyle = '#e2603f';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 13 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff3d4';
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      // 沿路径滑动的亮笔尖
      const total = s.pts.length;
      // rAF 时间戳可能略早于 start() 里记录的 t0 → 对负数取正模，避免索引 -1
      const pos = (((t * 0.55) % 1) + 1) % 1;
      const fi = Math.max(0, Math.min(total - 1, Math.floor(pos * (total - 1))));
      const fp = s.pts[fi];
      const gx = toX(fp[0]);
      const gy = toY(fp[1]);
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 26);
      g.addColorStop(0, 'rgba(255,240,190,0.95)');
      g.addColorStop(0.4, 'rgba(255,190,90,0.55)');
      g.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(gx - 26, gy - 26, 52, 52);
      ctx.fillStyle = '#fff6dd';
      ctx.strokeStyle = '#e2603f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(gx, gy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3) 已描亮的部分（覆盖在底字上，暖色光晕 + 墨色笔画）
    for (let i = 0; i < this.trace.strokes.length; i++) {
      const s = this.trace.samples[i];
      const cov = this.trace.covered[i];
      const done = this.trace.done[i];
      if (!cov.some(Boolean)) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const drawSegs = () => {
        ctx.beginPath();
        let pen = false;
        for (let k = 1; k < s.pts.length; k++) {
          const on = done || cov[k] || cov[k - 1];
          if (on) {
            if (!pen) {
              ctx.moveTo(toX(s.pts[k - 1][0]), toY(s.pts[k - 1][1]));
              pen = true;
            }
            ctx.lineTo(toX(s.pts[k][0]), toY(s.pts[k][1]));
          } else pen = false;
        }
        ctx.stroke();
      };
      // 暖色光晕
      ctx.strokeStyle = 'rgba(255,176,70,0.5)';
      ctx.lineWidth = 30;
      drawSegs();
      // 墨色
      ctx.strokeStyle = INK;
      ctx.lineWidth = 16;
      drawSegs();
      // 笔画高光
      ctx.strokeStyle = 'rgba(255,224,170,0.35)';
      ctx.lineWidth = 4;
      ctx.translate(-2, -3);
      drawSegs();
      ctx.restore();
      if (done) {
        const end = s.pts[s.pts.length - 1];
        this.drawStar(ctx, toX(end[0]) + 4, toY(end[1]) - 4, 10, '#ffd27a', 0.9, 0.2 + i);
      }
    }

    // 4) 正在描的笔迹光带
    if (this.drawing && this.trail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,180,70,0.55)';
      ctx.lineWidth = 26;
      ctx.beginPath();
      this.trail.forEach((p, i) => (i === 0 ? ctx.moveTo(toX(p.x), toY(p.y)) : ctx.lineTo(toX(p.x), toY(p.y))));
      ctx.stroke();
      ctx.restore();
    }

    // 5) 笔画进度点
    const total = this.trace.strokes.length;
    for (let i = 0; i < total; i++) {
      const cx = VIEW / 2 - ((total - 1) * 22) / 2 + i * 22;
      const cy = VIEW - 16;
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = this.trace.done[i] ? '#ff9a34' : 'rgba(150,120,90,0.28)';
      ctx.fill();
    }

    // 6) 完成时的星光
    if (this.finished) {
      const ft = (ms - this.finishAt) / 1000;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + ft;
        const rr = 110 + Math.sin(i * 2.1) * 34 + ft * 26;
        this.drawStar(ctx, VIEW / 2 + Math.cos(a) * rr, VIEW / 2 + Math.sin(a) * rr * 0.86, 9 + (i % 3) * 3, i % 2 ? '#ffe08a' : '#ffb0a0', Math.max(0, 0.95 - ft * 0.7), a);
      }
      // 完整字的金边
      ctx.save();
      ctx.globalAlpha = Math.max(0, 0.7 - (1 - Math.min(1, ft / 0.5)) * 0.5);
      ctx.strokeStyle = '#ffcf6a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(PAD - 16, PAD - 16, BOX + 32, BOX + 32, 24);
      ctx.stroke();
      ctx.restore();
    }
    void TRACE_COVERAGE;
    void strokeCoverage;
    void this.lastSampleCount;
  }

  private drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number, rot: number): void {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.3;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
