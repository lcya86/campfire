# 内容台账（Content Tracker）

> 版本：v0.1（2026-12-25）｜负责人：内容（AI 小组）｜状态：7 字已入库并通过 `pnpm lint:content`（0 error）
> 规则：`content/` 是唯一真源；代码不 hardcode 字与文案。**所有 `reviewedBy` 目前为 null——真人语文教师审校是真实孩子测试前的硬前置。**

---

## 1. 字表（7 / 7 字，来源=原创手工，许可=CC0-1.0）

| 字 | 拼音 | 字义短句（儿童版） | 例词（原创） | 例句（原创） | 笔画 | 笔顺路径 | 角色 | 认读选项 | 念白 | 来源 / 许可 | 教师审校 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 火 | huǒ | 会发光、会发热的火苗 | 火苗 / 灯火 / 篝火 | 火塘亮了，阿糯不冷了。 | 4 | 原创 4 条 | core：点亮火塘 | 水 / **火** | char_huo / quiz_huo | original / CC0-1.0 | 待审 |
| 水 | shuǐ | 会流动、能解渴的水 | 泉水 / 水花 / 喝水 | 泉眼出水了，阿砾喝个饱。 | 4 | 原创 4 条 | core：泉眼出水 | 火 / **水** | char_shui / quiz_shui | original / CC0-1.0 | 待审 |
| 木 | mù | 树和木头，能烧火，也能做小凳子 | 木头 / 木凳 / 木料 | 添一块木料，篝火更旺了。 | 4 | 原创 4 条 | core：木料（与火组合） | 水 / **木** | char_mu / quiz_mu | original / CC0-1.0 | 待审 |
| 石 | shí | 硬硬的石头，能铺路，也能垒灶 | 石头 / 石板 / 石灯 | 石径铺好了，石灯也亮了。 | 5 | 原创 5 条 | optional：石径 + 石灯 | 木 / **石** | char_shi / quiz_shi | original / CC0-1.0 | 待审 |
| 灯 | dēng | 天黑时照亮地方的灯 | 码头灯 / 灯笼 / 灯火 | 码头灯亮了，小满笑了。 | 6 | 原创 6 条 | ending：点亮码头灯 | 火 / **灯** / 人 | char_deng / quiz_deng | original / CC0-1.0 | 待审 |
| 人 | rén | 你、我、他，都是人 | 大人 / 小人 / 家人 | 大家围在一起，真暖和。 | 2 | 原创 2 条 | bonus：纸人 / 彩旗 | **人** / 木 / 灯 | char_ren / quiz_ren | original / CC0-1.0 | 待审 |
| 暖 | nuǎn | 不冷了，心里也暖暖的 | 暖和 / 温暖 / 暖洋洋 | 小码头暖了，大家都不想走。 | 13 | 原创 13 条 | ending 彩蛋：余温 | 冷 / **暖** / 暗 | char_nuan / quiz_nuan | original / CC0-1.0 | 待审 |

- 笔画合计 **38 条**，全部为 `0–100` 方框内的原创折线中心线（`content/chars.json#strokes`），只作描红引导；**未使用 Arphic / Make Me a Hanzi / hanzi-writer-data 或任何第三方笔画数据/字体轮廓提取**。
- 干扰字池 `glyphPool`：冷、暗、山、田、鸟（仅作认读干扰/小游戏备选，不在场景中教学）。
- 认读正确位置已打散：火第 2 位、水第 2 位、木第 2 位、石第 2 位、灯第 2 位（共 3 项）、人第 1 位、暖第 2 位（共 3 项）。
- 笔画数按通用规范笔顺核对（火 4、水 4、木 4、石 5、灯 6、人 2、暖 13）；**笔顺路径与系统楷体字形的一致性需要教师目视核对**（已列入待审项）。

