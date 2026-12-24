/**
 * 动态道具与光效：海面波光、火塘/篝火、泉眼流水、码头灯、石径/石灯、纸人/彩旗、小船、字灵与提示、气泡、需求小图标。
 * 这些函数逐帧调用，依赖 stage 统一做相机/暖度/质量处理；坐标全部为逻辑坐标（1280×720）。
 */
import {
  blobPts,
  clamp,
  ellipse,
  ellipseWash,
  groundShadow,
  heart,
  inkLine,
  inkStroke,
  lerp,
  mulberry32,
  noteGlyph,
  roundRectPath,
  shape,
  smoothThrough,
  star4,
  wash,
  type Ctx,
  type Pt,
  type Rng,
} from './draw';
import { rgba, type Palette } from './palette';
import { dockTop } from './background';

export const FIRE = { x: 610, y: 594 };
export const SPRING = { spout: [840, 512] as Pt, basin: [852, 565] as Pt };
export const LAMP = { x: 1140, y: 372 };
export const STONE_LANTERN = { x: 918, y: 646 };
export const CRATE_TOP = { x: 296, y: 600 };

/* ------------------------------------------------------------------ */
/* 海面波光                                                            */
/* ------------------------------------------------------------------ */

export function drawSeaShimmer(ctx: Ctx, t: number, warmth: number, p: Palette, quality: number): void {
  // 海面高光波纹（只画在海面区域；陆地会盖住）
  ctx.save();
  ctx.lineCap = 'round';
  const lines = quality >= 2 ? 10 : 6;
  for (let i = 0; i < lines; i++) {
    const y = 392 + i * 22 + Math.sin(t * 0.5 + i) * 2;
    const speed = 6 + (i % 4) * 3;
    const x = ((i * 173 + t * speed) % 1500) - 120;
    const len = 56 + (i % 5) * 26;
    ctx.globalAlpha = 0.16 + 0.1 * Math.sin(t * 0.8 + i * 1.7) + warmth * 0.1;
    ctx.strokeStyle = i % 2 ? p.seaSpark : p.seaLine;
    ctx.lineWidth = 2 + (i % 3) * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y - 4 - (i % 2) * 2, x + len, y);
    ctx.stroke();
  }
  // 太阳落在海面的碎光（在右侧，避开陆地）
  const spark = quality >= 2 ? 10 : 5;
  for (let i = 0; i < spark; i++) {
    const ph = (t * 0.7 + i * 0.37) % 1;
    const yy = 372 + ((i * 71) % 300);
    const xx = 1006 + Math.sin(i * 2.3) * (16 + (yy - 356) * 0.12);
    const a = Math.sin(ph * Math.PI) * (0.5 + warmth * 0.4);
    star4(ctx, xx + Math.sin(t * 2 + i) * 3, yy, 3 + (i % 3) * 2.2, p.seaSpark, a, t * 0.4 + i);
  }
  // 细碎水光
  for (let i = 0; i < (quality >= 2 ? 16 : 8); i++) {
    const x = ((i * 197 + t * (4 + (i % 5))) % 1480) - 100;
    const y = 440 + ((i * 83) % 280);
    const a = 0.1 + 0.12 * Math.sin(t * 1.3 + i * 2.1) + warmth * 0.06;
    if (a <= 0) continue;
    ellipse(ctx, x, y, 5 + (i % 3) * 3, 1.4, rgba(p.seaSpark, a));
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 火塘 / 篝火                                                         */
/* ------------------------------------------------------------------ */

function flameShape(ctx: Ctx, cx: number, baseY: number, w: number, h: number, t: number, seed: number, color: string, alpha: number): void {
  const sway = Math.sin(t * 5.2 + seed * 1.7) * w * 0.16 + Math.sin(t * 11 + seed) * w * 0.05;
  const hh = h * (1 + Math.sin(t * 7.3 + seed * 2.1) * 0.07 + Math.sin(t * 15 + seed) * 0.03);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.5, baseY);
  ctx.bezierCurveTo(cx - w * 0.72, baseY - hh * 0.36, cx - w * 0.2 + sway * 0.5, baseY - hh * 0.6, cx + sway, baseY - hh);
  ctx.bezierCurveTo(cx + w * 0.24 + sway * 0.5, baseY - hh * 0.58, cx + w * 0.7, baseY - hh * 0.38, cx + w * 0.5, baseY);
  ctx.quadraticCurveTo(cx, baseY + w * 0.16, cx - w * 0.5, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export interface FireOpts {
  fireLit: boolean;
  campfire: boolean;
  huoTraced: boolean;
  muTraced: boolean;
  /** 0..1：刚点燃时的“轰”放大/闪光，由 stage 的动画值提供。 */
  pop: number;
  p: Palette;
  quality: number;
}

export function drawFire(ctx: Ctx, t: number, o: FireOpts): void {
  const { fireLit, campfire, huoTraced, p } = o;
  if (!fireLit) return;
  const flick = 1 + Math.sin(t * 9.1) * 0.035 + Math.sin(t * 23.3) * 0.02;
  const pop = 1 + o.pop * 0.35;
  const baseR = campfire ? 310 : 196;
  const boost = (huoTraced ? 1.16 : 1) * (campfire && o.muTraced ? 1.08 : 1);
  const r = baseR * boost * flick * pop;

  // 光晕（叠加）—— 暖光扩散到地面、人物和天空
  wash(ctx, FIRE.x, FIRE.y - 34, r, '#ff9c3e', (campfire ? 0.34 : 0.28) + (huoTraced ? 0.06 : 0));
  wash(ctx, FIRE.x, FIRE.y - 26, r * 0.56, '#ffc25a', 0.36 + o.pop * 0.25);
  wash(ctx, FIRE.x, FIRE.y - 18, r * 0.26, '#fff0b8', 0.5 + o.pop * 0.3);
  ellipseWash(ctx, FIRE.x, FIRE.y + 10, r * 1.0, r * 0.36, '#ffb055', 0.3, 0, 'lighter');

  // 火塘里的柴
  ctx.save();
  ctx.translate(FIRE.x, FIRE.y + 2);
  for (const [ox, oy, rot, len] of [
    [-14, 4, 0.32, 40],
    [12, 6, -0.3, 42],
    [0, -2, 0.05, 46],
  ] as [number, number, number, number][]) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(rot);
    shape(ctx, [[-len / 2, -6], [len / 2 - 4, -7], [len / 2, 0], [len / 2 - 4, 7], [-len / 2, 6], [-len / 2 - 4, 0]], {
      fill: '#6b4429',
      closed: true,
      stroke: '#3c261b',
      lineWidth: 2.6,
    });
    ellipse(ctx, len / 2 - 2, 0, 3.6, 5.5, '#8a5a35', '#3c261b', 1.6);
    // 炭火亮边
    inkLine(ctx, -len / 2 + 4, -3, len / 2 - 8, -4, rgba('#ff9a3c', 0.7), 2.2);
    ctx.restore();
  }
  // 通红的炭
  for (let i = 0; i < 5; i++) {
    const ex = -20 + i * 10;
    ellipse(ctx, ex, 6 + (i % 2) * 2, 5, 3, rgba(i % 2 ? '#ff8a2a' : '#ffc04d', 0.9 + 0.1 * Math.sin(t * 4 + i)));
  }
  ctx.restore();

  // 火焰层（外→内）
  const baseY = FIRE.y + 4;
  const s = campfire ? 1.5 : 1.0;
  ctx.save();
  if (campfire) {
    flameShape(ctx, FIRE.x - 44 * s * 0.6, baseY, 34 * s, 64 * s, t, 3.1, '#ff6a26', 0.9);
    flameShape(ctx, FIRE.x + 42 * s * 0.6, baseY, 32 * s, 58 * s, t, 5.3, '#ff6a26', 0.9);
  }
  flameShape(ctx, FIRE.x, baseY, 46 * s, (campfire ? 104 : 64) * s, t, 0.3, '#ff7a2a', 0.95);
  flameShape(ctx, FIRE.x - 17 * s, baseY, 26 * s, 44 * s, t, 2.2, '#ff9a34', 0.92);
  flameShape(ctx, FIRE.x + 18 * s, baseY, 24 * s, 40 * s, t, 4.4, '#ff9a34', 0.92);
  flameShape(ctx, FIRE.x, baseY, 30 * s, (campfire ? 76 : 48) * s, t, 1.1, '#ffc44f', 0.95);
  flameShape(ctx, FIRE.x, baseY, 16 * s, (campfire ? 46 : 28) * s, t, 2.7, '#ffeaa0', 0.95);
  ctx.restore();

  // 描过「火」：金色光边与火星冠
  if (huoTraced) {
    const pulse = 0.55 + 0.25 * Math.sin(t * 2.4);
    for (let i = 0; i < 6; i++) {
      const a = t * 0.5 + (i / 6) * Math.PI * 2;
      const rr2 = (campfire ? 74 : 50) + Math.sin(t * 1.7 + i) * 6;
      star4(ctx, FIRE.x + Math.cos(a) * rr2, FIRE.y - 34 + Math.sin(a) * rr2 * 0.5, 5 + (i % 2) * 2, '#fff0b0', pulse, a);
    }
  }
}

/** 火塘冒出的烟（用软圆 sprite 画，带风偏移）。 */
export function drawSmoke(ctx: Ctx, t: number, campfire: boolean, puff: HTMLCanvasElement, wind = 1): void {
  const n = campfire ? 7 : 5;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const ph = (t * (campfire ? 0.16 : 0.12) + i / n) % 1;
    const rise = ph * (campfire ? 230 : 170);
    const x = FIRE.x + Math.sin(ph * 4 + i * 1.3) * (14 + ph * 28) - ph * 46 * wind + Math.sin(t * 0.8 + i) * 4;
    const y = FIRE.y - 60 - rise;
    const size = (campfire ? 64 : 48) + ph * 76;
    ctx.globalAlpha = Math.sin(Math.min(1, ph * 1.15) * Math.PI) * (campfire ? 0.3 : 0.24);
    ctx.drawImage(puff, x - size / 2, y - size / 2, size, size);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 泉眼流水                                                            */
/* ------------------------------------------------------------------ */

export function drawSpringWater(ctx: Ctx, t: number, waterOut: boolean, traced: boolean, p: Palette): void {
  const [sx, sy] = SPRING.spout;
  const [bx, by] = SPRING.basin;
  if (!waterOut) {
    // 干石盆：一点点期待的小闪光
    const a = 0.25 + 0.15 * Math.sin(t * 2);
    star4(ctx, bx - 4, by - 2, 5, '#e8f4f8', a, t * 0.3);
    return;
  }
  ctx.save();
  // 竹管口的水流（三条错落的波线）
  for (let k = 0; k < 3; k++) {
    const pts: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const x = sx + u * 13 + Math.sin(t * 9 + u * 5 + k * 1.7) * 1.6;
      const y = sy - 1 + u * u * 46;
      pts.push([x, y]);
    }
    inkStroke(ctx, pts, k === 1 ? '#f2fbff' : '#9dd9ef', k === 1 ? 5.5 : 3.8, false, 0.6, undefined, 0.92);
  }
  // 落水点水花
  for (let i = 0; i < 4; i++) {
    const ph = (t * 2.2 + i * 0.25) % 1;
    ellipse(ctx, bx - 8 + (i - 1.5) * 7 + Math.sin(ph * 5 + i) * 3, by - 2 - ph * 9, 2.6, 2, rgba('#eafaff', (1 - ph) * 0.9));
  }
  // 石盆水面
  const water = ctx.createLinearGradient(bx, by - 8, bx, by + 10);
  water.addColorStop(0, '#9fe0f2');
  water.addColorStop(0.5, '#58b2d6');
  water.addColorStop(1, '#2f7fa6');
  ellipse(ctx, bx, by - 2, 34, 10, water);
  // 水面反光与波纹
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.6 + i / 3) % 1;
    ctx.globalAlpha = (1 - ph) * 0.55;
    ctx.strokeStyle = '#e9fbff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(bx, by - 2, 8 + ph * 26, 2.5 + ph * 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  inkStroke(ctx, [[bx - 22, by - 4], [bx - 8, by - 7], [bx + 6, by - 5]], '#f2fdff', 2.6, false, 0.4, undefined, 0.8);
  const tw = 0.5 + 0.4 * Math.sin(t * 2.2);
  star4(ctx, bx + 14, by - 6, 5, '#ffffff', tw, t * 0.4);
  star4(ctx, bx - 16, by - 1, 3.4, '#ffffff', 1 - tw, -t * 0.3);

  if (traced) {
    // 描过「水」：泉眼上方出现一圈闪亮的小水虹
    const pulse = 0.6 + 0.3 * Math.sin(t * 2.1);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      const rr2 = 34 + Math.sin(t * 1.6 + i) * 3;
      const col = i % 2 === 0 ? '#bff0ff' : '#fff2c0';
      star4(ctx, sx + 8 + Math.cos(a) * rr2 * 0.8, sy + 10 + Math.sin(a) * rr2 * 0.72, 4 + (i % 3), col, pulse, a);
    }
    ellipseWash(ctx, bx, by - 4, 66, 22, '#8fe0ff', 0.28, 0, 'lighter');
  }
  ctx.restore();
  void p;
}

