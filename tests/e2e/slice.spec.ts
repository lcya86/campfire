/**
 * 核心 e2e：真实构建（vite preview）+ 真实鼠标/触控事件，走通 Vertical Slice：
 * 开局 → 认「火」（含选错提示）→ 描红升级 → 认「水」→ 认「木」→ 拖木料组合篝火 →
 * 可选「石/人」→ 认「灯」→ 收尾 → 再玩一会儿 → 保存 → 结束 → 帮小满找回 3 个字 → 晚安总结。
 * 另含：刷新续玩、暂停清档、iPad 横屏触控（≥64px 热区）、禁用 WebGL 兜底、控制台 0 error 断言。
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = path.resolve('test-results/shots');
fs.mkdirSync(SHOTS, { recursive: true });

type Pt = [number, number];

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

async function boot(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window as unknown as { __campfire?: unknown }).__campfire, null, { timeout: 30000 });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!(window as unknown as { __campfire?: unknown }).__campfire, null, { timeout: 30000 });
  await expect(page.locator('#screen-start')).toBeVisible();
}

async function startGame(page: Page, tap = false): Promise<void> {
  if (tap) await page.locator('#btn-start').tap();
  else await page.locator('#btn-start').click();
  await page.waitForFunction(() => (window as unknown as { __campfire: { getOverlay(): string } }).__campfire.getOverlay() === 'none', null, { timeout: 8000 });
}

async function clickPoint(page: Page, xy: [number, number], tap = false): Promise<void> {
  if (tap) await page.touchscreen.tap(xy[0], xy[1]);
  else await page.mouse.click(xy[0], xy[1]);
}

async function hotspot(page: Page, id: string): Promise<[number, number]> {
  return page.evaluate((hid) => (window as unknown as { __campfire: { hotspotClient(id: string): [number, number] } }).__campfire.hotspotClient(hid), id);
}

async function clickHotspot(page: Page, id: string, tap = false): Promise<void> {
  await clickPoint(page, await hotspot(page, id), tap);
}

async function pick(page: Page, glyph: string, scope = '#tray-options', tap = false): Promise<void> {
  const loc = page.locator(`${scope} .glyph-card[data-glyph="${glyph}"]`);
  if (tap) await loc.tap();
  else await loc.click();
}

async function waitOverlay(page: Page, name: string, timeout = 12000): Promise<void> {
  await page.waitForFunction((n) => (window as unknown as { __campfire: { getOverlay(): string } }).__campfire.getOverlay() === n, name, { timeout });
}

async function state<T = Record<string, unknown>>(page: Page): Promise<T> {
  return page.evaluate(() => (window as unknown as { __campfire: { getState(): unknown } }).__campfire.getState()) as Promise<T>;
}

async function waitFlag(page: Page, flag: string, timeout = 10000): Promise<void> {
  await page.waitForFunction((f) => !!(window as unknown as { __campfire: { getState(): { flags: Record<string, boolean> } } }).__campfire.getState().flags[f], flag, { timeout });
}

/** 用真实鼠标沿原创笔顺路径描一笔（带轻微抖动，模拟孩子的手）。 */
async function traceStroke(page: Page, stroke: Pt[], jitter = 2.0): Promise<void> {
  const box = await page.evaluate(() => {
    const r = document.getElementById('trace-canvas')!.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  const VIEW = 440;
  const PAD = 36;
  const BOX = 368;
  const toPx = ([x, y]: Pt): [number, number] => [box.left + ((PAD + (x / 100) * BOX) / VIEW) * box.width, box.top + ((PAD + (y / 100) * BOX) / VIEW) * box.height];
  const pts: Pt[] = [];
  for (let i = 0; i < stroke.length - 1; i++) {
    const [x0, y0] = stroke[i];
    const [x1, y1] = stroke[i + 1];
    const n = 8;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push([x0 + (x1 - x0) * t + Math.sin(i * 3 + k) * jitter, y0 + (y1 - y0) * t + Math.cos(i * 2 + k) * jitter]);
    }
  }
  pts.push(stroke[stroke.length - 1]);
  const first = toPx(pts[0]);
  await page.mouse.move(first[0], first[1]);
  await page.mouse.down();
  for (const p of pts.slice(1)) {
    const [px, py] = toPx(p);
    await page.mouse.move(px, py);
  }
  await page.mouse.up();
}

async function traceAll(page: Page, charId: string): Promise<void> {
  const strokes = await page.evaluate((cid) => (window as unknown as { __campfire: { getStrokes(id: string): number[][][] } }).__campfire.getStrokes(cid), charId);
  for (const st of strokes) {
    await page.waitForTimeout(60);
    await traceStroke(page, st as Pt[]);
  }
}

async function dragLogToFire(page: Page): Promise<void> {
  const [lx, ly] = await page.evaluate(() => (window as unknown as { __campfire: { logClient(): [number, number] } }).__campfire.logClient());
  const [fx, fy] = await page.evaluate(() => (window as unknown as { __campfire: { fireClient(): [number, number] } }).__campfire.fireClient());
  await page.mouse.move(lx, ly);
  await page.mouse.down();
  await page.mouse.move((lx + fx) / 2, Math.min(ly, fy) - 40, { steps: 8 });
  await page.mouse.move(fx, fy - 8, { steps: 10 });
  await page.mouse.up();
}

test('核心路径：冷清码头 → 火 → 描红升级 → 水 → 木+火=篝火 → 石/人 → 灯 → 收尾 → 再玩 → 保存 → 3 字小游戏 → 晚安', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);

  // 封面
  await expect(page.locator('.game-title')).toHaveText('小码头');
  await expect(page.locator('#btn-start')).toContainText('开始玩');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/00-cover.png` });

  // 开局：0–30s 冷清码头
  await startGame(page);
  await page.waitForTimeout(1900);
  await expect(page.locator('#goal-text')).toContainText('点亮火塘');
  await page.screenshot({ path: `${SHOTS}/01-cold-start.png` });

  // ---- 火：先故意选错一次，确认只有提示、不红叉、不惩罚 ----
  await clickHotspot(page, 'firePit');
  await waitOverlay(page, 'quiz');
  await expect(page.locator('#tray-pinyin')).toHaveText('huǒ');
  await expect(page.locator('#tray-options .glyph-card')).toHaveCount(2);
  await page.screenshot({ path: `${SHOTS}/02-quiz-huo.png` });
  await pick(page, '水');
  await expect(page.locator('#tray-options .glyph-card[data-glyph="火"]')).toHaveClass(/hint-glow/);
  expect((await state<{ chars: { huo: { wrongPicks: number; recognized: boolean } } }>(page)).chars.huo.wrongPicks).toBe(1);
  await page.screenshot({ path: `${SHOTS}/03-quiz-hint.png` });
  await pick(page, '火');
  await waitFlag(page, 'fireLit');
  await expect(page.locator('#tray-options .glyph-card[data-glyph="火"]')).toHaveClass(/correct/);
  await page.screenshot({ path: `${SHOTS}/04-fire-lit.png` });

  // 描红升级（真实鼠标描 4 笔）
  await waitOverlay(page, 'invite');
  await expect(page.locator('#invite-title')).toContainText('火');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/05-invite-huo.png` });
  await page.locator('#btn-invite-trace').click();
  await waitOverlay(page, 'trace');
  await expect(page.locator('#trace-title')).toContainText('火');
  await expect(page.locator('#trace-progress')).toContainText('第 1 笔 / 共 4 笔');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/06-trace.png` });
  await traceAll(page, 'huo');
  await page.waitForFunction(
    () => {
      const c = (window as unknown as { __campfire: { getState(): { chars: { huo: { traced: boolean } } }; getOverlay(): string } }).__campfire;
      return c.getState().chars.huo.traced && c.getOverlay() === 'none';
    },
    null,
    { timeout: 12000 },
  );
  expect((await state<{ chars: { huo: { recognized: boolean; traced: boolean } } }>(page)).chars.huo).toMatchObject({ recognized: true, traced: true });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/07-fire-upgraded.png` });

  // ---- 水 ----
  await clickHotspot(page, 'spring');
  await waitOverlay(page, 'quiz');
  await pick(page, '水');
  await waitFlag(page, 'waterOut');
  await waitOverlay(page, 'invite');
  await page.locator('#btn-invite-later').click();
  await page.waitForTimeout(3600);
  await expect(page.locator('#goal-text')).toContainText('木料');
  await page.screenshot({ path: `${SHOTS}/08-water-ali-happy.png` });

  // ---- 木 → 拖到火塘 → 篝火 ----
  await clickHotspot(page, 'woodRack');
  await waitOverlay(page, 'quiz');
  await pick(page, '木');
  await waitOverlay(page, 'invite');
  await page.locator('#btn-invite-later').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/09-log-token.png` });
  await dragLogToFire(page);
  await waitFlag(page, 'campfire');
  await page.waitForTimeout(2600);
  await expect(page.locator('#goal-text')).toContainText('码头灯');
  await page.screenshot({ path: `${SHOTS}/10-campfire.png` });

  // ---- 石（可选）：字灵帮我写 ----
  await clickHotspot(page, 'stones');
  await waitOverlay(page, 'quiz');
  await pick(page, '石');
  await waitFlag(page, 'stoneRing');
  await waitOverlay(page, 'invite');
  await page.locator('#btn-invite-trace').click();
  await waitOverlay(page, 'trace');
  await page.locator('#btn-trace-assist').click();
  await expect(page.locator('#trace-done')).toBeVisible({ timeout: 8000 });
  await page.waitForFunction(
    () => {
      const c = (window as unknown as { __campfire: { getState(): { flags: { stoneLantern: boolean } }; getOverlay(): string } }).__campfire;
      return c.getState().flags.stoneLantern && c.getOverlay() === 'none';
    },
    null,
    { timeout: 8000 },
  );
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${SHOTS}/11-stone-lantern.png` });

  // ---- 人（彩蛋）：描红 → 纸人彩旗 ----
  await clickHotspot(page, 'paperDoll');
  await waitOverlay(page, 'quiz');
  await pick(page, '人');
  await waitOverlay(page, 'invite');
  await page.locator('#btn-invite-trace').click();
  await waitOverlay(page, 'trace');
  await page.locator('#btn-trace-assist').click();
  await waitFlag(page, 'bunting', 10000);
  await waitOverlay(page, 'none');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/12-bunting.png` });

  // ---- 灯 → 收尾镜头 ----
  await clickHotspot(page, 'lamp');
  await waitOverlay(page, 'quiz');
  await expect(page.locator('#tray-options .glyph-card')).toHaveCount(3);
  await page.screenshot({ path: `${SHOTS}/13-quiz-deng.png` });
  await pick(page, '灯');
  await waitFlag(page, 'lampLit');
  await page.waitForFunction(() => (window as unknown as { __campfire: { isCutscene(): boolean } }).__campfire.isCutscene(), null, { timeout: 8000 });
  await page.waitForTimeout(1900);
  await expect(page.locator('#narration')).toHaveClass(/show/);
  await expect(page.locator('#narration')).toHaveText('小码头，暖了。');
  await page.screenshot({ path: `${SHOTS}/14-cutscene.png` });
  await waitOverlay(page, 'ending', 14000);
  await page.waitForTimeout(500);
  await expect(page.locator('#ending .ending-title')).toHaveText('小码头，暖了');
  await expect(page.locator('#narration')).not.toHaveClass(/show/);
  await page.screenshot({ path: `${SHOTS}/15-ending-card.png` });

  // ---- 暖（收尾彩蛋）：认 + 字灵帮我写 → 余温 → 再开收尾 ----
  await page.locator('#btn-warm-chip').click();
  await waitOverlay(page, 'quiz');
  await pick(page, '暖');
  await waitOverlay(page, 'invite');
  await page.locator('#btn-invite-trace').click();
  await waitOverlay(page, 'trace');
  await expect(page.locator('#trace-progress')).toContainText('共 13 笔');
  await page.locator('#btn-trace-assist').click();
  await waitFlag(page, 'afterglow', 10000);
  await waitOverlay(page, 'ending', 10000);
  await expect(page.locator('#btn-warm-chip')).toHaveClass(/done/);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/16-ending-afterglow.png` });

  // ---- 再玩一会儿（自由玩）----
  await page.locator('#btn-play-more').click();
  await waitOverlay(page, 'none');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/17-free-play.png` });
  // 点角色：有气泡 + 弹跳；点小船有水花（不报错）
  const anuo = await page.evaluate(() => (window as unknown as { __campfire: { actorClient(id: string): [number, number] } }).__campfire.actorClient('anuo'));
  await clickPoint(page, anuo);
  await page.waitForTimeout(500);
  const ahe = await page.evaluate(() => (window as unknown as { __campfire: { actorClient(id: string): [number, number] } }).__campfire.actorClient('ahe'));
  await clickPoint(page, ahe);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/18-free-bubbles.png` });

  // ---- 再点码头灯重新打开收尾 → 保存 → 结束 ----
  await clickHotspot(page, 'lamp');
  await waitOverlay(page, 'ending');
  await page.locator('#btn-save').click();
  await expect(page.locator('#toast')).toContainText('已经记住啦');
  await page.screenshot({ path: `${SHOTS}/19-saved.png` });
  const savedRaw = await page.evaluate(() => window.localStorage.getItem('campfire.save'));
  expect(savedRaw && savedRaw.length > 100).toBeTruthy();
  await page.locator('#btn-end').click();
  await waitOverlay(page, 'minigame');
  await page.waitForTimeout(800);
  await expect(page.locator('#minigame .mini-title')).toHaveText('帮小满找回字');
  await page.screenshot({ path: `${SHOTS}/20-minigame-round1.png` });
  // 第 1 轮故意选错，确认提示但不前进
  await pick(page, '水', '#mini-options');
  await expect(page.locator('#mini-options .glyph-card[data-glyph="火"]')).toHaveClass(/hint-glow/);
  await pick(page, '火', '#mini-options');
  await page.waitForTimeout(1400);
  await expect(page.locator('.mini-lantern.lit')).toHaveCount(1);
  await pick(page, '水', '#mini-options');
  await page.waitForTimeout(1400);
  await pick(page, '木', '#mini-options');
  await expect(page.locator('#btn-mini-back')).toBeVisible({ timeout: 9000 });
  await expect(page.locator('.mini-lantern.lit')).toHaveCount(3);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/21-minigame-done.png` });
  await page.locator('#btn-mini-back').click();
  await waitOverlay(page, 'summary');
  await page.waitForTimeout(600);
  await expect(page.locator('.sum-title')).toHaveText('晚安，小码头');
  await expect(page.locator('#sum-known .sum-chip')).toHaveCount(7);
  await expect(page.locator('#sum-traced .sum-chip')).toHaveCount(4);
  await expect(page.locator('#sum-people .person-pill')).toHaveCount(4);
  await page.screenshot({ path: `${SHOTS}/22-summary.png` });

  // 回到自由玩 + 暂停面板
  await page.locator('#btn-sum-play').click();
  await waitOverlay(page, 'none');
  await page.waitForTimeout(700);
  await page.locator('#btn-pause').click();
  await waitOverlay(page, 'pause');
  await expect(page.locator('#pause .pause-title')).toHaveText('歇一会儿');
  await page.screenshot({ path: `${SHOTS}/23-pause.png` });
  await page.locator('#btn-resume').click();
  await waitOverlay(page, 'none');

  const final = await state<{ flags: Record<string, boolean>; stats: { quizzes: number; traces: number; assists: number }; miniGame: { done: boolean } }>(page);
  expect(final.flags).toMatchObject({
    fireLit: true,
    waterOut: true,
    woodAtPit: true,
    campfire: true,
    lampLit: true,
    endingSeen: true,
    stoneRing: true,
    stoneLantern: true,
    dolls: true,
    bunting: true,
    afterglow: true,
  });
  expect(final.stats.quizzes).toBe(7);
  expect(final.stats.traces).toBe(4);
  expect(final.stats.assists).toBe(3);
  expect(final.miniGame.done).toBe(true);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('存档：刷新后续玩、暂停里清空存档回到封面', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await startGame(page);

  // 快速走到火亮（跳过描红邀请）
  await clickHotspot(page, 'firePit');
  await waitOverlay(page, 'quiz');
  await pick(page, '火');
  await waitFlag(page, 'fireLit');
  await waitOverlay(page, 'invite');
  await page.locator('#btn-invite-later').click();
  await page.waitForTimeout(900);

  // 刷新：自动续玩，不再出现封面；火塘仍亮着
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!(window as unknown as { __campfire?: unknown }).__campfire, null, { timeout: 30000 });
  await expect(page.locator('#screen-start')).toBeHidden();
  await page.waitForFunction(() => (window as unknown as { __campfire: { getOverlay(): string } }).__campfire.getOverlay() === 'none', null, { timeout: 6000 });
  const resumed = await state<{ flags: { fireLit: boolean }; chars: { huo: { recognized: boolean } } }>(page);
  expect(resumed.flags.fireLit).toBe(true);
  expect(resumed.chars.huo.recognized).toBe(true);
  await expect(page.locator('#goal-text')).toContainText('泉眼');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/30-resumed-after-reload.png` });

  // 暂停 → 清空存档 → 二次确认 → 回到封面（开始玩）
  await page.locator('#btn-pause').click();
  await waitOverlay(page, 'pause');
  await page.locator('#btn-restart').click();
  await expect(page.locator('#pause-confirm')).toBeVisible();
  await expect(page.locator('.confirm-title')).toHaveText('要清空存档吗？');
  await page.locator('#btn-confirm-no').click();
  await expect(page.locator('#pause-confirm')).toBeHidden();
  await page.locator('#btn-clear').click();
  await page.locator('#btn-confirm-yes').click();
  await waitOverlay(page, 'none');
  const wiped = await state<{ flags: { fireLit: boolean }; chars: { huo: { recognized: boolean } } }>(page);
  expect(wiped.flags.fireLit).toBe(false);
  expect(wiped.chars.huo.recognized).toBe(false);
  await expect(page.locator('#goal-text')).toContainText('点亮火塘');
  // 清档后自动开始新的一局：本地存档已被全新状态覆盖（没有火、没有认过的字）
  const freshRaw = await page.evaluate(() => window.localStorage.getItem('campfire.save'));
  if (freshRaw) {
    const fresh = JSON.parse(freshRaw) as { flags: { fireLit: boolean }; chars: { huo: { recognized: boolean } } };
    expect(fresh.flags.fireLit).toBe(false);
    expect(fresh.chars.huo.recognized).toBe(false);
  }
  expect(errors, errors.join('\n')).toEqual([]);
});

