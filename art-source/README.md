# art-source · 美术源与规范（不进构建）

> 运行时美术是**代码绘制**（`src/render/*.ts`、`src/ui/icons.ts`）+ 内容数据（`content/chars.json#strokes`），所以这里不放位图源文件；
> 本目录记录“改哪里、按什么规范改、怎么验收”，供画师/外援或后续分层资产接入使用。与 `public/assets/`（运行时导出/念白/provenance）严格分离。

## 1. 规范入口
- 色板与光照：`src/render/palette.ts`（`COLD` / `WARM` 两套，运行时 `mixPalette(warmth)` 插值）；说明见 `docs/style-bible.md` §3–§4。
- 场景绘制：`src/render/background.ts`（`bakeSky` 天空/远山/海；`bakeLand` 陆地/木屋/木料架/火塘/泉眼/栈桥/码头灯；`bakeForeground` 暗角与角落草丛）。
- 角色绘制：`src/render/characters.ts`（阿糯/阿砾/小满/阿禾；`CharPose` 控制坐/走/冷缩/喝/蹦/招手/哼歌/看灯/弹跳）。
- 动态道具/光效：`src/render/props.ts`（火/篝火、泉眼、码头灯、石径/石灯、纸人/彩旗、小船、字灵、提示环、气泡、需求牌、木料 token）。
- 粒子：`src/render/particles.ts`；绘制原语（抖动墨线、水彩晕染、蜡笔排线、纸纹、软光晕）：`src/render/draw.ts`。
- 图标：`src/ui/icons.ts`（原创内联 SVG）。
- 描红路径：`content/chars.json#chars[].strokes`（7 字 38 条，0–100 方框折线中心线，原创手工建模）。

## 2. 角色设定速查
| 角色 | 剪影 | 主色 | 身高（逻辑 px） | 关键道具/动作 |
|---|---|---|---|---|
| 阿糯 | 圆团（2 头身内） | 蜂蜜棉袄 `#f4c468` / 红围巾 `#e2603f` | ~150 | 红围巾、发抖、白气、坐垫、烤手 |
| 阿砾 | 瘦高 + 大桶 | 青蓝雨衣 `#3f8d97` / 黄雨靴 `#f2c14a` | ~162 | 木水桶（空/满）、仰头喝水、蹦跳 |
| 小满 | 小个 + 贝雷帽 | 梅子粉 `#c0527a` / 芥黄帽 `#f0b64a` | ~138 | 小纸灯笼、抬头看灯、招手 |
| 阿禾 | 最高 + 圆眼镜 | 苔绿斗篷 `#7a9854` / 奶油裤 | ~176 | 小木凳、坐下抱膝、哼歌音符 |

## 3. 评审截图索引
- 自检第 1 轮：`review/smoke/**`（开发截图，已 `.gitignore` 之外的本地证据，不进 git）
- 交付关键截图：任务目录 `deliverables/key-shots/`（由 `pnpm shots` 生成）
- 自检记录：`docs/self-review-log.md`

## 4. 如果要换成画师分层资产
1. 背景：冷/暖两套，过扫描 1408×800 逻辑 → 导出 2560×1440 PNG/WebP（或按 1.5× = 2112×1200）；分层为 `sky+far` 与 `land`，另加 `fg`。
2. 角色：每个 512–1024px 高透明 PNG/WebP；至少 idle 2 帧 + 坐 / 冷缩 / 喝 / 蹦 / 招手 / 搬凳 / 哼歌差分。
3. 导出到 `public/assets/art/`，在 `public/assets/provenance.csv` 登记作者/工具/许可/日期，并更新 `docs/style-bible.md`。
4. 在 `Stage.bake()` 里改为加载上述图层；其余（暖度交叉淡入、粒子、命中热区、演出时间轴）不变。
