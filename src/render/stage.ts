/**
 * Stage：手绘 2.5D 立体绘本舞台（Canvas 2D）。
 * - 预烘焙冷/暖两套场景层 → 按暖度交叉淡入（实时冷→暖）；
 * - 动态火/水/灯/石/纸人/船/粒子/字灵/气泡；
 * - 角色走位与演出由事件驱动（onEvents）；
 * - 相机：默认 1.0，认读时轻推近，收尾拉远（配合 64px 过扫描烘焙）。
 * 坐标：逻辑 1280×720；所有点击/命中都在逻辑坐标下完成（由 toLogical 映射）。
 */
import { CHAPTER, CHARS_BY_ID, type ChaptersFile, type HotspotDef, type ResidentDef, type StringsFile } from '../content';
import type { CharId, GameEvent, GameState } from '../core/types';
import { residentView, warmthOf, type GoalLike } from '../core/selectors';
import { BAKE_SCALE, HORIZON, WORLD, bakeForeground, bakeWorld } from './background';
import { drawCharacter, type CharPose, type ResidentId } from './characters';
import { clamp, easeInOut, lerp, roundRectPath, star4, type Ctx } from './draw';
import { COLD, WARM, mixPalette, rgba } from './palette';
import { Particles, emitBreath, emitBurstPetal, emitDroplets, emitDust, emitEmbers, emitFireflies, emitHearts, emitNotes, emitSparks, makePuffSet, type PuffSet } from './particles';
import {
  CRATE_TOP,
  drawBirds,
  drawBoat,
  drawBubble,
  drawDolls,
  drawFire,
  drawHintArc,
  drawHintRing,
  drawHutGlow,
  drawLampGlow,
  drawNeedBadge,
  drawSeaShimmer,
  drawSmoke,
  drawSpringWater,
  drawStones,
  drawWisp,
  drawWoodToken,
  bakeBoat,
  FIRE,
  LAMP,
  STONE_LANTERN,
  type BubbleView,
  type NeedIcon,
} from './props';

export interface StageView {
  goal: GoalLike | null;
  overlayOpen: boolean;
  trayHotspotId: string | null;
  dim: number;
  paused: boolean;
  /** 底部托盘打开时把整个场景往上“抬”一点，避免角色被卡片挡住（屏幕逻辑像素）。 */
  lift: number;
}

export type HitResult =
  | { kind: 'char'; id: ResidentId }
  | { kind: 'hotspot'; id: string }
  | { kind: 'log' }
  | { kind: 'boat' }
  | { kind: 'ground' };

type AnimKey = 'fire' | 'campfire' | 'water' | 'lamp' | 'stoneRing' | 'stoneLantern' | 'dolls' | 'bunting' | 'afterglow' | 'hutGlow';

interface Actor {
  id: ResidentId;
  def: ResidentDef;
  x: number;
  y: number;
  tx: number;
  ty: number;
  facing: 1 | -1;
  moving: boolean;
  walkPhase: number;
  walkBlend: number;
  sit: number;
  sitTarget: number;
  sitEnabled: boolean;
  popT: number;
  hopT: number;
  hopDur: number;
  hopH: number;
  wave: number;
  hum: number;
  lookUp: number;
  drinkSeq: 'none' | 'goto' | 'drinking' | 'hop' | 'rest';
  drinkT: number;
  drinkAnim: number;
  atSpotKey: string;
  bubblePos: [number, number];
}

interface QueuedBubble {
  actorId: ResidentId;
  text: string;
  delay: number;
  dur: number;
  t: number;
  state: 'wait' | 'in' | 'hold' | 'out';
  alpha: number;
  appear: number;
}

const CHAR_ANCHOR: Record<ResidentId, { x: number; y: number; r: number }> = {
  anuo: { x: 0, y: -68, r: 62 },
  ali: { x: 0, y: -76, r: 62 },
  xiaoman: { x: 0, y: -64, r: 58 },
  ahe: { x: 0, y: -82, r: 64 },
};

export class Stage {
  readonly canvas: HTMLCanvasElement;
  private ctx: Ctx;
  private chapters: ChaptersFile;
  private strings: StringsFile;
  private S = 1; // backing scale (canvas.width / 1280)

  private layers!: { worldCold: HTMLCanvasElement; worldWarm: HTMLCanvasElement };
  private fxSmall!: HTMLCanvasElement;
  private fx!: HTMLCanvasElement;
  private fxCtx!: Ctx;
  private boatSprites!: { cold: HTMLCanvasElement; warm: HTMLCanvasElement };
  private puffs!: PuffSet;

  private t = 0;
  private lastMs = 0;
  private resizeInfo = { cssW: 1280, cssH: 720, dpr: 1 };
  private firstFrameMs = 0;
  private warmth = 0;
  private anims: Record<AnimKey, number> = {
    fire: 0,
    campfire: 0,
    water: 0,
    lamp: 0,
    stoneRing: 0,
    stoneLantern: 0,
    dolls: 0,
    bunting: 0,
    afterglow: 0,
    hutGlow: 0,
  };
  private firePop = 0;
  private lampPop = 0;
  private boatRock = 0;

  private actors: Record<ResidentId, Actor>;
  private bubbles: QueuedBubble[] = [];
  private particles = new Particles();
  private timers: { at: number; fn: () => void }[] = [];

  // camera
  private cam = { x: 640, y: 360, zoom: 1 };
  private lift = 0;
  private cutscene: { t: number; duration: number; hold: number; zoom: number; cx: number; cy: number; done: boolean } | null = null;
  onCutsceneDone: (() => void) | null = null;

  // log token interaction
  private logDrag = false;
  private logCarried = false;
  private logDragPos: [number, number] = [404, 452];

  // emitters
  private emitAcc: Record<string, number> = { ember: 0, dust: 0, fly: 0, drop: 0, petal: 0, breath: 0, note: 0, heart: 0 };
  private fireWasLit = false;

