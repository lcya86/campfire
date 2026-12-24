/**
 * 最终试玩录屏：node tools/record-demo.mjs [outMp4]
 * - 驱动真实生产构建（dist，vite preview）走完整 Vertical Slice；
 * - Playwright 录屏（1600×900）→ ffmpeg 转 H.264 MP4（30fps、yuv420p、+faststart、无音轨）；
 * - 录屏时注入：环节小字幕 + 手绘风“指针光标”（跟随真实鼠标事件）+ 点击涟漪，让观众看清每一步点了哪里；
 * - 字幕/光标只存在于录屏会话（不进入游戏代码与构建）。
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ensurePreview, sleep } from './preview-server.mjs';

const OUT_MP4 = path.resolve(process.argv[2] || '../deliverables/campfire-vertical-slice-playthrough.mp4');
const RAW_DIR = path.resolve('review/record-raw');
fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });
fs.rmSync(RAW_DIR, { recursive: true, force: true });
fs.mkdirSync(RAW_DIR, { recursive: true });

const { url: BASE, stop } = await ensurePreview(4173);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--force-device-scale-factor=1'] });
const context = await browser.newContext({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 1,
  locale: 'zh-CN',
  recordVideo: { dir: RAW_DIR, size: { width: 1600, height: 900 } },
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__campfire, null, { timeout: 30000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => {
  const boot = document.getElementById('boot');
  return !!window.__campfire && boot && boot.classList.contains('gone');
}, null, { timeout: 30000 });

/* ---------- 注入：字幕 + 手绘指针 + 点击涟漪（仅录屏会话） ---------- */
await page.evaluate(() => {
  const stage = document.getElementById('stage');
  const cap = document.createElement('div');
  cap.id = 'rec-cap';
  cap.style.cssText =
    'position:absolute;left:50%;top:112px;transform:translateX(-50%);max-width:1000px;text-align:center;padding:10px 28px;border-radius:30px;' +
    'background:rgba(44,29,21,.88);border:2.5px solid rgba(255,236,200,.62);color:#ffeccb;' +
    'font:700 25px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;letter-spacing:1px;line-height:1.35;' +
    'z-index:80;pointer-events:none;opacity:0;transition:opacity .35s ease;box-shadow:0 8px 24px rgba(0,0,0,.38);';
  stage.appendChild(cap);

  const cur = document.createElement('div');
  cur.id = 'rec-cursor';
  cur.style.cssText =
    'position:absolute;left:640px;top:360px;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;' +
    'border:3.5px solid #3a2a22;background:radial-gradient(circle at 38% 34%, #fff9e8, #ffd27a 68%, #ff9f43);' +
    'box-shadow:0 5px 12px rgba(0,0,0,.42), inset 0 -3px 0 rgba(160,90,30,.3);z-index:90;pointer-events:none;opacity:0;' +
    'transition:transform .09s ease, opacity .25s ease;';
  stage.appendChild(cur);

  const toStage = (e) => {
    const r = stage.getBoundingClientRect();
    const s = r.width / 1280;
    return [(e.clientX - r.left) / s, (e.clientY - r.top) / s];
  };
  window.addEventListener('pointermove', (e) => {
    const [x, y] = toStage(e);
    cur.style.left = x + 'px';
    cur.style.top = y + 'px';
    cur.style.opacity = '1';
  }, true);
  window.addEventListener('pointerdown', (e) => {
    const [x, y] = toStage(e);
    cur.style.left = x + 'px';
    cur.style.top = y + 'px';
    cur.style.opacity = '1';
    cur.style.transform = 'scale(.72)';
    const ring = document.createElement('div');
    ring.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:5px solid #fff0b8;z-index:85;pointer-events:none;`;
    stage.appendChild(ring);
    const anim = ring.animate(
      [
        { transform: 'scale(.5)', opacity: 0.95 },
        { transform: 'scale(2.4)', opacity: 0 },
      ],
      { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
    anim.onfinish = () => ring.remove();
  }, true);
  window.addEventListener('pointerup', () => { cur.style.transform = 'scale(1)'; }, true);
  window.__cap = (text, pos) => {
    // 先清空：原地淡出（不先移动位置，避免淡出的字幕跳到顶部压住卡片标题）
    if (!text) { cap.style.opacity = '0'; return; }
    const P = pos || 'top';
    cap.style.top = P === 'top' ? '112px' : P === 'topmost' ? '8px' : 'auto';
    cap.style.bottom = P === 'bottom' ? '14px' : P === 'foot' ? '2px' : 'auto';
    cap.style.fontSize = P === 'foot' ? '22px' : '25px';
    cap.style.padding = P === 'foot' ? '8px 24px' : '10px 28px';
    if (cap.textContent !== text) cap.textContent = text;
    cap.style.opacity = '1';
  };
});

/* ---------- 操作 helpers（全部走真实鼠标事件） ---------- */
const cap = async (text, pos = 'top', hold = 0) => {
  await page.evaluate(([t, p]) => window.__cap(t, p), [text, pos]);
  if (hold) await sleep(hold);
};
const moveTo = async (x, y, steps = 16, settle = 100) => {
  await page.mouse.move(x, y, { steps });
  await sleep(settle);
};
const clickAt = async (x, y, settle = 90) => {
  await moveTo(x, y, 14, 90);
  await page.mouse.down();
  await sleep(65);
  await page.mouse.up();
  await sleep(settle);
};
const selCenter = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error('元素不可见: ' + sel);
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const clickSel = async (sel, settle = 100) => {
  const [x, y] = await selCenter(sel);
  await clickAt(x, y, settle);
};
const hotspot = async (id) => page.evaluate((hid) => window.__campfire.hotspotClient(hid), id);
const actor = async (id) => page.evaluate((aid) => window.__campfire.actorClient(aid), id);
const waitOverlay = (page, n, timeout = 16000) => page.waitForFunction((name) => window.__campfire.getOverlay() === name, n, { timeout });
const waitFlag = (page, f, timeout = 12000) => page.waitForFunction((flag) => !!window.__campfire.getState().flags[flag], f, { timeout });

async function traceStrokeSlow(stroke, stepMs = 30) {
  const box = await page.evaluate(() => { const r = document.getElementById('trace-canvas').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; });
  const toPx = ([x, y]) => [box.left + ((36 + (x / 100) * 368) / 440) * box.width, box.top + ((36 + (y / 100) * 368) / 440) * box.height];
  const pts = [];
  for (let i = 0; i < stroke.length - 1; i++) {
    const [x0, y0] = stroke[i]; const [x1, y1] = stroke[i + 1];
    for (let k = 0; k < 9; k++) { const t = k / 9; pts.push([x0 + (x1 - x0) * t + Math.sin(i * 3 + k) * 2.2, y0 + (y1 - y0) * t + Math.cos(i * 2 + k) * 2.2]); }
  }
  pts.push(stroke[stroke.length - 1]);
  const first = toPx(pts[0]);
  await moveTo(first[0], first[1], 14, 160);
  await page.mouse.down();
  await sleep(70);
  for (const p of pts.slice(1)) {
    const [px, py] = toPx(p);
    await page.mouse.move(px, py, { steps: 2 });
    await sleep(stepMs);
  }
  await sleep(90);
  await page.mouse.up();
  await sleep(260);
}

async function dragLog() {
  const [lx, ly] = await page.evaluate(() => window.__campfire.logClient());
  const [fx, fy] = await page.evaluate(() => window.__campfire.fireClient());
  await moveTo(lx, ly, 24, 300);
  await page.mouse.down();
  await sleep(110);
  const mid1 = [lx - 30, ly - 70];
  const mid2 = [(lx + fx) / 2, Math.min(ly, fy) - 60];
  for (const [mx, my] of [mid1, mid2]) {
    await page.mouse.move(mx, my, { steps: 14 });
    await sleep(160);
  }
  await page.mouse.move(fx, fy - 8, { steps: 14 });
  await sleep(420);
  await page.mouse.up();
}

async function play() {
  // ① 封面
  await cap('① 封面｜点「开始玩」，进入冷清的小码头', 'topmost', 800);
  await clickSel('#btn-start', 250);
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 8000 });

  // ② 冷清码头
  await sleep(700);
  await cap('② 冷清的码头：阿糯怕冷，哈着白气；火塘上有发光的小字灵');
  await sleep(1900);
  {
    const [ax, ay] = await actor('anuo');
    await moveTo(ax, ay, 17, 150);
  }
  await cap('② 点阿糯聊一句——点「需要帮助的居民」也会帮你打开下一步');
  await clickAt(...(await actor('anuo')), 400);
  await waitOverlay(page, 'quiz');

  // ③ 认读「火」（先故意点错一次）
  await sleep(450);
  await cap('③ 认一认：听「火」，在字卡里找出来（认读就能用，不用先写）');
  await sleep(1000);
  await clickSel('#tray-options .glyph-card[data-glyph="水"]', 350);
  await cap('选错没关系：轻轻提示 + 自动再听一遍——没有红叉、没有扣分');
  await sleep(1250);
  await clickSel('#tray-options .glyph-card[data-glyph="火"]', 400);

  // ④ 火塘亮
  await waitFlag(page, 'fireLit');
  await sleep(600);
  await cap('④ 火塘亮了！阿糯靠近坐下烤手、开心地笑，音乐也变暖了');
  await sleep(2100);

  // ⑤ 描红邀请
  await waitOverlay(page, 'invite');
  await sleep(350);
  await cap('⑤ 描一描是「升级」：不写也能继续玩，写了火会更亮');
  await sleep(1000);
  await clickSel('#btn-invite-trace', 250);
  await waitOverlay(page, 'trace');

  // ⑥ 描红「火」
  await sleep(350);
  await cap('⑥ 描红「火」：大容差、可乱序，写歪一点也没关系', 'foot');
  await sleep(700);
  const strokes = await page.evaluate(() => window.__campfire.getStrokes('huo'));
  for (const st of strokes) await traceStrokeSlow(st, 20);
  await sleep(200);
  await cap('⑥ 写好啦！更亮啦！——也可以请字灵代笔，不惩罚、不评分', 'foot');
  await page.waitForFunction(() => window.__campfire.getState().chars.huo.traced && window.__campfire.getOverlay() === 'none', null, { timeout: 14000 });
  await sleep(900);

  // ⑦ 升级后的火
  await cap('⑦ 升级成功：火焰更大更亮，阿糯更暖和了');
  await sleep(1700);

  // ⑧ 水
  await clickAt(...(await hotspot('spring')), 250);
  await waitOverlay(page, 'quiz');
  await sleep(400);
  await cap('⑧ 阿砾口渴了：认「水」，泉眼就会出水');
  await sleep(850);
  await clickSel('#tray-options .glyph-card[data-glyph="水"]', 350);
  await sleep(700);
  await cap('⑧ 泉眼出水、石盆蓄水——阿砾咕嘟咕嘟喝个饱，蹦得老高');
  await waitOverlay(page, 'invite');
  await sleep(250);
  await clickSel('#btn-invite-later', 250);
  await sleep(3000);

  // ⑨ 木 → 拖木料
  await clickAt(...(await hotspot('woodRack')), 250);
  await waitOverlay(page, 'quiz');
  await sleep(400);
  await cap('⑨ 认「木」：木料架上的木头可以搬啦');
  await sleep(800);
  await clickSel('#tray-options .glyph-card[data-glyph="木"]', 350);
  await waitOverlay(page, 'invite');
  await sleep(250);
  await clickSel('#btn-invite-later', 250);
  await sleep(450);
  await cap('⑨ 把「木」拖到火塘边，和「火」放在一起……');
  await sleep(550);
  await dragLog();
  await waitFlag(page, 'campfire');
  await sleep(400);
  await cap('⑩ 木 + 火 = 篝火！火更大更暖，火星飞起来');
  await sleep(900);
  await cap('⑩ 阿禾放下小凳子坐下哼歌，小满走到灯下抬头看');
  await sleep(2500);

  // ⑪ 石（可选）
  await clickAt(...(await hotspot('stones')), 250);
  await waitOverlay(page, 'quiz');
  await sleep(400);
  await cap('⑪ 可选字「石」：认「石」铺石径——再描一描，点亮小石灯');
  await sleep(800);
  await clickSel('#tray-options .glyph-card[data-glyph="石"]', 350);
  await waitOverlay(page, 'invite');
  await sleep(300);
  await clickSel('#btn-invite-trace', 250);
  await waitOverlay(page, 'trace');
  await cap('', 'foot');
  await sleep(550);
  await clickSel('#btn-trace-assist', 400);
  await cap('⑪ 「字灵帮我写」一键描完，一样算升级', 'foot');
  await sleep(450);
  await page.waitForFunction(() => window.__campfire.getState().flags.stoneLantern && window.__campfire.getOverlay() === 'none', null, { timeout: 10000 });
  await sleep(800);

  // ⑫ 人（彩蛋）
  await clickAt(...(await hotspot('paperDoll')), 250);
  await waitOverlay(page, 'quiz');
  await sleep(400);
  await cap('⑫ 彩蛋「人」：四个小纸人手拉手；描「人」挂起纸人彩旗');
  await sleep(800);
  await clickSel('#tray-options .glyph-card[data-glyph="人"]', 350);
  await waitOverlay(page, 'invite');
  await sleep(300);
  await clickSel('#btn-invite-trace', 250);
  await waitOverlay(page, 'trace');
  await cap('', 'foot');
  await sleep(550);
  await clickSel('#btn-trace-assist', 400);
  await cap('⑫ 「字灵帮我写」：纸人彩旗挂起来啦', 'foot');
  await waitFlag(page, 'bunting');
  await waitOverlay(page, 'none');
  await sleep(1000);

  // ⑬ 灯 → 收尾
  await clickAt(...(await hotspot('lamp')), 250);
  await waitOverlay(page, 'quiz');
  await sleep(400);
  await cap('⑬ 小满的愿望：认「灯」，点亮码头灯');
  await sleep(750);
  await clickSel('#tray-options .glyph-card[data-glyph="灯"]', 350);
  await waitFlag(page, 'lampLit');
  await page.waitForFunction(() => window.__campfire.isCutscene(), null, { timeout: 8000 });
  await sleep(450);
  await cap('⑭ 收尾：镜头拉远——小码头，暖了。');
  await sleep(1900);
  await waitOverlay(page, 'ending', 14000);
  await sleep(450);

  // ⑮ 收尾页 + 暖
  await cap('⑮ 收尾页：再玩一会儿 / 保存 / 结束；还能认彩蛋「暖」', 'bottom');
  await sleep(1100);
  await clickSel('#btn-warm-chip', 250);
  await waitOverlay(page, 'quiz');
  await sleep(400);
  await cap('认「暖」→ 描「暖」（13 画，可以请字灵帮忙）', 'top');
  await sleep(700);
  await clickSel('#tray-options .glyph-card[data-glyph="暖"]', 350);
  await waitOverlay(page, 'invite');
  await sleep(300);
  await clickSel('#btn-invite-trace', 250);
  await waitOverlay(page, 'trace');
  await cap('', 'foot');
  await sleep(600);
  await clickSel('#btn-trace-assist', 400);
  await page.waitForFunction(() => window.__campfire.getState().flags.afterglow && window.__campfire.getOverlay() === 'ending', null, { timeout: 16000 });
  await sleep(450);
  await cap('描完「暖」：花瓣飘下来，收尾页变成「暖洋洋的」', 'bottom');
  await sleep(700);

  // ⑯ 再玩一会儿
  await cap('⑯ 再玩一会儿：点点居民、看看火、晃一晃小船——没有任务，随便玩', 'bottom');
  await sleep(500);
  await clickSel('#btn-play-more', 250);
  await waitOverlay(page, 'none');
  await sleep(900);
  await clickAt(...(await actor('anuo')), 350);
  await sleep(350);
  await clickAt(...(await actor('ahe')), 400);
  await sleep(900);
  await cap('⑯ 点小船：会轻轻晃、溅起小水花', 'top');
  await clickAt(1176, 652, 250);
  await sleep(1150);
  await cap(''); // 收尾卡片在顶部：点灯重开卡片前先收起顶部字幕，避免压住卡片

  // ⑰ 结束 → 小游戏
  await clickAt(...(await hotspot('lamp')), 250);
  await waitOverlay(page, 'ending');
  await sleep(450);
  await cap('⑰ 点「结束」：走之前，帮小满找回 3 个字', 'bottom');
  await sleep(700);
  await clickSel('#btn-end', 250);
  await waitOverlay(page, 'minigame');
  await sleep(650);
  await cap('⑱ 小游戏「帮小满找回字」：不是考试，选错会提示，灯笼会一盏盏亮起来', 'bottom');
  await sleep(900);
  await clickSel('#mini-options .glyph-card[data-glyph="火"]', 350);
  await sleep(1250);
  await clickSel('#mini-options .glyph-card[data-glyph="水"]', 350);
  await sleep(1250);
  await clickSel('#mini-options .glyph-card[data-glyph="木"]', 350);
  await page.waitForSelector('#btn-mini-back', { timeout: 10000 });
  await sleep(400);
  await cap('三个字都找回来啦！小满记住啦。', 'bottom');
  await sleep(1100);
  await cap('');
  await clickSel('#btn-mini-back', 250);
  await waitOverlay(page, 'summary');
  await cap('⑲ 晚安总结：认出的字、描过的字、帮到的居民', 'bottom');
  await sleep(2600);
  await cap('谢谢试玩 · 篝火计划 · 小码头（Vertical Slice v0.1）', 'bottom');
  await sleep(1900);
}

