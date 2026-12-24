/**
 * 预烘焙的绘本背景层：天空 + 远山 + 海（bakeSky）与陆地 + 小屋 + 火塘 + 泉眼 + 栈桥 + 灯杆（bakeLand）。
 * 冷/暖两套各烘焙一张，运行时按暖度交叉淡入（实时冷→暖过渡，零逐帧重建成本）。
 * 所有形状均由原创代码绘制（抖动墨线 + 水彩晕染 + 蜡笔排线）。
 */
import { blobPts, rr, shape, inkStroke, inkLine, wash, ellipseWash, ellipse, hatch, star4, mulberry32, makeGrainTile, type Ctx, type Pt, type Rng } from './draw';
import { rgba, type Palette } from './palette';

export const WORLD = { x: -64, y: -40, w: 1408, h: 800 };
export const BAKE_SCALE = 1.25;
export const HORIZON = 356;

export function makeLayer(w: number, h: number, scale: number, ox = WORLD.x, oy = WORLD.y): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(-ox, -oy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { canvas, ctx };
}

/** 栈桥上边缘（靠海一侧）与下边缘（靠观众一侧）的 y 坐标。 */
export function dockTop(x: number): number {
  return 566 - ((x - 896) * 74) / 434;
}
export function dockBottom(x: number): number {
  return 612 - ((x - 870) * 64) / 460;
}

function treeTuft(ctx: Ctx, x: number, y: number, r: number, color: string, rng: Rng): void {
  const pts: Pt[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    pts.push([x + Math.cos(a) * r * rr(rng, 0.85, 1.1), y + Math.sin(a) * r * rr(rng, 0.8, 1.15)]);
  }
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  for (const p of pts) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** 天空 + 远山 + 海面底色（冷/暖各一张）。 */
export function bakeSky(p: Palette, warm: number): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer(WORLD.w, WORLD.h, BAKE_SCALE);
  const rng = mulberry32(7717);

  // 天空渐变
  const skyGrad = ctx.createLinearGradient(0, WORLD.y, 0, HORIZON + 20);
  const stops = [0, 0.4, 0.68, 0.86, 1];
  p.sky.forEach((c, i) => skyGrad.addColorStop(stops[Math.min(i, stops.length - 1)], c));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(WORLD.x, WORLD.y, WORLD.w, 440);

  // 星星（上方）
  for (let i = 0; i < 90; i++) {
    const x = rr(rng, WORLD.x, WORLD.x + WORLD.w);
    const y = rr(rng, WORLD.y, 250);
    const a = rr(rng, 0.15, 0.75) * (1 - (y - WORLD.y) / 330);
    star4(ctx, x, y, rr(rng, 1.2, 2.8), p.star, a, rr(rng, 0, 1));
  }

  // 低垂的太阳光晕（画面偏右，落在海上）
  wash(ctx, 1006, 344, 330 + warm * 70, p.sun, 0.5 + warm * 0.18);
  wash(ctx, 1006, 346, 120, p.sun, 0.75);
  ellipse(ctx, 1006, 348, 42 + warm * 4, 42 + warm * 4, rgba(p.sun, 0.85));

  // 水彩云层：多层椭圆晕染 + 亮边
  const cloudBands: [number, number, number, number][] = [
    [90, 120, 190, 34],
    [330, 90, 150, 26],
    [560, 150, 230, 36],
    [820, 110, 160, 26],
    [1080, 170, 210, 32],
    [-20, 220, 170, 28],
    [250, 250, 220, 30],
    [520, 235, 180, 24],
    [760, 268, 240, 30],
    [1010, 250, 190, 24],
    [1180, 300, 200, 30],
  ];
  for (const [cx, cy, rx, ry] of cloudBands) {
    ellipseWash(ctx, cx + rr(rng, -20, 20), cy, rx, ry, p.cloud, warm > 0.5 ? 0.3 : 0.22);
    ellipseWash(ctx, cx + rx * 0.25, cy - ry * 0.35, rx * 0.55, ry * 0.6, p.cloth, 0.26);
    ellipseWash(ctx, cx - rx * 0.3, cy + ry * 0.45, rx * 0.6, ry * 0.55, p.hillFar, 0.08);
    // 云底手绘弧线
    for (let k = 0; k < 3; k++) {
      const lx = cx + rr(rng, -rx * 0.5, rx * 0.4);
      inkStroke(
        ctx,
        [
          [lx, cy + ry * 0.5],
          [lx + rx * 0.22, cy + ry * 0.66],
          [lx + rx * 0.5, cy + ry * 0.48],
        ],
        rgba(p.cloth, 0.2),
        2.2,
        false,
        1,
        rng,
      );
    }
  }

  // 远山/远岛（两层）
  const farHillA: Pt[] = [
    [WORLD.x, HORIZON + 6],
    [-30, 336],
    [60, 326],
    [150, 334],
    [240, 344],
    [320, 355],
    [320, HORIZON + 6],
  ];
  shape(ctx, farHillA, { fill: rgba(p.hillFar, 0.82), closed: true });
  // 远处小灯塔
  ctx.save();
  ctx.fillStyle = rgba(p.hillMid, 0.95);
  ctx.fillRect(150, 296, 14, 34);
  ctx.fillStyle = rgba(p.hillFar, 1);
  ctx.fillRect(147, 290, 20, 8);
  ctx.fillStyle = rgba(p.sun, warm > 0.5 ? 0.85 : 0.5);
  ctx.fillRect(153, 299, 8, 7);
  ctx.restore();

  const farHillB: Pt[] = [
    [930, HORIZON + 6],
    [990, 342],
    [1080, 332],
    [1170, 324],
    [1230, 316],
    [1280, 322],
    [WORLD.x + WORLD.w, 330],
    [WORLD.x + WORLD.w, HORIZON + 6],
  ];
  shape(ctx, farHillB, { fill: rgba(p.hillFar, 0.72), closed: true });
  // 远岛上的小树丛
  for (let i = 0; i < 9; i++) {
    treeTuft(ctx, rr(rng, 1040, 1320), rr(rng, 328, 352), rr(rng, 7, 13), rgba(p.hillMid, 0.7), rng);
  }

  // 中景岬角（左侧，近一点、更深）
  const cape: Pt[] = [
    [WORLD.x, HORIZON + 16],
    [-40, 350],
    [30, 342],
    [110, 346],
    [190, 352],
    [270, 357],
    [340, 364],
    [340, 380],
    [WORLD.x, 380],
  ];
  shape(ctx, cape, { fill: p.hillMid, closed: true, stroke: rgba(p.ink, 0.35), lineWidth: 2.5, jitter: 1.2, rng });
  for (let i = 0; i < 10; i++) {
    treeTuft(ctx, rr(rng, -50, 300), rr(rng, 340, 356), rr(rng, 8, 15), rgba(p.hillFar, 0.75), rng);
  }

  // 海面
  const seaGrad = ctx.createLinearGradient(0, HORIZON, 0, WORLD.y + WORLD.h);
  p.sea.forEach((c, i) => seaGrad.addColorStop([0, 0.22, 0.62, 1][Math.min(i, 3)], c));
  ctx.fillStyle = seaGrad;
  ctx.fillRect(WORLD.x, HORIZON, WORLD.w, WORLD.y + WORLD.h - HORIZON);

  // 海平线的柔光与一缕缕雾气
  const mistGrad = ctx.createLinearGradient(0, 300, 0, 392);
  mistGrad.addColorStop(0, rgba(p.mist, 0));
  mistGrad.addColorStop(0.55, rgba(p.mist, 0.38));
  mistGrad.addColorStop(0.72, rgba(p.mist, 0.42));
  mistGrad.addColorStop(1, rgba(p.mist, 0));
  ctx.fillStyle = mistGrad;
  ctx.fillRect(WORLD.x, 300, WORLD.w, 96);

  // 远处的海波（横向排线，越远越密）
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const y = HORIZON + 8 + Math.pow(t, 1.5) * 330;
    const len = rr(rng, 26, 90) * (0.6 + t * 1.6);
    const x = rr(rng, WORLD.x, WORLD.x + WORLD.w);
    inkStroke(
      ctx,
      [
        [x, y],
        [x + len * 0.5, y - rr(rng, 0, 3)],
        [x + len, y + rr(rng, -1, 1)],
      ],
      rgba(i % 3 === 0 ? p.seaSpark : p.seaLine, 0.12 + t * 0.2),
      rr(rng, 1.6, 3.2),
      false,
      0.8,
      rng,
    );
  }
  // 太阳在海水里的光柱
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    const y = HORIZON + 12 + t * 330;
    const cx = 1006 + Math.sin(i * 1.7) * (8 + t * 26);
    const w = (26 + t * 96) * rr(rng, 0.6, 1.1);
    ellipseWash(ctx, cx, y, w, 5 + t * 7, p.sun, 0.4 - t * 0.18);
    inkStroke(
      ctx,
      [
        [cx - w * 0.7, y],
        [cx, y - 2],
        [cx + w * 0.7, y + 1],
      ],
      rgba(p.seaSpark, 0.5 - t * 0.22),
      rr(rng, 2, 3.6),
      false,
      0.8,
      rng,
    );
  }

  return canvas;
}

