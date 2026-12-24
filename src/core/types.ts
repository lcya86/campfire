/** 核心类型与常量：纯数据，无渲染/UI/音频/内容依赖（可被 Node 单测）。 */

export const CHAR_IDS = ['huo', 'shui', 'mu', 'shi', 'deng', 'ren', 'nuan'] as const;
export type CharId = (typeof CHAR_IDS)[number];

export const CHAR_GLYPHS: Record<CharId, string> = {
  huo: '火',
  shui: '水',
  mu: '木',
  shi: '石',
  deng: '灯',
  ren: '人',
  nuan: '暖',
};

export const FLAG_KEYS = [
  'fireLit',
  'waterOut',
  'woodAtPit',
  'campfire',
  'lampLit',
  'endingSeen',
  'stoneRing',
  'stoneLantern',
  'dolls',
  'bunting',
  'afterglow',
] as const;
export type FlagKey = (typeof FLAG_KEYS)[number];

/** 派生 flag（由 chars/flags 计算，供 goals/requires 条件与渲染使用）。 */
export type DerivedFlagKey = 'muKnown' | 'stonesLit' | 'dollsOut' | 'anyTraced' | 'allCoreDone';
export type CondFlagKey = FlagKey | DerivedFlagKey;

export interface Flags extends Record<FlagKey, boolean> {}

export interface CharProgress {
  recognized: boolean;
  traced: boolean;
  wrongPicks: number;
}

export interface MiniGameState {
  active: boolean;
  round: number;
  solved: boolean[];
  wrong: number;
  done: boolean;
}

export interface Settings {
  muted: boolean;
  volume: number;
}

/** 小游戏轮次的最小结构（真实轮次来自 content/chapters.json）。 */
export interface MiniGameRoundLike {
  glyph: string;
  options: string[];
  charId?: string;
}

export interface Stats {
  taps: number;
  quizzes: number;
  correct: number;
  traces: number;
  assists: number;
  skips: number;
  bubbles: number;
  tracesByChar: Partial<Record<CharId, boolean>>;
}

export const SAVE_VERSION = 2;

export interface GameState {
  version: number;
  started: boolean;
  chars: Record<CharId, CharProgress>;
  flags: Flags;
  miniGame: MiniGameState;
  settings: Settings;
  stats: Stats;
  summarySeen: boolean;
  createdAt: number;
  updatedAt: number;
}

export type GameEvent =
  | { type: 'started' }
  | { type: 'recognized'; charId: CharId }
  | { type: 'fireLit' }
  | { type: 'waterOut' }
  | { type: 'woodPlaced' }
  | { type: 'campfire' }
  | { type: 'lampLit' }
  | { type: 'stoneRing' }
  | { type: 'stoneLantern' }
  | { type: 'dolls' }
  | { type: 'bunting' }
  | { type: 'afterglow' }
  | { type: 'traceUpgraded'; charId: CharId; assisted: boolean }
  | { type: 'endingSeen' }
  | { type: 'minigameStarted' }
  | { type: 'minigameCorrect'; round: number }
  | { type: 'minigameWrong'; round: number }
  | { type: 'minigameDone' }
  | { type: 'summarySeen' }
  | { type: 'reset' }
  | { type: 'settingsChanged' };

export interface Result {
  state: GameState;
  events: GameEvent[];
  ok: boolean;
  reason?: string;
}
