import {
  CHAR_IDS,
  FLAG_KEYS,
  SAVE_VERSION,
  type CharId,
  type CharProgress,
  type CondFlagKey,
  type GameEvent,
  type GameState,
  type MiniGameRoundLike,
  type Result,
} from './types';

export interface SettingsPatch {
  muted?: boolean;
  volume?: number;
}

function emptyChars(): Record<CharId, CharProgress> {
  return Object.fromEntries(CHAR_IDS.map((id) => [id, { recognized: false, traced: false, wrongPicks: 0 }])) as Record<
    CharId,
    CharProgress
  >;
}

export function emptyFlags(): GameState['flags'] {
  return Object.fromEntries(FLAG_KEYS.map((k) => [k, false])) as GameState['flags'];
}

export function createInitialState(now: number = Date.now()): GameState {
  return {
    version: SAVE_VERSION,
    started: false,
    chars: emptyChars(),
    flags: emptyFlags(),
    miniGame: { active: false, round: 0, solved: [false, false, false], wrong: 0, done: false },
    settings: { muted: false, volume: 0.8 },
    stats: { taps: 0, quizzes: 0, correct: 0, traces: 0, assists: 0, skips: 0, bubbles: 0, tracesByChar: {} },
    summarySeen: false,
    createdAt: now,
    updatedAt: now,
  };
}

function isCharId(v: string): v is CharId {
  return (CHAR_IDS as readonly string[]).includes(v);
}

function copy(state: GameState): GameState {
  return {
    ...state,
    chars: {
      ...state.chars,
      ...Object.fromEntries(Object.entries(state.chars).map(([k, v]) => [k, { ...v }])),
    } as Record<CharId, CharProgress>,
    flags: { ...state.flags },
    miniGame: { ...state.miniGame, solved: [...state.miniGame.solved] },
    settings: { ...state.settings },
    stats: { ...state.stats, tracesByChar: { ...state.stats.tracesByChar } },
  };
}

/** 读取 flag（含派生 flag：muKnown 等），供目标/互动点条件与渲染共用。 */
export function getFlag(state: GameState, key: CondFlagKey | string): boolean {
  switch (key) {
    case 'muKnown':
      return !!state.chars.mu?.recognized;
    case 'stonesLit':
      return !!state.chars.shi?.recognized;
    case 'dollsOut':
      return !!state.chars.ren?.recognized;
    case 'anyTraced':
      return CHAR_IDS.some((id) => state.chars[id].traced);
    case 'allCoreDone':
      return (['huo', 'shui', 'mu'] as CharId[]).every((id) => state.chars[id].recognized) && state.flags.campfire;
    default:
      return !!(state.flags as Record<string, boolean>)[key];
  }
}

/** 认读准入门槛（2C：认读即可用；书写是升级）。锁定原因用于提示，不惩罚。 */
export function canRecognize(state: GameState, charId: string): { ok: boolean; reason?: 'unknown' | 'locked' | 'already' } {
  if (!isCharId(charId)) return { ok: false, reason: 'unknown' };
  if (state.chars[charId].recognized) return { ok: false, reason: 'already' };
  if (charId === 'deng' || charId === 'ren') {
    if (!state.flags.campfire) return { ok: false, reason: 'locked' };
  }
  if (charId === 'shi' && !state.flags.waterOut) return { ok: false, reason: 'locked' };
  if (charId === 'nuan' && !state.flags.endingSeen) return { ok: false, reason: 'locked' };
  return { ok: true };
}

export function canPlaceWood(state: GameState): boolean {
  return state.chars.mu.recognized && !state.flags.woodAtPit;
}

/** 把「木」放到火塘边：若火已亮 → 立即成为篝火；若火未亮 → 先放好木料，等火一亮自动成为篝火。 */
export function placeWood(state: GameState, now: number = Date.now()): Result {
  if (!canPlaceWood(state)) {
    return { state, events: [], ok: false, reason: state.flags.woodAtPit ? 'already' : 'need-mu' };
  }
  const next = copy(state);
  const events: GameEvent[] = [{ type: 'woodPlaced' }];
  next.flags.woodAtPit = true;
  if (next.flags.fireLit && !next.flags.campfire) {
    next.flags.campfire = true;
    events.push({ type: 'campfire' });
  }
  next.stats.taps += 1;
  next.updatedAt = now;
  return { state: next, events, ok: true };
}

