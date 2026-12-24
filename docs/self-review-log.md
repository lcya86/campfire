# 自检记录（Self-Review Log）

> 版本：v0.1（2026-12-25）｜负责人：AI 小组（制作人/红队兼美术/QA）｜状态：多轮自检完成
> 说明：本文件记录**交付前由 AI 自己做的无头浏览器巡检与多轮截图/录屏自检**（问题 → 修改 → 证据）。
> **不是真实儿童玩测**：没有孩子参与、没有收集任何个人信息；所有“孩子会怎样”的判断仍是待验证假设（见 `docs/risk-register.md`）。

---

## 0. 方法与工具

| 工具 | 用途 | 产物 |
|---|---|---|
| `tools/smoke.mjs`（开发期，对 vite dev） | 用真实鼠标事件走完整流程：开始 → 火（真鼠标描 4 笔）→ 水（含故意选错）→ 木 → 拖木料组合 → 石/人（字灵代笔）→ 灯 → 收尾 → 暖 → 再玩 → 小满小游戏 → 晚安 → 暂停；逐屏截图 + 收集 console/page error | `review/smoke/`（第 1 轮）、`review/smoke2/`（第 2 轮） |
| `tools/shot.mjs` + `preview.html` | 开发早期美术调校：冷 / 火 / 篝火 / 全暖 四个状态定格截图 | `review/p-*.png` |
| `pnpm e2e`（Playwright，对真实 `dist` 构建 + `vite preview`） | 核心路径断言、刷新续玩、暂停清档、iPad 1024×768 触控 ≥64px、禁用 WebGL、控制台 0 error；关键步骤截图 | `test-results/shots/` |
| `pnpm perf:check` | 首屏、帧率（含 CPU 4× 降速）、drawOps、包体基线 | `docs/perf-baseline.md` / `.json` |
| `pnpm shots` | 真实构建的交付关键截图（桌面 1600×900 + iPad 1024×768） | `deliverables/key-shots/` |
| `pnpm record` + `ffmpeg/ffprobe` 抽帧 | 真实构建的最终试玩录屏（Playwright video → H.264 MP4），录完用 ffmpeg 按 1fps/关键时间点抽帧检查 UI 遮挡/错位/花屏/跳帧 | `deliverables/campfire-vertical-slice-playthrough.mp4`、`review/frames/` |

坐标与命中换算统一走 `window.__campfire` 调试接口（`hotspotClient / actorClient / logClient / fireClient / getState / getOverlay / getStrokes / getStageDebug`），自动化点击的是**真实屏幕坐标**，不是直接改状态。

---

## 第 0 轮 · 美术方向调校（preview harness 定格截图）

证据：`review/p-cold.png`、`review/p-campfire.png`、`review/p-all.png`（开发期视觉预览）

| # | 发现的问题 | 修改 | 证据 |
|---|---|---|---|
| R0-01 | 冷态下配色偏亮、暖冷对比不够强；角色在场景里偏大且挤在中间（阿禾与阿砾站位只差 ~46px，重叠） | 角色站位重排：阿禾 idle → (656,536)、阿砾 idle → (782,574)、小满 → (990,590)；后续又把阿禾篝火位调到 (700,604)、阿砾歇脚位 (786,590) 避免挡住泉眼水流 | `p-cold.png` vs `smoke2/02-cold-idle.png` |
| R0-02 | 全暖态码头灯过曝成一团白，灯笼轮廓/灯骨被冲掉 | 降低光晕半径/透明度，玻璃改蜂蜜色并加灯芯；描红星缩小 | `p-all.png` vs `smoke2/29-ending-card.png` |
| R0-03 | 全暖态吊着的纸人偏白、像小幽灵；彩旗线压住灯；前景角落草叶像乱线、云底弧线太抢 | 纸人改用暖色（奶油/蜜桃/薄荷/蜂蜜）并缩小；前景草叶减量到 10+5 根、更弯、更淡；云底弧线 alpha 0.32→0.2 | `p-all.png` vs `smoke2/29-ending-card.png` |

