# 篝火计划 · 小码头（Project Campfire — Vertical Slice v0.1）

> 给 6–8 岁、刚上小学的孩子：在冷清但可爱的小码头上，认出/描出几个汉字，岛上的居民就能用这些字代表的东西——火、水、木、灯——把日子过暖。
> **手绘 2.5D 立体绘本 · 认读可用 + 描红升级 · 免费完整 v1 方向 · 无广告 / 无内购 / 无账号 / 无外网请求。**

- 项目代号：篝火计划 / Project Campfire；正式名待用户定
- 旧项目 `hanzi-island @ 8b0fcc6` 停在原地只读参考；本仓库从空仓库开始，**未复用旧代码 / 生成数据 / 素材**，未使用 Arphic / hanzi-writer-data 等第三方笔画数据
- 本仓库 = **独立的 git 仓库**（默认分支 `main`，本地提交，无远端）

---

## 1. 现状（2026-12-25，v0.1）

| 项 | 状态 |
|---|---|
| 可玩 Vertical Slice（15–20 分钟） | ✅ 1 个码头、4 个居民（阿糯/阿砾/小满/阿禾）、7 个字（火/水/木/石 + 灯/人/暖） |
| 两条需求链 + 一次组合 | ✅ 冷→火（点亮火塘）、渴→水（泉眼出水）、木+火=篝火（先木后火也成立） |
| 学习门槛 2C | ✅ 认读即用；描红完成是升级（火更亮 / 水虹 / 石灯 / 纸人彩旗 / 余温花瓣）；字灵代笔/跳过，不拦着玩 |
| 收尾与彩蛋 | ✅ 认「灯」→ 3 秒镜头拉远 + 旁白「小码头，暖了。」→ 再玩一会儿/保存/结束 + 「暖」彩蛋 |
| 收尾 3 字小游戏 | ✅ 「帮小满找回字」3 盏灯笼（火/水/木），非考试、可跳过 → 晚安总结 |
| 手绘 2.5D 立体绘本观感 | ✅ Canvas 2D 预烘焙冷/暖两层实时交叉淡入 + 手绘墨线/水彩/纸纹 + 火/烟/光尘/萤火/花瓣/水面波光 |
| 原创音频 | ✅ WebAudio 实时合成：冷/暖两层音乐 + 4 层环境 + 20 个 SFX + 角色咿呀；19 条离线合成念白（macOS `say`，内联 data URI） |
| 极简 UI / 触控 ≥64px / 本地存档 | ✅ 开始页、HUD（当前目标/声音/暂停）、认读托盘、描红邀请、描红、顶部收尾横幅、小游戏、晚安总结、暂停+清档 |
| 自动化 | ✅ 55 单测（vitest）、内容 lint 0 error、e2e 核心路径、性能基线、多轮截图/录屏自检 |
| 单文件 / 离线 | ✅ `pnpm build`（静态站）+ `pnpm build:single`（单个 HTML，双击 `file://` 可玩） |
| **真实孩子玩测** | ❌ **未做**（G3 未验证；`docs/playtest-protocol.md` 已备好） |
| **真人语文教师审校 / 念白盲听** | ❌ **未做**（内容 100% 原创来源，但 `reviewedBy=null`，真实孩子测试前必须完成） |
| **真机（iPad / 中端 Android）性能** | ❌ 未测（仅桌面无头 Chrome 基线） |

### 自检结论（2026-12-25，交付前）

- `pnpm test` **55/55** 通过；`pnpm lint:content` **0 error**（7 条“待教师审校”warning）；`pnpm e2e` **4/4** 通过（核心路径、刷新续玩/清档、iPad 1024×768 触控 ≥64px、禁用 WebGL；控制台 0 error）；`pnpm perf:check` **12/12** 达标（详见 `docs/perf-baseline.md`，无头软件光栅基线）；`node tools/verify-single.mjs`：单文件 339KB 以 `file://` 离线打开、外部请求 0。
- 自检共 5 轮（美术定格 → 全流程冒烟 ×2 → 真实构建 e2e/性能/截图 → 录屏抽帧 ×5 次录制），发现并修复约 30 个问题（托盘遮挡、收尾卡错位、描红负索引报错、低帧率、触控 <64px、灯笼字错位、字幕遮挡等），逐条见 `docs/self-review-log.md`。
- 最终试玩录屏：160.3s / 1600×900 / 30fps / H.264，来自最终 `dist` 构建（`deliverables/campfire-vertical-slice-playthrough.mp4`）。

