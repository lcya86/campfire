// 开发期全流程冒烟（真实鼠标/触控路径）：逐屏截图 + 收集报错。
// 用法：node tools/smoke.mjs [url] [outDir]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const URL = process.argv[2] || 'http://127.0.0.1:5173/';
const OUT = process.argv[3] || 'review/smoke';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n')));

const shot = async (name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); };
const state = () => page.evaluate(() => window.__campfire.getState());
const overlay = () => page.evaluate(() => window.__campfire.getOverlay());
const clickHotspot = async (id) => {
  const [x, y] = await page.evaluate((hid) => window.__campfire.hotspotClient(hid), id);
  await page.mouse.click(x, y);
};
const clickActor = async (id) => {
  const [x, y] = await page.evaluate((aid) => window.__campfire.actorClient(aid), id);
  await page.mouse.click(x, y);
};
const pickGlyph = async (glyph, scope = '#tray-options') => {
  await page.click(`${scope} .glyph-card[data-glyph="${glyph}"]`);
};
const traceBox = () => page.evaluate(() => {
  const r = document.getElementById('trace-canvas').getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
});
const traceStroke = async (stroke) => {
  const box = await traceBox();
  const VIEW = 440, PAD = 36, BOX = 368;
  const toPx = ([x, y]) => [box.left + ((PAD + (x / 100) * BOX) / VIEW) * box.width, box.top + ((PAD + (y / 100) * BOX) / VIEW) * box.height];
  const pts = [];
  for (let i = 0; i < stroke.length - 1; i++) {
    const [x0, y0] = stroke[i], [x1, y1] = stroke[i + 1];
    const n = 14;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push([x0 + (x1 - x0) * t + Math.sin(i * 3 + k) * 2.2, y0 + (y1 - y0) * t + Math.cos(i * 2 + k) * 2.2]);
    }
  }
  pts.push(stroke[stroke.length - 1]);
  const first = toPx(pts[0]);
  await page.mouse.move(first[0], first[1]);
  await page.mouse.down();
  for (const p of pts.slice(1)) {
    const [px, py] = toPx(p);
    await page.mouse.move(px, py, { steps: 2 });
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
};