/**
 * 合并后的世界层（天空 + 远山 + 海 + 陆地 + 小屋 + 栈桥 + 码头灯）：冷/暖各一张。
 * 合并原因：每帧从 4 张全屏 drawImage 减到 2 张（软光栅/移动端友好）；外层过扫描仍保留。
 */
export function bakeWorld(p: Palette, warm: number): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer(WORLD.w, WORLD.h, BAKE_SCALE);
  const sky = bakeSky(p, warm);
  const land = bakeLand(p, warm);
  ctx.drawImage(sky, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  ctx.drawImage(land, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  return canvas;
}

function stone(ctx: Ctx, x: number, y: number, rx: number, ry: number, p: Palette, rng: Rng, outline = true): void {
  const pts = blobPts(x, y, rx, ry, rng, 0.12, 9);
  shape(ctx, pts, {
    fill: p.rock,
    stroke: outline ? p.woodLine : undefined,
    lineWidth: 3.2,
    jitter: 1,
    rng,
  });
  // 高光与暗部
  wash(ctx, x - rx * 0.3, y - ry * 0.4, rx * 0.7, p.cloth, 0.28);
  ellipseWash(ctx, x + rx * 0.2, y + ry * 0.55, rx * 0.8, ry * 0.5, p.rockDark, 0.4);
  // 小裂纹
  inkLine(ctx, x - rx * 0.2, y - ry * 0.1, x + rx * 0.15, y + ry * 0.2, rgba(p.rockDark, 0.6), 1.6, rng, 0.8);
}

/** 陆地 + 小屋 + 木料架 + 火塘 + 泉眼 + 栈桥 + 码头灯 + 小道具。 */
export function bakeLand(p: Palette, warm: number): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer(WORLD.w, WORLD.h, BAKE_SCALE);
  const rng = mulberry32(424242 + (warm > 0.5 ? 17 : 0));

  // ---------- 岸线/陆地下方的水影 ----------
  ellipseWash(ctx, 760, 640, 300, 120, p.sea[3], 0.42);
  ellipseWash(ctx, 960, 600, 130, 50, p.sea[3], 0.35);

  // ---------- 陆地主体 ----------
  const bank: Pt[] = [
    [-64, 506],
    [30, 474],
    [150, 456],
    [300, 462],
    [450, 470],
    [590, 482],
    [720, 498],
    [820, 524],
    [890, 562],
    [934, 604],
    [910, 640],
    [830, 676],
    [730, 706],
    [660, 730],
    [640, 760],
    [-64, 760],
  ];
  const bankGrad = ctx.createLinearGradient(0, 450, 0, 760);
  bankGrad.addColorStop(0, p.landTop);
  bankGrad.addColorStop(0.45, p.landMid);
  bankGrad.addColorStop(1, p.landBottom);
  shape(ctx, bank, { fill: bankGrad, closed: true });

  // 顶部亮边（沿坡顶的一条柔亮草带）
  const topEdge: Pt[] = [
    [-64, 506],
    [30, 474],
    [150, 456],
    [300, 462],
    [450, 470],
    [590, 482],
    [720, 498],
    [820, 524],
    [890, 562],
  ];
  inkStroke(ctx, topEdge, rgba(p.grassLight, 0.55), 26, false, 2, rng, 0.9);
  inkStroke(ctx, topEdge, rgba(p.grassLight, 0.7), 8, false, 2, rng, 0.9);
  // 坡顶上的草丛
  const tuft = (x: number, y: number, s: number, col: string, alpha = 0.9) => {
    for (let k = -1; k <= 1; k++) {
      inkStroke(
        ctx,
        [
          [x + k * s * 0.35, y],
          [x + k * s * 0.55 + rr(rng, -1, 1), y - s * 0.7],
          [x + k * s * 0.95 + rr(rng, -2, 2), y - s * rr(rng, 0.9, 1.3)],
        ],
        rgba(col, alpha),
        Math.max(1.8, s * 0.16),
        false,
        0.6,
        rng,
      );
    }
  };
  for (let i = 0; i < 64; i++) {
    const x = rr(rng, -40, 880);
    const y = 462 + ((x + 40) / 940) * 130 + rr(rng, -6, 26);
    if (x > 560 && x < 680 && y > 560 && y < 640) continue;
    if (x > 780 && x < 940 && y > 500 && y < 620) continue;
    tuft(x, y, rr(rng, 9, 16), i % 3 === 0 ? p.grassLight : p.grassDark, rr(rng, 0.5, 0.9));
  }
  // 小花（暖版更多）
  const flowerCount = warm > 0.5 ? 30 : 10;
  for (let i = 0; i < flowerCount; i++) {
    const x = rr(rng, 20, 860);
    const y = 500 + rr(rng, 0, 170);
    if (x > 560 && x < 700 && y > 540 && y < 660) continue;
    const col = [p.flower, '#ffd27a', p.cloth][i % 3];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ellipse(ctx, x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2, 3.2, 3.2, col);
    }
    ellipse(ctx, x, y, 2.2, 2.2, '#f7b23a');
  }

  // 右下岸边的岩石与卵石带（海岸线）
  const shore: Pt[] = [
    [870, 560],
    [912, 590],
    [930, 614],
    [906, 644],
    [836, 678],
    [742, 706],
    [678, 730],
  ];
  inkStroke(ctx, shore, p.rim, 20, false, 3, rng, 0.92);
  inkStroke(ctx, shore, rgba(p.soil, 0.9), 6, false, 3, rng, 0.6);
  const pebbleSpots: [number, number][] = [
    [908, 600],
    [922, 624],
    [896, 652],
    [858, 676],
    [806, 696],
    [748, 712],
    [700, 728],
    [870, 620],
    [840, 646],
  ];
  for (const [px, py] of pebbleSpots) {
    stone(ctx, px, py, rr(rng, 13, 22), rr(rng, 8, 12), p, rng, false);
  }

  // ---------- 小路（从小屋门口 → 火塘 → 栈桥口） ----------
  const pathPts: Pt[] = [
    [250, 574],
    [330, 596],
    [430, 610],
    [530, 630],
    [618, 646],
    [724, 652],
    [826, 646],
    [888, 614],
  ];
  inkStroke(ctx, pathPts, rgba(p.path, 0.92), 52, false, 2, rng, 0.96);
  inkStroke(ctx, pathPts, rgba(p.path, 0.55), 34, false, 3, rng, 0.9);
  inkStroke(ctx, pathPts, rgba(p.cloth, 0.28), 12, false, 4, rng, 0.6);
  // 石板/土粒点缀
  for (let i = 0; i < 40; i++) {
    const t = rr(rng, 0.05, 0.95);
    const idx = Math.min(pathPts.length - 2, Math.floor(t * (pathPts.length - 1)));
    const f = t * (pathPts.length - 1) - idx;
    const x = pathPts[idx][0] + (pathPts[idx + 1][0] - pathPts[idx][0]) * f + rr(rng, -16, 16);
    const y = pathPts[idx][1] + (pathPts[idx + 1][1] - pathPts[idx][1]) * f + rr(rng, -10, 10);
    ellipse(ctx, x, y, rr(rng, 2, 5), rr(rng, 1.4, 2.6), rgba(p.pathDark, 0.35));
  }

  // ---------- 小草屋 ----------
  drawHut(ctx, p, rng);

  // ---------- 木料架 ----------
  drawWoodRack(ctx, p, rng);

  // ---------- 火塘（石圈 + 炭） ----------
  drawFirePitBase(ctx, p, rng);

  // ---------- 泉眼（大石 + 竹管 + 石盆） ----------
  drawSpringBase(ctx, p, rng);

  // ---------- 木箱 / 小桶 / 木桶 / 石堆 ----------
  drawCrate(ctx, 296, 630, 62, 42, p, rng);
  // 木桶（屋旁）
  drawBarrel(ctx, 344, 612, 22, 30, p, rng);
  // 岸边石堆（石字的入口，泉眼出水后出现）
  drawStonePile(ctx, 868, 664, p, rng);

  // ---------- 栈桥 + 灯杆 ----------
  drawDock(ctx, p, rng);
  drawLampPost(ctx, p, rng);

  // 水边的倒影底色（桥桩附近）
  for (let i = 0; i < 8; i++) {
    const x = 900 + i * 54;
    ellipseWash(ctx, x, 640 + rr(rng, -6, 20), rr(rng, 26, 50), 7, p.seaSpark, 0.16);
  }

  return canvas;
}

