/**
 * 性能基线巡检：pnpm perf:check
 * - 读取 dist 包体（JS/CSS/HTML gzip、单文件构建体积）；
 * - 桌面 1600×900：首屏可玩时间、冷/暖两态帧率（rAF 实测）、渲染统计（drawOps/粒子/质量档）；
 * - 近似中端设备：CDP CPU 4× 降速 + 1024×768 视口（iPad 横屏）测帧率；
 * - 输出 docs/perf-baseline.json 与 docs/perf-baseline.md；不达预算则退出码 1。
 * 用法：先 `pnpm build`；脚本会自行启动 `vite preview`（如 4173 已被占用则直接使用）。
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

const BUDGET = {
  firstPlayableMs: 3000, // 桌面本地基线（目标真机 ≤5000ms）
  desktopFps: 30, // 无头 Chromium 软件光栅（无 GPU）下的验收下限；有 GPU 的真机目标 60fps（真机待测）
  ipadFps: 24, // iPad 视口（1024×768@2x，自动降档后）+ 软件光栅下限；真实 iPad（有 GPU）目标 ≥30–60fps（真机待测）
  jsGzipKB: 500,
  drawOps: 60,
  singleFileKB: 900,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function reachable(url) {
  try {
    const r = await fetch(url, { method: 'GET' });
    return r.ok;
  } catch {
    return false;
  }
}

function gzipSize(buf) {
  return zlib.gzipSync(buf).length;
}

function bundleStats() {
  const out = { jsRaw: 0, jsGzip: 0, cssRaw: 0, cssGzip: 0, htmlRaw: 0, htmlGzip: 0, distTotal: 0, singleFile: null, jsFiles: [] };
  const dist = path.join(ROOT, 'dist');
  if (fs.existsSync(path.join(dist, 'assets'))) {
    for (const f of fs.readdirSync(path.join(dist, 'assets'))) {
      const p = path.join(dist, 'assets', f);
      const st = fs.statSync(p);
      if (!st.isFile()) continue;
      const buf = fs.readFileSync(p);
      if (f.endsWith('.js')) {
        out.jsRaw += st.size;
        out.jsGzip += gzipSize(buf);
        out.jsFiles.push(f);
      } else if (f.endsWith('.css')) {
        out.cssRaw += st.size;
        out.cssGzip += gzipSize(buf);
      }
      out.distTotal += st.size;
    }
  }
  const idx = path.join(dist, 'index.html');
  if (fs.existsSync(idx)) {
    const buf = fs.readFileSync(idx);
    out.htmlRaw = buf.length;
    out.htmlGzip = gzipSize(buf);
    out.distTotal += buf.length;
  }
  // 运行时真正会被浏览器加载的资源（不含 public 里的源念白 etc.，念白已内联进 JS）
  const single = path.join(ROOT, 'dist-single', 'index.html');
  if (fs.existsSync(single)) {
    const st = fs.statSync(single);
    out.singleFile = { kb: Math.round((st.size / 1024) * 10) / 10, gzipKB: Math.round((gzipSize(fs.readFileSync(single)) / 1024) * 10) / 10 };
  }
  return out;
}

/** 在页面里用 rAF 采样 4 秒，返回帧率与掉帧情况。 */
async function sampleFps(page, seconds = 4) {
  return page.evaluate(async (sec) => {
    const deltas = [];
    let last = performance.now();
    const start = last;
    await new Promise((resolve) => {
      const tick = (now) => {
        deltas.push(now - last);
        last = now;
        if (now - start < sec * 1000) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    const sorted = [...deltas].sort((a, b) => a - b);
    const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;
    const over33 = deltas.filter((d) => d > 33.4).length;
    const over50 = deltas.filter((d) => d > 50).length;
    return {
      frames: deltas.length,
      seconds: +(deltas.reduce((a, b) => a + b, 0) / 1000).toFixed(2),
      avgFps: +(1000 / avg).toFixed(1),
      p95FrameMs: +p95.toFixed(1),
      maxFrameMs: +max.toFixed(1),
      framesOver33ms: over33,
      framesOver50ms: over50,
    };
  }, seconds);
}

async function main() {
  let server = null;
  if (!(await reachable(BASE))) {
    server = spawn('pnpm', ['preview'], { cwd: ROOT, stdio: 'ignore', detached: false });
    for (let i = 0; i < 40 && !(await reachable(BASE)); i++) await sleep(250);
  }
  if (!(await reachable(BASE))) {
    console.error('无法访问 preview 服务，请先运行 pnpm build && pnpm preview');
    process.exit(1);
  }

  const bundles = bundleStats();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];

  // ---------- 桌面 1600×900 ----------
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const boot = document.getElementById('boot');
    return !!window.__campfire && boot && boot.classList.contains('gone');
  }, null, { timeout: 20000 });
  const firstPlayableMs = Date.now() - t0;
  await page.waitForTimeout(600);
  const coldSample = await sampleFps(page, 4);
  const coldDebug = await page.evaluate(() => window.__campfire.getStageDebug());
  const clickStart = Date.now();
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 5000 });
  const startToPlayableMs = Date.now() - clickStart;
  await page.waitForTimeout(2600); // 给自动降级（慢设备）留出判定时间，再采稳态帧率
  const idleSample = await sampleFps(page, 4);
  // 点亮火（进入有火/粒子的暖态）
  const [fx, fy] = await page.evaluate(() => window.__campfire.hotspotClient('firePit'));
  await page.mouse.click(fx, fy);
  await page.waitForFunction(() => window.__campfire.getOverlay() === 'quiz', null, { timeout: 5000 });
  await page.click('#tray-options .glyph-card[data-glyph="火"]');
  await page.waitForFunction(() => window.__campfire.getState().flags.fireLit, null, { timeout: 5000 });
  await page.waitForTimeout(2400);
  const warmSample = await sampleFps(page, 4);
  const warmDebug = await page.evaluate(() => window.__campfire.getStageDebug());
  const audioUnlocked = await page.evaluate(() => window.__campfire.getAudioUnlocked());
  const memory = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  await ctx.close();

  // ---------- iPad 横屏视口：1024×768 @2x（自动降档后测稳态帧率；无 GPU 软件光栅） ----------
  const ctx2 = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true, locale: 'zh-CN' });
  const page2 = await ctx2.newPage();
  page2.on('pageerror', (e) => errors.push('[ipad] ' + e.message));
  const t1 = Date.now();
  await page2.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(() => {
    const boot = document.getElementById('boot');
    return !!window.__campfire && boot && boot.classList.contains('gone');
  }, null, { timeout: 30000 });
  const ipadFirstPlayableMs = Date.now() - t1;
  await page2.locator('#btn-start').tap();
  await page2.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 8000 });
  await page2.waitForFunction(() => window.__campfire.getStageDebug().quality === 1, null, { timeout: 15000 }).catch(() => {});
  await page2.waitForTimeout(700);
  const ipadSample = await sampleFps(page2, 4);
  const ipadDebug = await page2.evaluate(() => window.__campfire.getStageDebug());
  // 暖态 + 火焰（iPad 视口）
  const [fx2, fy2] = await page2.evaluate(() => window.__campfire.hotspotClient('firePit'));
  await page2.touchscreen.tap(fx2, fy2);
  await page2.waitForFunction(() => window.__campfire.getOverlay() === 'quiz', null, { timeout: 8000 });
  await page2.locator('#tray-options .glyph-card[data-glyph="火"]').tap();
  await page2.waitForFunction(() => window.__campfire.getState().flags.fireLit, null, { timeout: 8000 });
  await page2.waitForTimeout(900);
  const ipadWarmSample = await sampleFps(page2, 3);
  await ctx2.close();

  // ---------- 压力参考（不计入验收）：1024×768@1 + CPU 4× 降速 + 软件光栅 ----------
  const ctx3 = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page3 = await ctx3.newPage();
  page3.on('pageerror', (e) => errors.push('[stress] ' + e.message));
  const cdp = await ctx3.newCDPSession(page3);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page3.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page3.waitForFunction(() => !!window.__campfire && document.getElementById('boot')?.classList.contains('gone'), null, { timeout: 30000 });
  await page3.click('#btn-start');
  await page3.waitForFunction(() => window.__campfire.getOverlay() === 'none', null, { timeout: 8000 });
  await page3.waitForFunction(() => window.__campfire.getStageDebug().quality === 1, null, { timeout: 20000 }).catch(() => {});
  await page3.waitForTimeout(500);
  const stressSample = await sampleFps(page3, 3);
  await ctx3.close();
  await browser.close();
  if (server) {
    try { server.kill(); } catch { /* ignore */ }
  }

  const checks = [
    { name: '首屏可玩（桌面本地）', value: `${firstPlayableMs} ms`, budget: `≤ ${BUDGET.firstPlayableMs} ms`, pass: firstPlayableMs <= BUDGET.firstPlayableMs },
    { name: '点开始 → 可玩', value: `${startToPlayableMs} ms`, budget: '≤ 1500 ms', pass: startToPlayableMs <= 1500 },
    { name: '桌面空闲帧率（1600×900）', value: `${idleSample.avgFps} fps (p95 ${idleSample.p95FrameMs}ms)`, budget: `≥ ${BUDGET.desktopFps} fps`, pass: idleSample.avgFps >= BUDGET.desktopFps },
    { name: '桌面暖态火焰帧率', value: `${warmSample.avgFps} fps (p95 ${warmSample.p95FrameMs}ms)`, budget: `≥ ${BUDGET.desktopFps} fps`, pass: warmSample.avgFps >= BUDGET.desktopFps },
    { name: 'iPad 视口 1024×768@2x 空闲帧率（自动降档后）', value: `${ipadSample.avgFps} fps (p95 ${ipadSample.p95FrameMs}ms)`, budget: `≥ ${BUDGET.ipadFps} fps`, pass: ipadSample.avgFps >= BUDGET.ipadFps },
    { name: 'iPad 视口 1024×768@2x 暖态火焰帧率', value: `${ipadWarmSample.avgFps} fps (p95 ${ipadWarmSample.p95FrameMs}ms)`, budget: `≥ ${BUDGET.ipadFps} fps`, pass: ipadWarmSample.avgFps >= BUDGET.ipadFps },
    { name: 'JS 首包 gzip', value: `${(bundles.jsGzip / 1024).toFixed(1)} KB`, budget: `≤ ${BUDGET.jsGzipKB} KB`, pass: bundles.jsGzip / 1024 <= BUDGET.jsGzipKB },
    { name: 'CSS gzip', value: `${(bundles.cssGzip / 1024).toFixed(1)} KB`, budget: '≤ 50 KB', pass: bundles.cssGzip / 1024 <= 50 },
    { name: '每帧绘制操作（drawOps，含预烘焙层）', value: `${warmDebug.drawOps} ops`, budget: `≤ ${BUDGET.drawOps}`, pass: warmDebug.drawOps <= BUDGET.drawOps },
    { name: 'iPad 视口首屏可玩（1024×768@2x）', value: `${ipadFirstPlayableMs} ms`, budget: '≤ 5000 ms', pass: ipadFirstPlayableMs <= 5000 },
    { name: '单文件构建体积', value: bundles.singleFile ? `${bundles.singleFile.kb} KB (gzip ${bundles.singleFile.gzipKB} KB)` : '未构建 dist-single', budget: `≤ ${BUDGET.singleFileKB} KB`, pass: bundles.singleFile ? bundles.singleFile.kb <= BUDGET.singleFileKB : true },
    { name: '控制台 error', value: `${errors.length}`, budget: '= 0', pass: errors.length === 0 },
  ];

  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const report = {
    stamp,
    env: { node: process.version, platform: process.platform, browser: `chromium (playwright ${await (async () => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/@playwright/test/package.json'), 'utf8')).version; } catch { return '?'; } })()})`, headless: true },
    firstPlayableMs,
    startToPlayableMs,
    ipadFirstPlayableMs,
    bundles,
    samples: { cold: coldSample, idle: idleSample, warmFire: warmSample, ipadIdle: ipadSample, ipadWarm: ipadWarmSample, stressCpu4x: stressSample },
    debug: { cold: coldDebug, warm: warmDebug, ipad: ipadDebug },
    audioUnlocked,
    jsHeapMB: memory,
    checks,
    errors,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/perf-baseline.json'), JSON.stringify(report, null, 2) + '\n');

  const rows = checks.map((c) => `| ${c.pass ? '✅' : '❌'} | ${c.name} | ${c.value} | ${c.budget} |`).join('\n');
  const md = `# 性能基线（Perf Baseline）

> 自动生成：\`pnpm perf:check\` · ${stamp} · Node ${process.version} · ${process.platform} · 无头 Chromium（Playwright）
> **注意：这是开发机（macOS 桌面）无头浏览器的基线，不等同于真机 iPad / 中端 Android 数据**；真机实测仍待完成（见 \`docs/risk-register.md\` R5）。

## 验收表

| 结果 | 指标 | 实测 | 预算 |
|---|---|---|---|
${rows}

## 细节

- 首屏可玩（桌面 1600×900，导航 → 启动占位消失、可点开始）：**${firstPlayableMs} ms**；点「开始玩」→ 可玩：**${startToPlayableMs} ms**
- 帧率采样（rAF 实测）：空闲 ${idleSample.avgFps} fps（p95 帧 ${idleSample.p95FrameMs} ms，>33ms 帧 ${idleSample.framesOver33ms}/${idleSample.frames}）；暖态火焰 ${warmSample.avgFps} fps（p95 ${warmSample.p95FrameMs} ms）
- iPad 横屏视口 1024×768@2x（自动降档后，无 GPU 软件光栅）：空闲 ${ipadSample.avgFps} fps（p95 ${ipadSample.p95FrameMs} ms）；暖态火焰 ${ipadWarmSample.avgFps} fps；首屏可玩 ${ipadFirstPlayableMs} ms；画布 ${ipadDebug.layerSize.join('×')} 烘焙层、质量档 ${ipadDebug.quality}
- 压力参考（不计入验收）：1024×768@1 + CPU 4× 降速 + 软件光栅 → ${stressSample.avgFps} fps（p95 ${stressSample.p95FrameMs} ms）。这是把 JS 与像素填充都放在 1/4 速 CPU 上的最坏合成场景，不代表带 GPU 的真实 iPad/中端机
- 渲染统计：桌面暖态 drawOps **${warmDebug.drawOps}**、粒子 ${warmDebug.particles}、质量档 ${warmDebug.quality}、烘焙层 ${warmDebug.layerSize.join('×')}；镜头 ${JSON.stringify(warmDebug.camera)}
- **自动降档策略**：连续慢帧（>23ms）→ quality 2→1：画布有效像素比上限 2→1.25、宽度上限 2000→1280；粒子/波光发射减半；烘焙世界层合并为 2 张（冷/暖各 1，1760×1000）；光晕改为按颜色缓存的精灵 drawImage；屏幕前景（纸纹+暗角+角落草）一次 drawImage。设计分辨率 1280×720 逻辑不变
- 包体：JS ${(bundles.jsRaw / 1024).toFixed(1)} KB（gzip ${(bundles.jsGzip / 1024).toFixed(1)} KB）、CSS ${(bundles.cssRaw / 1024).toFixed(1)} KB（gzip ${(bundles.cssGzip / 1024).toFixed(1)} KB）、HTML ${bundles.htmlRaw} B；dist 合计 ${(bundles.distTotal / 1024).toFixed(1)} KB；单文件构建 ${bundles.singleFile ? `${bundles.singleFile.kb} KB（gzip ${bundles.singleFile.gzipKB} KB）` : '未构建'}
- 音频：首次手势后解锁 = ${audioUnlocked}；JS 堆（如可用）= ${memory ?? 'n/a'} MB
- 控制台 error：${errors.length}
- 说明：渲染用 Canvas 2D，**无 WebGL 依赖**（e2e 另有 \`--disable-webgl\` 用例验证）；\`drawOps\` 为每帧 \`drawImage\` 预烘焙层/前景 + 角色绘制计数（不含矢量路径内部指令）。
- **重要局限**：无头 Chromium 使用软件光栅（没有 GPU 合成）。有 GPU 的桌面/平板预期显著更快，但本仓库尚未在 iPad / 中端 Android 真机上实测（\`docs/risk-register.md\` R5），真机数据出来前不要把这里的数字当作真机结论。

## 预算来源

见 \`docs/00-charter.md\` 与调研手册 §7.6：首屏 ≤3s（桌面）/ ≤5s（4G/真机）；帧率目标 60fps、底线 30fps；JS 首包 gzip ≤500KB（底线 800KB）；触控目标 ≥64px；无 WebGL 不白屏。
`;
  fs.writeFileSync(path.join(ROOT, 'docs/perf-baseline.md'), md);

  console.log(`perf @ ${stamp}`);
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}: ${c.value}  (budget ${c.budget})`);
  const failed = checks.filter((c) => !c.pass);
  if (failed.length) {
    console.error(`\n${failed.length} 项未达预算`);
    process.exit(1);
  }
  console.log('\n全部达标 → docs/perf-baseline.md');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