### 逐字“遇见 → 做 → 改变 → 再遇到”
| 字 | 在哪里遇见 | 孩子做什么 | 改变了什么 | 下次在哪里再遇到 |
|---|---|---|---|---|
| 火 | 火塘（字灵 + 脉冲环） | 听音选字（2 选 1）；可选描红 | 火塘点亮 → 阿糯坐下烤手；描红 → 火更亮更大 | 篝火（木+火）、码头灯（灯字左边是火）、小纸人彩旗 |
| 水 | 泉眼（干石盆） | 听音选字；可选描红 | 泉眼出水、石盆蓄水 → 阿砾喝水蹦跳；描红 → 水虹闪光 | 阿砾的水桶、结尾念白“泉水” |
| 木 | 木料架（空白木牌） | 听音选字；可选描红；拖/点木料到火塘 | 木牌变色、木料可拿 → 与火组成篝火；描红 → 篝火更旺 | 篝火、阿禾的小木凳 |
| 石 | 岸边石堆（泉眼出水后出现） | 听音选字；可选描红 | 铺石径；描红 → 点亮小石灯 | 石径、石灯、码头入口 |
| 灯 | 码头灯（篝火后解锁） | 听音选字；可选描红 | 码头灯亮 → 收尾 3 秒拉远；描红 → 灯上亮星 + 双圈光晕 | 小满的纸灯笼、收尾横幅 |
| 人 | 木箱上的小纸人（篝火后出现） | 听音选字；可选描红 | 四个小纸人手拉手；描红 → 纸人彩旗挂满码头 | 彩旗上的四个纸人、总结页“帮到的居民” |
| 暖 | 收尾横幅上的“认识「暖」吗？” | 听音选字（3 选 1）；可选描红 / 字灵代笔（13 画） | 余温：花瓣飘落 + “暖暖的，不想走啦。” + 横幅“暖洋洋的” | 收尾旁白“小码头，暖了。” |

## 2. 角色与台词

| 居民 | 小传（≤40 字） | 台词组（key / 条件 / 句数） | 念白音高 | 审校 |
|---|---|---|---|---|
| 阿糯 | 圆滚滚、怕冷，说话慢吞吞；有了火就挪不动步。 | cold（未点火，2 句）/ fire（火亮，2 句）/ campfire（篝火，2 句）/ lamp（灯亮，2 句）+ bubbles：welcome / fire | 300±70Hz | 待审 |
| 阿砾 | 抱着空水桶，渴得没力气；喝饱了会蹦得老高。 | dry（口渴，2 句）/ post（水出，2 句）/ campfire（2 句）/ lamp（2 句）+ bubbles：water / stones | 360±90Hz | 待审 |
| 小满 | 捧着纸灯笼的小姑娘，一心想把码头灯点亮。 | wait（2 句）/ campfire（2 句）/ lamp（2 句）+ bubbles：lampLocked（2 句）/ dolls / lampLit | 430±100Hz | 待审 |
| 阿禾 | 搬着小木凳，想找个暖和的地方坐下哼歌。 | wait（2 句）/ campfire（2 句）/ lamp（2 句）+ bubbles：woodReady（2 句）/ campfire / stoneLantern / afterglow | 260±70Hz | 待审 |

补充气泡（`chapters.json#bubbles`）：fire / water / stones / stoneLantern / dolls / bunting / afterglow / welcome / lampLocked / woodReady / campfire / lampLit。全部 ≤14 字、适龄、无 scary words（lint 校验）。

## 3. 收尾与文本长度

| 文本 | 值 | 长度 | 规则 |
|---|---|---|---|
| 收尾旁白 | 小码头，暖了。 | 6 字 | ≤12 字 ✓（lint） |
| 余温旁白 | 暖暖的，不想走啦。 | 9 字 | ≤12 字 ✓ |
| 标题 | 小码头 | 3 字 | — |
| HUD 目标 | 5 句（10–14 字）+ 兜底句 | — | 图标 + 居民需求牌 + 字灵冗余，不依赖读字 |
| 小游戏 | 帮小满找回字 / 3 轮（火、水、木，各 3 选项） | — | 非考试：无计时、无分数、错 2 次只剩正确、可跳过 |

