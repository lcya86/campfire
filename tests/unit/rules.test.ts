import { describe, expect, it } from 'vitest';
import { CHAPTER } from '../../src/content';
import {
  createInitialState,
  getFlag,
  hintLevel,
  placeWood,
  recognize,
  registerSkip,
  registerWrongPick,
  resetState,
  residentSpot,
  residentView,
  pickResidentLine,
  setSettings,
  startGame,
  startMiniGame,
  answerMiniGame,
  finishMiniGame,
  markEndingSeen,
  markSummarySeen,
  traceDone,
  canRecognize,
  canPlaceWood,
  currentGoal,
  hotspotVisible,
  hotspotUnlocked,
  hitHotspot,
  warmthOf,
  countRecognized,
  countTraced,
  type GameState,
} from '../../src/core';

const goals = CHAPTER.scene.goals;
const hotspots = CHAPTER.scene.hotspots;
const warmCfg = CHAPTER.scene.warmth;
const rounds = CHAPTER.minigame.rounds;
const residents = CHAPTER.residents;
const res = (id: string) => residents.find((r) => r.id === id)!;

function rec(state: GameState, id: string): GameState {
  const r = recognize(state, id, 1000);
  expect(r.ok, `recognize ${id}: ${r.reason}`).toBe(true);
  return r.state;
}

/** 走到“灯亮”的完整主路径。 */
function playToLamp(): GameState {
  let s = createInitialState(0);
  s = startGame(s, 1).state;
  s = rec(s, 'huo');
  s = rec(s, 'shui');
  s = rec(s, 'mu');
  s = placeWood(s, 2).state;
  s = rec(s, 'deng');
  return s;
}