---

## 第 1 轮 · 首次全流程冒烟（`review/smoke/`，退出码 0 但记录到 3 条描红报错）

| # | 发现的问题（严重度） | 根因 | 修改 | 验证证据 |
|---|---|---|---|---|
| R1-01 | **认读托盘 / 描红邀请把角色下半身和火塘挡住**，看不到“谁需要帮助”（高） | 托盘 208px 高贴底，镜头只轻推近 1.06，角色站在 y≈570–606 | `StageView.lift`：托盘/邀请打开时场景整体上抬（先 96，后随按钮加大调至 **124**），镜头保持 1.05 轻推近；`hitTest / clientToWorld / worldToClient` 同步扣除 lift | `smoke/03-quiz-huo.png`（角色被挡）→ `smoke2/03-quiz-huo.png`、`smoke2/05-invite-huo.png`（四个角色完整可见） |
| R1-02 | **收尾卡片偏出屏幕右侧被裁掉**（高，阻断） | `.ending` 用 `left:50%; translateX(-50%)` 定位，但入场动画 `cardIn` 的 `transform` 覆盖了 `translateX(-50%)` | 新增专用 `@keyframes endingIn`（保留 `translateX(-50%)`），`.ending` 改用它；卡片加宽到 860 并放屏幕顶部（D-016） | `smoke/33-ending-afterglow.png`（被裁）→ `smoke2/29-ending-card.png`、`smoke2/33-ending-afterglow.png`（居中、全景保留） |
| R1-03 | **描红「字灵帮我写」/打开瞬间报 pageerror**：`Cannot read properties of undefined (reading '0')`（高，控制台 error） | `TracingView.draw` 里 `t = (ms - t0)/1000` 首帧 rAF 时间戳可能略早于 `start()` 的 `performance.now()` → `pos` 为负 → `fi=-1` → `pts[-1]` 未定义 | `pos = (((t*0.55)%1)+1)%1`，`fi` 用 `Math.max(0, ...)` 夹紧 | 复现脚本 `_dbg2` 不再报错；`smoke2` 全流程 `errors: none`；`pnpm e2e` 0 error |
| R1-04 | **收尾后点码头灯不能重新打开收尾卡片**（中），“再玩一会儿”后想再点“保存/结束”没有入口 | `handleHotspot('lamp')` 在已描过分支只放了闪光 + 台词，没有重开卡片 | 已 `lampLit && endingSeen` 时点灯 → `openEndingCard()` | `smoke2` 第 35 步后成功重开并完成保存/结束/小游戏 |
| R1-05 | **码头灯亮后过曝**，灯火与海面光柱糊成白团（中） | 多层 `lighter` 径向叠加 + 白玻璃 | 玻璃 alpha 0.92→0.78、改蜂蜜色 + 灯芯；光晕 0.42/0.55→0.30/0.28；光锥 0.34→0.24；描红星 20→13 | `smoke/28-cutscene.png` → `smoke2/28-cutscene.png`、`smoke2/29-ending-card.png`（灯笼、灯骨、光锥清晰） |
| R1-06 | **收尾旁白压住角色腿脚、且与收尾卡片同时出现**（中） | 旁白 `bottom:70px` 落在角色脚部；余温旁白 3.2s 与 2.0s 后重开的卡片重叠 | 旁白下移（`bottom:30px`/余温 44px）、字号 62→56、加强三层文字阴影；`openEndingCard()` 先 `hideNarration()` | `smoke/28-cutscene.png` → `smoke2/28-cutscene.png`、`smoke2/33-ending-afterglow.png` |
| R1-07 | **阿砾（口渴状态）表情像“生气”而不是“没力气/可怜”**（中） | 半睁眼的横线太重 + 眉毛位置偏低 | 改成圆一点的眼睛 + 细上眼睑 + 八字眉（内高外低），加高光 | `smoke/05-invite-huo.png` 与 `smoke2/05-invite-huo.png` 对比（更“委屈/困倦”） |
| R1-08 | **未解锁的码头灯也显示提示脉冲环**，与“当前目标火塘”抢注意力（低） | `!recognized` 即给 0.42 强度 | 仅对已解锁（`hotspotUnlocked`）的非目标点显示 0.4 强度；未解锁不提示 | `smoke/02-cold-idle.png` → `smoke2/02-cold-idle.png`（只突出火塘） |
| R1-09 | 欢迎气泡“好冷呀……你能帮帮我们吗？”折成两行且“吗？”孤字（低） | 固定 22px / 250px 宽 | 按字数自适应：≤10 字 23px、≤13 字 20px 且放宽到 300px，基本一行放下；气泡水平夹紧范围改 200–1080 | `smoke/02-cold-idle.png`（两行）→ `smoke2/02-cold-idle.png`（一行） |
| R1-10 | 收尾卡“保存”按钮被提示条压住（在 R2 复检发现） | toast 固定在 top:96px | 见 R2-03 | — |

