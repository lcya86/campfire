/**
 * 存档：版本号 + 迁移 + 损坏回退（纯函数，Node 可测；localStorage 适配在 app/storage.ts）。
 * - 当前版本 v2；
 * - 支持 v1（{version:1, chars:{id:{seen,written}}, world:{...}}）迁移；
 * - 支持 v0（更早的原型：{learned:[字形], written:[字形]}）迁移；
 * - 任何损坏/未知版本 → null（调用方回退到新档/备份）。
 */
import { createInitialState } from './rules';
import { CHAR_GLYPHS, CHAR_IDS, FLAG_KEYS, SAVE_VERSION, type CharId, type GameState } from './types';

export const SAVE_KEY = 'campfire.save';
export const SAVE_BACKUP_KEY = 'campfire.save.bak';

const GLYPH_TO_ID: Record<string, CharId> = Object.fromEntries(
  (Object.entries(CHAR_GLYPHS) as [CharId, string][]).map(([id, g]) => [g, id]),
) as Record<string, CharId>;

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** 修补不可能状态（让存档自愈：描过必然认过、篝火必然有火有木、灯亮必然有篝火…）。 */
export function repairInvariants(state: GameState): GameState {
  const s: GameState = {
    ...state,
    version: SAVE_VERSION,
    chars: { ...state.chars },
    flags: { ...state.flags },
    miniGame: { ...state.miniGame, solved: [...state.miniGame.solved] },
    settings: { ...state.settings },
    stats: { ...state.stats, tracesByChar: { ...state.stats.tracesByChar } },
  };
  for (const id of CHAR_IDS) {
    const c = s.chars[id] ?? { recognized: false, traced: false, wrongPicks: 0 };
    s.chars[id] = {
      recognized: !!c.recognized || !!c.traced,
      traced: !!c.traced,
      wrongPicks: Math.max(0, Math.min(9, Number(c.wrongPicks) || 0)),
    };
  }
  const f = s.flags;
  // 认读 → 世界变化
  if (s.chars.huo.recognized) f.fireLit = true;
  if (s.chars.shui.recognized) f.waterOut = true;
  if (s.chars.shi.recognized) f.stoneRing = true;
  if (s.chars.deng.recognized) f.lampLit = true;
  if (s.chars.ren.recognized) f.dolls = true;
  // 描红 → 升级物
  if (s.chars.shi.traced) f.stoneLantern = true;
  if (s.chars.ren.traced) f.bunting = true;
  if (s.chars.nuan.traced) f.afterglow = true;
  // 篝火链
  if (f.campfire) {
    f.fireLit = true;
    f.woodAtPit = true;
    s.chars.mu.recognized = true;
  } else if (f.fireLit && f.woodAtPit && s.chars.mu.recognized) {
    f.campfire = true;
  }
  // 收尾链
  if (f.lampLit) {
    f.campfire = true;
    f.fireLit = true;
    f.woodAtPit = true;
    s.chars.mu.recognized = true;
    s.chars.huo.recognized = true;
    s.chars.deng.recognized = true;
  }
  if (f.endingSeen) f.lampLit = true;
  // 小游戏
  if (s.miniGame.done) {
    s.miniGame.solved = [true, true, true];
    s.miniGame.round = 3;
    s.miniGame.active = false;
  }
  return s;
}

/** 序列化存档：不持久化瞬时 UI 状态（小游戏 active 由下次进入时决定）。 */
export function serializeSave(state: GameState): string {
  const out: GameState = {
    ...state,
    version: SAVE_VERSION,
    chars: { ...state.chars },
    flags: { ...state.flags },
    miniGame: { ...state.miniGame, active: false, solved: [...state.miniGame.solved] },
    settings: { ...state.settings },
    stats: { ...state.stats, tracesByChar: { ...state.stats.tracesByChar } },
  };
  return JSON.stringify(out);
}

