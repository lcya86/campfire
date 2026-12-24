import { describe, expect, it } from 'vitest';
import {
  SAVE_VERSION,
  createInitialState,
  markEndingSeen,
  parseSave,
  placeWood,
  recognize,
  repairInvariants,
  serializeSave,
  setSettings,
  traceDone,
  type GameState,
} from '../../src/core';

function played(): GameState {
  let s: GameState = createInitialState(1000);
  s = { ...s, started: true };
  s = recognize(s, 'huo', 1001).state;
  s = recognize(s, 'shui', 1002).state;
  s = recognize(s, 'mu', 1003).state;
  s = placeWood(s, 1004).state;
  s = recognize(s, 'deng', 1005).state;
  s = traceDone(s, 'huo', true, 1006).state;
  s = markEndingSeen(s, 1007).state;
  s = recognize(s, 'shi', 1008).state;
  s = traceDone(s, 'shi', false, 1009).state;
  s = setSettings(s, { muted: true, volume: 0.4 }, 1010).state;
  return s;
}

describe('存档：序列化 / 解析 / 迁移 / 损坏回退', () => {
  it('v2 存档往返：状态完全恢复（统计、设置、字、flags）', () => {
    const s = played();
    const json = serializeSave(s);
    const back = parseSave(json);
    expect(back).not.toBeNull();
    expect(back!.version).toBe(SAVE_VERSION);
    expect(back!.flags).toEqual(s.flags);
    expect(back!.chars).toEqual(s.chars);
    expect(back!.settings).toEqual({ muted: true, volume: 0.4 });
    expect(back!.stats.traces).toBe(2);
    expect(back!.stats.assists).toBe(1);
    expect(back!.flags.lampLit).toBe(true);
    expect(back!.flags.endingSeen).toBe(true);
    expect(back!.flags.stoneLantern).toBe(true);
  });

  it('序列化不持久化小游戏的 active 瞬时状态', () => {
    const s = played();
    const s2: GameState = { ...s, miniGame: { active: true, round: 1, solved: [true, false, false], wrong: 0, done: false } };
    const back = parseSave(serializeSave(s2))!;
    expect(back.miniGame.active).toBe(false);
    expect(back.miniGame.round).toBe(1);
    expect(back.miniGame.solved).toEqual([true, false, false]);
  });

  it('v0（learned 字形数组）迁移：字→id、written→traced、火+木→篝火', () => {
    const v0 = { learned: ['火', '水', '木'], written: ['火'], muted: true, savedAt: 123 };
    const s = parseSave(JSON.stringify(v0));
    expect(s).not.toBeNull();
    expect(s!.version).toBe(SAVE_VERSION);
    expect(s!.started).toBe(true);
    expect(s!.chars.huo).toMatchObject({ recognized: true, traced: true });
    expect(s!.chars.shui).toMatchObject({ recognized: true, traced: false });
    expect(s!.chars.mu).toMatchObject({ recognized: true, traced: false });
    expect(s!.chars.deng.recognized).toBe(false);
    expect(s!.flags.fireLit).toBe(true);
    expect(s!.flags.waterOut).toBe(true);
    expect(s!.flags.woodAtPit).toBe(true);
    expect(s!.flags.campfire).toBe(true);
    expect(s!.flags.lampLit).toBe(false);
    expect(s!.settings.muted).toBe(true);
    expect(s!.createdAt).toBe(123);
  });

  it('v0 迁移：没有火只有木时不产生篝火；未知字形被忽略', () => {
    const s = parseSave({ learned: ['木', '龙'], written: [] })!;
    expect(s.chars.mu.recognized).toBe(true);
    expect(s.flags.campfire).toBe(false);
    expect(s.flags.fireLit).toBe(false);
    expect(Object.keys(s.chars).sort()).toEqual(['deng', 'huo', 'mu', 'nuan', 'ren', 'shi', 'shui']);
  });

  it('v1 迁移：seen/written → recognized/traced；world → flags；灯亮补全整个篝火链', () => {
    const v1 = {
      version: 1,
      started: true,
      chars: {
        huo: { seen: true, written: true },
        shui: { seen: true, written: false },
        mu: { seen: true, written: false },
        shi: { seen: true, written: true },
        deng: { seen: true, written: false },
        ren: { seen: false, written: false },
        nuan: { seen: false, written: false },
      },
      world: { fire: true, water: true, campfire: true, lamp: true },
      settings: { muted: false, volume: 0.6 },
      stats: { traces: 2, assists: 1, taps: 9 },
      createdAt: 500,
      updatedAt: 600,
    };
    const s = parseSave(JSON.stringify(v1));
    expect(s).not.toBeNull();
    expect(s!.version).toBe(SAVE_VERSION);
    expect(s!.chars.huo).toMatchObject({ recognized: true, traced: true });
    expect(s!.chars.shi).toMatchObject({ recognized: true, traced: true });
    expect(s!.flags.campfire).toBe(true);
    expect(s!.flags.woodAtPit).toBe(true);
    expect(s!.flags.lampLit).toBe(true);
    expect(s!.flags.endingSeen).toBe(true);
    expect(s!.flags.stoneRing).toBe(true);
    expect(s!.flags.stoneLantern).toBe(true);
    expect(s!.flags.dolls).toBe(false);
    expect(s!.settings.volume).toBe(0.6);
    expect(s!.stats.taps).toBe(9);
  });

  it('v1 迁移：只有 world.fire 时不会凭空出现篝火', () => {
    const s = parseSave({ version: 1, chars: { huo: { seen: true, written: false } }, world: { fire: true } })!;
    expect(s.flags.fireLit).toBe(true);
    expect(s.flags.campfire).toBe(false);
    expect(s.flags.lampLit).toBe(false);
  });

  it('损坏/非法存档一律返回 null（由上层回退到备份或新档）', () => {
    expect(parseSave('{not json')).toBeNull();
    expect(parseSave('')).toBeNull();
    expect(parseSave('   ')).toBeNull();
    expect(parseSave('null')).toBeNull();
    expect(parseSave('[]')).toBeNull();
    expect(parseSave('123')).toBeNull();
    expect(parseSave({ foo: 'bar' })).toBeNull();
    expect(parseSave({ version: 2 })).toBeNull(); // 缺 chars/flags
    expect(parseSave({ version: 99, chars: {}, flags: {} })).toBeNull(); // 未来版本
    expect(parseSave({ version: 1, chars: 'oops' })).not.toBeNull(); // v1 容错：缺字段按默认
    expect(parseSave({ version: 1, chars: 'oops' })!.chars.huo.recognized).toBe(false);
  });

  it('repairInvariants 自愈不可能状态：描过→认过；篝火→有火有木；灯亮→篝火；收尾→灯亮', () => {
    const base = createInitialState(0);
    base.chars.huo = { recognized: false, traced: true, wrongPicks: 0 };
    base.flags.campfire = true;
    base.flags.lampLit = true;
    const fixed = repairInvariants(base);
    expect(fixed.chars.huo).toMatchObject({ recognized: true, traced: true });
    expect(fixed.chars.mu.recognized).toBe(true);
    expect(fixed.flags.fireLit).toBe(true);
    expect(fixed.flags.woodAtPit).toBe(true);
    expect(fixed.chars.deng.recognized).toBe(true);
    // 未标 endingSeen 时不自动补 endingSeen（收尾镜头可能尚未播完）
    expect(fixed.flags.endingSeen).toBe(false);
    const fixed2 = repairInvariants({ ...base, flags: { ...base.flags, endingSeen: true } });
    expect(fixed2.flags.lampLit).toBe(true);
    expect(fixed2.flags.campfire).toBe(true);
  });

  it('v2 存档缺字段/字段类型错误时用默认值补齐，不崩溃', () => {
    const raw = {
      version: 2,
      chars: { huo: { recognized: true } },
      flags: { fireLit: 1 },
      miniGame: { solved: ['yes'] },
      settings: { volume: 'loud' },
      stats: { traces: 'x' },
    };
    const s = parseSave(raw)!;
    expect(s).not.toBeNull();
    expect(s.chars.huo.recognized).toBe(true);
    expect(s.chars.huo.traced).toBe(false);
    expect(s.flags.fireLit).toBe(true);
    expect(s.flags.waterOut).toBe(false);
    expect(s.miniGame.solved).toEqual([true, false, false]);
    expect(s.settings.volume).toBe(0.8);
    expect(s.stats.traces).toBe(0);
  });

  it('新档与已玩档的序列化体积都很小（远小于 1MB 预算）', () => {
    expect(serializeSave(createInitialState(0)).length).toBeLessThan(2000);
    expect(serializeSave(played()).length).toBeLessThan(4000);
  });
});