function drawHut(ctx: Ctx, p: Palette, rng: Rng): void {
  // 地基阴影
  ellipseWash(ctx, 200, 580, 150, 22, p.shadow, 0.35);
  // 墙体
  const wall: Pt[] = [
    [98, 574],
    [94, 512],
    [108, 478],
    [196, 462],
    [284, 476],
    [296, 516],
    [294, 574],
  ];
  const wallGrad = ctx.createLinearGradient(0, 462, 0, 580);
  wallGrad.addColorStop(0, p.hutWall);
  wallGrad.addColorStop(1, rgba(p.hutWall, 0.86));
  shape(ctx, wall, { fill: wallGrad, stroke: p.woodLine, lineWidth: 4.2, jitter: 1.5, rng });
  // 墙面水彩阴影与排线
  ellipseWash(ctx, 250, 556, 60, 34, p.hutRoofDark, 0.28);
  ellipseWash(ctx, 140, 500, 46, 30, p.cloth, 0.35);
  hatch(ctx, 104, 486, 180, 80, 22, p.woodDark, rng, 0.12, 1.2, 14, 1.4);
  // 墙脚石头
  for (const [sx, sy, sr] of [
    [104, 578, 16],
    [140, 584, 13],
    [176, 582, 15],
    [286, 580, 15],
  ] as [number, number, number][]) {
    stone(ctx, sx, sy, sr, sr * 0.62, p, rng, false);
  }

  // 门（拱形）
  const door: Pt[] = [
    [214, 574],
    [214, 532],
    [224, 514],
    [240, 508],
    [256, 514],
    [266, 532],
    [266, 574],
  ];
  shape(ctx, door, { fill: p.woodDark, stroke: p.woodLine, lineWidth: 3.8, jitter: 1, rng });
  for (let i = 1; i < 4; i++) inkLine(ctx, 214 + i * 13, 522, 214 + i * 13, 572, rgba(p.woodLine, 0.55), 1.8, rng, 0.8);
  ellipse(ctx, 254, 544, 3.6, 3.6, p.cloth, p.woodLine, 1.6);
  // 门前踏步
  ellipse(ctx, 240, 580, 34, 9, p.path, p.woodLine, 2.4);

  // 圆窗
  ellipse(ctx, 150, 508, 27, 27, p.woodDark, p.woodLine, 3.2);
  ellipse(ctx, 150, 508, 21, 21, p.windowDark);
  wash(ctx, 144, 500, 16, p.cloth, 0.16);
  inkLine(ctx, 150, 488, 150, 528, p.woodLight, 3.2, rng, 0.4);
  inkLine(ctx, 130, 508, 170, 508, p.woodLight, 3.2, rng, 0.4);
  ellipse(ctx, 150, 508, 27, 27, undefined, rgba(p.cloth, 0.55), 2);
  // 窗台小花盆
  ellipse(ctx, 150, 540, 16, 6, p.woodDark, p.woodLine, 2.2);
  for (let i = -1; i <= 1; i++) {
    inkLine(ctx, 150 + i * 7, 538, 150 + i * 10, 524, p.grassDark, 2.2, rng, 1.2);
    ellipse(ctx, 150 + i * 10, 521 + (i === 0 ? -3 : 0), 4.2, 4.2, i === 0 ? '#ffd27a' : p.flower, p.woodLine, 1.2);
  }

  // 茅草屋顶（大圆顶 + 波浪檐口）
  const roof: Pt[] = [
    [66, 492],
    [82, 452],
    [120, 414],
    [164, 392],
    [200, 384],
    [240, 394],
    [286, 420],
    [318, 458],
    [328, 492],
    [298, 502],
    [268, 494],
    [238, 504],
    [206, 496],
    [172, 506],
    [140, 496],
    [106, 504],
    [82, 496],
  ];
  const roofGrad = ctx.createLinearGradient(0, 384, 0, 506);
  roofGrad.addColorStop(0, p.hutRoof);
  roofGrad.addColorStop(0.65, p.hutRoof);
  roofGrad.addColorStop(1, p.hutRoofDark);
  shape(ctx, roof, { fill: roofGrad, stroke: p.woodLine, lineWidth: 4.6, jitter: 1.8, rng });
  // 茅草纹理：从屋脊向下辐射的短笔触
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const x = 78 + t * 242 + rr(rng, -6, 6);
    const topY = 392 + Math.pow(Math.abs(t - 0.5) * 2, 1.6) * 86 + rr(rng, -6, 6);
    const len = rr(rng, 22, 46);
    inkStroke(
      ctx,
      [
        [x, topY],
        [x + (t - 0.5) * 10 + rr(rng, -4, 4), topY + len * 0.6],
        [x + (t - 0.5) * 20 + rr(rng, -5, 5), topY + len],
      ],
      rgba(t % 2 === 0 ? p.hutRoofDark : p.cloth, 0.36),
      rr(rng, 2, 3.6),
      false,
      1,
      rng,
    );
  }
  ctx.restore();
  // 屋脊受光与檐口暗部
  ellipseWash(ctx, 190, 408, 110, 22, p.cloth, 0.32);
  ellipseWash(ctx, 200, 498, 130, 12, p.woodLine, 0.25);
  // 烟囱
  const chimney: Pt[] = [
    [244, 428],
    [248, 388],
    [276, 384],
    [280, 418],
  ];
  shape(ctx, chimney, { fill: p.rock, stroke: p.woodLine, lineWidth: 3.4, jitter: 1, rng });
  shape(ctx, [[242, 390], [246, 378], [280, 374], [284, 386]], { fill: p.rockDark, closed: true, stroke: p.woodLine, lineWidth: 3.2 });
  for (let i = 0; i < 3; i++) inkLine(ctx, 250, 400 + i * 8, 274, 397 + i * 8, rgba(p.rockDark, 0.7), 1.8, rng, 0.8);

  // 布雨棚（屋右侧）
  const awning: Pt[] = [
    [286, 458],
    [332, 470],
    [346, 494],
    [300, 486],
  ];
  shape(ctx, awning, { fill: p.cloth, stroke: p.woodLine, lineWidth: 3.2, jitter: 1, rng });
  for (let i = 1; i < 4; i++) inkLine(ctx, 286 + i * 12, 461 + i * 3, 300 + i * 12, 487 + i * 0.5, p.clothAccent, 3.4, rng, 0.4);
  inkLine(ctx, 332, 470, 330, 496, p.woodDark, 3.4, rng, 0.5);
  // 挂在雨棚下的小贝壳/风铃
  for (let i = 0; i < 3; i++) {
    const x = 304 + i * 12;
    inkLine(ctx, x, 488, x, 500 + i, rgba(p.woodLine, 0.8), 1.4, rng, 0.3);
    ellipse(ctx, x, 504 + i, 3.4, 4.4, i === 1 ? p.flower : p.cloth, p.woodLine, 1.2);
  }
  // 屋顶小旗杆
  inkLine(ctx, 200, 386, 198, 356, p.woodLine, 3.2, rng, 0.4);
  shape(ctx, [[199, 357], [226, 364], [199, 374]], { fill: p.clothAccent, closed: true, stroke: p.woodLine, lineWidth: 2.2, jitter: 0.8, rng });
}