function normalizeV2(raw: Record<string, unknown>): GameState | null {
  const base = createInitialState(Number(raw.createdAt) || 0);
  base.started = !!raw.started;
  base.summarySeen = !!raw.summarySeen;
  base.updatedAt = Number(raw.updatedAt) || 0;

  const chars = asRecord(raw.chars);
  if (chars) {
    for (const id of CHAR_IDS) {
      const c = asRecord(chars[id]);
      if (!c) continue;
      base.chars[id] = {
        recognized: !!c.recognized,
        traced: !!c.traced,
        wrongPicks: Math.max(0, Math.min(9, Number(c.wrongPicks) || 0)),
      };
    }
  }
  const flags = asRecord(raw.flags);
  if (flags) {
    for (const k of FLAG_KEYS) base.flags[k] = !!flags[k];
  }
  const mg = asRecord(raw.miniGame);
  if (mg) {
    const solved = Array.isArray(mg.solved) ? mg.solved.map(Boolean).slice(0, 3) : [];
    base.miniGame = {
      active: false,
      round: Math.max(0, Math.min(3, Number(mg.round) || 0)),
      solved: [!!solved[0], !!solved[1], !!solved[2]],
      wrong: Math.max(0, Number(mg.wrong) || 0),
      done: !!mg.done,
    };
  }
  const settings = asRecord(raw.settings);
  if (settings) {
    base.settings.muted = !!settings.muted;
    const vol = Number(settings.volume);
    if (Number.isFinite(vol)) base.settings.volume = Math.max(0, Math.min(1, vol));
  }
  const stats = asRecord(raw.stats);
  if (stats) {
    base.stats = {
      taps: Number(stats.taps) || 0,
      quizzes: Number(stats.quizzes) || 0,
      correct: Number(stats.correct) || 0,
      traces: Number(stats.traces) || 0,
      assists: Number(stats.assists) || 0,
      skips: Number(stats.skips) || 0,
      bubbles: Number(stats.bubbles) || 0,
      tracesByChar: asRecord(stats.tracesByChar) ? { ...(stats.tracesByChar as GameState['stats']['tracesByChar']) } : {},
    };
  }
  return repairInvariants(base);
}

/** v1：{ version:1, started, chars:{id:{seen,written}}, world:{fire,water,campfire,lamp}, settings, stats } */
export function migrateV1(raw: Record<string, unknown>): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const base = createInitialState(Number(raw.createdAt) || 0);
  base.started = raw.started !== false;
  base.updatedAt = Number(raw.updatedAt) || 0;
  const chars = asRecord(raw.chars) ?? {};
  for (const id of CHAR_IDS) {
    const c = asRecord(chars[id]);
    if (!c) continue;
    const written = !!c.written;
    const seen = !!c.seen || written;
    base.chars[id] = { recognized: seen, traced: written, wrongPicks: 0 };
  }
  const world = asRecord(raw.world) ?? {};
  base.flags.fireLit = !!world.fire;
  base.flags.waterOut = !!world.water;
  base.flags.campfire = !!world.campfire;
  base.flags.lampLit = !!world.lamp;
  base.flags.endingSeen = !!world.lamp;
  const settings = asRecord(raw.settings);
  if (settings) {
    base.settings.muted = !!settings.muted;
    const vol = Number(settings.volume);
    if (Number.isFinite(vol)) base.settings.volume = Math.max(0, Math.min(1, vol));
  }
  const stats = asRecord(raw.stats);
  if (stats) {
    base.stats.traces = Number(stats.traces) || 0;
    base.stats.assists = Number(stats.assists) || 0;
    base.stats.taps = Number(stats.taps) || 0;
  }
  // v1 的 campfire 没有记录 wood 是否在火塘边：按已达成篝火补全
  return repairInvariants(base);
}

/** v0（最早原型）：{ learned:[字形], written?:[字形], muted?, savedAt? } */
export function migrateV0(raw: Record<string, unknown>): GameState | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.learned)) return null;
  const base = createInitialState(Number(raw.savedAt) || 0);
  base.started = true;
  base.updatedAt = Number(raw.savedAt) || 0;
  const learned = new Set(raw.learned.filter((x): x is string => typeof x === 'string'));
  const written = new Set(Array.isArray(raw.written) ? raw.written.filter((x): x is string => typeof x === 'string') : []);
  for (const g of learned) {
    const id = GLYPH_TO_ID[g];
    if (id) base.chars[id].recognized = true;
  }
  for (const g of written) {
    const id = GLYPH_TO_ID[g];
    if (id) {
      base.chars[id].recognized = true;
      base.chars[id].traced = true;
    }
  }
  if (base.chars.huo.recognized && base.chars.mu.recognized) {
    base.flags.woodAtPit = true;
    base.flags.campfire = true;
  }
  if (typeof raw.muted === 'boolean') base.settings.muted = raw.muted;
  return repairInvariants(base);
}

/** 解析存档（字符串或对象）；损坏/未知版本返回 null。 */
export function parseSave(input: unknown): GameState | null {
  let raw: unknown = input;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return null;
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const obj = asRecord(raw);
  if (!obj) return null;
  let version = typeof obj.version === 'number' && Number.isFinite(obj.version) ? obj.version : NaN;
  if (!Number.isFinite(version)) {
    // 没有版本号：只有 v0 形状（learned 数组）才认
    if (Array.isArray(obj.learned)) version = 0;
    else return null;
  }
  if (version === SAVE_VERSION) {
    if (!asRecord(obj.chars) || !asRecord(obj.flags)) return null;
    return normalizeV2(obj);
  }
  if (version === 1) return migrateV1(obj);
  if (version === 0) return migrateV0(obj);
  return null;
}