/* ------------------------------------------------------------------ */
/* 码头灯                                                              */
/* ------------------------------------------------------------------ */

export function drawLampGlow(ctx: Ctx, t: number, lampLit: boolean, traced: boolean, campfire: boolean, pop: number, p: Palette): void {
  const { x, y } = LAMP;
  if (!lampLit) {
    // 篝火升起后、灯亮之前：轻轻呼吸的“等你来点”微光
    if (campfire) {
      const a = 0.1 + 0.08 * Math.sin(t * 2.4);
      wash(ctx, x, y, 60, '#ffe9a8', a, 'lighter');
      star4(ctx, x + 26, y - 26, 6, '#fff2c0', 0.4 + 0.25 * Math.sin(t * 3), t * 0.5);
    }
    return;
  }
  const flick = 1 + Math.sin(t * 2.1) * 0.025 + Math.sin(t * 7.7) * 0.012;
  const r = (150 + (traced ? 34 : 0)) * flick * (1 + pop * 0.3);
  // 灯泡发亮（叠在预烘焙的灯身上；保持灯骨与描边可见）
  ctx.save();
  const glass = ctx.createRadialGradient(x, y - 3, 2, x, y, 28);
  glass.addColorStop(0, '#fff3cf');
  glass.addColorStop(0.55, '#ffd67f');
  glass.addColorStop(1, 'rgba(255,180,80,0.86)');
  ctx.globalAlpha = 0.78;
  ellipse(ctx, x, y, 19, 23, glass);
  // 灯芯
  ellipse(ctx, x, y + 2, 6.5, 9, rgba('#fffbe8', 0.95));
  ctx.restore();
  // 光晕（柔和，不把灯笼形状冲白）
  wash(ctx, x, y, r, '#ffd27a', 0.3 + pop * 0.22, 'lighter');
  wash(ctx, x, y, r * 0.42, '#fff2c4', 0.28, 'lighter');
  // 向下的光锥（落在栈桥与水面）
  ctx.save();
  const cone = ctx.createLinearGradient(0, y + 10, 0, y + 190);
  cone.addColorStop(0, rgba('#ffe2a0', 0.24));
  cone.addColorStop(0.6, rgba('#ffd27a', 0.09));
  cone.addColorStop(1, rgba('#ffd27a', 0));
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(x - 20, y + 14);
  ctx.lineTo(x + 20, y + 14);
  ctx.lineTo(x + 96, y + 190);
  ctx.lineTo(x - 96, y + 190);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ellipseWash(ctx, x, dockTop(x) + 30, 96, 30, '#ffd27a', 0.32, -0.12, 'lighter');
  // 水面倒影（灯下方的海面碎金）
  const wa = 0.3 + 0.06 * Math.sin(t * 1.8);
  for (let i = 0; i < 6; i++) {
    const yy = 600 + i * 18 + Math.sin(t * 1.4 + i) * 2;
    ellipseWash(ctx, 1150 + Math.sin(i * 1.9 + t * 0.6) * 12, yy, 40 - i * 3, 5, '#ffd98a', wa * (1 - i * 0.11), 0, 'lighter');
  }
  // 围灯飞舞的小光尘
  for (let i = 0; i < 5; i++) {
    const a = t * 0.8 + (i / 5) * Math.PI * 2;
    const rr2 = 38 + Math.sin(t * 1.3 + i * 2) * 8;
    star4(ctx, x + Math.cos(a) * rr2, y + Math.sin(a) * rr2 * 0.7, 3 + (i % 2) * 2, '#fff6d8', 0.55 + 0.3 * Math.sin(t * 3 + i), a);
  }
  if (traced) {
    // 描过「灯」：灯上多一颗亮星 + 双圈光晕
    star4(ctx, x, y, 13 + 3 * Math.sin(t * 2.6), '#fffbe6', 0.7, t * 0.25);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.15 * Math.sin(t * 1.9);
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y, 58, 40, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  void p;
}

/* ------------------------------------------------------------------ */
/* 石径 / 石灯（「石」）                                                */
/* ------------------------------------------------------------------ */

export function drawStones(ctx: Ctx, t: number, ringProg: number, lanternProg: number): void {
  if (ringProg > 0.01) {
    const steps: [number, number, number, number][] = [
      [700, 650, 32, 11],
      [752, 660, 28, 10],
      [798, 668, 26, 9],
    ];
    steps.forEach(([x, y, rx, ry], i) => {
      const k = clamp((ringProg - i * 0.18) / 0.55, 0, 1);
      if (k <= 0) return;
      ctx.save();
      ctx.globalAlpha = k;
      const yy = y + (1 - k) * 10;
      ellipse(ctx, x, yy + 3, rx * 0.92, ry * 0.9, '#6f6a66');
      ellipse(ctx, x, yy, rx * 0.92, ry * 0.92, '#b9b1a3', '#3c2e26', 3);
      ellipse(ctx, x - rx * 0.2, yy - 2, rx * 0.5, ry * 0.4, rgba('#efe6d4', 0.7));
      ellipse(ctx, x + rx * 0.35, yy + 2, rx * 0.25, ry * 0.4, rgba('#7d9a5f', 0.55));
      ctx.restore();
    });
  }
  if (lanternProg > 0.01) {
    const { x, y } = STONE_LANTERN;
    const k = clamp(lanternProg, 0, 1);
    const s = 0.6 + 0.4 * k;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.globalAlpha = k;
    // 底座
    ellipse(ctx, 0, 16, 26, 9, '#8f8c86', '#3c2e26', 3);
    shape(ctx, [[-13, 16], [-10, -8], [10, -8], [13, 16]], { fill: '#b9b1a3', closed: true, stroke: '#3c2e26', lineWidth: 3, jitter: 0.8 });
    // 灯室
    shape(ctx, [[-19, -8], [-17, -36], [17, -36], [19, -8]], { fill: '#a8a196', closed: true, stroke: '#3c2e26', lineWidth: 3, jitter: 0.8 });
    // 窗（暖光）
    const glow = 0.85 + 0.12 * Math.sin(t * 3.1);
    ellipse(ctx, 0, -22, 10, 11, rgba('#ffdf8f', glow), '#3c2e26', 2.2);
    ellipseWash(ctx, 0, -22, 9, 10, '#fff6d0', 0.6);
    // 屋顶
    shape(ctx, [[-26, -35], [-12, -48], [0, -54], [12, -48], [26, -35], [0, -32]], { fill: '#8f8c86', closed: true, stroke: '#3c2e26', lineWidth: 3, jitter: 0.8 });
    ellipse(ctx, 0, -56, 5, 4.5, '#9fae6a', '#3c2e26', 2);
    ctx.restore();
    // 光晕
    wash(ctx, x, y - 22, 86 * k, '#ffd88a', 0.34 * k, 'lighter');
    wash(ctx, x, y - 22, 36 * k, '#fff2c4', 0.4 * k, 'lighter');
    star4(ctx, x + 24, y - 46 + Math.sin(t * 1.8) * 3, 5, '#fff3cc', 0.6 * k, t * 0.4);
  }
}

/* ------------------------------------------------------------------ */
/* 纸人 / 彩旗（「人」）                                                */
/* ------------------------------------------------------------------ */

function paperDoll(ctx: Ctx, x: number, y: number, color: string, s = 1, phase = 0, t = 0): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 2.4 + phase) * 1.6);
  ctx.rotate(Math.sin(t * 1.7 + phase) * 0.05);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  // 手拉手的“纸链”身体
  ctx.beginPath();
  ctx.moveTo(-13, 6);
  ctx.quadraticCurveTo(-17, -2, -9, -6);
  ctx.arc(0, -22, 9, Math.PI * 0.82, Math.PI * 0.18, false);
  ctx.quadraticCurveTo(17, -2, 13, 6);
  ctx.quadraticCurveTo(8, 18, 4, 22);
  ctx.lineTo(4, 30);
  ctx.lineTo(-4, 30);
  ctx.lineTo(-4, 22);
  ctx.quadraticCurveTo(-8, 18, -13, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 小脸
  ellipse(ctx, -3.2, -22, 1.5, 1.7, '#3c2a22');
  ellipse(ctx, 3.2, -22, 1.5, 1.7, '#3c2a22');
  ctx.beginPath();
  ctx.arc(0, -19.5, 2.8, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ellipse(ctx, -6, -19, 2.4, 1.6, rgba('#ff8f8f', 0.6));
  ellipse(ctx, 6, -19, 2.4, 1.6, rgba('#ff8f8f', 0.6));
  ctx.restore();
}

export function drawDolls(ctx: Ctx, t: number, dollsProg: number, buntingProg: number): void {
  if (dollsProg > 0.01) {
    const colors = ['#ffe9c0', '#ffc9a8', '#c8e6e0', '#ffe08a'];
    ctx.save();
    ctx.globalAlpha = clamp(dollsProg, 0, 1);
    for (let i = 0; i < 4; i++) {
      const x = CRATE_TOP.x - 30 + i * 20;
      const y = CRATE_TOP.y - 16 - Math.abs(i - 1.5) * -3;
      const s = 0.72 * (0.6 + 0.4 * clamp((dollsProg - i * 0.12) / 0.5, 0, 1));
      paperDoll(ctx, x, y, colors[i], s, i * 1.3, t);
    }
    ctx.restore();
  }
  if (buntingProg > 0.01) {
    // 从小屋旗杆到码头灯顶的彩色纸旗 + 四个大纸人
    const a: Pt = [198, 360];
    const b: Pt = [1136, 386];
    const sag = 46;
    const pointAt = (u: number): Pt => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * sag];
    const k = clamp(buntingProg, 0, 1);
    // 影子线
    const rope: Pt[] = [];
    const endU = k;
    for (let i = 0; i <= 24; i++) rope.push(pointAt((i / 24) * endU));
    inkStroke(ctx, rope, rgba('#fff3d6', 0.9), 4.6, false, 0.6);
    inkStroke(ctx, rope, rgba('#3c2a22', 0.8), 1.8, false, 0.5);
    const cols = ['#e2603f', '#ffd27a', '#7fb6c9', '#e9a3a0', '#9fbf6a'];
    const flagCount = 17;
    for (let i = 0; i < flagCount; i++) {
      const u = (i + 0.7) / (flagCount + 0.6);
      if (u > endU) continue;
      const [px, py] = pointAt(u);
      const wave = Math.sin(t * 2.6 + i * 0.8) * 2.6;
      const w = 11;
      const h = 22;
      ctx.save();
      ctx.globalAlpha = k;
      shape(
        ctx,
        [
          [px - w, py + 1],
          [px + w, py + 2],
          [px + wave, py + h],
        ],
        { fill: cols[i % cols.length], closed: true, stroke: '#3c2a22', lineWidth: 2.2, jitter: 0.8, alpha: 0.95 },
      );
      ctx.restore();
    }
    const dollU = [0.22, 0.4, 0.6, 0.78];
    const dollCols = ['#fff0d2', '#ffd9c2', '#d6efe8', '#ffe7a8'];
    dollU.forEach((u, i) => {
      if (u > endU) return;
      const [px, py] = pointAt(u);
      ctx.save();
      ctx.globalAlpha = k;
      paperDoll(ctx, px, py + 30, dollCols[i], 1.05, i * 1.1, t);
      ctx.restore();
    });
  }
}

