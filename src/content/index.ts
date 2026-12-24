import charsJson from '../../content/chars.json';
import chaptersJson from '../../content/chapters.json';
import thingsJson from '../../content/things.json';
import audioJson from '../../content/audio.json';
import stringsJson from '../../content/strings.json';
import type {
  AudioFile,
  ChaptersFile,
  CharEntry,
  CharId,
  CharsFile,
  ContentBundle,
  StringsFile,
  ThingsFile,
  ThingDef,
} from './schema';

export const content: ContentBundle = {
  chars: charsJson as unknown as CharsFile,
  chapters: chaptersJson as unknown as ChaptersFile,
  things: thingsJson as unknown as ThingsFile,
  audio: audioJson as unknown as AudioFile,
  strings: stringsJson as unknown as StringsFile,
};

export const CHARS: CharEntry[] = content.chars.chars;
export const CHARS_BY_ID = Object.fromEntries(CHARS.map((c) => [c.id, c])) as Record<CharId, CharEntry>;
export const CHARS_BY_GLYPH = Object.fromEntries(CHARS.map((c) => [c.char, c])) as Record<string, CharEntry>;
export const GLYPH_POOL = content.chars.glyphPool;
export const CHAPTER = content.chapters;
export const STRINGS = content.strings;
export const AUDIO = content.audio;
export const THINGS: ThingDef[] = content.things.things;
export const THINGS_BY_ID = Object.fromEntries(THINGS.map((t) => [t.id, t])) as Record<string, ThingDef>;

/** 读取 content/strings.json 里的点路径文案，并替换 {name} 占位符。 */
export function t(key: string, vars?: Record<string, string | number>): string {
  const parts = key.split('.');
  let cur: unknown = STRINGS;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return key;
    }
  }
  if (typeof cur !== 'string') return key;
  if (!vars) return cur;
  return cur.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function hasString(key: string): boolean {
  let cur: unknown = STRINGS;
  for (const p of key.split('.')) {
    if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return false;
    }
  }
  return typeof cur === 'string';
}

export interface GlyphInfo {
  glyph: string;
  pinyin: string;
  charId?: CharId;
}

export function glyphInfo(glyph: string): GlyphInfo | null {
  const c = CHARS_BY_GLYPH[glyph];
  if (c) return { glyph, pinyin: c.pinyin, charId: c.id };
  const p = GLYPH_POOL.find((g) => g.char === glyph);
  if (p) return { glyph, pinyin: p.pinyin };
  return null;
}

export function getChar(id: CharId): CharEntry {
  return CHARS_BY_ID[id];
}

export { CHAR_IDS, type CharId } from '../core/types';
export type { ChaptersFile, HotspotDef, ResidentDef, StringsFile, CharEntry, GoalDef, MusicDef, AudioFile, ThingsFile } from './schema';