**第 1 轮复测**：`node tools/smoke.mjs http://127.0.0.1:5173/ review/smoke2` → 40+ 步全流程跑通，`errors: none`，最终 flags 全 true（7 字、4 描红含 3 次代笔、小游戏完成、晚安、暂停）。

---

## 第 2 轮 · 第二次冒烟 + 触控/布局复检（`review/smoke2/`）

| # | 发现的问题（严重度） | 根因 | 修改 | 验证证据 |
|---|---|---|---|---|
| R2-01 | **小游戏灯笼上的字掉到灯笼底部、压住流苏**，完成页三个字看不清（高） | `.mini-lantern` 用 `display:grid`，SVG（绝对定位）+ `?` + 字三个元素变成多行，字被排到第二行底部 | 改为绝对定位居中（`left:50%; top:49%; translate(-50%,-50%)`），`?` 与字同一位置叠放；`.mini-prompt` 加 `justify-content:center` | `smoke2/38-minigame-round2.png`（字在底部）→ 第 3 轮 `test-results/shots/21-minigame-done.png`、`deliverables/key-shots/20-minigame-done.png` |
| R2-02 | **触控目标在 iPad 上偏小**：逻辑 64px 在 1024×768 缩放到 0.76 倍后只有 ~49 CSS px（高，规格要求 ≥64px 热区） | 主要控件按逻辑 64px 设计 | 逻辑尺寸全面上调：`.round-btn` 84、`.btn` 84、`.btn.small` 84、`listen-btn` 84、`tray-close` 84、`warm-chip` 84、`btn.xl` 100；托盘底部上抬到 lift=124；描红画布 440→420 让卡片仍 ≤720 高 | `test-results/shots/42-ipad-quiz.png`、`43-ipad-invite.png`；e2e 断言 `#btn-sound/#btn-pause/#btn-quiz-listen/#btn-quiz-skip/.glyph-card/#btn-invite-trace/#btn-invite-later` 在 1024×768 下全部 ≥64 CSS px |
| R2-03 | 收尾卡点「保存」时，顶部提示条“已经记住啦”压住副标题和按钮（中） | toast 固定 top:96px，与顶部收尾横幅重叠 | `Ui.toast` 在收尾横幅可见时给 toast 加 `.low`（改到底部 24px） | `test-results/shots/19-saved.png`（修复前压住）→ 第 3 轮复测截图 |
| R2-04 | iPad 1024×768 下舞台留白 26px 使缩放只有 0.7594，84px 控件实测 63.79 CSS px（差 0.21px 不达标） | `fitStage` 的 margin 规则按 min(vw,vh)<700 才收紧 | margin 规则改为 `min(vw,vh) < 800 || vw < 1100 ? 12 : 26` → 1024×768 缩放 0.78125 → 84px = 65.6 CSS px | `pnpm e2e -g iPad` 通过；`test-results/shots/42-ipad-quiz.png` |
| R2-05 | e2e 首次运行 3 个失败：① `launchOptions` 不能写在 `describe` 里；② 核心路径用例超过 150s 超时（不是产品卡死，页面快照显示已到第 3 盏灯笼）；③ 清档断言写成 `localStorage === null`，但“清空存档=重新开始”会立刻写入全新一局存档 | 测试写法问题 | ① 无 WebGL 用例独立为 `tests/e2e/no-webgl.spec.ts`（顶层 `test.use`）；② e2e 超时 150s→300s、描红轨迹采样 12→8 步/段；③ 改为校验新存档 `fireLit=false && huo.recognized=false` 且旧进度已清 | 第 3 轮 e2e 结果（见 §3） |