/* ------------------------------------------------------------------ */
/* 小屋窗光 & 烟囱烟                                                    */
/* ------------------------------------------------------------------ */

export function drawHutGlow(ctx: Ctx, t: number, fireLit: boolean, prog: number, puff: HTMLCanvasElement): void {
  if (prog <= 0.01) return;
  const a = prog * (0.62 + 0.08 * Math.sin(t * 2.3));
  ctx.save();
  ctx.globalAlpha = a;
  ellipse(ctx, 150, 508, 21, 21, '#ffd27a');
  ctx.restore();
  wash(ctx, 150, 508, 70, '#ffc866', 0.3 * prog, 'lighter');
  // 窗上的暖色反光
  ellipseWash(ctx, 150, 522, 30, 8, '#ffcf7a', 0.35 * prog, 0, 'lighter');
  // 烟囱的烟
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const ph = (t * 0.11 + i / 4) % 1;
    const x = 262 + ph * 30 + Math.sin(ph * 5 + i) * 10;
    const y = 372 - ph * 120;
    const size = 26 + ph * 52;
    ctx.globalAlpha = Math.sin(Math.min(1, ph * 1.1) * Math.PI) * 0.26 * prog;
    ctx.drawImage(puff, x - size / 2, y - size / 2, size, size);
  }
  ctx.restore();
  void fireLit;
}