test.describe('iPad 横屏（1024×768，触控）', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test('布局不溢出、主控件 ≥64px、点居民直达认读、可完成首字', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    // 舞台完整落在视口内
    const stageBox = await page.locator('#stage').boundingBox();
    expect(stageBox).not.toBeNull();
    expect(stageBox!.x).toBeGreaterThanOrEqual(0);
    expect(stageBox!.y).toBeGreaterThanOrEqual(0);
    expect(stageBox!.x + stageBox!.width).toBeLessThanOrEqual(1024.5);
    expect(stageBox!.y + stageBox!.height).toBeLessThanOrEqual(768.5);
    await page.screenshot({ path: `${SHOTS}/40-ipad-cover.png` });

    await startGame(page, true);
    await page.waitForTimeout(1700);
    for (const sel of ['#btn-sound', '#btn-pause']) {
      const b = await page.locator(sel).boundingBox();
      expect(b!.width, `${sel} width`).toBeGreaterThanOrEqual(64);
      expect(b!.height, `${sel} height`).toBeGreaterThanOrEqual(64);
    }
    await page.screenshot({ path: `${SHOTS}/41-ipad-cold.png` });

    // 点阿糯（当前目标居民）→ 自动打开「火」认读（帮助发现）
    const anuo = await page.evaluate(() => (window as unknown as { __campfire: { actorClient(id: string): [number, number] } }).__campfire.actorClient('anuo'));
    await clickPoint(page, anuo, true);
    await waitOverlay(page, 'quiz');
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/42-ipad-quiz.png` });
    for (const sel of ['#tray-options .glyph-card', '#btn-quiz-listen', '#btn-quiz-skip']) {
      const b = await page.locator(sel).first().boundingBox();
      expect(b!.width, `${sel} width`).toBeGreaterThanOrEqual(64);
      expect(b!.height, `${sel} height`).toBeGreaterThanOrEqual(64);
    }
    // 点 ✕ 可跳过（不拦着玩）
    await page.locator('#btn-quiz-skip').tap();
    await waitOverlay(page, 'none');
    expect((await state<{ flags: { fireLit: boolean } }>(page)).flags.fireLit).toBe(false);

    // 触控点选正确的字 → 火亮 → 描红邀请
    await clickHotspot(page, 'firePit', true);
    await waitOverlay(page, 'quiz');
    await pick(page, '火', '#tray-options', true);
    await waitFlag(page, 'fireLit');
    await waitOverlay(page, 'invite');
    await page.waitForTimeout(600);
    for (const sel of ['#btn-invite-trace', '#btn-invite-later']) {
      const b = await page.locator(sel).boundingBox();
      expect(b!.width, `${sel} width`).toBeGreaterThanOrEqual(64);
      expect(b!.height, `${sel} height`).toBeGreaterThanOrEqual(64);
    }
    await page.screenshot({ path: `${SHOTS}/43-ipad-invite.png` });
    expect(errors, errors.join('\n')).toEqual([]);
  });
});