/** 认读成功：认读即可用 —— 世界立刻发生对应变化。 */
export function recognize(state: GameState, charId: string, now: number = Date.now()): Result {
  const gate = canRecognize(state, charId);
  if (!gate.ok) return { state, events: [], ok: false, reason: gate.reason };
  const id = charId as CharId;
  const next = copy(state);
  const events: GameEvent[] = [];
  next.chars[id].recognized = true;
  next.stats.quizzes += 1;
  next.stats.correct += 1;
  events.push({ type: 'recognized', charId: id });

  switch (id) {
    case 'huo': {
      if (!next.flags.fireLit) {
        next.flags.fireLit = true;
        events.push({ type: 'fireLit' });
      }
      if (next.flags.woodAtPit && !next.flags.campfire) {
        next.flags.campfire = true;
        events.push({ type: 'campfire' });
      }
      break;
    }
    case 'shui': {
      if (!next.flags.waterOut) {
        next.flags.waterOut = true;
        events.push({ type: 'waterOut' });
      }
      break;
    }
    case 'mu':
      break; // 木料现身，等待孩子拖到火塘边
    case 'shi': {
      if (!next.flags.stoneRing) {
        next.flags.stoneRing = true;
        events.push({ type: 'stoneRing' });
      }
      break;
    }
    case 'deng': {
      if (!next.flags.lampLit) {
        next.flags.lampLit = true;
        events.push({ type: 'lampLit' });
      }
      break;
    }
    case 'ren': {
      if (!next.flags.dolls) {
        next.flags.dolls = true;
        events.push({ type: 'dolls' });
      }
      break;
    }
    case 'nuan':
      break; // 描「暖」后触发余温
  }
  next.updatedAt = now;
  return { state: next, events, ok: true };
}

/** 认读选错：只累计次数用于逐级提示；不扣分、不后退、不出现红叉。 */
export function registerWrongPick(state: GameState, charId: string, now: number = Date.now()): GameState {
  if (!isCharId(charId)) return state;
  const next = copy(state);
  next.chars[charId].wrongPicks = Math.min(9, next.chars[charId].wrongPicks + 1);
  next.updatedAt = now;
  return next;
}

/** 提示等级：0 无提示；1 字灵指给你看（脉冲高亮）；2 只剩正确选项。选错 1 次→1，2 次→2。 */
export function hintLevel(wrongPicks: number): 0 | 1 | 2 {
  if (wrongPicks >= 2) return 2;
  if (wrongPicks >= 1) return 1;
  return 0;
}

/** 跳过认读（“先不找”）：只记统计。 */
export function registerSkip(state: GameState, now: number = Date.now()): GameState {
  const next = copy(state);
  next.stats.skips += 1;
  next.updatedAt = now;
  return next;
}

/** 描红完成（或字灵代笔）：书写是升级 —— 让事物更亮/更久/开花/解锁小装饰。 */
export function traceDone(state: GameState, charId: string, assisted: boolean = false, now: number = Date.now()): Result {
  if (!isCharId(charId)) return { state, events: [], ok: false, reason: 'unknown' };
  const id = charId as CharId;
  if (!state.chars[id].recognized) return { state, events: [], ok: false, reason: 'need-recognize' };
  if (state.chars[id].traced) return { state, events: [], ok: false, reason: 'already' };
  const next = copy(state);
  const events: GameEvent[] = [];
  next.chars[id].traced = true;
  next.stats.traces += 1;
  if (assisted) next.stats.assists += 1;
  next.stats.tracesByChar[id] = true;
  events.push({ type: 'traceUpgraded', charId: id, assisted });
  switch (id) {
    case 'shi':
      if (!next.flags.stoneLantern) {
        next.flags.stoneLantern = true;
        events.push({ type: 'stoneLantern' });
      }
      break;
    case 'ren':
      if (!next.flags.bunting) {
        next.flags.bunting = true;
        events.push({ type: 'bunting' });
      }
      break;
    case 'nuan':
      if (!next.flags.afterglow) {
        next.flags.afterglow = true;
        events.push({ type: 'afterglow' });
      }
      break;
    default:
      break; // huo/shui/mu/deng 的“更亮”由渲染层读取 traced 状态
  }
  next.updatedAt = now;
  return { state: next, events, ok: true };
}

