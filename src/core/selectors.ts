import { getFlag } from './rules';
import { CHAR_IDS, type CharId, type GameState } from './types';

/* ---------- 与 content 解耦的最小结构（core 不 import content） ---------- */

export interface CondLike {
  flag?: string;
  is?: boolean;
  char?: string;
  field?: string;
}

export interface GoalLike {
  id: string;
  when: CondLike | null;
  textKey: string;
  hotspot: string | null;
  resident: string | null;
}

export interface HotspotLike {
  id: string;
  charId: string;
  x: number;
  y: number;
  radius: number;
  requires: CondLike | null;
  lockedBehavior: 'none' | 'bubble' | 'hidden';
  lockedBubble: string;
}

export interface LineGroupLike {
  when: CondLike | null;
  key: string;
  texts: string[];
}

export interface ResidentLike {
  id: string;
  name: string;
  spots: Record<string, [number, number]>;
  lines: LineGroupLike[];
}

export interface WarmthConfig {
  base: number;
  max: number;
  weights: Record<string, number>;
}

export function matchWhen(state: GameState, cond: CondLike | null | undefined): boolean {
  if (!cond) return true;
  if (typeof cond.flag === 'string' && typeof cond.is === 'boolean') {
    return getFlag(state, cond.flag) === cond.is;
  }
  if (typeof cond.char === 'string' && typeof cond.field === 'string') {
    const rec = (state.chars as unknown as Record<string, Record<string, unknown>>)[cond.char];
    return !!rec && !!rec[cond.field];
  }
  return true;
}

/** 场景暖度 0..1：由状态决定（确定性、可单测）。 */
export function warmthOf(state: GameState, cfg: WarmthConfig): number {
  let w = cfg.base;
  for (const [key, weight] of Object.entries(cfg.weights)) {
    if (getFlag(state, key)) w += weight;
  }
  return Math.max(0, Math.min(cfg.max, Math.round(w * 1000) / 1000));
}

/** 每个字描红带来的“更亮”程度（0 或 1），供渲染/测试使用。 */
export function glowLevel(state: GameState, charId: CharId): number {
  return state.chars[charId]?.traced ? 1 : 0;
}

export function recognizedChars(state: GameState): CharId[] {
  return CHAR_IDS.filter((id) => state.chars[id].recognized);
}

export function tracedChars(state: GameState): CharId[] {
  return CHAR_IDS.filter((id) => state.chars[id].traced);
}

export function countRecognized(state: GameState): number {
  return recognizedChars(state).length;
}

export function countTraced(state: GameState): number {
  return tracedChars(state).length;
}

/** 当前小目标：goals 列表里第一条条件成立的（最后一条应为兜底）。 */
export function currentGoal<G extends GoalLike>(state: GameState, goals: G[]): G {
  for (const g of goals) {
    if (matchWhen(state, g.when)) return g;
  }
  return goals[goals.length - 1];
}

/** 互动点是否已经出现（requires 不成立时，hidden 类互动点完全不可见）。 */
export function hotspotVisible(state: GameState, h: HotspotLike): boolean {
  if (matchWhen(state, h.requires)) return true;
  return h.lockedBehavior !== 'hidden';
}

/** 互动点是否已解锁（可进行认读）。 */
export function hotspotUnlocked(state: GameState, h: HotspotLike): boolean {
  return matchWhen(state, h.requires);
}

export interface ResidentView {
  lineGroupKey: string;
  texts: string[];
  /** 该居民当前站/坐在哪里（spots 的 key）。 */
  spot: string;
}

/** 居民当前台词组与站位：取第一条条件成立的台词组；站位按进度推导。 */
export function residentView(resident: ResidentLike, state: GameState): ResidentView {
  let group: LineGroupLike | undefined;
  for (const lg of resident.lines) {
    if (matchWhen(state, lg.when)) {
      group = lg;
      break;
    }
  }
  group = group ?? resident.lines[resident.lines.length - 1];
  const key = group?.key ?? 'default';
  const texts = group?.texts ?? [''];
  let spot = 'idle';
  const f = state.flags;
  switch (resident.id) {
    case 'anuo':
      spot = f.lampLit ? 'lamp' : f.campfire ? 'campfire' : f.fireLit ? 'fire' : 'idle';
      break;
    case 'ali':
      spot = f.campfire || f.waterOut ? 'post' : 'idle';
      break;
    case 'xiaoman':
      spot = f.lampLit ? 'lamp' : f.campfire ? 'campfire' : 'idle';
      break;
    case 'ahe':
      spot = f.campfire ? 'fire' : 'idle';
      break;
    default:
      spot = 'idle';
  }
  if (!(spot in resident.spots)) spot = 'idle';
  return { lineGroupKey: key, texts, spot };
}

export function residentSpot(resident: ResidentLike, state: GameState): [number, number] {
  const v = residentView(resident, state);
  return resident.spots[v.spot] ?? resident.spots.idle ?? [640, 600];
}

/** 点击某居民时轮换出哪一句（rotation 为累计点击次数）。 */
export function pickResidentLine(resident: ResidentLike, state: GameState, rotation: number): string {
  const v = residentView(resident, state);
  if (v.texts.length === 0) return '';
  return v.texts[((rotation % v.texts.length) + v.texts.length) % v.texts.length];
}

/** 命中测试：互动点热区（含 64px 触控下限）与居民。 */
export function hitHotspot<H extends HotspotLike>(state: GameState, hotspots: H[], x: number, y: number, visibleOnly = true): H | null {
  for (let i = hotspots.length - 1; i >= 0; i--) {
    const h = hotspots[i];
    if (visibleOnly && !hotspotVisible(state, h)) continue;
    if (Math.hypot(x - h.x, y - h.y) <= h.radius) return h;
  }
  return null;
}