function drawWoodRack(ctx: Ctx, p: Palette, rng: Rng): void {
  ellipseWash(ctx, 404, 572, 68, 12, p.shadow, 0.35);
  // 立柱
  for (const [x, top] of [
    [374, 500],
    [434, 494],
  ] as [number, number][]) {
    shape(
      ctx,
      [
        [x - 6, 568],
        [x - 5, top],
        [x + 5, top - 2],
        [x + 6, 568],
      ],
      { fill: p.woodDark, closed: true, stroke: p.woodLine, lineWidth: 3.6, jitter: 0.9, rng },
    );
    inkLine(ctx, x - 1, top + 10, x - 1, 560, rgba(p.woodLight, 0.4), 2, rng, 1);
  }
  // 横梁
  inkStroke(ctx, [[366, 504], [404, 496], [442, 500]], p.woodDark, 10, false, 1.2, rng);
  inkStroke(ctx, [[366, 504], [404, 496], [442, 500]], p.woodLine, 2.6, false, 1.2, rng);
  // 木板招牌（暂时空白，等孩子认出「木」）
  shape(ctx, [[388, 512], [420, 510], [421, 532], [389, 534]], { fill: p.cloth, closed: true, stroke: p.woodLine, lineWidth: 2.8, jitter: 0.8, rng });
  inkLine(ctx, 394, 523, 414, 521, rgba(p.woodDark, 0.5), 2, rng, 0.6);
  // 堆叠的原木（3 根）
  const logs: [number, number, number, number][] = [
    [370, 548, 64, 17],
    [378, 530, 62, 16],
    [396, 514, 56, 15],
  ];
  for (const [x, y, w, h] of logs) {
    ellipse(ctx, x + w, y, h * 0.55, h * 0.9, p.woodLight, p.woodLine, 3);
    shape(
      ctx,
      [
        [x, y - h * 0.86],
        [x + w, y - h * 0.86],
        [x + w + 4, y],
        [x + w, y + h * 0.86],
        [x, y + h * 0.86],
        [x - 4, y],
      ],
      { fill: p.woodLight, closed: true, stroke: p.woodLine, lineWidth: 3.4, jitter: 0.8, rng },
    );
    // 年轮
    ellipse(ctx, x + w, y, h * 0.36, h * 0.62, p.cloth, p.woodLine, 2.2);
    ellipse(ctx, x + w, y, h * 0.16, h * 0.3, p.hutRoof, p.woodLine, 1.6);
    inkLine(ctx, x + 8, y - h * 0.3, x + w - 12, y - h * 0.35, rgba(p.woodDark, 0.6), 1.8, rng, 1);
  }
  // 斜靠的一根
  ctx.save();
  ctx.translate(452, 566);
  ctx.rotate(-0.42);
  shape(
    ctx,
    [
      [-40, -8],
      [36, -8],
      [42, 0],
      [36, 8],
      [-40, 8],
      [-46, 0],
    ],
    { fill: p.woodDark, closed: true, stroke: p.woodLine, lineWidth: 3.2, jitter: 0.7, rng },
  );
  ellipse(ctx, 39, 0, 5, 8, p.woodLight, p.woodLine, 2);
  ctx.restore();
}

