/**
 * 四位居民的手绘造型（Canvas 2D 原创路径）：阿糯、阿砾、小满、阿禾。
 * 圆滚滚 + 粗墨线 + 软水彩渐变 + 腮红，追求 6–8 岁孩子“想抱一抱”的亲和力。
 * 每个角色支持：待机呼吸、走路、坐下、冷缩发抖、笑、大口喝、蹦一下、招手、搬凳、哼歌、看灯等。
 */
import { blobPts, clamp, ellipse, ellipseWash, groundShadow, heart, inkLine, inkStroke, lerp, noteGlyph, roundRectPath, shape, star4, wash, type Ctx, type Pt } from './draw';
import { rgba } from './palette';

export interface CharPose {
  t: number;
  x: number;
  y: number;
  scale: number;
  facing: 1 | -1;
  walk: number; // 0..1
  sit: number; // 0..1
  cold: number; // 0..1（发抖/缩着）
  happy: number; // 0..1
  hop: number; // px（向上偏移）
  drink: number; // 0..1
  wave: number; // 0..1
  hum: number; // 0..1
  lookUp: number; // 0..1
  carryStool: number; // 0..1
  carryBucket: number; // 0..1
  bucketWater: number; // 0..1
  pop: number; // 0..1（被点时的弹性挤压）
  blush: number; // 0..1
}

export const INK = '#3a2a22';

function blink(t: number, seed: number): number {
  const period = 3.2 + (seed % 5) * 0.23;
  const ph = (t + seed * 0.77) % period;
  if (ph < 0.13) return 1 - Math.sin((ph / 0.13) * Math.PI);
  return 1;
}

function dotEye(ctx: Ctx, x: number, y: number, r: number, open = 1): void {
  if (open < 0.25) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 1.2, y);
    ctx.quadraticCurveTo(x, y + r * 0.6, x + r * 1.2, y);
    ctx.stroke();
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, open);
  ellipse(ctx, 0, 0, r, r * 1.12, INK);
  ellipse(ctx, -r * 0.32, -r * 0.36, r * 0.36, r * 0.36, rgba('#ffffff', 0.92));
  ctx.restore();
}

function happyEye(ctx: Ctx, x: number, y: number, w: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - w, y + 1.5);
  ctx.quadraticCurveTo(x, y - w * 0.95, x + w, y + 1.5);
  ctx.stroke();
}

function squeezeEye(ctx: Ctx, x: number, y: number, dir: -1 | 1, w = 5.5): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - dir * w, y - w * 0.85);
  ctx.lineTo(x + dir * w * 0.7, y);
  ctx.lineTo(x - dir * w, y + w * 0.85);
  ctx.stroke();
}

function blushPair(ctx: Ctx, x: number, y: number, r: number, alpha: number): void {
  ellipse(ctx, x - r, y, r, r * 0.62, rgba('#ff8d7c', alpha));
  ellipse(ctx, x + r, y, r, r * 0.62, rgba('#ff8d7c', alpha));
}

function starSpark(ctx: Ctx, x: number, y: number, r: number, t: number, seed = 0): void {
  star4(ctx, x, y, r * (0.8 + 0.25 * Math.sin(t * 4 + seed)), '#fff3c4', 0.85, t * 0.6 + seed);
}

function shadowAt(ctx: Ctx, rx: number, ry: number, alpha = 0.3): void {
  groundShadow(ctx, 0, 3, rx, ry, '#1c130f', alpha);
}

function walkBob(p: CharPose): number {
  return p.walk > 0.01 ? Math.abs(Math.sin(p.walk * Math.PI * 2)) * -5 * p.walk : 0;
}