## 4. 音频清单（来源与许可，详见 `public/assets/provenance.csv`）

| 类别 | 内容 | 生成方式 | 许可 | 审校 |
|---|---|---|---|---|
| 音乐 | cold（62bpm，32 步循环）+ warm（84bpm，32 步循环），旋律/和弦/音阶写在 `content/audio.json#music` | WebAudio 振荡器实时合成（`src/audio/engine.ts`） | CC0-1.0（原创） | 自检盲听待真人 |
| 环境 | wind / sea / fire / water | 滤波噪声实时合成 | CC0-1.0（原创） | 同上 |
| SFX | 20 个（见 `content/audio.json#sfx`） | 振荡器/噪声实时合成 | CC0-1.0（原创） | 同上 |
| 单字念白 | char_huo / shui / mu / shi / deng / ren / nuan（7 条，0.34–0.49s） | macOS `say -v Tingting` 离线合成 + ffmpeg 响度归一（`scripts/gen-voice.sh`） | CC0-1.0（合成输出，无第三方素材） | **待人工审听**；正式版建议真人/审听录音替换 |
| 提示短句 | quiz_×7 / trace_invite / welcome / ending / minigame / thanks（12 条，0.83–1.70s） | 同上 | 同上 | 同上 |

- 合计 19 条 mp3，约 128KB；由 Vite 虚拟模块 `virtual:voice-clips` 内联为 data URI；运行时零网络请求。
- 不使用浏览器 `speechSynthesis`；不引用任何现成旋律/采样；不下载外部音频。

## 5. 新增 1 个字的流程（目标 ≤30 分钟，含审校；切片阶段待实测）

1. 在 `content/chars.json` 的 `chars` 追加一条：id / 字 / 拼音 / 字义短句（4–24 字）/ 例词 2–3 个 / 例句（6–18 字）/ 提示 / `strokeCount` / 原创 `strokes`（0–100 折线，2–6 点/笔）/ role / picture / accent / `quizOptions`（2–3 个，含正确字）/ voice / quizVoice / 来源与许可。
2. 跑 `bash scripts/gen-voice.sh` 生成单字与提示两条念白（脚本里加两行）；在 `content/audio.json#voices` 登记；在 `public/assets/provenance.csv` 追加两行。
3. 在 `content/chapters.json`：加一个 hotspot（或复用为 bonus 卡片入口）、在 `goals`/`bubbles`/`minigame.rounds`（如需）引用；`content/things.json` 加对应事物；`content/strings.json` 加必要文案 key。
4. `src/core/rules.ts`：在 `canRecognize` / `recognize` / `traceDone` 加该字的效果与解锁条件（如需），在 `CHAR_IDS` / `CHAR_GLYPHS` 注册。
5. 跑 `pnpm lint:content`、`pnpm test`、`pnpm e2e`；截图核对新字形与描红路径；记录耗时。
6. **教师审校**：核对音/形/义/例/笔顺路径 → 把 `reviewStatus` 改为 `teacher-reviewed`，填 `reviewedBy` / `reviewedAt`（字段可扩展）。

## 6. 审核与许可状态

- ✅ 原创：全部字义/例词/例句/台词/提示由本项目撰写，未抄《新华字典》《现代汉语词典》/教材词表；无第三方图片/字体/图标/音频。
- ✅ 许可：代码/内容/美术/音频均 CC0-1.0 或原创声明；系统字体仅调用不打包（OS 厂商内置，不随项目分发）。
- ⚠️ **待办（硬前置）**：7 字 + 4 角色台词 + 19 条念白的人工语文教师审校与盲听；在完成前，内容 lint 会持续输出 7 条 `char.review.pending` 提示（0 error），README 与总结均如实标注“未经教师审校”。
- ⚠️ 念白为合成占位（Tingting）；请以真实孩子的听辨反馈决定是否换真人录音/增加语速控制。