function drawFirePitBase(ctx: Ctx, p: Palette, rng: Rng): void {
  // 地面暗影
  ellipseWash(ctx, 610, 606, 92, 24, p.shadow, 0.4);
  // 灰烬
  ellipse(ctx, 610, 600, 46, 15, rgba(p.rockDark, 0.85));
  ellipse(ctx, 610, 599, 32, 10, rgba(p.ink, 0.55));
  // 石圈
  const ring: [number, number, number][] = [
    [556, 600, 15],
    [572, 614, 17],
    [598, 620, 17],
    [626, 620, 17],
    [652, 612, 16],
    [664, 598, 14],
    [654, 586, 13],
    [628, 580, 13],
    [600, 580, 13],
    [574, 586, 13],
  ];
  for (const [sx, sy, sr] of ring) stone(ctx, sx, sy, sr, sr * 0.72, p, rng, true);
  // 未点燃的木炭/柴
  for (let i = 0; i < 4; i++) {
    const x = 588 + i * 14;
    const y = 600 + (i % 2 === 0 ? -3 : 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(i % 2 === 0 ? 0.25 : -0.3);
    shape(ctx, [[-16, -5], [14, -6], [18, 0], [14, 6], [-16, 5], [-19, 0]], { fill: rgba(p.ink, 0.9), closed: true, stroke: rgba(p.woodLine, 0.9), lineWidth: 2 });
    ctx.restore();
  }
  // 周围小石子
  for (const [x, y] of [
    [536, 612],
    [688, 606],
    [548, 624],
    [672, 622],
  ] as [number, number][]) {
    ellipse(ctx, x, y, 5, 3.4, p.rock, rgba(p.woodLine, 0.7), 1.6);
  }
}

function drawSpringBase(ctx: Ctx, p: Palette, rng: Rng): void {
  ellipseWash(ctx, 880, 560, 90, 16, p.shadow, 0.34);
  // 大苔石（左右两块）
  const big = blobPts(888, 514, 60, 48, rng, 0.1, 11);
  shape(ctx, big, { fill: p.rock, stroke: p.woodLine, lineWidth: 4.2, jitter: 1.5, rng });
  ellipseWash(ctx, 902, 540, 46, 24, p.rockDark, 0.42);
  ellipseWash(ctx, 866, 490, 36, 20, p.cloth, 0.26);
  // 苔藓
  for (let i = 0; i < 6; i++) {
    const mx = 850 + i * 14 + rr(rng, -5, 5);
    const my = 474 + rr(rng, 0, 10);
    ellipseWash(ctx, mx, my, 20, 11, p.moss, 0.7);
  }
  const side = blobPts(930, 536, 30, 24, rng, 0.12, 9);
  shape(ctx, side, { fill: p.rockDark, stroke: p.woodLine, lineWidth: 3.6, jitter: 1.2, rng });
  ellipseWash(ctx, 926, 524, 22, 12, p.moss, 0.55);
  // 出水口（黑洞）
  ellipse(ctx, 846, 510, 13, 11, rgba(p.ink, 0.92), p.woodLine, 2.6);
  // 竹管
  ctx.save();
  ctx.translate(872, 498);
  ctx.rotate(0.46);
  const bamboo = ctx.createLinearGradient(0, -11, 0, 11);
  bamboo.addColorStop(0, '#cfc684');
  bamboo.addColorStop(1, '#9a9552');
  shape(ctx, [[-36, -10], [34, -11], [38, 0], [34, 11], [-36, 10], [-40, 0]], { fill: bamboo, closed: true, stroke: p.woodLine, lineWidth: 3.2, jitter: 0.8, rng });
  inkLine(ctx, -10, -9, -10, 9, rgba(p.woodLine, 0.7), 2.4, rng, 0.4);
  inkLine(ctx, 14, -9, 14, 9, rgba(p.woodLine, 0.7), 2.4, rng, 0.4);
  ellipse(ctx, -37, 0, 4, 9, rgba(p.ink, 0.9));
  ctx.restore();
  // 石盆
  ellipse(ctx, 852, 566, 48, 18, p.rock, p.woodLine, 3.8);
  ellipse(ctx, 852, 564, 36, 11, p.rockDark, rgba(p.woodLine, 0.8), 2.4);
  ellipseWash(ctx, 846, 576, 40, 10, p.rockDark, 0.4);
  // 盆边小石子
  stone(ctx, 806, 568, 11, 8, p, rng, false);
  stone(ctx, 900, 570, 10, 7, p, rng, false);
  // 后方的香蒲/芦苇（静态）
  for (let i = 0; i < 7; i++) {
    const x = 918 + i * 5 + rr(rng, -3, 3);
    const h = rr(rng, 46, 82);
    inkStroke(
      ctx,
      [
        [x, 566],
        [x + rr(rng, -5, 5), 566 - h * 0.5],
        [x + rr(rng, -10, 12), 566 - h],
      ],
      i % 2 === 0 ? p.grassDark : p.moss,
      3 + (i % 2),
      false,
      1,
      rng,
    );
    if (i % 3 === 0) ellipse(ctx, x + 2, 566 - h, 4, 11, p.woodDark, p.woodLine, 1.6, 0.2);
  }
}

function drawCrate(ctx: Ctx, x: number, y: number, w: number, h: number, p: Palette, rng: Rng): void {
  ellipseWash(ctx, x, y + h * 0.45, w * 0.7, 8, p.shadow, 0.3);
  shape(
    ctx,
    [
      [x - w / 2, y - h / 2],
      [x + w / 2, y - h / 2 - 2],
      [x + w / 2 + 3, y + h / 2],
      [x - w / 2 + 2, y + h / 2 + 2],
    ],
    { fill: p.woodDark, closed: true, stroke: p.woodLine, lineWidth: 3.4, jitter: 0.9, rng },
  );
  shape(ctx, [[x - w / 2 - 2, y - h / 2 - 4], [x + w / 2 + 2, y - h / 2 - 6], [x + w / 2, y - h / 2 + 2], [x - w / 2, y - h / 2 + 3]], {
    fill: p.woodLight,
    closed: true,
    stroke: p.woodLine,
    lineWidth: 3,
    jitter: 0.7,
    rng,
  });
  inkLine(ctx, x - w / 2 + 4, y - 2, x + w / 2 - 2, y - 4, rgba(p.woodLine, 0.6), 2, rng, 0.7);
  inkLine(ctx, x - w / 2 + 10, y - h / 2 + 4, x - w / 2 + 12, y + h / 2 - 2, rgba(p.woodLine, 0.6), 2, rng, 0.7);
  inkLine(ctx, x + w / 2 - 12, y - h / 2 + 4, x + w / 2 - 10, y + h / 2 - 2, rgba(p.woodLine, 0.6), 2, rng, 0.7);
  // 箱顶的小木架（纸人彩蛋的“舞台”）
  ellipse(ctx, x, y - h / 2 - 6, 22, 5, p.cloth, p.woodLine, 2.2);
}

function drawBarrel(ctx: Ctx, x: number, y: number, rx: number, ry: number, p: Palette, rng: Rng): void {
  ellipseWash(ctx, x, y + ry + 2, rx * 1.1, 6, p.shadow, 0.3);
  shape(
    ctx,
    [
      [x - rx * 0.82, y - ry],
      [x + rx * 0.82, y - ry],
      [x + rx, y],
      [x + rx * 0.82, y + ry],
      [x - rx * 0.82, y + ry],
      [x - rx, y],
    ],
    { fill: p.woodDark, closed: true, stroke: p.woodLine, lineWidth: 3.2, jitter: 0.8, rng },
  );
  ellipse(ctx, x, y - ry, rx * 0.82, ry * 0.28, p.woodLight, p.woodLine, 2.4);
  inkLine(ctx, x - rx * 0.95, y - ry * 0.35, x + rx * 0.95, y - ry * 0.35, rgba(p.ink, 0.6), 3, rng, 0.4);
  inkLine(ctx, x - rx * 0.95, y + ry * 0.4, x + rx * 0.95, y + ry * 0.4, rgba(p.ink, 0.6), 3, rng, 0.4);
  for (let i = -1; i <= 1; i++) inkLine(ctx, x + i * rx * 0.4, y - ry * 0.8, x + i * rx * 0.45, y + ry * 0.8, rgba(p.woodLine, 0.45), 1.8, rng, 0.6);
}

function drawStonePile(ctx: Ctx, x: number, y: number, p: Palette, rng: Rng): void {
  ellipseWash(ctx, x, y + 8, 54, 12, p.shadow, 0.3);
  stone(ctx, x - 20, y + 4, 22, 15, p, rng);
  stone(ctx, x + 16, y + 6, 20, 14, p, rng);
  stone(ctx, x - 2, y - 8, 24, 17, p, rng);
  stone(ctx, x + 30, y - 6, 12, 9, p, rng, false);
  ellipseWash(ctx, x - 4, y - 18, 22, 8, p.moss, 0.6);
}

function drawDock(ctx: Ctx, p: Palette, rng: Rng): void {
  const x0 = 874;
  const x1 = WORLD.x + WORLD.w + 10;
  // 桥下水面阴影
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, dockBottom(x0) + 4);
  ctx.lineTo(x1, dockBottom(x1) + 4);
  ctx.lineTo(x1, dockBottom(x1) + 46);
  ctx.lineTo(x0 + 10, dockBottom(x0) + 56);
  ctx.closePath();
  ctx.fillStyle = rgba(p.sea[3], 0.55);
  ctx.fill();
  ctx.restore();
  // 桥桩
  for (const px of [930, 1010, 1090, 1170, 1250, 1330]) {
    const bt = dockBottom(px);
    shape(ctx, [[px - 7, bt - 2], [px + 7, bt - 4], [px + 8, bt + 34], [px - 8, bt + 38]], {
      fill: p.woodDark,
      closed: true,
      stroke: p.woodLine,
      lineWidth: 3,
      jitter: 0.8,
      rng,
    });
    ellipseWash(ctx, px, bt + 40, 18, 5, p.seaSpark, 0.3);
  }
  // 桥面
  const deck: Pt[] = [
    [x0 - 6, dockTop(880)],
    [x1, dockTop(x1)],
    [x1, dockBottom(x1)],
    [x0 - 10, dockBottom(x0)],
  ];
  const grad = ctx.createLinearGradient(0, 500, 0, 615);
  grad.addColorStop(0, p.woodLight);
  grad.addColorStop(1, p.woodDark);
  shape(ctx, deck, { fill: grad, closed: true, stroke: p.woodLine, lineWidth: 4.4, jitter: 1.2, rng });
  // 木板缝 + 木纹
  let i = 0;
  for (let x = 892; x < x1 - 12; x += 34) {
    const yt = dockTop(x);
    const yb = dockBottom(x);
    inkLine(ctx, x, yt + 3, x - 3, yb - 3, rgba(p.woodLine, 0.62), 2.4, rng, 0.9);
    // 每块板中间的浅色高光/钉眼
    const mx = x + 17;
    const my = (dockTop(mx) + dockBottom(mx)) / 2;
    if (i % 2 === 0) {
      inkLine(ctx, mx - 9, my - 5, mx + 9, my - 8, rgba(p.cloth, 0.32), 3, rng, 1);
    } else {
      inkLine(ctx, mx - 8, my + 6, mx + 10, my + 2, rgba(p.woodLine, 0.3), 2.2, rng, 1);
    }
    ellipse(ctx, mx - 8, dockTop(mx) + 9, 2.2, 2.2, rgba(p.woodLine, 0.7));
    ellipse(ctx, mx - 10, dockBottom(mx) - 10, 2.2, 2.2, rgba(p.woodLine, 0.7));
    i += 1;
  }
  // 上沿厚边
  inkStroke(ctx, [[x0 - 4, dockTop(884) + 3], [1100, dockTop(1100) + 3], [x1, dockTop(x1) + 3]], rgba(p.woodLine, 0.85), 7, false, 1, rng, 0.85);
  inkStroke(ctx, [[x0 - 6, dockBottom(880) - 3], [1100, dockBottom(1100) - 3], [x1, dockBottom(x1) - 3]], rgba(p.woodLine, 0.85), 6, false, 1, rng, 0.85);

  // 绳栏（远端一侧）：短木桩 + 下垂的绳子
  const posts: [number, number][] = [
    [922, 502],
    [1330, 430],
  ];
  for (const [px, top] of posts) {
    const baseY = dockTop(px) + 4;
    shape(ctx, [[px - 6, baseY], [px - 5, top], [px + 5, top - 1], [px + 6, baseY]], {
      fill: p.woodDark,
      closed: true,
      stroke: p.woodLine,
      lineWidth: 3.4,
      jitter: 0.8,
      rng,
    });
    ellipse(ctx, px, top - 2, 8, 5, p.woodLight, p.woodLine, 2.4);
  }
  const rope = (a: Pt, b: Pt, sag: number) => {
    const pts: Pt[] = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * sag]);
    }
    inkStroke(ctx, pts, rgba(p.cloth, 0.95), 7, false, 1, rng, 1);
    inkStroke(ctx, pts, p.woodLine, 2.6, false, 0.8, rng, 0.9);
  };
  rope([922, 512], [1140, 478], 26);
  rope([1140, 478], [1330, 440], 24);
  rope([922, 548], [1140, 522], 20);

  // 桥头的小绳圈
  for (let k = 0; k < 3; k++) ellipse(ctx, 914, 604, 17 - k * 4, 7 - k * 1.5, undefined, rgba(p.cloth, 0.9), 3.2, -0.08);
  ellipse(ctx, 914, 604, 17, 7, undefined, p.woodLine, 1.6, -0.08);

  // 桥上的小木箱（靠灯杆）
  drawCrate(ctx, 1236, 516, 44, 30, p, rng);
}