  // perf
  private frameMs = 0;
  private fps = 60;
  private frameCounter = 0;
  private slowChecks = 0;
  private _drawOps = 0;
  quality: 1 | 2 = 2;
  private qualityLocked = false;

  constructor(canvas: HTMLCanvasElement, opts?: { chapters?: ChaptersFile; strings?: StringsFile }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.chapters = opts?.chapters ?? CHAPTER;
    this.strings = opts?.strings ?? ({} as StringsFile);
    this.S = canvas.width / 1280;
    this.puffs = makePuffSet();
    this.fx = document.createElement('canvas');
    this.fxCtx = this.fx.getContext('2d')!;
    this.bake();
    this.buildFx();
    this.actors = this.createActors();
    void this.strings;
  }

  private bake(): void {
    this.layers = {
      worldCold: bakeWorld(COLD, 0),
      worldWarm: bakeWorld(WARM, 1),
    };
    this.fxSmall = bakeForeground();
    this.boatSprites = { cold: bakeBoat(COLD), warm: bakeBoat(WARM) };
  }

  /** 屏幕空间前景（纸纹 + 暗角 + 角落草）按主画布分辨率缩放一次，逐帧只 drawImage 一次。 */
  private buildFx(): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (this.fx.width !== w || this.fx.height !== h) {
      this.fx.width = w;
      this.fx.height = h;
    }
    this.fxCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.fxCtx.clearRect(0, 0, w, h);
    this.fxCtx.imageSmoothingEnabled = true;
    this.fxCtx.imageSmoothingQuality = 'high';
    this.fxCtx.drawImage(this.fxSmall, 0, 0, w, h);
  }

  /**
   * 画布分辨率跟随显示尺寸：
   * - 高画质（quality 2）：按设备 DPR（上限 2）渲染，上限 2000px 宽（iPad 视网膜 2000×1125 清晰）；
   * - 低画质（quality 1，自动降级后）：有效像素比 ≤1.25、宽度上限 1280px（软件光栅/低端设备省 2–4× 填充）。
   * 烘焙层固定 1.25× 过扫描，与画布分辨率解耦。
   */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.resizeInfo = { cssW: cssWidth, cssH: cssHeight, dpr };
    const hi = this.quality >= 2;
    const effDpr = hi ? Math.min(dpr, 2) : Math.min(dpr, 1.25);
    const cap = hi ? 2000 : 1280;
    const w = Math.round(clamp(cssWidth * effDpr, 640, cap));
    const h = Math.round(w * (720 / 1280));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.S = this.canvas.width / 1280;
    this.buildFx();
    void cssHeight;
  }

  /* ---------------------------- actors ---------------------------- */

  private createActors(): Record<ResidentId, Actor> {
    const out = {} as Record<ResidentId, Actor>;
    for (const def of this.chapters.residents) {
      const id = def.id as ResidentId;
      const [x, y] = def.spots.idle ?? [640, 600];
      out[id] = {
        id,
        def,
        x,
        y,
        tx: x,
        ty: y,
        facing: 1,
        moving: false,
        walkPhase: 0,
        walkBlend: 0,
        sit: 0,
        sitTarget: 0,
        sitEnabled: false,
        popT: 0,
        hopT: -1,
        hopDur: 0.6,
        hopH: 24,
        wave: 0,
        hum: 0,
        lookUp: 0,
        drinkSeq: 'none',
        drinkT: 0,
        drinkAnim: 0,
        atSpotKey: 'idle',
        bubblePos: [x, y - 150],
      };
    }
    return out;
  }

  private resetActorsFromState(state: GameState, instant: boolean): void {
    for (const def of this.chapters.residents) {
      const id = def.id as ResidentId;
      const a = this.actors[id];
      const view = residentView(def, state);
      const spot = def.spots[view.spot] ?? def.spots.idle;
      a.atSpotKey = view.spot;
      a.tx = spot[0];
      a.ty = spot[1];
      if (instant) {
        a.x = spot[0];
        a.y = spot[1];
        a.moving = false;
        a.walkBlend = 0;
        a.drinkSeq = 'none';
        a.drinkAnim = 0;
      }
      a.sitEnabled = (id === 'anuo' && state.flags.fireLit) || (id === 'ahe' && state.flags.campfire);
      a.sitTarget = a.sitEnabled ? 1 : 0;
      if (instant) a.sit = a.sitTarget;
    }
  }

  private goTo(a: Actor, spotKey: string, x?: number, y?: number): void {
    const sp = this.actors[a.id].def.spots[spotKey];
    const tx = x ?? sp?.[0] ?? a.tx;
    const ty = y ?? sp?.[1] ?? a.ty;
    this.setTarget(a, tx, ty, spotKey);
  }

  private setTarget(a: Actor, tx: number, ty: number, spotKey = ''): void {
    if (Math.hypot(tx - a.x, ty - a.y) < 2) {
      a.tx = tx;
      a.ty = ty;
      if (spotKey) a.atSpotKey = spotKey;
      return;
    }
    a.tx = tx;
    a.ty = ty;
    a.atSpotKey = spotKey;
    a.facing = tx >= a.x ? 1 : -1;
  }

  /* ---------------------------- public API ---------------------------- */

  /** 状态变化（读档/重开）时同步动画值与站位。 */
  syncFromState(state: GameState, instant: boolean): void {
    const f = state.flags;
    const targets: Record<AnimKey, boolean> = {
      fire: f.fireLit,
      campfire: f.campfire,
      water: f.waterOut,
      lamp: f.lampLit,
      stoneRing: f.stoneRing,
      stoneLantern: f.stoneLantern,
      dolls: f.dolls,
      bunting: f.bunting,
      afterglow: f.afterglow,
      hutGlow: f.fireLit,
    };
    for (const k of Object.keys(targets) as AnimKey[]) {
      if (instant) this.anims[k] = targets[k] ? 1 : 0;
    }
    if (instant) {
      this.warmth = warmthOf(state, this.chapters.scene.warmth);
      this.firePop = 0;
      this.lampPop = 0;
    }
    this.resetActorsFromState(state, instant);
    this.fireWasLit = f.fireLit;
  }

  /** 事件 → 角色演出 / 粒子 / 计时器。 */
  onEvents(events: GameEvent[], state: GameState): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'fireLit': {
          this.firePop = 1;
          emitSparks(this.particles, FIRE.x, FIRE.y - 30, 22, ['#ffe08a', '#ffb347', '#ff7a2a'], 190);
          const anuo = this.actors.anuo;
          anuo.sitEnabled = true;
          anuo.sitTarget = 1;
          this.goTo(anuo, 'fire');
          this.schedule(2.2, () => emitHearts(this.particles, anuo.x, anuo.y - 130, 3));
          break;
        }
        case 'waterOut': {
          emitDroplets(this.particles, 846, 556, 14);
          emitSparks(this.particles, 850, 552, 12, ['#d9f6ff', '#a8e4ff', '#ffffff'], 120);
          const ali = this.actors.ali;
          ali.drinkSeq = 'goto';
          ali.atSpotKey = 'drink';
          this.goTo(ali, 'drink');
          break;
        }
        case 'woodPlaced': {
          emitSparks(this.particles, FIRE.x, FIRE.y - 16, 10, ['#ffd27a', '#ffe9a8'], 90);
          this.firePop = Math.max(this.firePop, 0.5);
          break;
        }
        case 'campfire': {
          this.firePop = 1;
          emitSparks(this.particles, FIRE.x, FIRE.y - 44, 40, ['#ffe08a', '#ffb347', '#ff7a2a', '#fff3c4'], 240);
          for (let i = 0; i < 18; i++) emitEmbers(this.particles, FIRE.x, FIRE.y - 30, true);
          const ahe = this.actors.ahe;
          ahe.sitEnabled = true;
          ahe.sitTarget = 1;
          this.goTo(ahe, 'fire');
          const xm = this.actors.xiaoman;
          this.goTo(xm, 'campfire');
          const ali = this.actors.ali;
          if (ali.drinkSeq === 'none' || ali.drinkSeq === 'rest') {
            ali.drinkSeq = 'rest';
            const sp = this.actors.ali.def.spots;
            const view = residentView(ali.def, state);
            const p = sp[view.spot] ?? sp.idle;
            this.setTarget(ali, p[0], p[1], view.spot);
          }
          break;
        }
        case 'lampLit': {
          this.lampPop = 1;
          emitSparks(this.particles, LAMP.x, LAMP.y, 30, ['#fff3c4', '#ffe08a', '#ffffff', '#ffd27a'], 170);
          this.schedule(0.5, () => emitHearts(this.particles, this.actors.xiaoman.x, this.actors.xiaoman.y - 140, 3));
          const xm = this.actors.xiaoman;
          this.goTo(xm, 'lamp');
          break;
        }
        case 'stoneRing': {
          emitSparks(this.particles, 760, 650, 14, ['#f2ead8', '#d8e6c0', '#ffffff'], 110);
          break;
        }
        case 'stoneLantern': {
          emitSparks(this.particles, STONE_LANTERN.x, STONE_LANTERN.y - 30, 18, ['#ffe9a8', '#ffd27a', '#fff3c4'], 120);
          emitHearts(this.particles, STONE_LANTERN.x, STONE_LANTERN.y - 70, 2);
          break;
        }
        case 'dolls': {
          emitHearts(this.particles, CRATE_TOP.x, CRATE_TOP.y - 30, 4);
          emitSparks(this.particles, CRATE_TOP.x, CRATE_TOP.y - 26, 12, ['#ffd9c2', '#ffe9a8', '#ffffff'], 100);
          break;
        }
        case 'bunting': {
          for (let i = 0; i < 5; i++) emitSparks(this.particles, 260 + i * 190, 380 + Math.sin((i / 4) * Math.PI) * 40, 8, ['#ffd27a', '#ffb0a0', '#a8dce0', '#fff3c4'], 120);
          emitHearts(this.particles, 640, 390, 4);
          break;
        }
        case 'afterglow': {
          emitSparks(this.particles, 640, 330, 26, ['#ffd9c2', '#ffe9a8', '#ffc4c0'], 200);
          emitHearts(this.particles, this.actors.ahe.x, this.actors.ahe.y - 140, 3);
          break;
        }
        case 'traceUpgraded': {
          const loc = this.charUpgradePos(ev.charId);
          emitSparks(this.particles, loc[0], loc[1], 20, ['#fff3c4', '#ffe08a', '#ffffff'], 150);
          if (ev.charId === 'huo' || ev.charId === 'mu') this.firePop = Math.max(this.firePop, 0.8);
          if (ev.charId === 'deng') this.lampPop = Math.max(this.lampPop, 0.8);
          if (ev.charId === 'shui') emitDroplets(this.particles, 850, 556, 10);
          break;
        }
        default:
          break;
      }
    }
  }

  private charUpgradePos(id: CharId): [number, number] {
    switch (id) {
      case 'huo':
        return [FIRE.x, FIRE.y - 50];
      case 'shui':
        return [852, 556];
      case 'mu':
        return [FIRE.x, FIRE.y - 20];
      case 'shi':
        return [STONE_LANTERN.x, STONE_LANTERN.y - 36];
      case 'deng':
        return [LAMP.x, LAMP.y];
      case 'ren':
        return [CRATE_TOP.x, CRATE_TOP.y - 30];
      case 'nuan':
        return [640, 330];
    }
  }

  schedule(delay: number, fn: () => void): void {
    this.timers.push({ at: this.t + delay, fn });
  }

  showBubble(actorId: string, text: string, delay = 0, dur = 3.2): void {
    const id = actorId as ResidentId;
    if (!this.actors[id]) return;
    // 同一角色旧气泡被顶掉，避免叠字
    this.bubbles = this.bubbles.filter((b) => b.actorId !== id || b.state === 'wait');
    this.bubbles.push({ actorId: id, text, delay, dur, t: 0, state: 'wait', alpha: 0, appear: 0 });
  }

  clearBubbles(): void {
    this.bubbles = [];
  }

  notifyCharacterClick(id: ResidentId): void {
    const a = this.actors[id];
    if (!a) return;
    a.popT = 0.32;
    if (a.drinkSeq === 'none' || a.drinkSeq === 'rest') {
      a.hopT = 0;
      a.hopDur = 0.42;
      a.hopH = 14;
    }
  }

  notifyBoatClick(): void {
    this.boatRock = 1;
    emitDroplets(this.particles, 1176, 676, 6);
  }

  setLogDrag(x: number, y: number, dragging: boolean): void {
    this.logDrag = dragging;
    if (dragging) this.logDragPos = [x, y];
  }

  setLogCarried(v: boolean): void {
    this.logCarried = v;
  }

  /** 木料 token 当前世界坐标。 */
  logTokenPos(state: GameState): [number, number] {
    if (this.logDrag) return this.logDragPos;
    if (this.logCarried) return [566, 544 + Math.sin(this.t * 2.4) * 4];
    return [404, 452 + Math.sin(this.t * 2.2) * 4];
  }

  startCutscene(): void {
    const c = this.chapters.ending.camera;
    this.cutscene = { t: 0, duration: c.duration, hold: c.hold, zoom: c.zoom, cx: c.cx, cy: c.cy, done: false };
    this.logCarried = false;
    this.logDrag = false;
  }

  endCutscene(): void {
    this.cutscene = null;
  }

  isCutsceneActive(): boolean {
    return !!this.cutscene;
  }

  /* ---------------------------- coordinates ---------------------------- */

  toLogical(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [((clientX - r.left) / r.width) * 1280, ((clientY - r.top) / r.height) * 720];
  }

  /** 世界坐标 → 客户端坐标（e2e / 巡检用）。 */
  worldToClient(wx: number, wy: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const sx = (wx - this.cam.x) * this.cam.zoom + 640;
    const sy = (wy - this.cam.y) * this.cam.zoom + 360 - this.lift;
    return [r.left + (sx / 1280) * r.width, r.top + (sy / 720) * r.height];
  }

  clientToWorld(clientX: number, clientY: number): [number, number] {
    const [lx, ly] = this.toLogical(clientX, clientY);
    return [(lx - 640) / this.cam.zoom + this.cam.x, (ly - (360 - this.lift)) / this.cam.zoom + this.cam.y];
  }

  hotspotCenter(id: string): [number, number] {
    const h = this.chapters.scene.hotspots.find((x) => x.id === id);
    return h ? [h.x, h.y] : [640, 360];
  }

  actorCenter(id: ResidentId): [number, number] {
    const a = this.actors[id];
    const anc = CHAR_ANCHOR[id];
    return [a.x + anc.x, a.y + anc.y * a.def.scale];
  }

  /* ---------------------------- hit test ---------------------------- */

  hitTest(lx: number, ly: number, state: GameState): HitResult {
    // 逻辑坐标 → 世界坐标
    const wx = (lx - 640) / this.cam.zoom + this.cam.x;
    const wy = (ly - (360 - this.lift)) / this.cam.zoom + this.cam.y;
    // 1) 角色（优先，避免站在火塘旁时误触火塘）
    for (const def of this.chapters.residents) {
      const id = def.id as ResidentId;
      const a = this.actors[id];
      const anc = CHAR_ANCHOR[id];
      const cx = a.x + anc.x;
      const cy = a.y + anc.y * def.scale;
      const dx = (wx - cx) / (anc.r * 0.86);
      const dy = (wy - cy) / (anc.r * 1.12);
      if (dx * dx + dy * dy <= 1) return { kind: 'char', id };
    }
    // 2) 木料 token
    if (state.chars.mu.recognized && !state.flags.woodAtPit) {
      const [px, py] = this.logTokenPos(state);
      if (Math.abs(wx - px) <= 62 && wy >= py - 56 && wy <= py + 46) return { kind: 'log' };
    }
    // 3) 互动点（可见的）
    const hs = this.chapters.scene.hotspots;
    for (let i = hs.length - 1; i >= 0; i--) {
      const h = hs[i];
      if (!this.hotspotVisible(h, state)) continue;
      if (Math.hypot(wx - h.x, wy - h.y) <= h.radius) return { kind: 'hotspot', id: h.id };
    }
    // 4) 小船
    if (Math.hypot((wx - 1182) / 1.7, wy - 648) <= 62) return { kind: 'boat' };
    return { kind: 'ground' };
  }

  hotspotVisible(h: HotspotDef, state: GameState): boolean {
    // 与 core/selectors 相同规则（避免重复导入 content 依赖）
    if (!h.requires) return true;
    const val = this.flagValue(state, h.requires.flag ?? '');
    if (val === h.requires.is) return true;
    return h.lockedBehavior !== 'hidden';
  }

  hotspotUnlocked(h: HotspotDef, state: GameState): boolean {
    if (!h.requires) return true;
    return this.flagValue(state, h.requires.flag ?? '') === h.requires.is;
  }

  private flagValue(state: GameState, key: string): boolean {
    if (key === 'muKnown') return state.chars.mu.recognized;
    return !!(state.flags as unknown as Record<string, boolean>)[key];
  }

  /* ---------------------------- frame ---------------------------- */

  frame(timeMs: number, state: GameState, view: StageView): void {
    let dt = this.lastMs ? (timeMs - this.lastMs) / 1000 : 1 / 60;
    this.lastMs = timeMs;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 0.05);
    if (!view.paused) {
      this.t += dt;
      this.update(dt, state, view);
    }
    this.render(state, view);

    // 性能自适应：连续慢帧时降到 quality 1（降低画布填充 + 减少粒子/波光），并重建屏幕前景
    if (!this.firstFrameMs) this.firstFrameMs = timeMs;
    this.frameMs = lerp(this.frameMs, dt * 1000, 0.08);
    this.frameCounter++;
    if (this.frameCounter >= 12) {
      this.fps = this.fps * 0.5 + (1000 / Math.max(1, this.frameMs)) * 0.5;
      this.frameCounter = 0;
      // 启动后 0.8s 内的首帧/烘焙抖动不计入降级判断
      const warmed = timeMs - this.firstFrameMs > 800;
      if (warmed && this.frameMs > 23 && !this.qualityLocked) {
        this.slowChecks++;
        if (this.slowChecks >= 2 && this.quality === 2) {
          this.quality = 1;
          this.qualityLocked = true;
          this.resize(this.resizeInfo.cssW, this.resizeInfo.cssH, this.resizeInfo.dpr);
        }
      } else if (this.frameMs < 19) {
        this.slowChecks = 0;
      }
    }
  }

  private update(dt: number, state: GameState, view: StageView): void {
    const f = state.flags;
    const targetWarm = warmthOf(state, this.chapters.scene.warmth);
    this.warmth += (targetWarm - this.warmth) * (1 - Math.exp(-dt * 1.5));
    if (Math.abs(targetWarm - this.warmth) < 0.002) this.warmth = targetWarm;

    const targets: Record<AnimKey, boolean> = {
      fire: f.fireLit,
      campfire: f.campfire,
      water: f.waterOut,
      lamp: f.lampLit,
      stoneRing: f.stoneRing,
      stoneLantern: f.stoneLantern,
      dolls: f.dolls,
      bunting: f.bunting,
      afterglow: f.afterglow,
      hutGlow: f.fireLit,
    };
    for (const k of Object.keys(targets) as AnimKey[]) {
      const target = targets[k] ? 1 : 0;
      const rate = k === 'campfire' || k === 'fire' ? 2.2 : 2.6;
      this.anims[k] += (target - this.anims[k]) * Math.min(1, dt * rate * 2);
      if (Math.abs(target - this.anims[k]) < 0.003) this.anims[k] = target;
    }
    this.firePop *= Math.exp(-dt * 2.4);
    this.lampPop *= Math.exp(-dt * 2.2);
    this.boatRock *= Math.exp(-dt * 1.6);
    if (this.firePop < 0.01) this.firePop = 0;
    if (this.lampPop < 0.01) this.lampPop = 0;

    // 计时器
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.t >= this.timers[i].at) {
        const fn = this.timers[i].fn;
        this.timers.splice(i, 1);
        fn();
      }
    }

    this.updateActors(dt, state);
    this.updateBubbles(dt);
    this.updateEmitters(dt, state, view);
    this.particles.update(dt);

    // 相机
    let tx = 640;
    let ty = 360;
    let tz = 1;
    if (this.cutscene) {
      const c = this.cutscene;
      c.t += dt;
      const k = easeInOut(clamp(c.t / c.duration, 0, 1));
      tx = lerp(640, c.cx, k);
      ty = lerp(360, c.cy, k);
      tz = lerp(1, c.zoom, k);
      if (!c.done && c.t >= c.duration) {
        c.done = true;
        this.onCutsceneDone?.();
      }
    } else if (view.trayHotspotId) {
      const [hx, hy] = this.hotspotCenter(view.trayHotspotId);
      tz = 1.05;
      const mx = 640 * (1 - 1 / tz);
      const my = 360 * (1 - 1 / tz);
      tx = 640 + clamp((hx - 640) * 0.5, -mx, mx);
      ty = 360 + clamp((hy - 360) * 0.5, -my, my);
    }
    const camK = 1 - Math.exp(-dt * 4.5);
    this.cam.x += (tx - this.cam.x) * camK;
    this.cam.y += (ty - this.cam.y) * camK;
    this.cam.zoom += (tz - this.cam.zoom) * camK;
    const liftT = clamp(view.lift ?? 0, 0, 130);
    this.lift += (liftT - this.lift) * (1 - Math.exp(-dt * 7));
    if (Math.abs(liftT - this.lift) < 0.05) this.lift = liftT;

    // 剪影
    if (state.started && !view.overlayOpen && !this.cutscene) this.canvas.style.cursor = 'default';
  }

  private updateActors(dt: number, state: GameState): void {
    const f = state.flags;
    for (const def of this.chapters.residents) {
      const id = def.id as ResidentId;
      const a = this.actors[id];
      const speed = 150 * def.scale;
      const dx = a.tx - a.x;
      const dy = a.ty - a.y;
      const dist = Math.hypot(dx, dy);
      const wasMoving = a.moving;
      if (dist > 1.5) {
        const step = Math.min(dist, speed * dt);
        a.x += (dx / dist) * step;
        a.y += (dy / dist) * step;
        a.moving = true;
      } else {
        a.x = a.tx;
        a.y = a.ty;
        a.moving = false;
      }
      a.walkBlend += ((a.moving ? 1 : 0) - a.walkBlend) * Math.min(1, dt * 9);
      if (a.moving) a.walkPhase += dt * 2.3;
      // 到达
      if (wasMoving && !a.moving) this.onActorArrive(a, state);
      // 站定后朝向（围着火堆 / 面向泉眼 / 仰头看灯）
      if (!a.moving) {
        if (a.id === 'ahe' && f.campfire) a.facing = -1;
        else if (a.id === 'anuo' && f.fireLit) a.facing = 1;
        else if (a.id === 'ali' && (f.campfire || f.waterOut) && a.atSpotKey === 'post') a.facing = -1;
        else if (a.id === 'ali' && a.drinkSeq === 'drinking') a.facing = 1;
        else if (a.id === 'xiaoman') a.facing = 1;
      }

      // 坐下
      const sitTarget = a.sitEnabled && !a.moving ? 1 : 0;
      a.sit += (sitTarget - a.sit) * Math.min(1, dt * 5);
      if (Math.abs(sitTarget - a.sit) < 0.004) a.sit = sitTarget;

      // 跳跃 / 弹一下
      if (a.hopT >= 0) {
        a.hopT += dt;
        if (a.hopT >= a.hopDur) a.hopT = -1;
      }
      if (a.popT > 0) a.popT = Math.max(0, a.popT - dt);

      // 小满：看灯 / 招手
      if (id === 'xiaoman') {
        const atLamp = a.atSpotKey === 'lamp' && !a.moving;
        a.lookUp += ((f.lampLit ? (atLamp ? 0.85 : 0.3) : f.campfire ? 1 : 0.35) - a.lookUp) * Math.min(1, dt * 4);
        a.wave += ((f.lampLit && atLamp ? 1 : 0) - a.wave) * Math.min(1, dt * 4);
      }
      // 阿禾：哼歌
      if (id === 'ahe') {
        a.hum += ((f.campfire && a.sit > 0.6 ? 1 : 0) - a.hum) * Math.min(1, dt * 3);
      }
      // 阿砾喝水序列
      if (id === 'ali' && a.drinkSeq === 'drinking') {
        a.drinkT += dt;
        const d = a.drinkT;
        const up = clamp(d / 0.35, 0, 1);
        const down = clamp((2.25 - d) / 0.35, 0, 1);
        a.drinkAnim = Math.min(up, down);
        if (d >= 2.3) {
          a.drinkAnim = 0;
          a.drinkSeq = 'hop';
          a.drinkT = 0;
          a.hopT = 0;
          a.hopDur = 0.58;
          a.hopH = 28;
          emitHearts(this.particles, a.x, a.y - 140, 2);
        }
      } else if (id === 'ali' && a.drinkSeq === 'hop') {
        a.drinkT += dt;
        if (a.drinkT >= 0.72 && a.drinkT - dt < 0.72) {
          a.hopT = 0;
          a.hopDur = 0.5;
          a.hopH = 20;
        }
        if (a.drinkT >= 1.55) {
          a.drinkSeq = 'rest';
          const view = residentView(def, state);
          const sp = def.spots[view.spot] ?? def.spots.idle;
          this.setTarget(a, sp[0], sp[1], view.spot);
        }
      } else if (id === 'ali' && a.drinkSeq !== 'none') {
        a.drinkAnim += (0 - a.drinkAnim) * Math.min(1, dt * 8);
      }
    }
  }

  private onActorArrive(a: Actor, state: GameState): void {
    if (a.id === 'ali' && a.drinkSeq === 'goto') {
      a.drinkSeq = 'drinking';
      a.drinkT = 0;
      a.facing = 1;
      emitDroplets(this.particles, 846, 552, 8);
    }
    // 到达后若站位与当前状态一致，更新座位
    if (a.id === 'anuo') a.sitEnabled = state.flags.fireLit;
    if (a.id === 'ahe') a.sitEnabled = state.flags.campfire;
  }

  private updateBubbles(dt: number): void {
    if (this.bubbles.length === 0) return;
    // 只允许一个“显示中”的气泡（队列按先后）
    const active = this.bubbles.find((b) => b.state !== 'wait');
    if (!active) {
      const next = this.bubbles.find((b) => b.state === 'wait');
      if (next) {
        next.t += dt;
        if (next.t >= next.delay) {
          next.state = 'in';
          next.t = 0;
        }
      }
      return;
    }
    if (active.state === 'wait') return;
    active.t += dt;
    if (active.state === 'in') {
      active.appear = Math.min(1, active.appear + dt * 7);
      active.alpha = Math.min(1, active.alpha + dt * 8);
      if (active.appear >= 1) {
        active.state = 'hold';
        active.t = 0;
      }
    } else if (active.state === 'hold') {
      if (active.t >= active.dur) active.state = 'out';
    } else if (active.state === 'out') {
      active.alpha -= dt * 5;
      if (active.alpha <= 0) {
        this.bubbles = this.bubbles.filter((b) => b !== active);
      }
    }
  }

  private updateEmitters(dt: number, state: GameState, view: StageView): void {
    const f = state.flags;
    const acc = this.emitAcc;
    const q = this.quality;
    if (!view.paused) {
      // 火星
      if (f.fireLit) {
        acc.ember += dt * (f.campfire ? 11 : 5) * (q >= 2 ? 1 : 0.6);
        while (acc.ember >= 1) {
          acc.ember -= 1;
          emitEmbers(this.particles, FIRE.x, FIRE.y - 24, f.campfire, 1);
        }
      }
      // 光尘
      acc.dust += dt * (0.6 + this.warmth * 0.9) * (q >= 2 ? 1 : 0.5);
      while (acc.dust >= 1) {
        acc.dust -= 1;
        const x = 110 + Math.random() * 1060;
        const y = 430 + Math.random() * 210;
        emitDust(this.particles, x, y, this.warmth > 0.5 ? '#ffe6b0' : '#e6eef2');
      }
      // 萤火（暖起来后）
      if (this.warmth > 0.45) {
        acc.fly += dt * 0.85 * (q >= 2 ? 1 : 0.5);
        while (acc.fly >= 1) {
          acc.fly -= 1;
          const x = 700 + Math.random() * 560;
          const y = 540 + Math.random() * 120;
          emitFireflies(this.particles, x, y);
        }
      }
      // 泉水滴
      if (f.waterOut) {
        acc.drop += dt * 3.2;
        while (acc.drop >= 1) {
          acc.drop -= 1;
          emitDroplets(this.particles, 848, 556, 1);
        }
      }
      // 花瓣（余温）
      if (this.anims.afterglow > 0.4) {
        acc.petal += dt * 1.5;
        while (acc.petal >= 1) {
          acc.petal -= 1;
          emitBurstPetal(this.particles, 1280);
        }
      }
      // 阿糯哈白气
      const anuo = this.actors.anuo;
      if (!f.fireLit) {
        acc.breath += dt;
        if (acc.breath >= this.chapters.ambient.breathInterval) {
          acc.breath = 0;
          emitBreath(this.particles, anuo.x + anuo.facing * 20 * anuo.def.scale, anuo.y - 86 * anuo.def.scale, -1);
        }
      }
      // 阿禾哼歌的音符
      const ahe = this.actors.ahe;
      if (ahe.hum > 0.45) {
        acc.note += dt;
        if (acc.note >= 0.55) {
          acc.note = 0;
          emitNotes(this.particles, ahe.x + 34, ahe.y - 150 * ahe.def.scale, 1);
        }
      } else acc.note = 0;
      // 居民开心的小爱心
      if (f.fireLit || f.waterOut) {
        acc.heart += dt;
        if (acc.heart >= 4.2) {
          acc.heart = 0;
          const ids: ResidentId[] = [];
          if (f.fireLit && !f.campfire) ids.push('anuo');
          if (f.campfire) ids.push('xiaoman');
          if (f.lampLit) ids.push('anuo', 'ali');
          if (ids.length) {
            const who = ids[Math.floor(Math.random() * ids.length)];
            const a = this.actors[who];
            emitHearts(this.particles, a.x + (Math.random() - 0.5) * 30, a.y - 136 * a.def.scale, 1);
          }
        }
      } else acc.heart = 0;
    }
  }

  /* ---------------------------- render ---------------------------- */

  private render(state: GameState, view: StageView): void {
    const ctx = this.ctx;
    const p = mixPalette(this.warmth);
    const S = this.S;
    const w = this.warmth;
    this._drawOps = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1b2236';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 相机
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.translate(640, 360 - this.lift);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    // 1. 世界层（天空+海+陆地+建筑，冷/暖两张预烘焙交叉淡入）
    ctx.drawImage(this.layers.worldCold, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
    if (w > 0.003) {
      ctx.globalAlpha = w;
      ctx.drawImage(this.layers.worldWarm, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
      ctx.globalAlpha = 1;
    }
    this._drawOps += 2;
    drawBirds(ctx, this.t, p);
    drawSeaShimmer(ctx, this.t, w, p, this.quality);

    // 3. 世界动态：提示环（地面）
    const goalHotspot = view.goal?.hotspot ?? null;
    if (!view.overlayOpen && state.started && !this.cutscene) {
      for (const h of this.chapters.scene.hotspots) {
        if (!this.hotspotVisible(h, state)) continue;
        const ch = CHARS_BY_ID[h.charId];
        const isGoal = h.id === goalHotspot;
        const recognized = state.chars[h.charId]?.recognized;
        const unlocked = this.hotspotUnlocked(h, state);
        let strength = 0;
        if (isGoal) strength = 1;
        else if (!recognized && unlocked) strength = 0.4;
        else if (!state.chars[h.charId].traced && !(h.charId === 'mu' && !state.flags.campfire)) strength = 0.3;
        if (h.id === 'firePit' && state.chars.mu.recognized && !state.flags.woodAtPit) strength = Math.max(strength, 0.7);
        if (strength <= 0) continue;
        const ringY = h.id === 'lamp' ? h.y + 20 : h.y + (h.id === 'firePit' ? 6 : 16);
        const rx = h.id === 'lamp' ? 46 : h.radius * 0.56;
        const ry = h.id === 'lamp' ? 16 : h.radius * 0.24;
        drawHintRing(ctx, h.x, ringY, rx, ry, this.t, strength, h.id === 'lamp' ? '#ffe9a8' : ch?.accent ?? '#ffe9a8');
      }
    }

    // 4. 小船（前景水面，先画，人物在岸上）
    drawBoat(ctx, this.t, this.boatSprites, w, this.boatRock);

    // 5. 石径 / 石灯
    drawStones(ctx, this.t, this.anims.stoneRing, this.anims.stoneLantern);

    // 6. 小屋窗光 & 烟
    drawHutGlow(ctx, this.t, state.flags.fireLit, this.anims.hutGlow, this.puffs.smoke);

    // 7. 火塘：未点燃但已放木料时，先画放在火塘边的木料
    if (state.flags.woodAtPit && !state.flags.campfire) this.drawPlacedLog(ctx);

    // 8. 火
    drawFire(ctx, this.t, {
      fireLit: state.flags.fireLit,
      campfire: state.flags.campfire,
      huoTraced: state.chars.huo.traced,
      muTraced: state.chars.mu.traced,
      pop: this.firePop,
      p,
      quality: this.quality,
    });

    // 9. 泉眼流水
    drawSpringWater(ctx, this.t, state.flags.waterOut, state.chars.shui.traced, p);

    // 10. 码头灯
    drawLampGlow(ctx, this.t, state.flags.lampLit, state.chars.deng.traced, state.flags.campfire, this.lampPop, p);

    // 11. 纸人 / 彩旗
    drawDolls(ctx, this.t, this.anims.dolls, this.anims.bunting);

    // 12. 角色（按 y 排序）
    const order = (Object.keys(this.actors) as ResidentId[]).sort((a, b) => this.actors[a].y - this.actors[b].y);
    for (const id of order) {
      const pose = this.buildPose(this.actors[id], state);
      drawCharacter(ctx, id, pose);
      this._drawOps += 1;
    }

    // 13. 木料 token / 组合提示弧
    if (state.chars.mu.recognized && !state.flags.woodAtPit && !view.overlayOpen && !this.cutscene) {
      const [tx, ty] = this.logTokenPos(state);
      const focused = (goalHotspot === 'firePit' && view.goal?.id === 'campfire') || this.logCarried;
      drawHintArc(ctx, [tx, ty - 16], [FIRE.x - 6, FIRE.y - 18], this.t, focused ? 0.85 : 0.35);
      drawWoodToken(ctx, tx, ty, this.t, CHARS_BY_ID.mu.char, this.logDrag || this.logCarried, p);
    }

    // 14. 烟（在角色上方淡淡飘过）
    if (state.flags.fireLit) drawSmoke(ctx, this.t, state.flags.campfire, this.puffs.smoke, 1);

    // 15. 粒子
    this.particles.draw(ctx, this.puffs, this.quality);

    // 16. 字灵与需求图标（世界层）
    if (!view.overlayOpen && state.started && !this.cutscene) {
      // 目标居民的需求小牌
      const resId = view.goal?.resident as ResidentId | null;
      if (resId && this.actors[resId]) {
        const a = this.actors[resId];
        const icon = this.needIcon(resId, state);
        drawNeedBadge(ctx, a.x + 4, a.y - 150 * a.def.scale - 34, icon, this.t, 0.96, icon === 'heart' ? '#e2603f' : '#ffb347');
      }
      // 字灵：悬在目标上方
      if (goalHotspot) {
        const [hx, hy] = this.hotspotCenter(goalHotspot);
        const wispY = goalHotspot === 'lamp' ? hy - 66 : hy - 78;
        if (goalHotspot === 'firePit' && view.goal?.id === 'campfire' && state.chars.mu.recognized && !state.flags.woodAtPit) {
          const [tx, ty] = this.logTokenPos(state);
          drawWisp(ctx, tx + 38, ty - 46, this.t, 1, 1);
        } else {
          drawWisp(ctx, hx + Math.sin(this.t * 1.3) * 8, wispY + Math.sin(this.t * 2.6) * 5, this.t, 1, 1);
        }
      }
    }

    // 18. 气泡（世界层最上）
    for (const b of this.bubbles) {
      const a = this.actors[b.actorId];
      if (!a) continue;
      const alpha = b.state === 'wait' ? 0 : b.alpha;
      if (alpha <= 0.01) continue;
      const bx = clamp(a.x + a.facing * 8, 200, 1080);
      const by = a.y - 152 * a.def.scale - 44;
      const bv: BubbleView = { x: bx, y: by, text: b.text, appear: b.appear, alpha };
      drawBubble(ctx, bv);
    }

    // ---------- 屏幕空间后期 ----------
    // 纸纹颗粒 + 暗角 + 角落草叶：一张屏幕空间图，一次 drawImage
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(this.fx, 0, 0);
    this._drawOps += 1;
    if (view.dim > 0.01) {
      ctx.setTransform(S, 0, 0, S, 0, 0);
      ctx.fillStyle = `rgba(22,16,26,${0.5 * clamp(view.dim, 0, 1)})`;
      ctx.fillRect(0, 0, 1280, 720);
    }
    void p;
  }

  private drawPlacedLog(ctx: Ctx): void {
    ctx.save();
    ctx.translate(FIRE.x, FIRE.y - 2);
    ctx.rotate(-0.08);
    ctx.fillStyle = '#8a5a35';
    ctx.strokeStyle = '#3c261b';
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -34, -11, 68, 22, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c98a4b';
    ctx.beginPath();
    ctx.ellipse(34, 0, 6, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const pulse = 0.35 + 0.25 * Math.sin(this.t * 3.2);
    star4(ctx, FIRE.x + 20, FIRE.y - 34, 6, '#ffe9a8', pulse, this.t * 0.4);
  }

  private needIcon(id: ResidentId, state: GameState): NeedIcon {
    const f = state.flags;
    switch (id) {
      case 'anuo':
        return f.fireLit ? 'heart' : 'cold';
      case 'ali':
        return f.waterOut ? 'heart' : 'water';
      case 'xiaoman':
        return f.lampLit ? 'heart' : 'lamp';
      case 'ahe':
        return f.campfire ? 'heart' : 'stool';
    }
  }

  private buildPose(a: Actor, state: GameState): CharPose {
    const f = state.flags;
    const def = a.def;
    const t = this.t;
    let cold = 0;
    let happy = 0;
    let carryingStool = 0;
    let hum = 0;
    switch (a.id) {
      case 'anuo':
        cold = f.fireLit ? 0 : 1;
        happy = f.fireLit ? 1 : 0;
        break;
      case 'ali':
        happy = f.waterOut ? 1 : 0;
        break;
      case 'xiaoman':
        happy = f.lampLit ? 1 : f.campfire ? 0.62 : 0.1;
        break;
      case 'ahe':
        happy = f.campfire ? 1 : 0;
        carryingStool = f.campfire ? 0 : 1;
        hum = a.hum;
        break;
    }
    const hop = a.hopT >= 0 ? Math.sin((a.hopT / a.hopDur) * Math.PI) * a.hopH : 0;
    const pop = a.popT > 0 ? Math.sin((a.popT / 0.32) * Math.PI) : 0;
    return {
      t,
      x: a.x,
      y: a.y,
      scale: def.scale,
      facing: a.facing,
      walk: a.walkBlend,
      sit: a.sit,
      cold,
      happy,
      hop,
      drink: a.drinkAnim,
      wave: a.id === 'xiaoman' ? a.wave : 0,
      hum,
      lookUp: a.id === 'xiaoman' ? a.lookUp : 0,
      carryStool: carryingStool,
      carryBucket: a.id === 'ali' ? 1 : 0,
      bucketWater: a.id === 'ali' && f.waterOut ? 1 : 0,
      pop,
      blush: Math.max(0, this.warmth - 0.25),
    };
  }

  /* ---------------------------- debug ---------------------------- */

  getDebug(): {
    fps: number;
    frameMs: number;
    quality: number;
    drawOps: number;
    warmth: number;
    camera: { x: number; y: number; zoom: number };
    particles: number;
    actors: Record<string, [number, number]>;
    cutscene: boolean;
    logPos: [number, number];
    layerSize: [number, number];
  } {
    return {
      fps: Math.round(this.fps * 10) / 10,
      frameMs: Math.round(this.frameMs * 100) / 100,
      quality: this.quality,
      drawOps: this._drawOps,
      warmth: Math.round(this.warmth * 1000) / 1000,
      camera: { ...this.cam },
      particles: this.particles.count,
      actors: Object.fromEntries(Object.entries(this.actors).map(([k, a]) => [k, [Math.round(a.x), Math.round(a.y)]])),
      cutscene: !!this.cutscene,
      logPos: this.logTokenPosFromState(),
      layerSize: [this.layers.worldCold.width, this.layers.worldCold.height],
    };
  }

  private logTokenPosFromState(): [number, number] {
    return [Math.round(this.logDragPos[0]), Math.round(this.logDragPos[1])];
  }
}

export { BAKE_SCALE, HORIZON };
