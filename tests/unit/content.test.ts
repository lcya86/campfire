import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAPTER, CHARS, CHARS_BY_ID, STRINGS, content, hasString } from '../../src/content';
import { lintContent } from '../../src/content/lint';
import type { ContentBundle } from '../../src/content/schema';

const ROOT = process.cwd();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function walk(dir: string, ext = '.ts'): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) out.push(...walk(p, ext));
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

describe('内容台账与 lint（content/ 是唯一真源）', () => {
  it('内容 lint 0 error；统计符合切片定义（5–8 字、4 居民、≥5 互动点、3 轮小游戏）', () => {
    const res = lintContent(content);
    expect(res.errors).toEqual([]);
    expect(res.stats.chars).toBeGreaterThanOrEqual(5);
    expect(res.stats.chars).toBeLessThanOrEqual(8);
    expect(res.stats.residents).toBe(4);
    expect(res.stats.hotspots).toBeGreaterThanOrEqual(5);
    expect(CHAPTER.minigame.rounds.length).toBe(3);
    // 未审校只应是 warning，不能偷偷当成已审校
    expect(CHARS.every((c) => c.reviewStatus !== 'teacher-reviewed')).toBe(true);
    expect(res.warnings.length).toBeGreaterThanOrEqual(CHARS.length);
  });

  it('7 个字包含 火/水/木/石 + 灯/人/暖；每字音形义例词例句笔画齐全', () => {
    expect(CHARS.map((c) => c.char)).toEqual(['火', '水', '木', '石', '灯', '人', '暖']);
    for (const c of CHARS) {
      expect(c.pinyin.length).toBeGreaterThan(0);
      expect(c.meaning.length).toBeGreaterThanOrEqual(4);
      expect(c.words.length).toBeGreaterThanOrEqual(2);
      expect(c.example.endsWith('。') || c.example.endsWith('！') || c.example.endsWith('？')).toBe(true);
      expect(c.strokes.length).toBe(c.strokeCount);
      expect(c.source).toBe('original');
      expect(c.license).toBe('CC0-1.0');
      for (const st of c.strokes) {
        for (const [x, y] of st) {
          expect(x).toBeGreaterThanOrEqual(4);
          expect(x).toBeLessThanOrEqual(96);
          expect(y).toBeGreaterThanOrEqual(4);
          expect(y).toBeLessThanOrEqual(96);
        }
      }
    }
    expect(CHARS_BY_ID.huo.strokeCount).toBe(4);
    expect(CHARS_BY_ID.nuan.strokeCount).toBe(13);
  });

  it('不依赖任何第三方笔画/字体/外部链接素材', () => {
    const flat = JSON.stringify(content).toLowerCase();
    for (const bad of ['arphic', 'hanzi-writer', 'makemeahanzi', 'skishore', 'http://', 'https://', 'cdn.', 'googleapis']) {
      expect(flat.includes(bad), `content 不应包含 ${bad}`).toBe(false);
    }
    const prov = fs.readFileSync(path.join(ROOT, 'public/assets/provenance.csv'), 'utf8');
    for (const key of Object.keys(content.audio.voices)) {
      expect(fs.existsSync(path.join(ROOT, 'public/assets/audio/voice', `${key}.mp3`)), `缺少念白 ${key}.mp3`).toBe(true);
      expect(prov.includes(`${key}.mp3`)).toBe(true);
    }
    expect(prov).not.toMatch(/arphic|hanzi-writer|makemeahanzi/i);
  });

  it('收尾旁白 ≤12 字；旁白与欢迎语都有对应念白', () => {
    expect([...CHAPTER.ending.narration].length).toBeLessThanOrEqual(12);
    expect([...CHAPTER.ending.afterglowNarration].length).toBeLessThanOrEqual(12);
    expect(Object.keys(content.audio.voices)).toContain(CHAPTER.ending.voice);
    expect(Object.keys(content.audio.voices)).toContain(STRINGS.welcomeVoice as string);
  });

  it('所有目标文案都存在于 strings.json（代码只引用 key，不 hardcode 文案）', () => {
    for (const g of CHAPTER.scene.goals) expect(hasString(g.textKey), g.textKey).toBe(true);
    expect(hasString('goals.fire')).toBe(true);
    expect(hasString('nope.nothing')).toBe(false);
  });

  it('lint 能抓出注入的缺陷（不是橡皮图章）', () => {
    // 1) 例句超长 + 缺例词
    let bad = clone(content) as ContentBundle;
    bad.chars.chars[0].example = '这是一句非常非常非常非常长的例句用来测试内容lint是否能发现问题。';
    bad.chars.chars[1].words = ['水'];
    let res = lintContent(bad);
    expect(res.errors.some((e) => e.code === 'char.example')).toBe(true);
    expect(res.errors.some((e) => e.code === 'char.words')).toBe(true);

    // 2) 旁白超过 12 字
    bad = clone(content) as ContentBundle;
    bad.chapters.ending.narration = '小码头终于暖起来了大家都很开心。';
    res = lintContent(bad);
    expect(res.errors.some((e) => e.code === 'ending.narration.len')).toBe(true);

    // 3) 外部链接
    bad = clone(content) as ContentBundle;
    (bad.strings as Record<string, string>).title = 'https://cdn.example.com/a.png';
    res = lintContent(bad);
    expect(res.errors.some((e) => e.code === 'content.external')).toBe(true);

    // 4) 小游戏选项重复且缺正确字
    bad = clone(content) as ContentBundle;
    bad.chapters.minigame.rounds[0].options = ['水', '水', '木'];
    res = lintContent(bad);
    expect(res.errors.some((e) => e.code === 'minigame.options.correct' || e.code === 'minigame.options.dup')).toBe(true);

    // 5) 笔画数与路径条数不符
    bad = clone(content) as ContentBundle;
    bad.chars.chars[2].strokeCount = 9;
    res = lintContent(bad);
    expect(res.errors.some((e) => e.code === 'char.strokes.count')).toBe(true);

    // 6) 未知字引用（互动点指向不存在的字）
    bad = clone(content) as ContentBundle;
    (bad.chapters.scene.hotspots[0] as { charId: string }).charId = 'long';
    res = lintContent(bad);
    expect(res.errors.some((e) => e.code === 'hotspot.char')).toBe(true);
  });
});