/* ------------------------------------------------------------------ */
/* 小船                                                                */
/* ------------------------------------------------------------------ */

export function bakeBoat(p: Palette): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 170;
  const ctx = c.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const rng = mulberry32(8811);
  ctx.save();
  ctx.translate(150, 96);
  // 船身
  const hull: Pt[] = [
    [-96, -12],
    [-70, 24],
    [0, 34],
    [72, 24],
    [98, -16],
    [70, -2],
    [0, 6],
    [-68, 0],
  ];
  const hg = ctx.createLinearGradient(0, -10, 0, 36);
  hg.addColorStop(0, p.woodLight);
  hg.addColorStop(1, p.woodDark);
  shape(ctx, hull, { fill: hg, closed: true, stroke: p.woodLine, lineWidth: 4, jitter: 1.2, rng });
  inkStroke(ctx, [[-86, -4], [-64, 16], [0, 25], [66, 16], [90, -8]], rgba(p.woodLine, 0.55), 2.4, false, 1, rng);
  inkStroke(ctx, [[-74, 9], [-20, 19], [40, 18], [80, 4]], rgba(p.cloth, 0.35), 2.6, false, 1, rng);
  // 船舱里的坐板
  shape(ctx, [[-40, -4], [34, -6], [38, 5], [-36, 7]], { fill: p.woodDark, closed: true, stroke: p.woodLine, lineWidth: 2.8, jitter: 0.8, rng });
  // 船头翘起
  shape(ctx, [[72, -6], [108, -26], [114, -18], [90, 2]], { fill: p.woodLight, closed: true, stroke: p.woodLine, lineWidth: 3.4, jitter: 0.8, rng });
  // 船桨
  ctx.save();
  ctx.translate(-10, -2);
  ctx.rotate(-0.22);
  shape(ctx, [[-64, -4], [52, -5], [60, 0], [52, 5], [-64, 4]], { fill: p.woodLight, closed: true, stroke: p.woodLine, lineWidth: 2.8, jitter: 0.6, rng });
  shape(ctx, [[50, -10], [86, -12], [94, 0], [86, 11], [50, 9]], { fill: p.hutRoof, closed: true, stroke: p.woodLine, lineWidth: 3, jitter: 0.8, rng });
  ctx.restore();
  // 船头绳子
  inkStroke(ctx, [[104, -20], [120, -34], [128, -22]], rgba(p.cloth, 0.95), 4, false, 0.8, rng);
  inkStroke(ctx, [[104, -20], [120, -34], [128, -22]], p.woodLine, 1.6, false, 0.6, rng);
  ctx.restore();
  return c;
}