function armSleeve(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, width: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width + 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function mitten(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  const pts = blobPts(x, y, r, r * 0.92, () => 0.5, 0.04, 8);
  shape(ctx, pts, { fill: color, closed: true, stroke: INK, lineWidth: 3.2 });
  ellipse(ctx, x + r * 0.75, y - r * 0.25, r * 0.42, r * 0.36, color, INK, 2.6);
}

/* ================================================================== */
/* 阿糯 —— 圆滚滚、怕冷、爱烤火的小团子                                  */
/* ================================================================== */

export function drawAnuo(ctx: Ctx, p: CharPose): void {
  const t = p.t;
  const walk = p.walk;
  const sit = p.sit;
  const cold = p.cold;
  const breathe = 1 + Math.sin(t * 2.1) * 0.016;
  const shiver = cold > 0.05 ? Math.sin(t * 37) * 1.6 * cold : 0;
  const bob = walkBob(p) + Math.sin(t * 2.1) * 1.2 - p.hop;
  const sq = 1 + p.pop * 0.12;
  shadowAt(ctx, 52 - sit * 4, 12, 0.3);

  ctx.save();
  ctx.translate(shiver, 0);

  // 坐垫（坐下时出现）
  if (sit > 0.25) {
    ctx.save();
    ctx.globalAlpha = clamp((sit - 0.25) / 0.5, 0, 1);
    const cy = 2 + (1 - sit) * 10;
    shape(ctx, blobPts(0, cy, 58, 17, () => 0.5, 0.03, 12), { fill: '#4f8f96', closed: true, stroke: INK, lineWidth: 3.6 });
    ellipse(ctx, 0, cy - 2, 40, 9, rgba('#7fc1c4', 0.55));
    for (let i = -2; i <= 2; i++) ellipse(ctx, i * 18, cy + 3, 2.2, 2.2, rgba('#2e5a60', 0.6));
    ctx.restore();
  }

  // 脚（坐下时收起来）
  if (sit < 0.6) {
    const step = walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 8 : 0;
    for (const [fx, ph] of [
      [-20, 1],
      [20, -1],
    ] as [number, number][]) {
      const ox = fx + step * ph * walk;
      ellipse(ctx, ox, -7 + bob * 0.3, 14, 9.5, '#6b4a38', INK, 3.4);
      ellipse(ctx, ox - 3, -9 + bob * 0.3, 6, 3, rgba('#a67a5c', 0.6));
    }
  }

  ctx.save();
  ctx.translate(0, bob + sit * 12);
  const bodySquash = sq;
  ctx.scale(1 / Math.sqrt(bodySquash), bodySquash * (1 - sit * 0.05) * breathe);

  // 身体（大团子）
  const bodyGrad = ctx.createLinearGradient(0, -128, 0, -4);
  bodyGrad.addColorStop(0, '#fbd88a');
  bodyGrad.addColorStop(0.55, '#f4c468');
  bodyGrad.addColorStop(1, '#e3a94a');
  ctx.beginPath();
  ctx.moveTo(0, -128);
  ctx.bezierCurveTo(40, -128, 57, -98, 57, -62);
  ctx.bezierCurveTo(57, -24, 35, -3, 0, -3);
  ctx.bezierCurveTo(-35, -3, -57, -24, -57, -62);
  ctx.bezierCurveTo(-57, -98, -40, -128, 0, -128);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.stroke();

  // 棉袄的绗缝线
  ctx.save();
  ctx.strokeStyle = rgba('#b9792f', 0.42);
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-46 + i * 3, -74 + i * 20);
    ctx.quadraticCurveTo(0, -62 + i * 20, 46 - i * 3, -74 + i * 20);
    ctx.stroke();
  }
  ctx.restore();
  // 下摆的羊毛边
  ctx.save();
  ctx.strokeStyle = '#fff3da';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-42, -22);
  ctx.quadraticCurveTo(0, -6, 42, -22);
  ctx.stroke();
  ctx.strokeStyle = rgba('#c9a36a', 0.55);
  ctx.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 9, -16 - Math.abs(i) * 0.9);
    ctx.lineTo(i * 9 + 2, -11 - Math.abs(i) * 0.9);
    ctx.stroke();
  }
  ctx.restore();
  // 纽扣
  for (let i = 0; i < 3; i++) {
    ellipse(ctx, 0, -92 + i * 20, 4.2, 4.2, '#8a5a2a', INK, 2);
    ellipse(ctx, -1.2, -93 + i * 20, 1.4, 1.4, rgba('#ffe9b8', 0.8));
  }
  // 肚子上的小口袋
  ctx.beginPath();
  ctx.arc(-25, -44, 13, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.strokeStyle = rgba('#a06a2c', 0.55);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // 红围巾（绕颈一圈 + 右侧垂下的围巾尾）
  const scarfSway = Math.sin(t * 2.4) * 4 + (cold > 0.1 ? Math.sin(t * 30) * 1.5 : 0);
  shape(
    ctx,
    [[30, -114], [46, -104], [48 + scarfSway * 0.4, -84], [42 + scarfSway * 0.7, -62], [32 + scarfSway, -60], [34 + scarfSway * 0.6, -82], [28, -100]],
    { fill: '#e2603f', closed: true, stroke: INK, lineWidth: 3.6, jitter: 0.6 },
  );
  inkLine(ctx, 38 + scarfSway * 0.5, -72, 43 + scarfSway * 0.5, -72, '#ffd27a', 5);
  inkLine(ctx, 37 + scarfSway * 0.6, -67, 42 + scarfSway * 0.6, -67, '#ffd27a', 5);
  // 围巾主体
  const scarf = ctx.createLinearGradient(0, -132, 0, -110);
  scarf.addColorStop(0, '#f07552');
  scarf.addColorStop(1, '#d5522f');
  shape(
    ctx,
    [[-48, -118], [-28, -129], [0, -126], [28, -129], [48, -118], [50, -106], [26, -112], [0, -109], [-26, -112], [-50, -106]],
    { fill: scarf, closed: true, stroke: INK, lineWidth: 3.8, jitter: 0.6 },
  );
  // 围巾针织纹
  for (let i = -3; i <= 3; i++) inkLine(ctx, i * 12, -122, i * 11, -112, rgba('#ffb08a', 0.5), 2.2);

  // 脸
  const faceY = -96;
  // 腮红
  blushPair(ctx, 0, faceY + 12, 25, 0.32 + p.blush * 0.25 + (p.happy > 0.4 ? 0.12 : 0));
  const open = blink(t, 1);
  if (cold > 0.5) {
    squeezeEye(ctx, -19, faceY - 2, 1, 5.6);
    squeezeEye(ctx, 19, faceY - 2, -1, 5.6);
    // 眉毛皱起来
    inkLine(ctx, -25, faceY - 12, -13, faceY - 9, INK, 2.8);
    inkLine(ctx, 25, faceY - 12, 13, faceY - 9, INK, 2.8);
  } else if (p.happy > 0.55) {
    happyEye(ctx, -19, faceY - 2, 7.5);
    happyEye(ctx, 19, faceY - 2, 7.5);
  } else {
    dotEye(ctx, -19, faceY - 2, 4.8, open);
    dotEye(ctx, 19, faceY - 2, 4.8, open);
  }
  // 红鼻头
  ellipse(ctx, 0, faceY + 7, 5.6, 4.4, cold > 0.5 ? '#ff7a6a' : '#ff9d86', INK, 2);
  ellipse(ctx, -1.6, faceY + 5.6, 1.8, 1.3, rgba('#ffffff', 0.8));
  // 嘴
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (p.happy > 0.55) {
    ctx.arc(0, faceY + 12, 7, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ellipse(ctx, 0, faceY + 17.5, 3.4, 2.2, '#ff8d7c');
  } else if (cold > 0.5) {
    ctx.moveTo(-6, faceY + 15);
    ctx.quadraticCurveTo(-2, faceY + 12.5, 0, faceY + 15);
    ctx.quadraticCurveTo(2, faceY + 17.5, 6, faceY + 15);
    ctx.stroke();
  } else {
    ctx.arc(0, faceY + 12, 6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // 手（连指手套）
  const mittenColor = '#e2603f';
  if (sit > 0.5) {
    // 坐着烤火：两只手伸向火堆（面朝右）
    const wig = Math.sin(t * 5.5) * 2.2;
    armSleeve(ctx, 30, -72, 54, -70 + wig * 0.6, '#e9b85a', 13);
    armSleeve(ctx, 26, -62, 50, -54 - wig * 0.5, '#e9b85a', 13);
    mitten(ctx, 60, -71 + wig * 0.6, 10, mittenColor);
    mitten(ctx, 56, -54 - wig * 0.5, 10, mittenColor);
  } else if (cold > 0.5) {
    // 冷：抱紧自己
    armSleeve(ctx, -40, -76, -28, -60, '#e9b85a', 12);
    armSleeve(ctx, 40, -76, 28, -60, '#e9b85a', 12);
    mitten(ctx, -25, -58, 9.5, mittenColor);
    mitten(ctx, 25, -58, 9.5, mittenColor);
  } else {
    const sw = Math.sin(t * 2.1) * 3 + (walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 8 : 0);
    armSleeve(ctx, -46, -72, -54, -52 + sw, '#e9b85a', 12);
    mitten(ctx, -56, -46 + sw, 9.5, mittenColor);
    armSleeve(ctx, 46, -72, 54, -52 - sw, '#e9b85a', 12);
    mitten(ctx, 56, -46 - sw, 9.5, mittenColor);
  }
  ctx.restore();

  // 开心时头顶冒出的小爱心
  if (p.happy > 0.6) {
    const h = (t * 0.5) % 1;
    ctx.save();
    ctx.globalAlpha = Math.sin(h * Math.PI) * 0.85;
    heart(ctx, 36 + Math.sin(t * 2) * 6, -146 - h * 26, 7, '#ff8d7c');
    ctx.restore();
  }
  ctx.restore();
}

/* ================================================================== */
/* 阿砾 —— 抱空水桶、渴得没力气的小渔夫                                  */
/* ================================================================== */

function drawBucket(ctx: Ctx, x: number, y: number, rot: number, water: number, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  // 桶身
  const grad = ctx.createLinearGradient(-30, 0, 30, 0);
  grad.addColorStop(0, '#b0763f');
  grad.addColorStop(0.45, '#d39a5c');
  grad.addColorStop(1, '#96623a');
  ctx.beginPath();
  ctx.moveTo(-27, -24);
  ctx.lineTo(27, -24);
  ctx.lineTo(22, 22);
  ctx.quadraticCurveTo(0, 30, -22, 22);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  // 木条缝
  for (let i = -1; i <= 1; i++) inkLine(ctx, i * 11, -22, i * 9, 24, rgba('#5e3a20', 0.45), 2);
  // 铁箍
  for (const hy of [-12, 10]) {
    ctx.beginPath();
    ctx.moveTo(-26, hy);
    ctx.quadraticCurveTo(0, hy + 6, 26, hy);
    ctx.strokeStyle = '#5a5048';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = rgba('#c9c0b4', 0.6);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // 桶口
  ellipse(ctx, 0, -24, 27, 9, '#6b4a2a', INK, 3.2);
  ellipse(ctx, 0, -23, 22, 6.4, water > 0.05 ? '#3f8fb2' : '#2e2118');
  if (water > 0.05) {
    const wave = Math.sin(t * 4) * 1.2;
    ellipse(ctx, 0, -23 + wave * 0.3, 21, 5.6, rgba('#63bfe0', 0.9));
    ellipse(ctx, -7, -25 + wave * 0.3, 9, 2.2, rgba('#e9fbff', 0.85));
    star4(ctx, 9, -24, 4, '#ffffff', 0.6 + 0.3 * Math.sin(t * 3.4), t);
  }
  // 桶沿亮边
  ctx.beginPath();
  ctx.ellipse(0, -24, 27, 9, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.strokeStyle = rgba('#ffd9a8', 0.75);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

export function drawAli(ctx: Ctx, p: CharPose): void {
  const t = p.t;
  const walk = p.walk;
  const dry = 1 - clamp(p.happy + p.drink, 0, 1);
  const bob = walkBob(p) + Math.sin(t * 2.2 + 0.8) * 1.2 - p.hop;
  const sq = 1 + p.pop * 0.12;
  const gulp = p.drink > 0.05 ? Math.sin(t * 11) * 2.4 * p.drink : 0;
  shadowAt(ctx, 40, 10, 0.3);

  ctx.save();

  // 腿 + 黄雨靴
  if (p.hop < 2) {
    const step = walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 9 : 0;
    for (const [fx, ph] of [
      [-15, 1],
      [15, -1],
    ] as [number, number][]) {
      const ox = fx + step * ph * walk;
      inkLine(ctx, fx * 0.8, -46, ox * 0.9, -14, '#2f4a5c', 13);
      inkLine(ctx, fx * 0.8, -46, ox * 0.9, -14, '#3d6076', 8);
      ellipse(ctx, ox + 4, -8 + p.hop * 0.1, 16, 10, '#f2c14a', INK, 3.4);
      ellipse(ctx, ox + 1, -11 + p.hop * 0.1, 7, 3, rgba('#ffe9a8', 0.75));
    }
  } else {
    // 蹦起来时腿收起
    inkLine(ctx, -12, -42, -16, -24, '#3d6076', 11);
    inkLine(ctx, 12, -42, 18, -26, '#3d6076', 11);
    ellipse(ctx, -18, -18, 15, 9, '#f2c14a', INK, 3.4);
    ellipse(ctx, 20, -20, 15, 9, '#f2c14a', INK, 3.4);
  }

  ctx.save();
  ctx.translate(0, bob + gulp * 0.4);
  ctx.scale(1 / Math.sqrt(sq), sq * (1 + Math.sin(t * 2.2 + 0.8) * 0.014));

  // 雨衣身体
  const coat = ctx.createLinearGradient(0, -118, 0, -36);
  coat.addColorStop(0, '#57a8ae');
  coat.addColorStop(0.6, '#3f8d97');
  coat.addColorStop(1, '#2f707e');
  ctx.beginPath();
  ctx.moveTo(-28, -112);
  ctx.quadraticCurveTo(0, -122, 28, -112);
  ctx.quadraticCurveTo(38, -84, 40, -44);
  ctx.quadraticCurveTo(40, -34, 30, -34);
  ctx.lineTo(-30, -34);
  ctx.quadraticCurveTo(-40, -34, -40, -44);
  ctx.quadraticCurveTo(-38, -84, -28, -112);
  ctx.closePath();
  ctx.fillStyle = coat;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  // 雨衣高光、门襟与扣子
  inkStroke(ctx, [[-22, -100], [-28, -74], [-30, -50]], rgba('#c8f0f0', 0.4), 4, false, 0.6);
  inkLine(ctx, 2, -108, 2, -36, rgba('#235663', 0.75), 2.6);
  for (let i = 0; i < 3; i++) ellipse(ctx, 8, -96 + i * 20, 3.6, 3.6, '#ffd166', INK, 2);
  // 口袋
  ctx.beginPath();
  ctx.arc(-16, -62, 11, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.strokeStyle = rgba('#235663', 0.7);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // 头（微微耷拉）
  const headTilt = dry * 0.08 + p.drink * -0.18 + p.happy * -0.04;
  ctx.save();
  ctx.translate(0, -134);
  ctx.rotate(headTilt);
  // 脸
  ellipse(ctx, 0, 6, 34, 32, '#ffe0c2', INK, 4);
  // 头发（乱蓬蓬的三撮）
  ctx.beginPath();
  ctx.moveTo(-34, 2);
  ctx.bezierCurveTo(-38, -22, -18, -34, 2, -32);
  ctx.bezierCurveTo(22, -34, 40, -20, 35, 2);
  ctx.quadraticCurveTo(28, -8, 20, -6);
  ctx.quadraticCurveTo(12, -16, 2, -8);
  ctx.quadraticCurveTo(-10, -16, -18, -6);
  ctx.quadraticCurveTo(-26, -10, -34, 2);
  ctx.closePath();
  ctx.fillStyle = '#3a342f';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  // 呆毛
  inkStroke(ctx, [[4, -32], [8, -44], [16, -46], [12, -38]], '#3a342f', 6, false, 0.5);
  inkStroke(ctx, [[4, -32], [8, -44], [16, -46], [12, -38]], INK, 2, false, 0.4);
  // 耳朵
  ellipse(ctx, -34, 8, 6, 8, '#ffd9b8', INK, 2.8);
  ellipse(ctx, 34, 8, 6, 8, '#ffd9b8', INK, 2.8);
  // 腮红
  blushPair(ctx, 0, 16, 21, 0.26 + p.blush * 0.2);
  // 眼睛
  const open = blink(t, 4);
  if (p.drink > 0.4) {
    happyEye(ctx, -14, 2, 6.5);
    happyEye(ctx, 14, 2, 6.5);
  } else if (p.happy > 0.5) {
    if (p.happy > 0.85) {
      // 眼睛里有小星星！
      ellipse(ctx, -14, 2, 6, 7, INK);
      ellipse(ctx, 14, 2, 6, 7, INK);
      starSpark(ctx, -14, 1, 4, t, 1);
      starSpark(ctx, 14, 1, 4, t, 2);
    } else {
      dotEye(ctx, -14, 2, 5, open);
      dotEye(ctx, 14, 2, 5, open);
    }
    inkStroke(ctx, [[-21, -9], [-9, -12]], INK, 2.8);
    inkStroke(ctx, [[21, -9], [9, -12]], INK, 2.8);
  } else {
    // 渴：困倦的半睁眼 + 八字眉（担心、没力气）
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (const sx of [-14, 14]) {
      ellipse(ctx, sx, 3.2, 5.2, 5.4, INK);
      ellipse(ctx, sx - 1.6, 1.6, 1.9, 1.9, rgba('#ffffff', 0.92));
      ctx.beginPath();
      ctx.moveTo(sx - 7, 0.6);
      ctx.quadraticCurveTo(sx, 2.4, sx + 7, 0.6);
      ctx.stroke();
    }
    inkStroke(ctx, [[-26, -8], [-16, -12], [-8, -16]], INK, 2.8);
    inkStroke(ctx, [[26, -8], [16, -12], [8, -16]], INK, 2.8);
  }
  // 嘴
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  if (p.drink > 0.4) {
    ellipse(ctx, 0, 18, 6, 5, '#8a3a2a', INK, 2.6);
  } else if (p.happy > 0.5) {
    ctx.beginPath();
    ctx.arc(0, 15, 9, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ellipse(ctx, 0, 22, 4.4, 2.6, '#ff8d7c');
  } else {
    // 干干的波浪嘴 + 小舌头
    ctx.beginPath();
    ctx.moveTo(-7, 19);
    ctx.quadraticCurveTo(-3, 16, 0, 19);
    ctx.quadraticCurveTo(3, 22, 7, 19);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 21.5, 3.6, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    // 汗珠
    const sw = (t * 0.4) % 1;
    ellipse(ctx, 30, -22 + sw * 8, 3.2, 4.6, rgba('#a8dcf0', 0.85 * (1 - sw)));
  }
  ctx.restore(); // head

  // 水桶与手臂
  const restY = -56;
  const bx = p.drink > 0.01 ? lerp(0, -4, p.drink) : 0;
  const by = lerp(restY, -98, p.drink);
  const brot = p.drink * -1.05 + dry * 0.05 + Math.sin(t * 2.2) * 0.02 * (1 - p.drink);
  if (p.drink > 0.05) {
    // 双手举高倒水喝
    armSleeve(ctx, -26, -86, -20, -112, '#3f8d97', 11);
    armSleeve(ctx, 26, -86, 14, -104, '#3f8d97', 11);
  } else if (p.happy > 0.5 && p.carryBucket < 0.5) {
    // 喝饱之后：一只手提着桶，另一只手挥
    armSleeve(ctx, -26, -84, -38, -58, '#3f8d97', 11);
    armSleeve(ctx, 26, -84, 34 + Math.sin(t * 6) * 5, -60 + Math.cos(t * 6) * 3, '#3f8d97', 11);
  } else {
    // 抱着桶
    const w = Math.sin(t * 1.8) * 1.5;
    armSleeve(ctx, -28, -88, -22, -62 + w, '#3f8d97', 11);
    armSleeve(ctx, 28, -88, 22, -62 - w, '#3f8d97', 11);
  }
  drawBucket(ctx, p.drink > 0.05 ? bx : 0, by, brot, p.bucketWater * (1 - p.drink * 0.35), t);
  if (p.drink <= 0.05) {
    ellipse(ctx, -20, -66 + Math.sin(t * 1.8) * 1.5, 6.5, 6, '#ffd9b8', INK, 2.8);
    ellipse(ctx, 20, -66 - Math.sin(t * 1.8) * 1.5, 6.5, 6, '#ffd9b8', INK, 2.8);
  }
  ctx.restore();

  // 喝饱蹦起来时的星星
  if (p.hop > 4) {
    starSpark(ctx, -50, -130, 9, t, 1);
    starSpark(ctx, 52, -108, 7, t, 2);
    starSpark(ctx, 10, -184, 8, t, 3);
  }
  // 开心时的小水滴/爱心
  if (p.happy > 0.6 && p.hop <= 4) {
    const h = (t * 0.45 + 0.3) % 1;
    ctx.save();
    ctx.globalAlpha = Math.sin(h * Math.PI) * 0.8;
    heart(ctx, -40 + Math.sin(t * 2) * 5, -156 - h * 24, 6.5, '#ff8d7c');
    ctx.restore();
  }
  ctx.restore();
}

/* ================================================================== */
/* 小满 —— 捧着纸灯笼、想点亮码头灯的小姑娘                              */
/* ================================================================== */

export function drawXiaoman(ctx: Ctx, p: CharPose): void {
  const t = p.t;
  const walk = p.walk;
  const bob = walkBob(p) + Math.sin(t * 2.4 + 1.6) * 1.3 - p.hop - (p.wave > 0.3 ? Math.abs(Math.sin(t * 6)) * 4 : 0);
  const sq = 1 + p.pop * 0.12;
  shadowAt(ctx, 34, 9, 0.3);
  ctx.save();

  // 腿（条纹袜 + 小靴子）
  if (p.sit < 0.5) {
    const step = walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 8 : 0;
    for (const [fx, ph] of [
      [-11, 1],
      [11, -1],
    ] as [number, number][]) {
      const ox = fx + step * ph * walk;
      inkLine(ctx, fx * 0.7, -48, ox, -16, INK, 11);
      inkLine(ctx, fx * 0.7, -48, ox, -16, '#fff3da', 6.5);
      for (let k = 0; k < 3; k++) inkLine(ctx, lerp(fx * 0.7, ox, 0.25 + k * 0.25) - 3, lerp(-44, -20, 0.25 + k * 0.25), lerp(fx * 0.7, ox, 0.25 + k * 0.25) + 3, lerp(-44, -20, 0.25 + k * 0.25), '#c8577a', 2.4);
      ellipse(ctx, ox + 2, -8 + p.hop * 0.1, 12.5, 8.5, '#6b4632', INK, 3.2);
    }
  }

  ctx.save();
  ctx.translate(0, bob);
  ctx.scale(1 / Math.sqrt(sq), sq * (1 + Math.sin(t * 2.4 + 1.6) * 0.015));

  // 大衣（梅子粉）
  const coat = ctx.createLinearGradient(0, -104, 0, -38);
  coat.addColorStop(0, '#d5668a');
  coat.addColorStop(0.6, '#c0527a');
  coat.addColorStop(1, '#9c3d62');
  ctx.beginPath();
  ctx.moveTo(-22, -98);
  ctx.quadraticCurveTo(0, -106, 22, -98);
  ctx.quadraticCurveTo(34, -72, 40, -42);
  ctx.quadraticCurveTo(40, -32, 30, -32);
  ctx.lineTo(-30, -32);
  ctx.quadraticCurveTo(-40, -32, -40, -42);
  ctx.quadraticCurveTo(-34, -72, -22, -98);
  ctx.closePath();
  ctx.fillStyle = coat;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  // 下摆奶油花边
  ctx.save();
  ctx.strokeStyle = '#fff0d2';
  ctx.lineWidth = 6;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(-34, -37);
  ctx.quadraticCurveTo(0, -29, 34, -37);
  ctx.stroke();
  ctx.restore();
  // 纽扣
  for (let i = 0; i < 3; i++) ellipse(ctx, 0, -88 + i * 16, 3.6, 3.6, '#fff0d2', INK, 2);

  // 头
  ctx.save();
  const look = p.lookUp;
  ctx.translate(0, -118);
  ctx.rotate(-look * 0.1);
  // 后发（波波头）
  ellipse(ctx, 0, 4, 35, 34, '#3b2f33', INK, 3.6);
  // 脸（向上看时脸稍微上移，露出下巴）
  ellipse(ctx, 0, 8, 30, 28, '#ffe3c8', INK, 3.8);
  // 刘海
  ctx.beginPath();
  ctx.moveTo(-30, 2);
  ctx.quadraticCurveTo(-30, -22, 0, -24);
  ctx.quadraticCurveTo(30, -22, 30, 2);
  ctx.quadraticCurveTo(22, -8, 14, -3);
  ctx.quadraticCurveTo(8, -12, 2, -4);
  ctx.quadraticCurveTo(-6, -12, -13, -4);
  ctx.quadraticCurveTo(-22, -9, -30, 2);
  ctx.closePath();
  ctx.fillStyle = '#3b2f33';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  // 两侧发梢
  shape(ctx, blobPts(-31, 14, 8, 15, () => 0.5, 0.08, 8), { fill: '#3b2f33', closed: true, stroke: INK, lineWidth: 3 });
  shape(ctx, blobPts(31, 14, 8, 15, () => 0.5, 0.08, 8), { fill: '#3b2f33', closed: true, stroke: INK, lineWidth: 3 });
  // 贝雷帽
  ctx.save();
  ctx.translate(-4, -30);
  ctx.rotate(-0.12);
  const beret = blobPts(0, 0, 31, 15, () => 0.5, 0.04, 12);
  shape(ctx, beret, { fill: '#f0b64a', closed: true, stroke: INK, lineWidth: 3.6 });
  ellipse(ctx, 0, 5, 27, 9, rgba('#c98a2e', 0.55));
  ellipse(ctx, -12, -6, 14, 5, rgba('#ffe39a', 0.6));
  // 帽蒂
  inkLine(ctx, 2, -14, 6, -22, INK, 4);
  ellipse(ctx, 7, -24, 5, 5, '#e2603f', INK, 2.4);
  ctx.restore();
  // 腮红
  blushPair(ctx, 0, 15, 19, 0.34 + p.blush * 0.22);
  // 眼睛
  const eyeY = 3 - look * 2.2;
  const open = blink(t, 7);
  if (p.happy > 0.6) {
    happyEye(ctx, -12, eyeY, 6.5);
    happyEye(ctx, 12, eyeY, 6.5);
  } else {
    // 看灯时瞳孔上移
    for (const sx of [-12, 12]) {
      ellipse(ctx, sx, eyeY, 5.4, 6.4, INK);
      ellipse(ctx, sx - 1.6, eyeY - 2 - look * 1.2, 1.8, 1.8, rgba('#ffffff', 0.95));
    }
    if (look > 0.4) {
      inkStroke(ctx, [[-19, eyeY - 10], [-8, eyeY - 12.5]], INK, 2.4);
      inkStroke(ctx, [[19, eyeY - 10], [8, eyeY - 12.5]], INK, 2.4);
    }
    void open;
  }
  // 小嘴
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  if (p.happy > 0.6) {
    ctx.beginPath();
    ctx.arc(0, 14, 6, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ellipse(ctx, 0, 19, 3, 2, '#ff8d7c');
  } else if (look > 0.4) {
    ellipse(ctx, 0, 17, 2.8, 3.4, '#8a3a2a', INK, 2.2);
  } else {
    ctx.beginPath();
    ctx.arc(0, 14, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore(); // head

  // 手臂：左手提小纸灯笼，右手（灯亮/篝火时）指灯或招手
  const lanternSide = -1;
  const lx = lanternSide * 34;
  const ly = -58 + Math.sin(t * 2.2) * 2;
  // 提灯的手
  armSleeve(ctx, lanternSide * 22, -84, lx, ly - 8, '#c0527a', 10);
  ellipse(ctx, lx, ly - 8, 5.6, 5.4, '#ffe0c2', INK, 2.6);
  // 灯笼杆 + 纸灯笼
  ctx.save();
  ctx.translate(lx, ly - 8);
  ctx.rotate(Math.sin(t * 2) * 0.08 + walk * Math.sin(walk * Math.PI * 2) * 0.12);
  inkLine(ctx, 0, 0, 0, 10, INK, 3);
  const lampGlow = p.happy > 0.6 ? 0.85 : 0.35;
  wash(ctx, 0, 26, 34, '#ffd27a', 0.5, 'lighter');
  ellipse(ctx, 0, 25, 12, 15, '#fff3d4', INK, 3);
  ellipse(ctx, 0, 25, 7, 10, rgba('#ffd27a', lampGlow));
  inkLine(ctx, -11, 25, 11, 25, rgba('#c98a2b', 0.6), 1.8);
  inkLine(ctx, 0, 11, 0, 39, rgba('#c98a2b', 0.45), 1.8);
  ellipse(ctx, 0, 10, 6, 3, '#8a5a3a', INK, 2);
  ellipse(ctx, 0, 40, 5.6, 2.8, '#8a5a3a', INK, 2);
  inkLine(ctx, 0, 42, 1, 50, '#e2603f', 3);
  ctx.restore();
  // 右手
  if (p.wave > 0.2) {
    const wv = Math.sin(t * 9) * 9 * p.wave;
    armSleeve(ctx, 22, -84, 42 + wv * 0.4, -118, '#c0527a', 10);
    ellipse(ctx, 44 + wv, -122, 6.4, 6.4, '#ffe0c2', INK, 2.8);
    starSpark(ctx, 62 + wv, -134, 6, t, 5);
  } else if (look > 0.4) {
    // 指向码头灯
    armSleeve(ctx, 22, -84, 50, -100, '#c0527a', 10);
    ellipse(ctx, 53, -103, 6.2, 6.2, '#ffe0c2', INK, 2.8);
    inkLine(ctx, 56, -106, 66, -114, '#ffe0c2', 5);
  } else {
    armSleeve(ctx, 22, -84, 30, -56 + Math.sin(t * 2.2) * 2, '#c0527a', 10);
    ellipse(ctx, 31, -52 + Math.sin(t * 2.2) * 2, 5.8, 5.6, '#ffe0c2', INK, 2.6);
  }
  ctx.restore();

  // 灯亮后围着跳的小星星
  if (p.happy > 0.75) {
    starSpark(ctx, -52, -136, 8, t, 1);
    starSpark(ctx, 54, -150, 7, t, 2);
  }
  ctx.restore();
}

/* ================================================================== */
/* 阿禾 —— 搬小木凳、想坐下哼歌的温柔大孩子                              */
/* ================================================================== */

function drawStool(ctx: Ctx, x: number, y: number, rot: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  const wood = '#c98a4b';
  const dark = '#9a6535';
  // 腿
  for (const [lx0, lx1] of [
    [-18, -24],
    [18, 24],
    [-12, -16],
    [12, 16],
  ] as [number, number][]) {
    inkLine(ctx, lx0, 2, lx1, 26, INK, 8);
    inkLine(ctx, lx0, 2, lx1, 26, dark, 4.2);
  }
  // 横撑
  inkLine(ctx, -22, 16, 22, 16, INK, 6);
  inkLine(ctx, -22, 16, 22, 16, wood, 2.6);
  // 凳面
  roundRectPath(ctx, -28, -8, 56, 12, 5);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  inkLine(ctx, -20, -4, 18, -4, rgba('#ffe0a8', 0.6), 2.4);
  inkLine(ctx, -16, 0, 12, 0, rgba(dark, 0.6), 2);
  ctx.restore();
}

export function drawAhe(ctx: Ctx, p: CharPose): void {
  const t = p.t;
  const walk = p.walk;
  const sit = p.sit;
  const bob = walkBob(p) + Math.sin(t * 2.0 + 2.2) * 1.3 - p.hop;
  const sq = 1 + p.pop * 0.1;
  const humSway = p.hum > 0.1 ? Math.sin(t * 1.9) * 0.035 * p.hum : 0;
  shadowAt(ctx, 46 - sit * 2, 11, 0.3);
  ctx.save();

  // 凳子（放下/坐着时在地面上）
  if (sit > 0.2) {
    ctx.save();
    ctx.globalAlpha = clamp((sit - 0.2) / 0.5, 0, 1);
    drawStool(ctx, 2, 0 + (1 - sit) * -8, 0, 1.02);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(0, bob + sit * 22);
  ctx.rotate(humSway);
  ctx.scale(1 / Math.sqrt(sq), sq * (1 + Math.sin(t * 2.0 + 2.2) * 0.012));

  // 腿
  if (sit > 0.5) {
    // 坐姿：膝盖弯曲
    for (const sx of [-15, 15]) {
      inkStroke(ctx, [[sx, -34], [sx + 14, -38], [sx + 20, -6]], '#efe2c8', 13, false, 0.8);
      inkStroke(ctx, [[sx, -34], [sx + 14, -38], [sx + 20, -6]], INK, 3.2, false, 0.8, undefined, 0.35);
      ellipse(ctx, sx + 25, -2, 15, 9, '#6b4a38', INK, 3.2);
    }
  } else {
    const step = walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 9 : 0;
    for (const [fx, ph] of [
      [-15, 1],
      [15, -1],
    ] as [number, number][]) {
      const ox = fx + step * ph * walk;
      inkLine(ctx, fx * 0.8, -58, ox * 0.9, -12, INK, 15);
      inkLine(ctx, fx * 0.8, -58, ox * 0.9, -12, '#efe2c8', 10);
      ellipse(ctx, ox + 3, -7 + p.hop * 0.1, 16, 9.5, '#6b4a38', INK, 3.2);
      ellipse(ctx, ox - 1, -10 + p.hop * 0.1, 7, 3, rgba('#a67a5c', 0.55));
    }
  }

  // 斗篷（苔绿）
  const poncho = ctx.createLinearGradient(0, -124, 0, -42);
  poncho.addColorStop(0, '#93ad63');
  poncho.addColorStop(0.55, '#7a9854');
  poncho.addColorStop(1, '#5e7a43');
  ctx.beginPath();
  ctx.moveTo(-30, -118);
  ctx.quadraticCurveTo(0, -128, 30, -118);
  ctx.quadraticCurveTo(48, -88, 48, -48);
  ctx.quadraticCurveTo(48, -38, 36, -38);
  ctx.lineTo(-36, -38);
  ctx.quadraticCurveTo(-48, -38, -48, -48);
  ctx.quadraticCurveTo(-48, -88, -30, -118);
  ctx.closePath();
  ctx.fillStyle = poncho;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  // 斗篷上的锯齿花纹
  ctx.save();
  ctx.strokeStyle = rgba('#fff0d2', 0.55);
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const x = -38 + i * 9.5;
    const y = -54 + (i % 2 === 0 ? 0 : 7);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
  // 斗篷流苏
  for (let i = -4; i <= 4; i++) inkLine(ctx, i * 9.5, -40, i * 10, -31, INK, 3.4);
  // 领口小结
  shape(ctx, [[-9, -112], [0, -104], [9, -112], [0, -116]], { fill: '#e2603f', closed: true, stroke: INK, lineWidth: 2.6 });

  // 头
  ctx.save();
  ctx.translate(0, -146);
  ctx.rotate(-(p.lookUp || 0) * 0.06 + humSway * 1.4);
  // 发髻
  ellipse(ctx, 0, -34, 13, 12, '#4a362c', INK, 3.4);
  inkLine(ctx, -16, -36, 18, -32, '#c98a4b', 4);
  ellipse(ctx, 20, -34, 3.4, 3.4, '#e2603f', INK, 1.8);
  // 头发（后）
  ellipse(ctx, 0, 0, 36, 34, '#4a362c', INK, 3.6);
  // 脸
  ellipse(ctx, 0, 6, 32, 30, '#f8d6b6', INK, 3.8);
  // 刘海
  ctx.beginPath();
  ctx.moveTo(-32, 2);
  ctx.quadraticCurveTo(-30, -26, 0, -28);
  ctx.quadraticCurveTo(30, -26, 32, 2);
  ctx.quadraticCurveTo(22, -10, 12, -4);
  ctx.quadraticCurveTo(4, -14, -6, -5);
  ctx.quadraticCurveTo(-18, -12, -32, 2);
  ctx.closePath();
  ctx.fillStyle = '#4a362c';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  // 耳朵
  ellipse(ctx, -33, 10, 6, 8, '#f8d6b6', INK, 2.8);
  ellipse(ctx, 33, 10, 6, 8, '#f8d6b6', INK, 2.8);
  // 腮红
  blushPair(ctx, 0, 18, 21, 0.26 + p.blush * 0.2 + (p.happy > 0.5 ? 0.14 : 0));
  // 眼睛（在眼镜后面）
  const open = blink(t, 11);
  if (p.hum > 0.4 || p.happy > 0.65) {
    happyEye(ctx, -14, 4, 6);
    happyEye(ctx, 14, 4, 6);
  } else {
    dotEye(ctx, -14, 4, 4, open);
    dotEye(ctx, 14, 4, 4, open);
  }
  // 圆眼镜
  ctx.save();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK;
  ellipse(ctx, -14, 5, 13.5, 12.5, rgba('#fff8e8', 0.28), INK, 3.2);
  ellipse(ctx, 14, 5, 13.5, 12.5, rgba('#fff8e8', 0.28), INK, 3.2);
  inkStroke(ctx, [[-2, 3], [0, 0], [2, 3]], INK, 2.8);
  inkLine(ctx, -27, 2, -34, -1, INK, 2.8);
  inkLine(ctx, 27, 2, 34, -1, INK, 2.8);
  // 镜片反光
  inkStroke(ctx, [[-22, 0], [-17, -4], [-12, -4]], rgba('#ffffff', 0.75), 2.6, false, 0.3);
  inkStroke(ctx, [[6, 0], [11, -4], [16, -4]], rgba('#ffffff', 0.75), 2.6, false, 0.3);
  ctx.restore();
  // 嘴
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  if (p.hum > 0.35) {
    ellipse(ctx, 0, 21, 5.2, 6.2, '#8a3a2a', INK, 2.6);
  } else {
    ctx.beginPath();
    ctx.arc(0, 17, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore(); // head

  // 手与凳子
  if (sit > 0.5) {
    // 坐着抱膝
    const sway = p.hum > 0.1 ? Math.sin(t * 1.9) * 2.5 : 0;
    armSleeve(ctx, -34, -86, -24 + sway, -44, '#7a9854', 11);
    armSleeve(ctx, 34, -86, 26 + sway, -44, '#7a9854', 11);
    ellipse(ctx, -22 + sway, -42, 6.6, 6.2, '#f8d6b6', INK, 2.8);
    ellipse(ctx, 24 + sway, -42, 6.6, 6.2, '#f8d6b6', INK, 2.8);
  } else if (p.carryStool > 0.4) {
    // 两只手搬着小凳子
    const w = Math.sin(t * 2) * 1.6 + (walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 4 : 0);
    drawStool(ctx, 0, -46 + w, Math.sin(t * 1.6) * 0.04, 0.82);
    armSleeve(ctx, -34, -88, -27, -58 + w, '#7a9854', 11);
    armSleeve(ctx, 34, -88, 27, -58 + w, '#7a9854', 11);
    ellipse(ctx, -26, -58 + w, 6.6, 6.2, '#f8d6b6', INK, 2.8);
    ellipse(ctx, 26, -58 + w, 6.6, 6.2, '#f8d6b6', INK, 2.8);
  } else {
    const sw = Math.sin(t * 2 + 2.2) * 2.5 + (walk > 0.01 ? Math.sin(walk * Math.PI * 2) * 7 : 0);
    armSleeve(ctx, -38, -86, -46, -62 + sw, '#7a9854', 11);
    ellipse(ctx, -47, -58 + sw, 6.2, 6, '#f8d6b6', INK, 2.8);
    armSleeve(ctx, 38, -86, 46, -62 - sw, '#7a9854', 11);
    ellipse(ctx, 47, -58 - sw, 6.2, 6, '#f8d6b6', INK, 2.8);
  }
  ctx.restore();

  // 哼歌的音符
  if (p.hum > 0.3) {
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.38 + i / 3) % 1;
      ctx.save();
      ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.9;
      noteGlyph(ctx, 40 + i * 16 + Math.sin(t * 2 + i) * 6, -150 - ph * 50, 8, i === 1 ? '#e2603f' : '#6b4a2c', 1, i === 1);
      ctx.restore();
    }
  }
  if (p.happy > 0.65 && p.hum <= 0.3) {
    const h = (t * 0.45 + 0.2) % 1;
    ctx.save();
    ctx.globalAlpha = Math.sin(h * Math.PI) * 0.8;
    heart(ctx, -42 + Math.sin(t * 2) * 5, -168 - h * 24, 6.5, '#ff8d7c');
    ctx.restore();
  }
  ctx.restore();
}

export type ResidentId = 'anuo' | 'ali' | 'xiaoman' | 'ahe';

export function drawCharacter(ctx: Ctx, id: ResidentId, p: CharPose): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.facing * p.scale, p.scale);
  switch (id) {
    case 'anuo':
      drawAnuo(ctx, p);
      break;
    case 'ali':
      drawAli(ctx, p);
      break;
    case 'xiaoman':
      drawXiaoman(ctx, p);
      break;
    case 'ahe':
      drawAhe(ctx, p);
      break;
  }
  ctx.restore();
  void ellipseWash;
  void wash;
  void roundRectPath;
}