try {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__campfire, null, { timeout: 25000 });
  await page.evaluate(() => localStorage.clear());
  await page.waitForTimeout(1500);
  await shot('01-start');

  await page.click('#btn-start');
  await page.waitForTimeout(2600);
  await shot('02-cold-idle');

  // ---- 火 ----
  await clickHotspot('firePit');
  await page.waitForTimeout(900);
  await shot('03-quiz-huo');
  await pickGlyph('火');
  await page.waitForTimeout(1000);
  await shot('04-fire-lighting');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 8000 });
  await page.waitForTimeout(500);
  await shot('05-invite-huo');

  // ---- 描红「火」：真实鼠标描 4 笔 ----
  await page.click('#btn-invite-trace');
  await page.waitForTimeout(700);
  await shot('06-trace-empty');
  const huostrokes = [[[34, 21], [30, 29], [24, 39]], [[68, 20], [64, 29], [58, 40]], [[52, 10], [48, 28], [40, 50], [30, 70], [14, 90]], [[46, 40], [56, 56], [72, 76], [90, 90]]];
  await traceStroke(huostrokes[0]);
  await traceStroke(huostrokes[1]);
  await page.waitForTimeout(200);
  await shot('07-trace-half');
  await traceStroke(huostrokes[2]);
  await traceStroke(huostrokes[3]);
  await page.waitForTimeout(450);
  await shot('08-trace-done');
  await page.waitForFunction(() => window.__campfire.getState().chars.huo.traced && window.__campfire.getOverlay() === 'none', null, { timeout: 8000 });
  await page.waitForTimeout(1400);
  await shot('09-fire-upgraded');

  // ---- 水 ----
  await clickHotspot('spring');
  await page.waitForTimeout(900);
  await shot('10-quiz-shui');
  await pickGlyph('火');
  await page.waitForTimeout(600);
  await shot('11-quiz-wrong-hint');
  await pickGlyph('水');
  await page.waitForTimeout(1400);
  await shot('12-water-flows');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 8000 });
  await shot('13-invite-shui');
  await page.click('#btn-invite-later');
  await page.waitForTimeout(3900);
  await shot('14-ali-drink-happy');

  // ---- 木 ----
  await clickHotspot('woodRack');
  await page.waitForTimeout(900);
  await shot('15-quiz-mu');
  await pickGlyph('木');
  await page.waitForTimeout(1500);
  await shot('16-log-token');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 8000 });
  await page.click('#btn-invite-later');
  await page.waitForTimeout(500);
  await shot('17-log-combo-hint');
  // 拖动木料到火塘
  const logPos = await page.evaluate(() => window.__campfire.logClient());
  const firePos = await page.evaluate(() => window.__campfire.fireClient());
  await page.mouse.move(logPos[0], logPos[1]);
  await page.mouse.down();
  await page.mouse.move((logPos[0] + firePos[0]) / 2, logPos[1] - 40, { steps: 8 });
  await page.mouse.move(firePos[0], firePos[1] - 10, { steps: 10 });
  await page.waitForTimeout(150);
  await shot('18-dragging-log');
  await page.mouse.up();
  await page.waitForTimeout(700);
  await shot('19-campfire-rising');
  await page.waitForFunction(() => window.__campfire.getState().flags.campfire, null, { timeout: 6000 });
  await page.waitForTimeout(2600);
  await shot('20-campfire-happy');

  // ---- 石（可选）----
  await clickHotspot('stones');
  await page.waitForTimeout(900);
  await shot('21-quiz-shi');
  await pickGlyph('石');
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 8000 });
  await page.click('#btn-invite-trace');
  await page.waitForTimeout(600);
  await page.click('#btn-trace-assist');
  await page.waitForTimeout(500);
  await shot('22-trace-assist-shi');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none' && window.__campfire.getState().flags.stoneLantern, null, { timeout: 8000 });
  await page.waitForTimeout(1200);
  await shot('23-stone-lantern');

  // ---- 人（可选）----
  await clickHotspot('paperDoll');
  await page.waitForTimeout(900);
  await shot('24-quiz-ren');
  await pickGlyph('人');
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 8000 });
  await page.click('#btn-invite-trace');
  await page.waitForTimeout(600);
  await page.click('#btn-trace-assist');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none' && window.__campfire.getState().flags.bunting, null, { timeout: 8000 });
  await page.waitForTimeout(1600);
  await shot('25-bunting');

  // ---- 灯 → 收尾 ----
  await clickHotspot('lamp');
  await page.waitForTimeout(1000);
  await shot('26-quiz-deng');
  await pickGlyph('灯');
  await page.waitForTimeout(800);
  await shot('27-lamp-lit');
  await page.waitForFunction(() => window.__campfire.isCutscene(), null, { timeout: 6000 });
  await page.waitForTimeout(1700);
  await shot('28-cutscene');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'ending', null, { timeout: 12000 });
  await page.waitForTimeout(600);
  await shot('29-ending-card');

  // ---- 暖（收尾彩蛋）----
  await page.click('#btn-warm-chip');
  await page.waitForTimeout(1000);
  await shot('30-quiz-nuan');
  await pickGlyph('暖');
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 8000 });
  await page.click('#btn-invite-trace');
  await page.waitForTimeout(600);
  await shot('31-trace-nuan');
  await page.click('#btn-trace-assist');
  await page.waitForTimeout(700);
  await shot('32-afterglow');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'ending' && window.__campfire.getState().flags.afterglow, null, { timeout: 12000 });
  await page.waitForTimeout(500);
  await shot('33-ending-afterglow');

  // ---- 再玩一会儿 ----
  await page.click('#btn-play-more');
  await page.waitForTimeout(2000);
  await shot('34-free-play');
  await clickActor('anuo');
  await page.waitForTimeout(500);
  await clickActor('ahe');
  await page.waitForTimeout(700);
  await shot('35-free-bubbles');

  // ---- 再开收尾 → 保存 → 结束 → 小游戏 ----
  await clickHotspot('lamp');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'ending', null, { timeout: 6000 });
  await page.waitForTimeout(400);
  await page.click('#btn-save');
  await page.waitForTimeout(500);
  await shot('36-saved-toast');
  await page.click('#btn-end');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'minigame', null, { timeout: 5000 });
  await page.waitForTimeout(1100);
  await shot('37-minigame-round1');
  await pickGlyph('火', '#mini-options');
  await page.waitForTimeout(1600);
  await shot('38-minigame-round2');
  await pickGlyph('水', '#mini-options');
  await page.waitForTimeout(1600);
  await pickGlyph('木', '#mini-options');
  await page.waitForFunction(() => !!document.getElementById('btn-mini-back'), null, { timeout: 8000 });
  await page.waitForTimeout(700);
  await shot('39-minigame-done');
  await page.click('#btn-mini-back');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'summary', null, { timeout: 5000 });
  await page.waitForTimeout(700);
  await shot('40-summary');

  // ---- 暂停面板（从总结回到自由玩后）----
  await page.click('#btn-sum-play');
  await page.waitForTimeout(900);
  await page.click('#btn-pause');
  await page.waitForTimeout(500);
  await shot('41-pause');
  await page.click('#btn-resume');
  await page.waitForTimeout(400);

  console.log('FINAL state flags:', JSON.stringify((await state()).flags));
  console.log('FINAL stats:', JSON.stringify((await state()).stats));
  console.log('overlay:', await overlay());
} catch (e) {
  console.error('SMOKE FAILED:', e.message);
  await shot('99-failure').catch(() => {});
  console.error('overlay at failure:', await overlay().catch(() => '?'));
  console.error('state at failure:', JSON.stringify((await state().catch(() => ({}))).flags));
  console.error('visible overlays:', JSON.stringify(await page.evaluate(() => window.__campfire?.getVisibleOverlays?.()).catch(() => null)));
}
console.log('errors:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