---

## 2. 怎么跑

要求：Node ≥ 20、pnpm ≥ 10（开发时用 Node 24 / pnpm 11；`pnpm-workspace.yaml` 已允许 esbuild 构建脚本）。

```bash
pnpm install
pnpm dev            # 开发服务器 http://127.0.0.1:5173/
pnpm build          # 类型检查 + 生产构建 → dist/
pnpm preview        # 预览 dist → http://127.0.0.1:4173/
pnpm build:single   # 单文件构建 → dist-single/index.html（双击可离线玩）
```

- 无任何外部网络请求 / CDN / 外部字体 / 分析 SDK；念白以 data URI 内联在 JS 中；只调用设备系统字体（楷体/苹方/幼圆等）。
- 首次进入是封面 +「开始玩」；点击即解锁声音。左上「现在 …」是当前小目标，右上声音/暂停（64px）。
- 操作：鼠标 / 触屏。点发光互动点、点居民（说话；若是当前目标居民会帮你打开下一步）、拖或点木料到火塘、点小船、在描红卡上按住描写；`✕`/「先不描了」随时可退。

## 3. 怎么玩（15 分钟流程）

1. **0–30s**：冷冷的小码头，阿糯缩着发抖、哈白气；火塘上方有字灵在等（脉冲虚线环 + 阿糯头顶的“冷”小牌 + HUD 目标）。
2. **火**：点火塘（或点阿糯）→ 听「找一找，哪个字是火？」→ 在 2 张字卡里选「火」→ 火塘亮、阿糯坐下烤手、音乐变暖。随后可「描一描「火」」让火更亮（或「先这样，继续玩」）。
3. **水**：点泉眼（或点阿砾）→ 选「水」→ 泉眼出水、阿砾跑来喝水、蹦两下。
4. **木 + 火 = 篝火**：点木料架 → 选「木」→ 得到带「木」字牌的木料 → 拖到火塘边（或点一下木料，再点火塘）→ 篝火升起、阿禾放凳坐下哼歌、小满抬头看灯。
5. **可选**：石堆（水出后出现）→ 认「石」铺石径、描「石」点亮石灯；木箱上的小纸人（篝火后出现）→ 认「人」摆纸人、描「人」挂纸人彩旗。
6. **灯火收尾**：点码头灯 → 选「灯」→ 灯亮、3 秒镜头拉远、旁白「小码头，暖了。」→ 顶部横幅：**再玩一会儿 / 保存 / 结束** +「认识「暖」吗？」（认+描「暖」→ 余温花瓣与“暖暖的，不想走啦。”）。
7. **结束**：帮小满找回 3 个字（火/水/木，3 盏灯笼）→ 晚安总结（认出的字 / 描过的字 / 帮到的居民）→ 再玩一会儿 / 清空存档重新开始。
8. 随时可暂停（右上「Ⅱ」）：继续玩 / 重新开始 / 清空存档（二次确认）。存档自动保存到 `localStorage`（`campfire.save` + 备份 `campfire.save.bak`），刷新后可「继续玩」。

**认读提示规则（无失败）**：选错只轻晃 + 自动重听；错 1 次正确项高亮；错 2 次只剩正确项可点；右上 `✕` 可“先不找”。
**描红规则（无评分）**：大容差、可乱序、点/短撇可点一下、每笔抬起保留进度；「字灵帮我写」一键补齐，同样算升级。

## 4. 怎么测

```bash
pnpm typecheck        # tsc --noEmit
pnpm test             # vitest：core 规则 / 描红 / 存档迁移 / 内容 lint / 工程护栏（55 例）
pnpm lint:content     # 内容台账 lint（0 error；7 条“待教师审校”warning 为如实提醒）
pnpm e2e              # Playwright：核心路径 + 刷新续玩 + iPad 横屏 + 控制台 0 error（需先 pnpm build）
pnpm perf:check       # 性能/首屏/包体基线（需先 pnpm build；输出 JSON 并写入 docs/perf-baseline.md）
pnpm shots            # 关键画面截图（首屏、认读、描红、篝火、收尾、总结、平板视口…）→ ../deliverables/key-shots/
pnpm record           # 录制真实最终构建的试玩 MP4（需先 pnpm build；→ ../deliverables/campfire-vertical-slice-playthrough.mp4）
node tools/verify-single.mjs   # 校验 dist-single/index.html 以 file:// 离线打开、零外部请求、能点亮火塘（先 pnpm build:single）
```

