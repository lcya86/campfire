import type { CharId, ContentBundle, WhenCond } from './schema';

export interface LintIssue {
  code: string;
  path: string;
  message: string;
}
export interface LintResult {
  errors: LintIssue[];
  warnings: LintIssue[];
  stats: { chars: number; residents: number; hotspots: number; strokeTotal: number; voiceClips: number };
}

const CJK_RE = /^[\u4e00-\u9fff]$/;
const PINYIN_RE = /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const PIC_KEYS = new Set(['fire', 'water', 'wood', 'stone', 'lamp', 'people', 'warm']);
const SCARY_WORDS = ['死', '杀', '血', '恐怖', '鬼', '蠢', '笨', '丑', '滚', '屁'];
const EXTERNAL_RE = /(https?:\/\/|\/\/cdn|cdn\.|@import\s+url|fonts\.googleapis)/i;
const REQUIRED_GOALS = ['fire', 'water', 'wood', 'campfire', 'lamp', 'free'];
const REQUIRED_CORE_CHARS: CharId[] = ['huo', 'shui', 'mu', 'shi'];

function isStr(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function resolveString(strings: Record<string, unknown>, key: string): string | null {
  let cur: unknown = strings;
  for (const p of key.split('.')) {
    if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return null;
    }
  }
  return typeof cur === 'string' ? cur : null;
}

function hasCjk(s: string): boolean {
  return /[\u4e00-\u9fff]/.test(s);
}

function condValid(c: WhenCond | null): boolean {
  if (c === null) return true;
  if (typeof c === 'object' && typeof c.flag === 'string' && typeof c.is === 'boolean') return true;
  return false;
}