await play();
await context.close();
await browser.close();
stop();

const raw = await (async () => {
  const files = fs.readdirSync(RAW_DIR).filter((f) => f.endsWith('.webm'));
  if (!files.length) throw new Error('没有找到 Playwright 录屏 .webm');
  return path.join(RAW_DIR, files[0]);
})();
console.log('raw video:', raw, Math.round(fs.statSync(raw).size / 1024) + 'KB');

execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y',
  '-i', raw,
  '-vf', 'fps=30,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-profile:v', 'high', '-level', '4.0',
  '-movflags', '+faststart', '-an',
  OUT_MP4,
], { stdio: 'inherit' });

const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,codec_name,pix_fmt', '-show_entries', 'format=duration,size', '-of', 'default=nw=1', OUT_MP4], { encoding: 'utf8' });
console.log('--- ffprobe ---\n' + probe.trim());
const dur = parseFloat((probe.match(/duration=([\d.]+)/) || [])[1] || '0');
const sizeKB = Math.round(fs.statSync(OUT_MP4).size / 1024);
console.log(`final: ${OUT_MP4} (${dur.toFixed(1)}s, ${sizeKB} KB)`);
if (errors.length) {
  console.error('console/page errors:\n' + errors.join('\n'));
  process.exitCode = 1;
}
if (dur < 88 || dur > 185) {
  console.error(`时长 ${dur.toFixed(1)}s 超出 90–180s 目标区间`);
  process.exitCode = 1;
}