- e2e 自带 `webServer`（`pnpm build && pnpm preview`，127.0.0.1:4173）；perf / shots / record 通过 `tools/preview-server.mjs` 复用或自行启动 `vite preview`（同样需要先 `pnpm build`）。
- 开发期全流程冒烟（逐屏截图，开发服务器）：`node tools/smoke.mjs http://127.0.0.1:5173/ review/smoke`
- 调试接口：浏览器控制台 `window.__campfire`（`getState()`、`getOverlay()`、`getGoal()`、`hotspotClient(id)`、`actorClient(id)`、`logClient()`、`fireClient()`、`getStageDebug()`、`getAudioUnlocked()` 等），只读 + 坐标换算，不修改状态。

## 5. 目录结构

```
campfire/
├── README.md  package.json  pnpm-lock.yaml  pnpm-workspace.yaml  vite.config.ts  tsconfig.json
├── playwright.config.ts  vitest.config.ts  index.html  .gitignore
├── docs/
│   ├── 00-charter.md            # 宪章 v0.2（含 1A+2C+3A+4A+5A）
│   ├── 01-vertical-slice.md     # 切片定义 v0.1 + 实现对照 + 验收表（待孩子玩测）
│   ├── style-bible.md           # 美术/音频方向 12 格 + 色板/光/角色/UI/动效 Do-Don't
│   ├── content-tracker.md       # 内容台账（7 字/台词/音频/审校/新增 1 字流程）
│   ├── risk-register.md         # 风险清单（R1–R16，含切片新增风险）
│   ├── playtest-protocol.md     # 儿童玩测流程（同意/观察/访谈/报告/评审表）
│   ├── perf-baseline.md         # 性能基线（由 pnpm perf:check 生成）
│   └── self-review-log.md       # 自检记录：多轮 问题→修改→证据
├── decisions/DECISIONS.md       # 决策日志（D-001…D-017，含技术/美术取舍）
├── content/                     # 唯一真源（代码不 hardcode 字与文案）
│   ├── chars.json               # 7 字：音/形/义/例词/例句/提示/原创笔顺路径/认读选项/来源/审校状态
│   ├── chapters.json            # 场景/互动点/目标/居民站位与台词/气泡/收尾/小游戏/暖度权重
│   ├── things.json              # 事物与状态（火塘/泉眼/木料架/码头灯/石堆/小纸人/小屋/小船）
│   ├── audio.json               # 念白清单/冷暖两层音乐数据/环境/SFX 清单
│   └── strings.json             # UI 文案（按钮/目标/托盘/描红/收尾/小游戏/总结/暂停/报错）
├── public/assets/
│   ├── audio/voice/*.mp3        # 19 条离线合成念白（macOS say Tingting，见 scripts/gen-voice.sh）
│   └── provenance.csv           # 逐项来源/作者/工具/许可（26 行）
├── art-source/                  # 美术规范/色板/角色设定/评审截图索引（与运行时 assets 分离）
├── src/
│   ├── core/                    # 纯状态（无渲染/DOM/内容依赖，可 Node 单测）
│   │   ├── types.ts  rules.ts  selectors.ts  tracing.ts  save.ts
│   ├── content/                 # schema / loader / lint（浏览器 + Node 共用）
│   ├── render/                  # Canvas 2D 舞台
│   │   ├── palette.ts  draw.ts  background.ts  props.ts  characters.ts  particles.ts  stage.ts
│   ├── ui/                      # DOM 覆盖层 + 描红画布
│   │   ├── styles.css  icons.ts  ui.ts  tracing.ts
│   ├── audio/                   # WebAudio 引擎与合成原语
│   │   ├── synth.ts  engine.ts
│   ├── app/                     # 装配/控制器/存档/入口
│   │   ├── main.ts  controller.ts  storage.ts  preview.ts（开发用视觉预览页）
│   └── assets/                  # 预留（当前运行时无位图/字体资源）
├── tests/
│   ├── unit/                    # rules / tracing / save / content（55 例）
│   └── e2e/slice.spec.ts        # Playwright 核心路径
├── preview.html + src/app/preview.ts   # 开发期视觉预览页（冷/火/篝火/全暖 定格，不进构建）
├── tools/                       # lint-content / perf-check / screenshots / record-demo / verify-single / smoke / shot / preview-server
├── scripts/gen-voice.sh         # 念白生成脚本（可复现）
├── playtests/                   # 真实玩测记录（目前为空，待执行；模板见 docs/playtest-protocol.md）
└── briefs/                      # 给 AI 的小任务 brief（可选）
```