---

## 第 3 轮 · 真实构建 e2e + 关键截图 + 性能基线 + 单文件离线

### 3.1 e2e（`pnpm e2e`，对 `dist` + `vite preview`）首跑 3 个失败 → 复测 4/4 通过

| # | 发现的问题 | 根因 | 修改 | 证据 |
|---|---|---|---|---|
| R3-01 | 无 WebGL 用例无法收集：`Cannot use({ launchOptions }) in a describe group` | Playwright 限制 `launchOptions` 只能在文件顶层 | 拆成独立 `tests/e2e/no-webgl.spec.ts`（顶层 `test.use`），其余用例在 `slice.spec.ts` | `pnpm e2e` 4 passed |
| R3-02 | 核心路径用例 2.5 分钟时失败：`#btn-mini-back` 等待中超时（“Target page closed”） | 用例总时长超过配置的 150s 上限；失败时页面快照显示其实已到第 3 盏灯笼（火、水已点亮），不是产品卡死 | `playwright.config.ts` 超时 150s→300s；e2e 描红采样 12→8 步/段、去掉每步 12ms 等待；核心路径稳定在 ~1.7 分钟 | `test-results/shots/20/21-minigame*.png` |
| R3-03 | 清档用例断言 `localStorage === null` 失败，读到的是全新一局存档 | 产品语义：暂停里“清空存档/重新开始”= 清掉旧进度并立刻开始新一局（写入新档），不是回到封面 | 断言改为新存档 `fireLit=false && huo.recognized=false` 且旧进度消失（并验证确认弹窗“再想想”可取消） | `pnpm e2e -g 存档` 通过 |
| R3-04 | iPad 1024×768 下 `#btn-sound` 实测 **63.79 CSS px**（差 0.21px 不达 64px 热区） | `fitStage` 只有 `min(vw,vh) < 700` 才收紧留白，iPad 用 26px 留白 → 缩放 0.7594，84×0.7594=63.79 | 留白规则改为 `min(vw,vh) < 800 || vw < 1100 ? 12 : 26` → 缩放 0.78125 → 84 逻辑 px = **65.6 CSS px**；`.btn.small` 也统一到 84 | `pnpm e2e -g iPad` 通过；`deliverables/key-shots/32-ipad-quiz.png` |
| R3-05 | 收尾卡点“保存”时，顶部提示条压住收尾横幅副标题/按钮 | toast 固定 `top:96px` | `Ui.toast` 在收尾横幅可见时加 `.low`（改到底部 24px） | `test-results/shots/19-saved.png`（“已经记住啦”在底部，不压横幅） |

### 3.2 性能基线（`pnpm perf:check`）首跑 4 项不达标 → 优化后 12/12 通过（D-018）