function drawLampPost(ctx: Ctx, p: Palette, rng: Rng): void {
  const bx = 1140;
  const baseY = dockTop(bx) + 16;
  // 灯杆底座
  ellipse(ctx, bx, baseY + 2, 20, 7, p.woodDark, p.woodLine, 3);
  // 灯杆
  shape(
    ctx,
    [
      [bx - 6, baseY],
      [bx - 4, 470],
      [bx - 4, 404],
      [bx + 4, 404],
      [bx + 4, 470],
      [bx + 6, baseY],
    ],
    { fill: p.woodDark, closed: true, stroke: p.woodLine, lineWidth: 3.6, jitter: 0.8, rng },
  );
  inkLine(ctx, bx - 1, 480, bx - 1, 420, rgba(p.woodLight, 0.4), 2.2, rng, 1);
  // 横臂 + 卷曲铁艺
  inkStroke(ctx, [[bx, 410], [bx - 36, 404], [bx - 34, 388], [bx, 384], [bx + 34, 388], [bx + 30, 404], [bx, 410]], p.woodLine, 5, false, 1, rng, 0.85);
  inkStroke(ctx, [[bx - 30, 402], [bx - 14, 394], [bx, 398]], rgba(p.cloth, 0.5), 2, false, 0.5, rng, 0.8);
  // 吊环
  ellipse(ctx, bx, 390, 6, 8, undefined, p.woodLine, 3);
  // 灯笼
  const ly = 372;
  ctx.save();
  // 挂绳
  inkLine(ctx, bx, 384, bx, ly - 30, p.woodLine, 3, rng, 0.3);
  // 灯帽
  shape(ctx, [[bx - 14, ly - 30], [bx, ly - 42], [bx + 14, ly - 30], [bx + 22, ly - 24], [bx - 22, ly - 24]], {
    fill: p.woodLine,
    closed: true,
    stroke: p.woodLine,
    lineWidth: 2.6,
    jitter: 0.6,
    rng,
  });
  // 灯身（未亮时是灰白玻璃/纸）
  const body = ctx.createLinearGradient(bx - 24, 0, bx + 24, 0);
  body.addColorStop(0, p.lampBody);
  body.addColorStop(0.5, p.cloth);
  body.addColorStop(1, p.lampBody);
  shape(
    ctx,
    [
      [bx - 20, ly - 24],
      [bx + 20, ly - 24],
      [bx + 26, ly],
      [bx + 20, ly + 26],
      [bx - 20, ly + 26],
      [bx - 26, ly],
    ],
    { fill: body, closed: true, stroke: p.woodLine, lineWidth: 3.8, jitter: 0.8, rng },
  );
  // 灯骨
  for (const k of [-11, 0, 11]) inkLine(ctx, bx + k, ly - 23, bx + k * 1.25, ly + 25, rgba(p.woodLine, 0.38), 2.2, rng, 0.4);
  inkLine(ctx, bx - 22, ly, bx + 22, ly, rgba(p.woodLine, 0.38), 2.2, rng, 0.4);
  // 灯底 + 流苏
  shape(ctx, [[bx - 18, ly + 26], [bx + 18, ly + 26], [bx + 10, ly + 36], [bx - 10, ly + 36]], {
    fill: p.woodLine,
    closed: true,
    stroke: p.woodLine,
    lineWidth: 2.4,
    jitter: 0.5,
    rng,
  });
  inkLine(ctx, bx, ly + 36, bx + 2, ly + 52, p.clothAccent, 3.4, rng, 0.8);
  ellipse(ctx, bx + 2, ly + 54, 4.5, 6, p.clothAccent, p.woodLine, 1.6);
  ctx.restore();
}