## 6. 关键取舍（详见 `decisions/DECISIONS.md`）

- **渲染 = 原生 Canvas 2D 分层舞台（不选 Three.js）**：手绘质感用路径/渐变/纸纹直接可控；冷/暖两套预烘焙层交叉淡入实现实时冷暖过渡；无 WebGL 依赖、包体小、移动端稳；缺点是无自由镜头（切片与旧项目都不需要）。
- **美术 = 100% 原创代码手绘**（场景/角色/图标/描红路径），零外部图片/字体/图标库；系统字体只调用不打包；`art-source/` 记录规格以便后续画风外援或分层资产交接。
- **音频 = 实时 WebAudio 原创合成 + macOS `say` 离线合成念白（占位）**：不引用现成旋律/采样，不用 `speechSynthesis`，不联网；正式版念白需人工审听/真人替换。
- **字表 7 字**：火/水/木/石 + 灯（收尾）+ 人（彩蛋）+ 暖（收尾彩蛋）；「暖」13 画，字灵代笔同样一键完成。
- **认读即用 + 描红升级**：`recognize()` 与 `traceDone()` 在核心层分离；单测覆盖“不描红也能通关”。
- **流程顺序**：火 → 水 → 木 → 篝火 → 灯 → 收尾；水可随时做，先木后火自动成篝火；点当前目标居民会帮孩子打开下一步；11 秒无操作才给一句提示台词。
- **存档**：v2 schema + v1/v0 迁移 + 备份键 + 损坏回退 + 自愈；透明地记录 `reviewStatus` 待审校。
- **偏差**：按用户指示跳过“先纸面/G1/G2”直接做切片 + 自检；**不声称 G3 通过**，真实孩子玩测与教师审校是下一步硬前置。

## 7. 内容、许可与隐私

- 7 字（火、水、木、石、灯、人、暖）的字义短句、例词、例句、提示、台词全部原创；38 条笔顺路径为原创手工建模（0–100 折线），**不使用 Arphic / Make Me a Hanzi / hanzi-writer-data 或任何第三方笔画/字体轮廓数据**。
- 19 条念白由 `scripts/gen-voice.sh` 用 macOS 内置语音 `Tingting` 离线合成（CC0-1.0 合成输出），**未经真人审听**；`reviewedBy=null`、`reviewStatus=self-edited-awaiting-teacher`。
- 无外链、无 CDN、无统计 SDK、无账号、无云存档；只写一个本地 `localStorage` 键（+ 备份键），暂停面板与总结页可清空。
- 完整逐项来源：`public/assets/provenance.csv`；内容台账：`docs/content-tracker.md`。

## 8. 还没做 / 下一步（按优先级）

1. **真实孩子玩测（G3）**：5 个 6–8 岁（≥1 识字偏少、≥1 写字偏吃力），按 `docs/playtest-protocol.md` 执行；验证 H1（90 秒成功）、H2（点居民直达）、H3（描红升级吸引力）、H4（念白听清）、H5（HUD 文字量）。
2. **真人语文教师审校 + 念白盲听**：音/形/义/例/笔顺路径与楷体字形一致性；根据审听结论决定真人录音替换。
3. **真机实测**：iPad 横屏（Safari）与中端 Android（Chrome）：帧率 ≥30、首屏 ≤5s、触控 64px、热区、发音与音量；必要时按 `docs/risk-register.md` R5 降级。
4. **按玩测结果只改 ≤2 项**：若 C 方案升级无吸引力 → 退回 A；若念白不清楚 → 换录音/图+拼音优先；若点居民直达造成困惑 → 改提示方式。
5. **G3 通过后再扩 v1**：30–40 字 / 3 章 / 1 岛；先把“新增 1 字 ≤30 分钟（含审校）”流程计时跑通；再考虑 PWA、家长 3 分钟本地报告、画师分层资产接入。
6. **可选**：`docs/01-vertical-slice.md` 里列出的未勾 DoD 项逐条补齐（5 人玩测、审校、计时验证、真机、G3 决策）。

## 9. 验证记录入口

- 自动化：`pnpm test`（55 例）、`pnpm lint:content`、`pnpm e2e`、`pnpm perf:check`
- 自检与多轮修复：`docs/self-review-log.md`
- 性能基线：`docs/perf-baseline.md`
- 试玩录屏与关键截图：任务交付目录 `deliverables/`（MP4 90–180s、封面、关键截图）
