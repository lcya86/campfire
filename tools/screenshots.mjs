/**
 * 关键画面巡检截图：node tools/screenshots.mjs [outDir]
 * 默认输出到 ../../deliverables/key-shots（任务交付目录）或 outDir；
 * 驱动真实生产构建（vite preview）走完整流程，桌面 1600×900 + iPad 横屏 1024×768。
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensurePreview, sleep } from './preview-server.mjs';

const OUT = path.resolve(process.argv[2] || '../deliverables/key-shots');
fs.mkdirSync(OUT, { recursive: true });
const { url: BASE, stop } = await ensurePreview(4173);

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let activePage = null;

function wire(page) {
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
}
const cf = (page, expr) => page.evaluate(expr);
const overlay = (page) => cf(page, () => window.__campfire.getOverlay());
const waitOverlay = (page, n, timeout = 15000) => page.waitForFunction((name) => window.__campfire.getOverlay() === name, n, { timeout });
const waitFlag = (page, f, timeout = 12000) => page.waitForFunction((flag) => !!window.__campfire.getState().flags[flag], f, { timeout });
const hotspot = async (page, id) => { const [x, y] = await page.evaluate((hid) => window.__campfire.hotspotClient(hid), id); await page.mouse.click(x, y); };
const pick = (page, g, scope = '#tray-options') => page.click(`${scope} .glyph-card[data-glyph="${g}"]`);

async function tracePts(page, pts) {
  const box = await page.evaluate(() => { const r = document.getElementById('trace-canvas').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; });
  const toPx = ([x, y]) => [box.left + ((36 + (x / 100) * 368) / 440) * box.width, box.top + ((36 + (y / 100) * 368) / 440) * box.height];
  const first = toPx(pts[0]);
  await page.mouse.move(first[0], first[1]);
  await page.mouse.down();
  for (const p of pts.slice(1)) { const [px, py] = toPx(p); await page.mouse.move(px, py, { steps: 4 }); await sleep(16); }
  await page.mouse.up();
}

async function dense(stroke) {
  const out = [];
  for (let i = 0; i < stroke.length - 1; i++) {
    const [x0, y0] = stroke[i]; const [x1, y1] = stroke[i + 1];
    for (let k = 0; k < 10; k++) { const t = k / 10; out.push([x0 + (x1 - x0) * t + Math.sin(i * 3 + k) * 2, y0 + (y1 - y0) * t + Math.cos(i * 2 + k) * 2]); }
  }
  out.push(stroke[stroke.length - 1]);
  return out;
}

try {
  // ================= 桌面 1600×900 =================
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await ctx.newPage();
  activePage = page;
  wire(page);
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__campfire, null, { timeout: 25000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__campfire, null, { timeout: 25000 });
  await sleep(1300);
  await page.screenshot({ path: `${OUT}/01-cover.png` });

  await page.click('#btn-start');
  await overlay(page).then(() => {});
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 8000 });
  await sleep(2600);
  await page.screenshot({ path: `${OUT}/02-cold-dock.png` });

  // 火
  await hotspot(page, 'firePit');
  await waitOverlay(page, 'quiz');
  await sleep(900);
  await page.screenshot({ path: `${OUT}/03-recognize-huo.png` });
  await pick(page, '火');
  await waitOverlay(page, 'invite');
  await sleep(700);
  await page.screenshot({ path: `${OUT}/04-fire-lit-invite.png` });

  // 描红「火」
  await page.click('#btn-invite-trace');
  await waitOverlay(page, 'trace');
  await sleep(500);
  const strokes = await page.evaluate(() => window.__campfire.getStrokes('huo'));
  await tracePts(page, await dense(strokes[0]));
  await tracePts(page, await dense(strokes[1]));
  await sleep(250);
  await page.screenshot({ path: `${OUT}/05-trace-huo.png` });
  await tracePts(page, await dense(strokes[2]));
  await tracePts(page, await dense(strokes[3]));
  await page.waitForFunction(() => window.__campfire.getState().chars.huo.traced && window.__campfire.getOverlay() === 'none', null, { timeout: 12000 });
  await sleep(1700);
  await page.screenshot({ path: `${OUT}/06-fire-upgraded.png` });

  // 水
  await hotspot(page, 'spring');
  await waitOverlay(page, 'quiz');
  await pick(page, '水');
  await waitOverlay(page, 'invite');
  await page.click('#btn-invite-later');
  await sleep(3600);
  await page.screenshot({ path: `${OUT}/07-water-ali.png` });

  // 木 → 组合
  await hotspot(page, 'woodRack');
  await waitOverlay(page, 'quiz');
  await pick(page, '木');
  await waitOverlay(page, 'invite');
  await page.click('#btn-invite-later');
  await sleep(700);
  await page.screenshot({ path: `${OUT}/08-log-token.png` });
  const [lx, ly] = await page.evaluate(() => window.__campfire.logClient());
  const [fx, fy] = await page.evaluate(() => window.__campfire.fireClient());
  await page.mouse.move(lx, ly);
  await page.mouse.down();
  await page.mouse.move((lx + fx) / 2, Math.min(ly, fy) - 46, { steps: 8 });
  await page.mouse.move(fx, fy - 8, { steps: 10 });
  await sleep(150);
  await page.screenshot({ path: `${OUT}/09-drag-log.png` });
  await page.mouse.up();
  await waitFlag(page, 'campfire');
  await sleep(2700);
  await page.screenshot({ path: `${OUT}/10-campfire.png` });

  // 石 + 人（用字灵代笔）
  await hotspot(page, 'stones');
  await waitOverlay(page, 'quiz');
  await pick(page, '石');
  await waitOverlay(page, 'invite');
  await page.click('#btn-invite-trace');
  await waitOverlay(page, 'trace');
  await sleep(500);
  await page.screenshot({ path: `${OUT}/11-trace-shi.png` });
  await page.click('#btn-trace-assist');
  await page.waitForFunction(() => window.__campfire.getState().flags.stoneLantern && window.__campfire.getOverlay() === 'none', null, { timeout: 9000 });
  await sleep(900);
  await hotspot(page, 'paperDoll');
  await waitOverlay(page, 'quiz');
  await pick(page, '人');
  await waitOverlay(page, 'invite');
  await page.click('#btn-invite-trace');
  await waitOverlay(page, 'trace');
  await page.click('#btn-trace-assist');
  await waitFlag(page, 'bunting');
  await waitOverlay(page, 'none');
  await sleep(1000);
  await page.screenshot({ path: `${OUT}/12-bunting-lantern.png` });

  // 灯 → 收尾
  await hotspot(page, 'lamp');
  await waitOverlay(page, 'quiz');
  await sleep(500);
  await pick(page, '灯');
  await waitFlag(page, 'lampLit');
  await page.waitForFunction(() => window.__campfire.isCutscene(), null, { timeout: 8000 });
  await sleep(2000);
  await page.screenshot({ path: `${OUT}/13-cutscene.png` });
  await waitOverlay(page, 'ending', 14000);
  await sleep(700);
  await page.screenshot({ path: `${OUT}/14-ending-card.png` });

  // 暖 → 余温
  await page.click('#btn-warm-chip');
  await waitOverlay(page, 'quiz');
  await sleep(600);
  await page.screenshot({ path: `${OUT}/15-quiz-nuan.png` });
  await pick(page, '暖');
  await waitOverlay(page, 'invite');
  await page.click('#btn-invite-trace');
  await waitOverlay(page, 'trace');
  await sleep(500);
  await page.screenshot({ path: `${OUT}/16-trace-nuan.png` });
  await page.click('#btn-trace-assist');
  await page.waitForFunction(() => window.__campfire.getState().flags.afterglow && window.__campfire.getOverlay() === 'ending', null, { timeout: 14000 });
  await sleep(800);
  await page.screenshot({ path: `${OUT}/17-ending-afterglow.png` });

  // 再玩一会儿
  await page.click('#btn-play-more');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 6000 });
  await sleep(1600);
  await page.screenshot({ path: `${OUT}/18-free-play.png` });

  // 小游戏 + 总结
  await hotspot(page, 'lamp');
  await waitOverlay(page, 'ending');
  await page.click('#btn-end');
  await waitOverlay(page, 'minigame');
  await sleep(800);
  await page.screenshot({ path: `${OUT}/19-minigame.png` });
  await pick(page, '火', '#mini-options');
  await sleep(1400);
  await pick(page, '水', '#mini-options');
  await sleep(1400);
  await pick(page, '木', '#mini-options');
  await page.waitForSelector('#btn-mini-back', { timeout: 9000 });
  await sleep(600);
  await page.screenshot({ path: `${OUT}/20-minigame-done.png` });
  await page.click('#btn-mini-back');
  await waitOverlay(page, 'summary');
  await sleep(700);
  await page.screenshot({ path: `${OUT}/21-summary.png` });

  // 从总结回到自由玩，再打开暂停面板
  await page.click('#btn-sum-play');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 6000 });
  await sleep(900);
  await page.click('#btn-pause');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'pause', null, { timeout: 6000 });
  await sleep(600);
  await page.screenshot({ path: `${OUT}/22-pause.png` });
  await page.click('#btn-resume');
  await ctx.close();

  // ================= iPad 横屏 1024×768 =================
  const ctx2 = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true, locale: 'zh-CN' });
  const p2 = await ctx2.newPage();
  wire(p2);
  await p2.goto(BASE + '/', { waitUntil: 'load' });
  await p2.waitForFunction(() => !!window.__campfire, null, { timeout: 25000 });
  await p2.evaluate(() => localStorage.clear());
  await p2.reload({ waitUntil: 'load' });
  await p2.waitForFunction(() => !!window.__campfire, null, { timeout: 25000 });
  await sleep(1200);
  await p2.screenshot({ path: `${OUT}/30-ipad-cover.png` });
  await p2.locator('#btn-start').tap();
  await p2.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 8000 });
  await sleep(2300);
  await p2.screenshot({ path: `${OUT}/31-ipad-dock.png` });
  const [ax, ay] = await p2.evaluate(() => window.__campfire.actorClient('anuo'));
  await p2.touchscreen.tap(ax, ay);
  await p2.waitForFunction(() => window.__campfire.getOverlay() === 'quiz', null, { timeout: 8000 });
  await sleep(900);
  await p2.screenshot({ path: `${OUT}/32-ipad-quiz.png` });
  await p2.locator('#tray-options .glyph-card[data-glyph="火"]').tap();
  await p2.waitForFunction(() => window.__campfire.getOverlay() === 'invite', null, { timeout: 9000 });
  await sleep(700);
  await p2.screenshot({ path: `${OUT}/33-ipad-invite.png` });
  await p2.locator('#btn-invite-trace').tap();
  await p2.waitForFunction(() => window.__campfire.getOverlay() === 'trace', null, { timeout: 6000 });
  await sleep(700);
  await p2.screenshot({ path: `${OUT}/34-ipad-trace.png` });
  await ctx2.close();

  console.log(`saved key shots → ${OUT} (${fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).length} files)`);
} catch (e) {
  console.error('SCREENSHOTS FAILED:', e.message);
  if (activePage) await activePage.screenshot({ path: `${OUT}/99-failure.png` }).catch(() => {});
  process.exitCode = 1;
}
if (errors.length) { console.error('errors:\n' + errors.join('\n')); process.exitCode = 1; }
await browser.close();
stop();
