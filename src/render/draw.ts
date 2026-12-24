/** 手绘质感绘制工具：抖动描边、水彩晕染、蜡笔排线、软光晕、纸张颗粒。全部原创代码绘制。 */
import { rgba } from './palette';

export type Ctx = CanvasRenderingContext2D;
export type Pt = [number, number];

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rr(rng: Rng, a: number, b: number): number {
  return a + (b - a) * rng();
}

export function jitterPts(pts: Pt[], amp: number, rng: Rng, closed = false): Pt[] {
  return pts.map(([x, y], i) => {
    // 首尾点在闭合路径上使用相同偏移，避免接缝错位
    if (closed && i === pts.length - 1 && pts.length > 2) return pts[0];
    return [x + rr(rng, -amp, amp), y + rr(rng, -amp, amp)];
  });
}

export function smoothThrough(ctx: Ctx, pts: Pt[], closed = false): void {
  const n = pts.length;
  if (n === 0) return;
  if (n === 1) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    return;
  }
  if (closed) {
    const mid0: Pt = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2];
    ctx.moveTo(mid0[0], mid0[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    const last = pts[n - 1];
    ctx.lineTo(last[0], last[1]);
  }
}

/** 抖动闭合圆润色块（水彩/石头/土坡）。 */
export function blobPts(cx: number, cy: number, rx: number, ry: number, rng: Rng, wobble = 0.07, n = 12, rot = 0): Pt[] {
  const pts: Pt[] = [];
  const off = rng() * Math.PI * 2;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * Math.PI * 2;
    const k = 1 + rr(rng, -wobble, wobble);
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    pts.push([cx + x * cr - y * sr, cy + x * sr + y * cr]);
  }
  return pts;
}

export interface ShapeOpts {
  fill?: string | CanvasGradient;
  stroke?: string;
  lineWidth?: number;
  closed?: boolean;
  jitter?: number;
  rng?: Rng;
  alpha?: number;
}

/** 填充 + 手绘描边（描边带轻微抖动与二次笔触）。 */
export function shape(ctx: Ctx, pts: Pt[], o: ShapeOpts = {}): void {
  const closed = o.closed !== false;
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  ctx.beginPath();
  smoothThrough(ctx, pts, closed);
  if (o.fill) {
    ctx.fillStyle = o.fill;
    ctx.fill();
  }
  ctx.restore();
  if (o.stroke) {
    inkStroke(ctx, pts, o.stroke, o.lineWidth ?? 3, closed, o.jitter ?? 0, o.rng, o.alpha);
  }
}

/** 手绘墨线：主笔 + 轻微错位的淡笔，形成铅笔/毛笔的松弛感。 */
export function inkStroke(
  ctx: Ctx,
  pts: Pt[],
  color: string,
  width = 3,
  closed = false,
  jitter = 0,
  rng?: Rng,
  alpha = 1,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  const p1 = jitter && rng ? jitterPts(pts, jitter, rng, closed) : pts;
  ctx.lineWidth = width;
  ctx.beginPath();
  smoothThrough(ctx, p1, closed);
  ctx.stroke();
  if (jitter && rng) {
    const p2 = jitterPts(pts, jitter * 1.3, rng, closed);
    ctx.globalAlpha = alpha * 0.45;
    ctx.lineWidth = Math.max(1, width * 0.55);
    ctx.beginPath();
    smoothThrough(ctx, p2, closed);
    ctx.stroke();
  }
  ctx.restore();
}

/** 单条手绘线（草、木纹、海波、绳子）。 */
export function inkLine(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, color: string, width: number, rng?: Rng, jitter = 1.2): void {
  const pts: Pt[] = [
    [x1, y1],
    [(x1 + x2) / 2 + (rng ? rr(rng, -jitter, jitter) * 2 : 0), (y1 + y2) / 2 + (rng ? rr(rng, -jitter, jitter) * 2 : 0)],
    [x2, y2],
  ];
  inkStroke(ctx, pts, color, width, false, jitter, rng, 1);
}

/**
 * 软光晕（径向渐变圆）—— 用按颜色缓存的 128px 精灵 drawImage 实现。
 * 视觉与径向渐变一致，但避免每帧 createRadialGradient + 大片 fillRect（软件光栅/低端设备友好）。
 */
const GLOW_SPRITES = new Map<string, HTMLCanvasElement>();

function glowSprite(color: string): HTMLCanvasElement {
  let sp = GLOW_SPRITES.get(color);
  if (sp) return sp;
  sp = document.createElement('canvas');
  sp.width = 128;
  sp.height = 128;
  const g = sp.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, rgba(color, 1));
  grad.addColorStop(0.55, rgba(color, 0.5));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  GLOW_SPRITES.set(color, sp);
  return sp;
}