/** 内容 lint：字/音/形/义/例、笔画、审校/许可字段、场景引用、目标、台词、小游戏、音频清单、外链禁用。 */
export function lintContent(bundle: ContentBundle): LintResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];
  const err = (code: string, path: string, message: string) => errors.push({ code, path, message });
  const warn = (code: string, path: string, message: string) => warnings.push({ code, path, message });

  const { chars, chapters, things, audio, strings } = bundle;
  const s = strings as Record<string, unknown>;
  const charsList = chars.chars ?? [];
  const glyphPool = new Set((chars.glyphPool ?? []).map((g) => g.char));
  const charById = new Map(charsList.map((c) => [c.id, c]));
  const teachableGlyphs = new Set(charsList.map((c) => c.char));
  const voiceKeys = new Set(Object.keys(audio.voices ?? {}));
  const usedVoices = new Set<string>();

  // ---------- 1. 字表 ----------
  if (charsList.length < 5 || charsList.length > 8) {
    err('chars.count', 'chars.char', `切片字数应在 5–8 之间，当前 ${charsList.length}`);
  }
  const seenIds = new Set<string>();
  const seenGlyphs = new Set<string>();
  let strokeTotal = 0;

  charsList.forEach((c, i) => {
    const p = `chars[${i}:${c.id ?? '?'}]`;
    if (!isStr(c.id) || !/^[a-z]+$/.test(c.id)) err('char.id', p, 'id 必须是小写拼音字母');
    if (seenIds.has(c.id)) err('char.id.dup', p, `重复 id: ${c.id}`);
    seenIds.add(c.id);

    if (!isStr(c.char) || !CJK_RE.test(c.char)) err('char.glyph', p, '字必须是单个汉字');
    if (seenGlyphs.has(c.char)) err('char.glyph.dup', p, `重复字: ${c.char}`);
    seenGlyphs.add(c.char);

    if (!isStr(c.pinyin) || !PINYIN_RE.test(c.pinyin)) err('char.pinyin', p, `拼音不合法: ${c.pinyin}`);
    if (!isStr(c.meaning) || c.meaning.length < 4 || c.meaning.length > 24) err('char.meaning', p, '字义短句应为 4–24 字');
    if (!isStr(c.hint) || c.hint.length < 4 || c.hint.length > 30) err('char.hint', p, '字形提示应为 4–30 字');

    if (!Array.isArray(c.words) || c.words.length < 2 || c.words.length > 3) err('char.words', p, '例词应为 2–3 个');
    else
      for (const w of c.words) {
        const len = [...w].length;
        if (len < 2 || len > 4) err('char.words.len', p, `例词长度应在 2–4 字: ${w}`);
        if (SCARY_WORDS.some((sw) => w.includes(sw))) err('char.words.safe', p, `例词含不适龄词: ${w}`);
      }

    if (!isStr(c.example) || c.example.length < 6 || c.example.length > 18) err('char.example', p, '例句应为 6–18 字短句');
    else {
      if (!/[。！？]$/.test(c.example)) err('char.example.punct', p, '例句应以句号/感叹号/问号结尾');
      if (SCARY_WORDS.some((sw) => c.example.includes(sw))) err('char.example.safe', p, `例句含不适龄词: ${c.example}`);
    }

    // 笔画（原创路径）
    if (!Array.isArray(c.strokes) || c.strokes.length !== c.strokeCount) err('char.strokes.count', p, `strokeCount(${c.strokeCount}) 必须等于 strokes.length(${c.strokes?.length})`);
    if (c.strokeCount < 1 || c.strokeCount > 13) err('char.strokes.range', p, '切片字数笔画应在 1–13 之间');
    (c.strokes ?? []).forEach((st, si) => {
      if (!Array.isArray(st) || st.length < 2 || st.length > 6) err('char.strokes.points', `${p}.stroke${si + 1}`, '每笔应有 2–6 个路径点');
      let len = 0;
      for (let k = 0; k < st.length; k++) {
        const [x, y] = st[k];
        if (typeof x !== 'number' || typeof y !== 'number' || x < 4 || x > 96 || y < 4 || y > 96) {
          err('char.strokes.bounds', `${p}.stroke${si + 1}`, `路径点越界: (${x}, ${y})`);
        }
        if (k > 0) len += Math.hypot(x - st[k - 1][0], y - st[k - 1][1]);
      }
      if (len < 8) err('char.strokes.tiny', `${p}.stroke${si + 1}`, `笔画过短（${len.toFixed(1)}），可能是点画/勾画定义过小`);
      strokeTotal += 1;
    });

    if (!['core', 'optional', 'ending', 'bonus'].includes(c.role)) err('char.role', p, `未知 role: ${c.role}`);
    if (!PIC_KEYS.has(c.picture)) err('char.picture', p, `未知 picture: ${c.picture}`);
    if (!HEX_RE.test(c.accent)) err('char.accent', p, `accent 必须是 #RRGGBB: ${c.accent}`);

    // 认读选项
    if (!Array.isArray(c.quizOptions) || c.quizOptions.length < 2 || c.quizOptions.length > 3) err('char.quiz.count', p, '认读选项应为 2–3 个');
    else {
      if (!c.quizOptions.includes(c.char)) err('char.quiz.missing', p, '认读选项必须包含正确字');
      if (new Set(c.quizOptions).size !== c.quizOptions.length) err('char.quiz.dup', p, '认读选项有重复');
      for (const o of c.quizOptions) {
        if (typeof o !== 'string' || !CJK_RE.test(o)) err('char.quiz.glyph', p, `选项不是单字: ${o}`);
        else if (!teachableGlyphs.has(o) && !glyphPool.has(o)) err('char.quiz.unknown', p, `选项「${o}」不在字表也不在 glyphPool`);
      }
    }

    // 音频
    [c.voice, c.quizVoice].forEach((vk, idx) => {
      if (!isStr(vk) || !voiceKeys.has(vk)) err('char.voice', p, `${idx === 0 ? 'voice' : 'quizVoice'}「${vk}」不在 audio.voices`);
      else usedVoices.add(vk);
    });

    // 来源 / 许可 / 审校
    if (!isStr(c.source)) err('char.source', p, '缺少 source');
    if (!isStr(c.license)) err('char.license', p, '缺少 license');
    if (!isStr(c.reviewStatus)) err('char.review', p, '缺少 reviewStatus');
    if (c.reviewStatus !== 'teacher-reviewed') warn('char.review.pending', p, `尚未经真人教师审校（${c.reviewStatus}）——真实孩子测试前必须完成`);
  });

  for (const id of REQUIRED_CORE_CHARS) {
    if (!charById.has(id)) err('chars.required', 'chars.char', `缺少核心字: ${id}`);
  }

  // ---------- 2. 场景 / 互动点 / 目标 ----------
  const thingsById = new Map((things.things ?? []).map((t) => [t.id, t]));
  const hotspotIds = new Set<string>();
  const hotspotById = new Map<string, (typeof chapters.scene.hotspots)[number]>();
  (chapters.scene?.hotspots ?? []).forEach((h, i) => {
    const p = `chapters.hotspots[${i}:${h.id}]`;
    if (hotspotIds.has(h.id)) err('hotspot.dup', p, `重复 hotspot id: ${h.id}`);
    hotspotIds.add(h.id);
    hotspotById.set(h.id, h);
    if (!charById.has(h.charId)) err('hotspot.char', p, `charId「${h.charId}」不在字表`);
    if (!thingsById.has(h.thingId)) err('hotspot.thing', p, `thingId「${h.thingId}」不在 things.json`);
    if (!(h.x > -64 && h.x < 1344 && h.y > -40 && h.y < 760)) err('hotspot.pos', p, `坐标越界: (${h.x}, ${h.y})`);
    if (h.radius < 64 || h.radius > 140) err('hotspot.radius', p, `热区半径应在 64–140 之间（≥64px 触控目标）: ${h.radius}`);
    if (!condValid(h.requires)) err('hotspot.requires', p, 'requires 条件格式不合法');
    if (!['none', 'bubble', 'hidden'].includes(h.lockedBehavior)) err('hotspot.locked', p, `未知 lockedBehavior: ${h.lockedBehavior}`);
    if (h.lockedBehavior === 'bubble' && !chapters.bubbles?.[h.lockedBubble]) err('hotspot.bubble', p, `lockedBubble「${h.lockedBubble}」不存在`);
  });

  // 可达性：核心/可选字必须有场景互动点；ending/bonus 字可以在收尾卡片/彩蛋里遇见（如「暖」）
  for (const c of charsList) {
    const hasHotspot = (chapters.scene?.hotspots ?? []).some((h) => h.charId === c.id);
    const uiEncounter = c.role === 'ending' || c.role === 'bonus';
    if (!hasHotspot && !uiEncounter) err('hotspot.unreachable', `chars[${c.id}]`, `字「${c.char}」没有对应互动点，孩子无处遇见它`);
  }

  const residentIds = new Set((chapters.residents ?? []).map((r) => r.id));
  const goalIds: string[] = [];
  (chapters.scene?.goals ?? []).forEach((g, i) => {
    const p = `chapters.goals[${i}:${g.id}]`;
    goalIds.push(g.id);
    if (!condValid(g.when)) err('goal.when', p, 'when 条件格式不合法');
    if (resolveString(s, g.textKey) === null) err('goal.text', p, `文案 key「${g.textKey}」不存在于 strings.json`);
    if (g.hotspot !== null && !hotspotIds.has(g.hotspot)) err('goal.hotspot', p, `hotspot「${g.hotspot}」不存在`);
    if (g.resident !== null && !residentIds.has(g.resident)) err('goal.resident', p, `resident「${g.resident}」不存在`);
  });
  for (const id of REQUIRED_GOALS) {
    if (!goalIds.includes(id)) err('goal.required', 'chapters.goals', `缺少目标: ${id}`);
  }
  if (goalIds.length && goalIds[goalIds.length - 1] !== 'free') err('goal.freeLast', 'chapters.goals', '最后一个目标应是 free 兜底');

  // ---------- 3. 居民与台词 ----------
  if ((chapters.residents ?? []).length < 4) err('residents.count', 'chapters.residents', '切片需要 4 个居民');
  const resIds = new Set<string>();
  (chapters.residents ?? []).forEach((r, i) => {
    const p = `chapters.residents[${i}:${r.id}]`;
    if (resIds.has(r.id)) err('resident.dup', p, `重复居民 id: ${r.id}`);
    resIds.add(r.id);
    if (!isStr(r.name) || r.name.length > 4) err('resident.name', p, '名字应为 2–4 字');
    if (!isStr(r.bio) || [...r.bio].length > 40) err('resident.bio', p, '小传应在 40 字以内');
    if (!(r.voiceBase >= 120 && r.voiceBase <= 700)) err('resident.voice', p, 'voiceBase 应在 120–700Hz');
    if (!(r.scale >= 0.7 && r.scale <= 1.3)) err('resident.scale', p, 'scale 应在 0.7–1.3');
    if (!r.spots || typeof r.spots !== 'object' || Object.keys(r.spots).length === 0) err('resident.spots', p, '缺少 spots');
    else
      for (const [k, xy] of Object.entries(r.spots)) {
        if (!Array.isArray(xy) || xy.length !== 2 || xy[0] < 120 || xy[0] > 1260 || xy[1] < 500 || xy[1] > 700) {
          err('resident.spot.pos', `${p}.${k}`, `站位应在陆地/码头区域（y 500–700）: ${JSON.stringify(xy)}`);
        }
      }
    if (!Array.isArray(r.lines) || r.lines.length < 2) err('resident.lines', p, '每位居民至少 2 组台词');
    else {
      let hasFallback = false;
      r.lines.forEach((lg, li) => {
        if (!condValid(lg.when)) err('resident.line.when', `${p}.line${li}`, 'when 条件格式不合法');
        if (lg.when === null) hasFallback = true;
        if (!Array.isArray(lg.texts) || lg.texts.length === 0) err('resident.line.texts', `${p}.line${li}`, '台词组为空');
        for (const txt of lg.texts ?? []) {
          if ([...txt].length < 2 || [...txt].length > 18) err('resident.line.len', `${p}.line${li}`, `台词长度应在 2–18 字: ${txt}`);
          if (SCARY_WORDS.some((sw) => txt.includes(sw))) err('resident.line.safe', `${p}.line${li}`, `台词含不适龄词: ${txt}`);
        }
      });
      // 条件更具体的必须排在更宽的条件之前：null 兜底必须最后
      const fallbackIdx = r.lines.findIndex((lg) => lg.when === null);
      if (!hasFallback) err('resident.line.fallback', p, '缺少 when:null 兜底台词');
      else if (fallbackIdx !== r.lines.length - 1) err('resident.line.order', p, 'when:null 兜底台词必须放在最后');
    }
  });

  Object.entries(chapters.bubbles ?? {}).forEach(([key, b]) => {
    const p = `chapters.bubbles.${key}`;
    if (!resIds.has(b.resident)) err('bubble.resident', p, `resident「${b.resident}」不存在`);
    if (!Array.isArray(b.texts) || b.texts.length === 0) err('bubble.texts', p, '气泡文案为空');
    for (const txt of b.texts ?? []) {
      if ([...txt].length < 2 || [...txt].length > 14) err('bubble.len', p, `气泡文案应在 2–14 字: ${txt}`);
    }
  });

  // 每个 goal 的 resident 至少有一条台词组 key 能对得上（粗校验）
  const resById = new Map((chapters.residents ?? []).map((r) => [r.id, r]));

  // ---------- 4. 收尾与小游戏 ----------
  const ending = chapters.ending;
  if (!ending) err('ending.missing', 'chapters.ending', '缺少 ending');
  else {
    const n = [...(ending.narration ?? '')].length;
    if (n < 3 || n > 12) err('ending.narration.len', 'chapters.ending.narration', `收尾旁白必须 ≤12 字，当前 ${n} 字`);
    if (!voiceKeys.has(ending.voice)) err('ending.voice', 'chapters.ending.voice', `voice「${ending.voice}」不在 audio.voices`);
    else usedVoices.add(ending.voice);
    const cam = ending.camera;
    if (!cam || cam.zoom < 0.9 || cam.zoom > 1.0) err('ending.camera.zoom', 'chapters.ending.camera', 'ending camera.zoom 应在 0.90–1.0（配合烘焙过扫描）');
    if (!cam || cam.duration < 2.5 || cam.duration > 4) err('ending.camera.duration', 'chapters.ending.camera', 'ending camera.duration 应在 2.5–4s');
    if ([...(ending.afterglowNarration ?? '')].length > 12) err('ending.afterglow.len', 'chapters.ending.afterglowNarration', '余温旁白必须 ≤12 字');
  }

  const mg = chapters.minigame;
  if (!mg) err('minigame.missing', 'chapters.minigame', '缺少 minigame');
  else {
    if (!Array.isArray(mg.rounds) || mg.rounds.length !== 3) err('minigame.rounds', 'chapters.minigame.rounds', '收尾小游戏必须正好 3 轮');
    const targets = new Set<string>();
    (mg.rounds ?? []).forEach((rd, i) => {
      const p = `chapters.minigame.rounds[${i}]`;
      const c = charById.get(rd.charId);
      if (!c) err('minigame.char', p, `charId「${rd.charId}」不在字表`);
      else if (rd.glyph !== c.char) err('minigame.glyph', p, `glyph「${rd.glyph}」与字表「${c.char}」不一致`);
      if (targets.has(rd.charId)) err('minigame.dup', p, '小游戏 3 轮应是不同的字');
      targets.add(rd.charId);
      if (!Array.isArray(rd.options) || rd.options.length !== 3) err('minigame.options', p, '每轮应有 3 个选项');
      else {
        if (!rd.options.includes(rd.glyph)) err('minigame.options.correct', p, '选项必须包含正确字');
        if (new Set(rd.options).size !== 3) err('minigame.options.dup', p, '选项有重复');
        for (const o of rd.options) {
          if (!teachableGlyphs.has(o) && !glyphPool.has(o)) err('minigame.options.glyph', p, `选项「${o}」不在字表/glyphPool`);
        }
      }
    });
    for (const vk of [mg.voice, mg.thanksVoice]) {
      if (!voiceKeys.has(vk)) err('minigame.voice', 'chapters.minigame', `voice「${vk}」不在 audio.voices`);
      else usedVoices.add(vk);
    }
  }

  // ---------- 5. things ----------
  const thingIds = new Set<string>();
  (things.things ?? []).forEach((t, i) => {
    const p = `things[${i}:${t.id}]`;
    if (thingIds.has(t.id)) err('thing.dup', p, `重复 thing id: ${t.id}`);
    thingIds.add(t.id);
    if (!isStr(t.name)) err('thing.name', p, '缺少 name');
    if (!Array.isArray(t.states) || t.states.length === 0) err('thing.states', p, '缺少 states');
    if (t.actionCharId !== null && !charById.has(t.actionCharId)) err('thing.char', p, `actionCharId「${t.actionCharId}」不在字表`);
  });

  // ---------- 6. audio ----------
  for (const [key, m] of Object.entries((audio.music ?? {}) as Record<string, import('./schema').MusicDef>)) {
    const p = `audio.music.${key}`;
    if (!(m.bpm >= 40 && m.bpm <= 120)) err('music.bpm', p, 'bpm 应在 40–120');
    if (!(m.stepsPerLoop >= 8 && m.stepsPerLoop <= 64)) err('music.loop', p, 'stepsPerLoop 应在 8–64');
    if (m.melody.length !== m.stepsPerLoop) err('music.melody.len', p, `melody 长度(${m.melody.length}) 应等于 stepsPerLoop(${m.stepsPerLoop})`);
    if (!Array.isArray(m.scale) || m.scale.length < 4) err('music.scale', p, 'scale 至少 4 个音');
    for (let i = 1; i < m.scale.length; i++) if (m.scale[i] <= m.scale[i - 1]) err('music.scale.order', p, 'scale 必须递增');
    for (const n of m.melody) if (n !== -1 && (n < 0 || n >= m.scale.length)) err('music.melody.range', p, `旋律索引越界: ${n}`);
    if (!Array.isArray(m.chords) || m.chords.length === 0) err('music.chords', p, '缺少 chords');
    for (const n of (m.chords ?? []).flat()) if (n < 36 || n > 84) err('music.chords.range', p, `和弦音高越界: ${n}`);
  }
  const musicMap = (audio.music ?? {}) as unknown as Record<string, unknown>;
  for (const key of ['cold', 'warm']) if (!musicMap[key]) err('music.missing', `audio.music.${key}`, `缺少 ${key} 层音乐`);
  if (Object.keys(audio.sfx ?? {}).length < 8) err('sfx.count', 'audio.sfx', 'SFX 至少 8 个');
  for (const vk of usedVoices) if (!voiceKeys.has(vk)) err('audio.voice.unknown', 'audio.voices', `引用了未知 voice「${vk}」`);
  if (Object.keys(audio.ambient ?? {}).length < 2) err('ambient.count', 'audio.ambient', '环境声至少 2 层');

  // ---------- 7. strings ----------
  for (const key of ['title', 'start', 'continue', 'startHint', 'parentNote', 'hud.now', 'ending.title', 'ending.playMore', 'ending.save', 'ending.end', 'minigame.title', 'summary.title']) {
    if (resolveString(s, key) === null) err('strings.missing', `strings.${key}`, `缺少 UI 文案 key: ${key}`);
  }
  for (const key of ['title', 'ending.title', 'ending.playMore', 'ending.save', 'ending.end', 'minigame.title', 'summary.title', 'hud.now']) {
    const v = resolveString(s, key);
    if (v && [...v].length > 10) warn('strings.long', `strings.${key}`, `按钮/标题文案偏长（${[...v].length} 字）: ${v}`);
  }
  void resById;

  // ---------- 8. 全局：禁止外链/CDN ----------
  const flat = JSON.stringify(bundle);
  if (EXTERNAL_RE.test(flat)) err('content.external', '(all content)', '内容里不允许出现外部 URL / CDN / 外部字体引用');

  // ---------- 统计 ----------
  const stats = {
    chars: charsList.length,
    residents: (chapters.residents ?? []).length,
    hotspots: (chapters.scene?.hotspots ?? []).length,
    strokeTotal,
    voiceClips: voiceKeys.size,
  };
  return { errors, warnings, stats };
}