describe('核心状态机：认读即用 + 世界变化', () => {
  it('初始状态是冷清码头：无字、无火、暖度=base', () => {
    const s = createInitialState(0);
    expect(s.started).toBe(false);
    expect(countRecognized(s)).toBe(0);
    expect(s.flags.fireLit).toBe(false);
    expect(warmthOf(s, warmCfg)).toBeCloseTo(warmCfg.base, 3);
    expect(currentGoal(s, goals).id).toBe('fire');
  });

  it('开始游戏后 started=true；重复开始不重复触发事件', () => {
    const s = startGame(createInitialState(0), 5);
    expect(s.ok).toBe(true);
    expect(s.state.started).toBe(true);
    expect(s.events).toEqual([{ type: 'started' }]);
    expect(startGame(s.state, 6).ok).toBe(false);
  });

  it('认「火」→ 火塘亮 + 暖度上升 + 事件顺序正确', () => {
    const s0 = createInitialState(0);
    const r = recognize(s0, 'huo', 10);
    expect(r.ok).toBe(true);
    expect(r.state.flags.fireLit).toBe(true);
    expect(r.state.chars.huo.recognized).toBe(true);
    expect(r.state.stats.correct).toBe(1);
    expect(r.events.map((e) => e.type)).toEqual(['recognized', 'fireLit']);
    expect(warmthOf(r.state, warmCfg)).toBeGreaterThan(warmthOf(s0, warmCfg));
    // 不可变：旧状态不受影响
    expect(s0.flags.fireLit).toBe(false);
    expect(s0.chars.huo.recognized).toBe(false);
  });

  it('认读是幂等的：同一个字认两次第二次返回 already 且不改变状态', () => {
    const s = rec(createInitialState(0), 'huo');
    const again = recognize(s, 'huo', 20);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('already');
    expect(again.state).toBe(s);
  });

  it('认读门槛（2C）：灯/人需要篝火，石需要水，暖需要收尾', () => {
    const s = createInitialState(0);
    expect(canRecognize(s, 'deng')).toEqual({ ok: false, reason: 'locked' });
    expect(canRecognize(s, 'ren')).toEqual({ ok: false, reason: 'locked' });
    expect(canRecognize(s, 'shi')).toEqual({ ok: false, reason: 'locked' });
    expect(canRecognize(s, 'nuan')).toEqual({ ok: false, reason: 'locked' });
    expect(recognize(s, 'deng').ok).toBe(false);
    expect(recognize(s, 'nuan').ok).toBe(false);
    expect(canRecognize(s, 'huo').ok).toBe(true);
    expect(canRecognize(s, 'shui').ok).toBe(true);
    expect(canRecognize(s, 'mu').ok).toBe(true);
    expect(canRecognize(s, 'nope')).toEqual({ ok: false, reason: 'unknown' });
  });

  it('冷→火 与 渴→水 两条需求链按各自条件解锁', () => {
    let s = rec(createInitialState(0), 'huo');
    expect(s.flags.fireLit).toBe(true);
    expect(canRecognize(s, 'shi').ok).toBe(false);
    const r = recognize(s, 'shui', 11);
    expect(r.events.map((e) => e.type)).toEqual(['recognized', 'waterOut']);
    s = r.state;
    expect(s.flags.waterOut).toBe(true);
    expect(canRecognize(s, 'shi').ok).toBe(true);
    expect(currentGoal(s, goals).id).toBe('wood');
  });

  it('组合 木+火=篝火（先火后木）', () => {
    let s = rec(rec(createInitialState(0), 'huo'), 'mu');
    expect(canPlaceWood(s)).toBe(true);
    const r = placeWood(s, 12);
    expect(r.ok).toBe(true);
    expect(r.state.flags.woodAtPit).toBe(true);
    expect(r.state.flags.campfire).toBe(true);
    expect(r.events.map((e) => e.type)).toEqual(['woodPlaced', 'campfire']);
    expect(warmthOf(r.state, warmCfg)).toBeGreaterThan(warmthOf(s, warmCfg));
  });

  it('组合 木+火=篝火（先木后火同样成立）', () => {
    let s = rec(createInitialState(0), 'mu');
    const placed = placeWood(s, 13);
    expect(placed.state.flags.woodAtPit).toBe(true);
    expect(placed.state.flags.campfire).toBe(false); // 还没火
    s = placed.state;
    const lit = recognize(s, 'huo', 14);
    expect(lit.state.flags.fireLit).toBe(true);
    expect(lit.state.flags.campfire).toBe(true);
    expect(lit.events.map((e) => e.type)).toEqual(['recognized', 'fireLit', 'campfire']);
  });

  it('没有「木」不能放木料；已放过的木料不能重复放', () => {
    const s = rec(createInitialState(0), 'huo');
    expect(placeWood(s, 15)).toMatchObject({ ok: false, reason: 'need-mu' });
    const placed = placeWood(rec(s, 'mu'), 16).state;
    expect(canPlaceWood(placed)).toBe(false);
    expect(placeWood(placed, 17)).toMatchObject({ ok: false, reason: 'already' });
  });

  it('篝火之后「灯」可认，灯亮触发 lampLit；收尾需灯亮后才可标记 endingSeen', () => {
    let s = rec(rec(rec(createInitialState(0), 'huo'), 'shui'), 'mu');
    // 未放木、无篝火 → 灯仍锁着
    expect(canRecognize(s, 'deng')).toEqual({ ok: false, reason: 'locked' });
    expect(recognize(s, 'deng', 18).ok).toBe(false);
    s = placeWood(s, 18).state;
    expect(s.flags.campfire).toBe(true);
    const lamp = recognize(s, 'deng', 19);
    expect(lamp.ok).toBe(true);
    expect(lamp.state.flags.lampLit).toBe(true);
    s = lamp.state;
    // 灯亮前不能标 endingSeen
    expect(markEndingSeen(rec(createInitialState(0), 'huo'), 20).ok).toBe(false);
    expect(s.flags.endingSeen).toBe(false);
    const seen = markEndingSeen(s, 21);
    expect(seen.ok).toBe(true);
    expect(seen.state.flags.endingSeen).toBe(true);
    expect(markEndingSeen(seen.state, 22).ok).toBe(false); // 幂等
    expect(currentGoal(seen.state, goals).id).toBe('free');
  });

  it('可选字「石」：认读铺石径、描红点石灯；只描未认不行；不可重复描', () => {
    const s = rec(createInitialState(0), 'shui');
    expect(traceDone(s, 'shi').ok).toBe(false); // 未认 → 不能描
    const shi = recognize(s, 'shi', 30);
    expect(shi.state.flags.stoneRing).toBe(true);
    const traced = traceDone(shi.state, 'shi', false, 31);
    expect(traced.ok).toBe(true);
    expect(traced.state.flags.stoneLantern).toBe(true);
    expect(traced.state.stats.traces).toBe(1);
    expect(traceDone(traced.state, 'shi', false, 32)).toMatchObject({ ok: false, reason: 'already' });
  });

  it('彩蛋「人」：篝火后认读=纸人，描红=彩旗；字灵代笔同样算升级', () => {
    let s = playToLamp();
    const ren = recognize(s, 'ren', 40);
    expect(ren.state.flags.dolls).toBe(true);
    const traced = traceDone(ren.state, 'ren', true, 41);
    expect(traced.state.flags.bunting).toBe(true);
    expect(traced.state.stats.assists).toBe(1);
    expect(traced.state.stats.traces).toBe(1);
    expect(traced.events.map((e) => e.type)).toEqual(['traceUpgraded', 'bunting']);
  });

  it('收尾字「暖」：收尾后认读+描红 → 余温，暖度封顶 1.0', () => {
    let s = playToLamp();
    s = markEndingSeen(s, 50).state;
    const recN = recognize(s, 'nuan', 51);
    expect(recN.ok).toBe(true);
    expect(recN.state.flags.afterglow).toBe(false);
    const tr = traceDone(recN.state, 'nuan', false, 52);
    expect(tr.ok).toBe(true);
    expect(tr.state.flags.afterglow).toBe(true);
    expect(warmthOf(tr.state, warmCfg)).toBe(1);
  });

  it('描红升级：火/水/木/灯的 traced 只影响“更亮”，不拦着推进', () => {
    let s = rec(createInitialState(0), 'huo');
    // 不描红也能继续认水、木、篝火、灯
    s = rec(s, 'shui');
    s = rec(s, 'mu');
    s = placeWood(s, 60).state;
    s = rec(s, 'deng');
    expect(s.flags.campfire).toBe(true);
    expect(s.flags.lampLit).toBe(true);
    // 回头再描「火」仍然可以升级
    const tr = traceDone(s, 'huo', false, 61);
    expect(tr.ok).toBe(true);
    expect(tr.state.chars.huo.traced).toBe(true);
    expect(tr.state.chars.huo.recognized).toBe(true);
    expect(countTraced(tr.state)).toBe(1);
  });

  it('选错只累计提示等级：0 次→无提示，1 次→指给你看，2 次→只剩正确选项', () => {
    let s = createInitialState(0);
    expect(hintLevel(s.chars.huo.wrongPicks)).toBe(0);
    s = registerWrongPick(s, 'huo', 70);
    expect(hintLevel(s.chars.huo.wrongPicks)).toBe(1);
    s = registerWrongPick(s, 'huo', 71);
    expect(hintLevel(s.chars.huo.wrongPicks)).toBe(2);
    expect(s.chars.huo.recognized).toBe(false); // 不惩罚不前进
    for (let i = 0; i < 20; i++) s = registerWrongPick(s, 'huo', 72 + i);
    expect(s.chars.huo.wrongPicks).toBeLessThanOrEqual(9);
    expect(registerSkip(s, 90).stats.skips).toBe(1);
  });

  it('目标链按数据推进：火→水→木→篝火→灯→自由', () => {
    let s = createInitialState(0);
    expect(currentGoal(s, goals).id).toBe('fire');
    s = rec(s, 'huo');
    expect(currentGoal(s, goals).id).toBe('water');
    s = rec(s, 'shui');
    expect(currentGoal(s, goals).id).toBe('wood');
    s = rec(s, 'mu');
    expect(currentGoal(s, goals).id).toBe('campfire');
    s = placeWood(s, 80).state;
    expect(currentGoal(s, goals).id).toBe('lamp');
    s = rec(s, 'deng');
    expect(currentGoal(s, goals).id).toBe('free');
    expect(currentGoal(s, goals).hotspot).toBeNull();
  });

  it('先木后火时目标也正确：认火后直接跳去补「水」', () => {
    let s = rec(createInitialState(0), 'mu');
    expect(currentGoal(s, goals).id).toBe('fire');
    s = placeWood(s, 81).state;
    expect(currentGoal(s, goals).id).toBe('fire'); // 仍是先点火
    s = rec(s, 'huo');
    expect(s.flags.campfire).toBe(true);
    expect(currentGoal(s, goals).id).toBe('water');
  });

  it('互动点可见/解锁：灯显示但锁着，石与纸人水出/篝火前完全隐藏', () => {
    const s0 = createInitialState(0);
    const lamp = hotspots.find((h) => h.id === 'lamp')!;
    const stones = hotspots.find((h) => h.id === 'stones')!;
    const doll = hotspots.find((h) => h.id === 'paperDoll')!;
    expect(hotspotVisible(s0, lamp)).toBe(true);
    expect(hotspotUnlocked(s0, lamp)).toBe(false);
    expect(hotspotVisible(s0, stones)).toBe(false);
    expect(hotspotVisible(s0, doll)).toBe(false);
    expect(hitHotspot(s0, hotspots, stones.x, stones.y)).toBeNull();
    const water = rec(s0, 'shui');
    expect(hotspotVisible(water, stones)).toBe(true);
    expect(hotspotUnlocked(water, stones)).toBe(true);
    expect(hitHotspot(water, hotspots, stones.x, stones.y)?.id).toBe('stones');
    const lit = playToLamp();
    expect(hotspotVisible(lit, doll)).toBe(true);
    expect(hitHotspot(lit, hotspots, lamp.x, lamp.y)?.id).toBe('lamp');
  });

  it('命中测试：火塘热区 ≥100px，点角色旁空地不会误触', () => {
    const s = createInitialState(0);
    expect(hitHotspot(s, hotspots, 610, 590)?.id).toBe('firePit');
    expect(hitHotspot(s, hotspots, 610 + 95, 590)?.id).toBe('firePit');
    expect(hitHotspot(s, hotspots, 610, 590 - 95)?.id).toBe('firePit');
    expect(hitHotspot(s, hotspots, 640, 300)).toBeNull();
  });

  it('居民台词/站位随世界状态变化（内容驱动）', () => {
    const s0 = createInitialState(0);
    expect(residentView(res('anuo'), s0).lineGroupKey).toBe('cold');
    expect(residentView(res('ali'), s0).lineGroupKey).toBe('dry');
    expect(residentView(res('xiaoman'), s0).lineGroupKey).toBe('wait');
    expect(residentView(res('ahe'), s0).lineGroupKey).toBe('wait');
    expect(residentSpot(res('anuo'), s0)).toEqual(res('anuo').spots.idle);

    let s = rec(s0, 'huo');
    expect(residentView(res('anuo'), s).lineGroupKey).toBe('fire');
    expect(residentSpot(res('anuo'), s)).toEqual(res('anuo').spots.fire);

    s = rec(s, 'shui');
    expect(residentView(res('ali'), s).lineGroupKey).toBe('post');
    expect(residentSpot(res('ali'), s)).not.toEqual(res('ali').spots.idle);

    s = placeWood(rec(s, 'mu'), 82).state;
    expect(residentView(res('anuo'), s).lineGroupKey).toBe('campfire');
    expect(residentView(res('ahe'), s).lineGroupKey).toBe('campfire');
    expect(residentSpot(res('ahe'), s)).toEqual(res('ahe').spots.fire);
    expect(residentView(res('xiaoman'), s).lineGroupKey).toBe('campfire');

    s = rec(s, 'deng');
    expect(residentView(res('xiaoman'), s).lineGroupKey).toBe('lamp');
    expect(residentSpot(res('xiaoman'), s)).toEqual(res('xiaoman').spots.lamp);
    expect(pickResidentLine(res('xiaoman'), s, 0)).toBe(res('xiaoman').lines[0].texts[0]);
    expect(pickResidentLine(res('xiaoman'), s, 1)).toBe(res('xiaoman').lines[0].texts[1]);
    expect(pickResidentLine(res('xiaoman'), s, 2)).toBe(res('xiaoman').lines[0].texts[0]);
  });

  it('派生 flag：muKnown / allCoreDone', () => {
    const s = rec(createInitialState(0), 'mu');
    expect(getFlag(s, 'muKnown')).toBe(true);
    expect(getFlag(s, 'allCoreDone')).toBe(false);
    expect(getFlag(playToLamp(), 'allCoreDone')).toBe(true);
  });

  it('设置：音量夹在 0..1，静音可切换；清空存档保留声音设置', () => {
    const s0 = createInitialState(0);
    const s1 = setSettings(s0, { muted: true, volume: 2 }, 100).state;
    expect(s1.settings).toEqual({ muted: true, volume: 1 });
    const s2 = setSettings(s1, { volume: -1 }, 101).state;
    expect(s2.settings.volume).toBe(0);
    const done = playToLamp();
    const doneMuted = setSettings(done, { muted: true }, 102).state;
    const reset = resetState(doneMuted, 103);
    expect(reset.ok).toBe(true);
    expect(countRecognized(reset.state)).toBe(0);
    expect(reset.state.flags.fireLit).toBe(false);
    expect(reset.state.settings).toEqual({ muted: true, volume: 0.8 });
    expect(reset.state.stats.correct).toBe(0);
  });
});