export function wash(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number, mode: GlobalCompositeOperation = 'source-over'): void {
  if (r <= 0 || alpha <= 0) return;
  const sp = glowSprite(color);
  ctx.save();
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sp, x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

/** 压扁的软光晕（地面/水面的椭圆反光）。 */
export function ellipseWash(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  rot = 0,
  mode: GlobalCompositeOperation = 'source-over',
): void {
  if (rx <= 0 || ry <= 0 || alpha <= 0) return;
  const sp = glowSprite(color);
  ctx.save();
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, ry / rx);
  ctx.drawImage(sp, -rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

/** 蜡笔/铅笔排线（在一个矩形区域里撒短线，需配合 clip 使用）。 */
export function hatch(ctx: Ctx, x: number, y: number, w: number, h: number, n: number, color: string, rng: Rng, alpha = 0.2, angle = -0.9, len = 16, width = 1.6): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const cx = x + rng() * w;
    const cy = y + rng() * h;
    const l = rr(rng, len * 0.5, len * 1.3);
    const a = angle + rr(rng, -0.25, 0.25);
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * l * 0.5, cy - Math.sin(a) * l * 0.5);
    ctx.lineTo(cx + Math.cos(a) * l * 0.5, cy + Math.sin(a) * l * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** 四角小星光。 */
export function star4(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1, rot = 0): void {
  if (r <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  const inner = r * 0.3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : inner;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function heart(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.9);
  ctx.bezierCurveTo(-r * 1.5, -r * 0.2, -r * 0.7, -r * 1.2, 0, -r * 0.4);
  ctx.bezierCurveTo(r * 0.7, -r * 1.2, r * 1.5, -r * 0.2, 0, r * 0.9);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** 音符（♪ / ♫）。 */
export function noteGlyph(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1, double = false): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.22);
  ctx.lineCap = 'round';
  const drawOne = (ox: number, oy: number) => {
    ctx.beginPath();
    ctx.ellipse(ox, oy, r * 0.52, r * 0.38, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ox + r * 0.45, oy - r * 0.1);
    ctx.lineTo(ox + r * 0.45, oy - r * 2.1);
    ctx.stroke();
  };
  drawOne(0, 0);
  if (double) {
    drawOne(r * 1.5, -r * 0.25);
    ctx.beginPath();
    ctx.moveTo(r * 0.45, -r * 2.1);
    ctx.lineTo(r * 1.95, -r * 2.35);
    ctx.stroke();
  }
  ctx.restore();
}

/** 圆角矩形路径。 */
export function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** 椭圆路径 + 填充/描边。 */
export function ellipse(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill?: string | CanvasGradient,
  stroke?: string,
  lineWidth = 3,
  rot = 0,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

export function textFont(size: number, weight: number | string = 600, hand = false): string {
  const family = hand
    ? '"Kaiti SC", "STKaiti", "KaiTi", "Kaiti TC", "PingFang SC", "Hiragino Sans GB", serif'
    : '"Yuanti SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
  return `${weight} ${size}px ${family}`;
}

/** 生成纸张颗粒贴图（灰度噪声 + 纤维，乘以底色 → 绘本纸感）。 */
export function makeGrainCanvas(size = 256, seed = 20261225): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const rng = mulberry32(seed);
  for (let i = 0; i < size * size; i++) {
    // 以 236 为底，向下波动（multiply 后只有轻微变暗，不会脏）
    const n = rng();
    const v = 214 + n * 41 - (rng() < 0.02 ? 46 * rng() : 0);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v - 2;
    img.data[i * 4 + 2] = v - 5;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // 纸纤维
  g.globalAlpha = 0.12;
  g.strokeStyle = '#8c7a66';
  g.lineWidth = 0.8;
  for (let i = 0; i < 70; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const l = 4 + rng() * 14;
    const a = rng() * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rng() - 0.5) * 4, y + Math.sin(a) * l * 0.5 + (rng() - 0.5) * 4, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

/** 透明底纸纹颗粒（深浅小点 + 纤维）：直接以 source-over 叠在画面上，替代整屏 multiply。 */
export function makeGrainTile(size = 256, seed = 20261225): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const rng = mulberry32(seed);
  for (let i = 0; i < size * size; i++) {
    const r = rng();
    let v = 0;
    let a = 0;
    let cr = 60;
    let cg = 42;
    let cb = 26;
    if (r < 0.42) {
      // 暗点
      v = rng();
      a = 6 + v * 22;
    } else if (r > 0.82) {
      // 亮点（奶油高光）
      v = rng();
      a = 4 + v * 16;
      cr = 255;
      cg = 244;
      cb = 222;
    }
    img.data[i * 4] = cr;
    img.data[i * 4 + 1] = cg;
    img.data[i * 4 + 2] = cb;
    img.data[i * 4 + 3] = a;
  }
  g.putImageData(img, 0, 0);
  // 纸纤维
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const l = 5 + rng() * 16;
    const a = rng() * Math.PI;
    g.strokeStyle = rng() < 0.55 ? 'rgba(70,50,32,0.085)' : 'rgba(255,246,228,0.09)';
    g.lineWidth = 0.8 + rng() * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rng() - 0.5) * 5, y + Math.sin(a) * l * 0.5 + (rng() - 0.5) * 5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

/** 软圆 sprite（烟/白气/光尘/光晕通用），返回 canvas 便于 drawImage。 */
export function makePuffSprite(size: number, color: string, hard = 0.0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, rgba(color, 0.95));
  grad.addColorStop(Math.max(0.01, hard), rgba(color, 0.7));
  grad.addColorStop(0.6, rgba(color, 0.28));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

/** 压扁的椭圆影子。 */
export function groundShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, alpha = 0.28): void {
  ellipseWash(ctx, x, y, rx, ry, color, alpha);
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOut(t: number): number {
  const k = clamp(t, 0, 1);
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

export function easeOutBack(t: number): number {
  const k = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