| # | 发现的问题 | 根因分析 | 修改 | 优化后（无头软件光栅） |
|---|---|---|---|---|
| R3-06 | 桌面 1600×900 仅 **13 fps**、暖态火焰 12.6 fps、点开始→可玩 2026 ms | 每帧 5 张全屏 `drawImage`（2 张 bg + 2 张 land + fg）+ 整屏 multiply 纸纹 + soft-light 罩；每次 `wash()` 都 `createRadialGradient + fillRect` | 世界层合并为冷/暖各 1 张（1760×1000）；`wash/ellipseWash` 改为按颜色缓存的 128px 精灵 `drawImage`；纸纹+暗角+角落草预合成一张屏幕前景（1 次 `drawImage`）；去掉每帧 soft-light/multiply | 空闲 **34.6–35.9 fps**、火焰 **31.5–32.2 fps**（两次运行）、首屏 **526–553 ms**、点开始→可玩 **995–1155 ms** |
| R3-07 | iPad 视口 1024×768@2x 仅 **1.9 fps**（2.25MP 画布 + 软件光栅） | 画布按 DPR 2 渲染 2000×1125；低端/无 GPU 设备填充率不够 | **自动降档** quality 2→1（连续 2 次平滑帧时间 >23ms，启动 0.8s 后计）：有效像素比上限 2→1.25、宽度上限 2000→1280，粒子/波光减半并重建前景；有 GPU 的设备（<23ms）不触发 | 空闲 **33.9–37.3 fps**、火焰 **33.5–34.7 fps**（两次运行）；压力参考（1024×768@1 + CPU 4× + 软件光栅）~10 fps，仅记录不计入验收 |
| R3-08 | 优化后需确认画面未回退（纸纹/颜色/角色/景深） | — | 重新截图对比 `review/p-*.png`、`review/opt-cold.png`、`deliverables/key-shots/*` | 视觉一致，纸纹更干净；世界层合并无错位 |

> 诚实说明：`perf:check` 的帧率来自**无头 Chromium 软件光栅（无 GPU）**，验收线设为桌面 ≥30fps / iPad 视口 ≥24fps；**有 GPU 真机目标 60/30fps 仍待实测**（R5）。`docs/perf-baseline.md` 已写明该局限。

### 3.3 关键截图与小游戏布局

| # | 发现的问题 | 修改 | 证据 |
|---|---|---|---|
| R3-09 | 小游戏提示区 `[图] [拼音+听一听]` 上下错落、重心偏左（R2-01 的灯笼字已居中） | 改成一行 `[图] [拼音 / 提示语] [听一听]` 居中；提示语最长 230px 左对齐 | `deliverables/key-shots/19-minigame.png`、`20-minigame-done.png` |
| R3-10 | `pnpm shots` 脚本在晚安总结页直接点暂停按钮被遮罩拦截（`<div id="summary"> intercepts pointer events`），且 catch 块引用了块级 `page` 变量 | 总结页先点“再玩一会儿”回到自由玩再点暂停；`activePage` 提升到模块作用域 | `pnpm shots` 成功输出 27 张 key-shots |
| R3-11 | 单文件离线构建需要验证“真的不需要网络” | 新增 `tools/verify-single.mjs`：`file://` 打开 `dist-single/index.html`，记录所有请求 | 结果：**339 KB 单文件、请求 1 个（就是它自己）、外部请求 0、音频解锁 true、0 error**；`deliverables/campfire-offline.html` 可直接双击试玩 |

### 3.4 复测结果

- `pnpm test`：55 passed（4 文件）；`pnpm lint:content`：0 error（7 条待教师审校 warning）；`pnpm e2e`：**4 passed（2.6 分钟）**，包含核心路径、刷新续玩、清档、iPad 触控 ≥64px、禁用 WebGL，全部 `errors === []`；`pnpm perf:check`：**12/12 达标**；`node tools/verify-single.mjs`：通过；`pnpm shots`：27 张（1600×900 桌面 + 1024×768 iPad）。

---