export function startGame(state: GameState, now: number = Date.now()): Result {
  if (state.started) return { state, events: [], ok: false, reason: 'already' };
  const next = copy(state);
  next.started = true;
  next.updatedAt = now;
  return { state: next, events: [{ type: 'started' }], ok: true };
}

/** 收尾镜头播完：标记 endingSeen（解锁「暖」）。 */
export function markEndingSeen(state: GameState, now: number = Date.now()): Result {
  if (!state.flags.lampLit || state.flags.endingSeen) return { state, events: [], ok: false };
  const next = copy(state);
  next.flags.endingSeen = true;
  next.updatedAt = now;
  return { state: next, events: [{ type: 'endingSeen' }], ok: true };
}

export function startMiniGame(state: GameState, now: number = Date.now()): Result {
  if (!state.flags.lampLit) return { state, events: [], ok: false, reason: 'locked' };
  if (state.miniGame.done) return { state, events: [], ok: false, reason: 'done' };
  const next = copy(state);
  next.miniGame = { active: true, round: 0, solved: [false, false, false], wrong: 0, done: false };
  next.updatedAt = now;
  return { state: next, events: [{ type: 'minigameStarted' }], ok: true };
}

/** 收尾 3 字认读小游戏：不考试、不计分；选错只给提示并重听。 */
export function answerMiniGame(
  state: GameState,
  glyph: string,
  rounds: MiniGameRoundLike[],
  now: number = Date.now(),
): Result {
  const mg = state.miniGame;
  if (!mg.active || mg.done) return { state, events: [], ok: false, reason: 'inactive' };
  const current = rounds[mg.round];
  if (!current) return { state, events: [], ok: false, reason: 'round' };
  const next = copy(state);
  if (glyph === current.glyph) {
    next.miniGame.solved[mg.round] = true;
    next.miniGame.round = mg.round + 1;
    next.miniGame.wrong = 0;
    const events: GameEvent[] = [{ type: 'minigameCorrect', round: mg.round }];
    if (next.miniGame.round >= rounds.length) {
      next.miniGame.done = true;
      events.push({ type: 'minigameDone' });
    }
    next.updatedAt = now;
    return { state: next, events, ok: true };
  }
  next.miniGame.wrong = Math.min(9, mg.wrong + 1);
  next.updatedAt = now;
  return { state: next, events: [{ type: 'minigameWrong', round: mg.round }], ok: false, reason: 'wrong' };
}

/** 关闭小游戏（进入“晚安”总结页）。 */
export function finishMiniGame(state: GameState, now: number = Date.now()): Result {
  if (!state.miniGame.active) return { state, events: [], ok: false };
  const next = copy(state);
  next.miniGame.active = false;
  next.updatedAt = now;
  return { state: next, events: [], ok: true };
}

export function markSummarySeen(state: GameState, now: number = Date.now()): Result {
  if (state.summarySeen) return { state, events: [], ok: false };
  const next = copy(state);
  next.summarySeen = true;
  next.updatedAt = now;
  return { state: next, events: [{ type: 'summarySeen' }], ok: true };
}

export function registerTap(state: GameState, now: number = Date.now()): GameState {
  const next = copy(state);
  next.stats.taps += 1;
  next.updatedAt = now;
  return next;
}

export function setSettings(state: GameState, patch: SettingsPatch, now: number = Date.now()): Result {
  const next = copy(state);
  if (typeof patch.muted === 'boolean') next.settings.muted = patch.muted;
  if (typeof patch.volume === 'number' && Number.isFinite(patch.volume)) {
    next.settings.volume = Math.max(0, Math.min(1, patch.volume));
  }
  next.updatedAt = now;
  return { state: next, events: [{ type: 'settingsChanged' }], ok: true };
}

/** 回到冷清的小码头（保留声音设置）。 */
export function resetState(state: GameState, now: number = Date.now()): Result {
  const fresh = createInitialState(now);
  fresh.settings = { ...state.settings };
  fresh.createdAt = now;
  return { state: fresh, events: [{ type: 'reset' }], ok: true };
}