describe('工程护栏：src/core 纯状态、全离线、不用 speechSynthesis', () => {
  it('src/core 不 import render/ui/audio/content/app，也不碰 DOM/localStorage', () => {
    const files = walk(path.join(ROOT, 'src/core'));
    expect(files.length).toBeGreaterThanOrEqual(4);
    const bannedImport = /from\s+['"](\.\.\/(render|ui|audio|content|app)|\.\.\/\.\.\/content)/;
    const bannedGlobal = /\b(document|window|localStorage|sessionStorage|AudioContext|speechSynthesis|fetch)\b/;
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(bannedImport.test(code), `${f} 不应 import 渲染/UI/音频/内容/应用层`).toBe(false);
      expect(bannedGlobal.test(code), `${f} 不应使用浏览器全局`).toBe(false);
    }
  });

  it('src 与 index.html 不引用外部网络、CDN、外部字体；不用 speechSynthesis', () => {
    const files = [...walk(path.join(ROOT, 'src')), path.join(ROOT, 'index.html')];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(/https?:\/\//.test(code), `${f} 含外部 URL`).toBe(false);
      expect(/speechSynthesis|SpeechSynthesisUtterance/.test(code), `${f} 不应使用浏览器 speechSynthesis`).toBe(false);
      expect(/fonts\.googleapis|@font-face\s*\{[^}]*url\(/.test(code), `${f} 不应加载外部字体`).toBe(false);
    }
  });

  it('src/core 单测覆盖的规则数与存档迁移已就绪（核心模块导出齐全）', async () => {
    const core = await import('../../src/core');
    for (const fn of ['createInitialState', 'recognize', 'placeWood', 'traceDone', 'answerMiniGame', 'parseSave', 'serializeSave', 'createTrace', 'traceDown', 'traceMove', 'assistTrace', 'warmthOf', 'currentGoal', 'hitHotspot']) {
      expect(typeof (core as Record<string, unknown>)[fn], fn).toBe('function');
    }
  });
});