## 第 4 轮 · 最终试玩录屏抽帧自检（`pnpm record` + ffmpeg 抽帧）

录屏方式：Playwright `recordVideo`（1600×900）驱动**真实 `dist` 构建**，按脚本用真实鼠标事件完整游玩一遍；录屏会话内注入环节小字幕与跟随真实鼠标的“手绘指针 + 点击涟漪”（只在录屏会话，不进游戏代码）；再用 ffmpeg 转 H.264 / 30fps / yuv420p / `+faststart` / 无音轨。

### 4.1 录屏迭代（逐帧抽检 4 轮，共 5 次录制：每次抽帧发现问题 → 修改 → 重录）

| # | 发现的问题（来自抽帧） | 修改 | 复测证据 |
|---|---|---|---|
| R4-01 | 首版录屏 **193.3s**，超出 90–180s 目标；体积 46MB | 精简各段等待与鼠标步数（`steps 22→16`、点击停顿 120→90ms、部分字幕缩短），保留所有关键环节 | 二版 159.3s |
| R4-02 | 描红镜头中，顶部字幕压住描红卡标题/进度（第 6–10 帧、石/人/暖代笔镜头） | 字幕位置分档 `top / topmost / bottom / foot`；所有描红镜头字幕改到卡片下方 `foot`（22px 单行）；代笔描红打开时先清空顶部字幕 | 三版 `review/frames-v3/sheet-01/02.jpg`：描红卡标题、进度、灯笼/石/人/暖字形全部可见 |
| R4-03 | 封面字幕盖住封面卡顶部火焰徽章 | 封面字幕改 `topmost`（8px，位于卡片上方） | `review/frames-v3/sheet-01.jpg` 第 1 帧 |
| R4-04 | 余温旁白与底部字幕文字重复且轻微叠压 | 旁白期间不挂字幕；收尾页重开后再用底部字幕说明“花瓣飘下来，收尾页变成「暖洋洋的」” | `review/frames-v3/f-121s.png`、`f-129s.png`（复核） |
| R4-05 | 小游戏/晚安页字幕压住卡片底边 | 小游戏卡 `margin-bottom: 26px`；`#summary` 底部留 86px 让卡片上移 | `review/frames-v3/sheet-03.jpg` 第 4–8 帧 |
| R4-06 | 自由玩点完小船后紧接着点灯重开收尾，顶部“点小船”字幕在收尾卡打开的 ~0.5s 内压住按钮；晚安页切换瞬间残留“三个字都找回来啦”字幕 | 点灯前先清空顶部字幕；点“回去看看”前清空字幕、总结页打开立即换 ⑲ 字幕 | **四版（最终）** 抽帧复核：见 §4.2 |
| R4-07 | 录屏开头 0–0.5s 为近黑（页面首帧淡入） | 抽帧确认 `head-0.8s` 是启动占位柔和淡出到封面，不是花屏；保留约 0.5s 作为开场淡入 | `review/frames-v2/head-0.8.jpg`；`blackdetect` 仅报 0–0.5s 一处 |
| R4-08 | 2fps 细抽帧发现：清空字幕时元素先被移回顶部再淡出 0.35s，导致“三个字都找回来啦”在晚安页切换瞬间淡淡地压住卡片标题约 0.3s（四版 `transition_check.jpg` 左上帧） | 录屏脚本 `__cap('')` 改为先原地淡出、不先移动位置；随后重录（五版） | 五版 `review/frames-v5/trans.jpg`（复核无残留） |

### 4.2 最终录屏抽帧复核（五版）