export function drawBoat(ctx: Ctx, t: number, sprites: { cold: HTMLCanvasElement; warm: HTMLCanvasElement }, warmth: number, rock: number): void {
  const x = 1182;
  const baseY = 652;
  ctx.save();
  // 船影
  ellipseWash(ctx, x, baseY + 30, 120, 22, '#1a2438', 0.35);
  ctx.translate(x, baseY + Math.sin(t * 1.2) * 4 + rock * 8);
  ctx.rotate(Math.sin(t * 0.9) * 0.035 + rock * 0.14 * Math.sin(t * 9) * Math.exp(-rock * 2));
  ctx.globalAlpha = 1;
  ctx.drawImage(sprites.cold, -150, -96, 300, 170);
  if (warmth > 0.02) {
    ctx.globalAlpha = warmth;
    ctx.drawImage(sprites.warm, -150, -96, 300, 170);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 字灵（小光芽）与目标提示                                             */
/* ------------------------------------------------------------------ */

export function drawWisp(ctx: Ctx, x: number, y: number, t: number, scale = 1, alpha = 1): void {
  if (alpha <= 0.01) return;
  const bob = Math.sin(t * 2.6) * 5;
  const yy = y + bob;
  ctx.save();
  ctx.globalAlpha = alpha;
  // 光晕
  wash(ctx, x, yy, 46 * scale, '#ffe9a8', 0.5, 'lighter');
  wash(ctx, x, yy, 24 * scale, '#fff6d6', 0.65, 'lighter');
  // 小尾巴
  ctx.strokeStyle = rgba('#fff0c0', 0.6);
  ctx.lineWidth = 4 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 6 * scale, yy + 8 * scale);
  ctx.quadraticCurveTo(x - 18 * scale, yy + 16 * scale + Math.sin(t * 3) * 3, x - 26 * scale, yy + 10 * scale + Math.cos(t * 2.6) * 4);
  ctx.stroke();
  // 身体（奶白小团子）
  const body = blobPts(x, yy, 12 * scale, 11 * scale, mulberry32(7), 0.05, 10);
  shape(ctx, body, { fill: '#fff7e0', closed: true, stroke: '#6b4a2c', lineWidth: 2.4 * scale });
  // 头顶小芽
  ctx.strokeStyle = '#6b4a2c';
  ctx.lineWidth = 2.2 * scale;
  ctx.beginPath();
  ctx.moveTo(x, yy - 10 * scale);
  ctx.quadraticCurveTo(x + 2 * scale, yy - 17 * scale, x + 7 * scale, yy - 18 * scale);
  ctx.stroke();
  ellipse(ctx, x + 9 * scale, yy - 19 * scale, 4.5 * scale, 2.8 * scale, '#a8c76a', '#4a5a2c', 1.6 * scale, -0.5);
  // 小眼睛 + 腮红
  ellipse(ctx, x - 4 * scale, yy - 1 * scale, 1.6 * scale, 2 * scale, '#4a3528');
  ellipse(ctx, x + 4 * scale, yy - 1 * scale, 1.6 * scale, 2 * scale, '#4a3528');
  ellipse(ctx, x - 7 * scale, yy + 3 * scale, 2.6 * scale, 1.6 * scale, rgba('#ff9d8a', 0.6));
  ellipse(ctx, x + 7 * scale, yy + 3 * scale, 2.6 * scale, 1.6 * scale, rgba('#ff9d8a', 0.6));
  // 环绕小星
  for (let i = 0; i < 3; i++) {
    const a = t * 0.9 + (i / 3) * Math.PI * 2;
    star4(ctx, x + Math.cos(a) * 24 * scale, yy + Math.sin(a) * 14 * scale, 3.2 * scale, '#fff3cc', 0.5 + 0.3 * Math.sin(t * 3 + i), a);
  }
  ctx.restore();
}

export interface HintRingOpts {
  t: number;
  strength: number; // 0..1 目标强度
  color: string;
}

/** 互动点脉冲提示环（带 4 颗小星）。 */
export function drawHintRing(ctx: Ctx, x: number, y: number, rx: number, ry: number, t: number, strength: number, color = '#ffe9a8'): void {
  if (strength <= 0.01) return;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
  const k = 0.9 + pulse * 0.14;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // 光池
  ellipseWash(ctx, x, y, rx * 1.5, ry * 1.5, color, (0.14 + 0.1 * pulse) * strength);
  // 手绘虚线环
  ctx.globalAlpha = (0.5 + 0.3 * pulse) * strength;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.5;
  ctx.setLineDash([14, 12]);
  ctx.lineDashOffset = -t * 22;
  ctx.beginPath();
  ctx.ellipse(x, y, rx * k, ry * k, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // 小星
  for (let i = 0; i < 4; i++) {
    const a = t * 0.7 + (i / 4) * Math.PI * 2;
    star4(ctx, x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k, 5 + 2 * Math.sin(t * 3 + i), color, 0.55 + 0.35 * Math.sin(t * 4 + i * 1.3), a);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 角色气泡（画布内）与需求小图标                                        */
/* ------------------------------------------------------------------ */

export interface BubbleView {
  x: number;
  y: number;
  text: string;
  appear: number; // 0..1
  alpha: number; // 0..1
}

export function drawBubble(ctx: Ctx, b: BubbleView): void {
  if (b.alpha <= 0.01) return;
  const chars0 = [...b.text];
  const fontSize = chars0.length <= 10 ? 23 : 20;
  ctx.save();
  // 文本换行（CJK 逐字测量；短句一行放下，长句最多两行）
  ctx.font = `600 ${fontSize}px "Yuanti SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif`;
  const chars = chars0;
  const maxW = chars0.length <= 13 ? 300 : 250;
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) {
    if (ctx.measureText(cur + ch).width > maxW && cur.length > 0) {
      lines.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  let w = 0;
  for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const padX = 18;
  const lineH = 30;
  const bw = w + padX * 2;
  const bh = lines.length * lineH + 20;
  const scale = 0.7 + 0.3 * b.appear + Math.sin(b.appear * Math.PI) * 0.08;
  ctx.globalAlpha = b.alpha;
  ctx.translate(b.x, b.y);
  ctx.scale(scale, scale);
  // 气泡体（奶油纸 + 墨线 + 尾巴）
  const x0 = clamp(-bw / 2, -b.x + 30, 1280 - 30 - b.x - bw / 2 > 0 ? bw / 2 : bw / 2);
  void x0;
  const bx = -bw / 2;
  const by = -bh - 16;
  ctx.save();
  ctx.shadowColor = 'rgba(20,12,8,0.28)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  roundRectPath(ctx, bx, by, bw, bh, 18);
  ctx.fillStyle = '#fff6e2';
  ctx.fill();
  ctx.restore();
  roundRectPath(ctx, bx, by, bw, bh, 18);
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 3;
  ctx.stroke();
  // 尾巴
  ctx.beginPath();
  ctx.moveTo(-10, by + bh - 2);
  ctx.quadraticCurveTo(-4, by + bh + 12, 2, by + bh + 20);
  ctx.quadraticCurveTo(6, by + bh + 8, 14, by + bh - 2);
  ctx.closePath();
  ctx.fillStyle = '#fff6e2';
  ctx.fill();
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-10, by + bh - 1);
  ctx.quadraticCurveTo(-4, by + bh + 12, 2, by + bh + 20);
  ctx.quadraticCurveTo(6, by + bh + 8, 14, by + bh - 1);
  ctx.stroke();
  // 文本
  ctx.fillStyle = '#3a2a22';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, 0, by + 10 + lineH * (i + 0.5) - 2));
  ctx.restore();
}

export type NeedIcon = 'cold' | 'water' | 'lamp' | 'stool' | 'heart' | 'note' | 'fire' | 'happy';

/** 居民头顶的小需求图标（奶白圆牌 + 手绘符号）。 */
export function drawNeedBadge(ctx: Ctx, x: number, y: number, kind: NeedIcon, t: number, alpha = 1, color = '#e2603f'): void {
  if (alpha <= 0.01) return;
  const bob = Math.sin(t * 2.2 + (kind === 'lamp' ? 1 : 0)) * 3;
  const yy = y + bob;
  ctx.save();
  ctx.globalAlpha = alpha;
  // 圆牌
  ellipse(ctx, x, yy, 21, 21, '#fff6e2', '#3c2a22', 3);
  ellipse(ctx, x, yy, 16, 16, rgba(color, 0.14));
  // 小尾巴
  ctx.beginPath();
  ctx.moveTo(x - 6, yy + 18);
  ctx.lineTo(x, yy + 29);
  ctx.lineTo(x + 6, yy + 18);
  ctx.closePath();
  ctx.fillStyle = '#fff6e2';
  ctx.fill();
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x - 7, yy + 18);
  ctx.lineTo(x, yy + 29);
  ctx.lineTo(x + 7, yy + 18);
  ctx.stroke();
  const ink = '#3c2a22';
  switch (kind) {
    case 'cold': {
      // 雪花
      ctx.strokeStyle = '#5b8fb8';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(a) * 10, yy - Math.sin(a) * 10);
        ctx.lineTo(x + Math.cos(a) * 10, yy + Math.sin(a) * 10);
        ctx.stroke();
      }
      break;
    }
    case 'water': {
      // 水滴
      ctx.fillStyle = '#5ba8d6';
      ctx.beginPath();
      ctx.moveTo(x, yy - 11);
      ctx.bezierCurveTo(x + 11, yy - 1, x + 10, yy + 11, x, yy + 11);
      ctx.bezierCurveTo(x - 10, yy + 11, x - 11, yy - 1, x, yy - 11);
      ctx.fill();
      ellipse(ctx, x - 3.5, yy + 3, 2.6, 4, rgba('#ffffff', 0.65), undefined, 0, -0.4);
      break;
    }
    case 'lamp': {
      ctx.fillStyle = '#ffc64f';
      roundRectPath(ctx, x - 8, yy - 8, 16, 18, 5);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillRect(x - 5, yy - 12, 10, 4);
      inkLine(ctx, x, yy + 10, x, yy + 14, ink, 2.2);
      break;
    }
    case 'stool': {
      // 小凳子
      ctx.fillStyle = '#c98a4b';
      roundRectPath(ctx, x - 12, yy - 4, 24, 6, 3);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(x - 8, yy + 2);
      ctx.lineTo(x - 10, yy + 12);
      ctx.moveTo(x + 8, yy + 2);
      ctx.lineTo(x + 10, yy + 12);
      ctx.stroke();
      break;
    }
    case 'heart':
      heart(ctx, x, yy + 1, 9, '#e2603f');
      break;
    case 'note':
      noteGlyph(ctx, x - 2, yy + 5, 7, '#7a5a3a');
      break;
    case 'fire':
      flameIcon(ctx, x, yy + 10, 1.0, t);
      break;
    case 'happy': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(x - 5, yy - 2, 4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 5, yy - 2, 4, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, yy + 2, 6, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

export function flameIcon(ctx: Ctx, cx: number, baseY: number, s = 1, t = 0, color = '#ff9a34', core = '#ffe08a'): void {
  const sway = Math.sin(t * 5) * 2 * s;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - 8 * s, baseY);
  ctx.bezierCurveTo(cx - 12 * s, baseY - 8 * s, cx - 2 * s + sway, baseY - 12 * s, cx + sway, baseY - 20 * s);
  ctx.bezierCurveTo(cx + 4 * s + sway, baseY - 12 * s, cx + 12 * s, baseY - 8 * s, cx + 8 * s, baseY);
  ctx.quadraticCurveTo(cx, baseY + 4 * s, cx - 8 * s, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(cx - 4 * s, baseY);
  ctx.bezierCurveTo(cx - 5 * s, baseY - 5 * s, cx - 1 * s, baseY - 8 * s, cx + 1 * s + sway * 0.5, baseY - 11 * s);
  ctx.bezierCurveTo(cx + 3 * s, baseY - 6 * s, cx + 6 * s, baseY - 4 * s, cx + 4 * s, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 待拖动的「木」料（带字牌），可跟随指针。 */
export function drawWoodToken(ctx: Ctx, x: number, y: number, t: number, glyph: string, carried: boolean, p: Palette): void {
  ctx.save();
  const bob = carried ? 0 : Math.sin(t * 2.4) * 4;
  if (carried) {
    wash(ctx, x, y, 54, '#ffe9a8', 0.45, 'lighter');
  }
  ctx.translate(x, y + bob);
  ctx.rotate(carried ? -0.1 : Math.sin(t * 1.3) * 0.03);
  // 影子
  if (!carried) groundShadow(ctx, 0, 34, 38, 8, '#20160f', 0.3);
  // 圆木
  const grad = ctx.createLinearGradient(0, -16, 0, 16);
  grad.addColorStop(0, p.woodLight);
  grad.addColorStop(1, p.woodDark);
  shape(ctx, [[-44, -15], [36, -16], [46, 0], [36, 16], [-44, 15], [-52, 0]], { fill: grad, closed: true, stroke: p.woodLine, lineWidth: 3.8, jitter: 0.8 });
  ellipse(ctx, 40, 0, 8, 15, p.cloth, p.woodLine, 2.8);
  ellipse(ctx, 40, 0, 3.6, 7, p.hutRoof, p.woodLine, 2);
  inkLine(ctx, -48, -3, 26, -7, rgba(p.woodDark, 0.55), 2, undefined, 0.6);
  inkLine(ctx, -46, 5, 22, 4, rgba(p.woodDark, 0.45), 1.8, undefined, 0.6);
  // 字牌（木）
  ctx.save();
  ctx.translate(0, -26);
  roundRectPath(ctx, -21, -21, 42, 42, 11);
  ctx.fillStyle = '#fff6e2';
  ctx.fill();
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#3a2a22';
  ctx.font = '700 30px "Kaiti SC", "STKaiti", "KaiTi", "PingFang SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, 0, 1);
  ctx.restore();
  // 发光描边
  const pulse = 0.45 + 0.3 * Math.sin(t * 3.4);
  ctx.globalAlpha = pulse;
  roundRectPath(ctx, -52, -20, 106, 40, 20);
  ctx.strokeStyle = '#fff0b0';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

/** 从「木」料指向火塘的虚线弧（组合提示）。 */
export function drawHintArc(ctx: Ctx, from: Pt, to: Pt, t: number, alpha: number): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#fff0b8';
  ctx.lineWidth = 4.5;
  ctx.setLineDash([4, 14]);
  ctx.lineDashOffset = -t * 40;
  ctx.lineCap = 'round';
  const mid: Pt = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - 96];
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.quadraticCurveTo(mid[0], mid[1], to[0], to[1]);
  ctx.stroke();
  ctx.setLineDash([]);
  // 箭头
  const ang = Math.atan2(to[1] - mid[1], to[0] - mid[0]);
  ctx.translate(to[0], to[1]);
  ctx.rotate(ang);
  ctx.fillStyle = '#fff0b8';
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-12, -9);
  ctx.lineTo(-12, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 场景里的飞鸟（远景，慢慢飘过）。 */
export function drawBirds(ctx: Ctx, t: number, p: Palette): void {
  ctx.save();
  ctx.strokeStyle = rgba(p.ink, 0.5);
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const span = 1500;
    const x = ((t * (16 + i * 5) + i * 520) % span) - 150;
    const y = 150 + i * 34 + Math.sin(t * 0.7 + i) * 12;
    const flap = Math.sin(t * 5 + i * 1.8) * 5;
    ctx.beginPath();
    ctx.moveTo(x - 11, y + flap);
    ctx.quadraticCurveTo(x - 4, y - 5, x, y);
    ctx.quadraticCurveTo(x + 4, y - 5, x + 11, y + flap);
    ctx.stroke();
  }
  ctx.restore();
}
