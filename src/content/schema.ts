/** 内容 schema（content/ 是唯一真源；代码不 hardcode 字与文案）。 */

import type { CharId } from '../core/types';
export type { CharId };
export type PictureKey = 'fire' | 'water' | 'wood' | 'stone' | 'lamp' | 'people' | 'warm';
export type StrokePath = [number, number][];

export interface GlyphPoolEntry {
  char: string;
  pinyin: string;
  note?: string;
}

export interface CharEntry {
  id: CharId;
  char: string;
  pinyin: string;
  meaning: string;
  hint: string;
  words: string[];
  example: string;
  strokeCount: number;
  strokes: StrokePath[];
  role: 'core' | 'optional' | 'ending' | 'bonus';
  picture: PictureKey;
  accent: string;
  quizOptions: string[];
  voice: string;
  quizVoice: string;
  source: string;
  license: string;
  reviewStatus: string;
  reviewedBy: string | null;
}

export interface CharsFile {
  version: number;
  meta: { status: string; strokePolicy: string; voicePolicy: string };
  glyphPool: GlyphPoolEntry[];
  chars: CharEntry[];
}

/** 声明式条件：null 表示总是成立。 */
export interface WhenCond {
  flag?: string;
  is?: boolean;
  char?: string;
  field?: string;
}

export interface HotspotDef {
  id: string;
  kind: 'char' | 'decor';
  charId: CharId;
  thingId: string;
  x: number;
  y: number;
  radius: number;
  requires: WhenCond | null;
  lockedBehavior: 'none' | 'bubble' | 'hidden';
  lockedBubble: string;
}

export interface GoalDef {
  id: string;
  when: WhenCond | null;
  textKey: string;
  hotspot: string | null;
  resident: string | null;
}

export interface LineGroup {
  when: WhenCond | null;
  key: string;
  texts: string[];
}

export interface ResidentDef {
  id: string;
  name: string;
  bio: string;
  voiceBase: number;
  voiceRange: number;
  scale: number;
  spots: Record<string, [number, number]>;
  lines: LineGroup[];
}

export interface BubbleDef {
  resident: string;
  texts: string[];
}

export interface ChaptersFile {
  version: number;
  id: string;
  title: string;
  scene: {
    horizonY: number;
    landmark: Record<string, [number, number]>;
    warmth: { base: number; max: number; weights: Record<string, number> };
    hotspots: HotspotDef[];
    goals: GoalDef[];
  };
  residents: ResidentDef[];
  bubbles: Record<string, BubbleDef>;
  ending: {
    narration: string;
    voice: string;
    camera: { zoom: number; cx: number; cy: number; duration: number; hold: number };
    afterglowNarration: string;
  };
  minigame: {
    voice: string;
    thanksVoice: string;
    rounds: { charId: CharId; glyph: string; options: string[] }[];
  };
  ambient: {
    windGust: { minDelay: number; maxDelay: number };
    breathInterval: number;
    birdInterval: number;
  };
}

export interface ThingDef {
  id: string;
  name: string;
  kind: 'station' | 'optional' | 'scenery';
  actionCharId: CharId | null;
  states: { id: string; label: string }[];
  note: string;
}

export interface ThingsFile {
  version: number;
  things: ThingDef[];
}

export interface MusicDef {
  label: string;
  bpm: number;
  stepBeats: number;
  stepsPerLoop: number;
  scale: number[];
  melody: number[];
  chords: number[][];
  barsPerChord: number;
  melodyGain: number;
  padGain: number;
}

export interface AudioFile {
  version: number;
  meta: { policy: string };
  voices: Record<string, string>;
  music: { cold: MusicDef; warm: MusicDef };
  ambient: Record<string, { label: string; gain: number }>;
  sfx: Record<string, string>;
}

export interface StringsFile {
  version: number;
  [key: string]: unknown;
}

export interface ContentBundle {
  chars: CharsFile;
  chapters: ChaptersFile;
  things: ThingsFile;
  audio: AudioFile;
  strings: StringsFile;
}