- 文件：`deliverables/campfire-vertical-slice-playthrough.mp4`
- ffprobe：`h264 (High)` · `1600×900` · `30fps` · `yuv420p` · `+faststart` · 无音轨 · **时长 160.3s** · 4810 帧 · 40.6 MB；脚本退出码 0（控制台 0 error）。
- 抽帧方式（`review/frames-v5/`）：
  - `fps=1/4` 两张 contact sheet（8s/格 × 40 格，覆盖 0–160s）；
  - 0.5s 细抽帧两段各 20 格：124–134s（余温 → 收尾页 → 再玩一会儿）、133–140.5s（点小船 → 收尾页重开 → 结束）、152–162s（小游戏完成 → 晚安总结 → 谢幕）；
  - `blackdetect(d=0.2, pix_th=0.12)` 全片扫描：仅 0–0.5s 一处（开场淡入）；
  - 另抽查 9 个全分辨率关键帧（封面、火塘认读、描红、篝火、石/人、收尾、小游戏、晚安）。
- 检查项与结论：
  - [x] 封面 / 0–5s：封面卡 + 顶部字幕不遮挡；点“开始玩”后冷清码头、阿糯白气、字灵、HUD、欢迎气泡齐全；
  - [x] 第一次点亮火：认读托盘（先选错→高亮提示→选对）→ 火塘亮 → 阿糯走近坐下 → 描红邀请；
  - [x] 描红「火」：真实鼠标 4 笔逐笔描亮、进度 1→4、“写好啦！更亮啦！”；字幕在卡片下方不遮挡；
  - [x] 第一次水：泉眼出水、阿砾喝水蹦跳；
  - [x] 木 + 火 = 篝火：木牌 token → 拖动 → 篝火升起、阿禾放凳坐下、小满看灯；
  - [x] 可选石 / 人 / 暖：字灵代笔完成；描红遮挡已消除；余温花瓣与“暖洋洋的”收尾页；
  - [x] 收尾：3 秒拉远 + 旁白“小码头，暖了。”+ 收尾横幅（再玩一会儿/保存/结束/认识「暖」吗？）；
  - [x] 再玩一会儿：点角色气泡、点小船；“点小船”字幕不再压住重开的收尾卡；
  - [x] 小游戏与晚安：3 盏灯笼字居中、提示区一行居中、底部字幕不压卡片；总结页 7 字/4 描/4 居民齐全；
  - [x] 无 UI 遮挡/错位/花屏/跳变黑帧（全片仅开头 0–0.5s 淡入）；字幕全程清晰可读；五版细抽帧确认清空字幕时原地淡出，不再压住卡片标题，点小船字幕在收尾卡打开前已消失；
  - [x] 录像来自**最终构建**（`pnpm build` 产物 + `vite preview`），无控制台 error（脚本退出码 0）。
- 最终结果：**160.3s / 1600×900 / 30fps / H.264 / +faststart / 40.6MB**（落在 90–180s 目标区间）。

### 4.3 录屏脚本（可复现）

`tools/record-demo.mjs`：Playwright `recordVideo`（1600×900）→ `ffmpeg -vf "fps=30,format=yuv420p" -c:v libx264 -preset slow -crf 19 -profile:v high -movflags +faststart -an`；ffprobe 校验分辨率/帧率/编码/时长（不在 90–180s 区间会退出码 1）；字幕与手绘指针仅在录屏会话通过 `page.evaluate` 注入，不进入 `src/` 或构建产物。

> 备注：录屏无音轨（按任务允许“无音轨或加自制音轨均可”）；游戏内音频为 WebAudio 实时合成 + 离线合成念白，已在 e2e 中验证 `audio unlocked = true`，但**未做真人盲听**。

---

## 结论与仍待真实验证的事项

- 自动化自检（单测 55、内容 lint 0 error、e2e、性能、截图、录屏抽帧）全部通过；多轮发现并修复的问题见上（R0-01…R4-xx）。
- **没有被自检替代的**：5 个 6–8 岁孩子的真实玩测（G3）、真人语文教师审校、念白人工盲听、iPad / 中端 Android 真机性能。它们列在 `docs/risk-register.md` 与 `docs/01-vertical-slice.md` 的未勾 DoD 项里，是下一步的硬前置。