/**
 * 屏幕空间前景（固定 1280×720，不随镜头移动）：纸纹颗粒 + 柔和暗角 + 顶部轻压 + 角落草叶剪影。
 * 运行时整张 drawImage 一次叠加（source-over），不再逐帧 multiply 整屏颗粒。
 */
export function bakeForeground(): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer(1280, 720, 1.25, 0, 0);
  const rng = mulberry32(99173);
  // 角落草叶剪影（先画，再叠颗粒与暗角）
  const blades = (cx: number, dir: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const bx = cx + rr(rng, -70, 70) * dir;
      const h = rr(rng, 46, 112);
      const lean = rr(rng, 20, 74) * dir;
      inkStroke(
        ctx,
        [
          [bx, 734],
          [bx + lean * 0.3 + rr(rng, -8, 8), 734 - h * 0.55],
          [bx + lean, 734 - h],
        ],
        `rgba(22,20,24,${rr(rng, 0.42, 0.72)})`,
        rr(rng, 6, 11),
        false,
        1.5,
        rng,
      );
    }
  };
  blades(-14, -1, 10);
  blades(54, 1, 5);
  blades(1294, 1, 10);
  blades(1226, -1, 5);
  // 纸纹颗粒（平铺）
  const pat = ctx.createPattern(makeGrainTile(256), 'repeat');
  if (pat) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, 1280, 720);
    ctx.restore();
  }
  // 暗角（柔和，不压暗中心）
  const vg = ctx.createRadialGradient(640, 356, 270, 640, 356, 770);
  vg.addColorStop(0, 'rgba(18,14,22,0)');
  vg.addColorStop(0.72, 'rgba(18,14,22,0.10)');
  vg.addColorStop(1, 'rgba(18,14,22,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 1280, 720);
  // 顶部轻压
  const tg = ctx.createLinearGradient(0, 0, 0, 110);
  tg.addColorStop(0, 'rgba(16,12,24,0.26)');
  tg.addColorStop(1, 'rgba(16,12,24,0)');
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, 1280, 130);
  return canvas;
}