describe('收尾 3 字认读小游戏（不考试、无失败）', () => {
  it('未灯亮不能开始；灯亮后可开始，3 轮状态初始化', () => {
    expect(startMiniGame(createInitialState(0), 200).ok).toBe(false);
    const s = startMiniGame(playToLamp(), 201);
    expect(s.ok).toBe(true);
    expect(s.state.miniGame).toEqual({ active: true, round: 0, solved: [false, false, false], wrong: 0, done: false });
    expect(s.events).toEqual([{ type: 'minigameStarted' }]);
  });

  it('答错不前进、不减少已找回的字，只累计 wrong；答对逐轮推进直到 done', () => {
    let st = startMiniGame(playToLamp(), 210).state;
    const wrong = answerMiniGame(st, rounds[0].options.find((g) => g !== rounds[0].glyph)!, rounds, 211);
    expect(wrong.ok).toBe(false);
    expect(wrong.reason).toBe('wrong');
    expect(wrong.state.miniGame.round).toBe(0);
    expect(wrong.state.miniGame.wrong).toBe(1);
    expect(wrong.state.miniGame.solved).toEqual([false, false, false]);
    st = wrong.state;
    for (let i = 0; i < rounds.length; i++) {
      const ok = answerMiniGame(st, rounds[i].glyph, rounds, 220 + i);
      expect(ok.ok).toBe(true);
      st = ok.state;
      expect(st.miniGame.solved[i]).toBe(true);
      expect(st.miniGame.wrong).toBe(0);
    }
    expect(st.miniGame.done).toBe(true);
    expect(st.miniGame.round).toBe(3);
    expect(answerMiniGame(st, rounds[0].glyph, rounds, 230).ok).toBe(false);
    const fin = finishMiniGame(st, 231);
    expect(fin.state.miniGame.active).toBe(false);
    expect(fin.state.miniGame.done).toBe(true);
    // 完成后不能重开（不考试、不反复刷）
    expect(startMiniGame(fin.state, 232).ok).toBe(false);
  });

  it('“晚安”总结只记一次 summarySeen', () => {
    const s = playToLamp();
    const first = markSummarySeen(s, 300);
    expect(first.ok).toBe(true);
    expect(first.state.summarySeen).toBe(true);
    expect(markSummarySeen(first.state, 301).ok).toBe(false);
    expect(s.summarySeen).toBe(false);
  });
});
