#!/usr/bin/env bash
# 生成全部单字念白与提示短句（原创合成音，无外部下载）。
# 依赖：macOS 自带 `say`（Tingting 普通话语音）+ ffmpeg（libmp3lame）。
# 输出：public/assets/audio/voice/*.mp3（运行时由 vite 虚拟模块内联为 data URI）。
# 许可/来源记录在 public/assets/provenance.csv，生成日期见 git 历史。
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="public/assets/audio/voice"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

VOICE="${CAMPFIRE_TTS_VOICE:-Tingting}"

# name|text|rate
LINES=(
  "char_huo|火。|105"
  "char_shui|水。|105"
  "char_mu|木。|105"
  "char_shi|石。|105"
  "char_deng|灯。|105"
  "char_ren|人。|105"
  "char_nuan|暖。|105"
  "quiz_huo|找一找，哪个字是火？|150"
  "quiz_shui|找一找，哪个字是水？|150"
  "quiz_mu|找一找，哪个字是木？|150"
  "quiz_shi|找一找，哪个字是石？|150"
  "quiz_deng|找一找，哪个字是灯？|150"
  "quiz_ren|找一找，哪个字是人？|150"
  "quiz_nuan|找一找，哪个字是暖？|150"
  "trace_invite|描一描，让它更亮。|150"
  "welcome|小码头好冷呀，我们帮帮他们吧。|150"
  "ending|小码头，暖了。|135"
  "minigame|走之前，帮小满找回三个字吧。|150"
  "thanks|谢谢你，小满记住啦。|150"
)

for line in "${LINES[@]}"; do
  IFS='|' read -r name text rate <<<"$line"
  say -v "$VOICE" -r "$rate" -o "$TMP/$name.aiff" "$text"
  ffmpeg -hide_banner -loglevel error -y -i "$TMP/$name.aiff" \
    -af "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03:stop_periods=1:stop_duration=0.06:stop_threshold=-48dB,loudnorm=I=-17:TP=-1.5:LRA=7" \
    -ac 1 -ar 24000 -codec:a libmp3lame -b:a 48k "$OUT/$name.mp3"
done

echo "generated $(ls "$OUT"/*.mp3 | wc -l | tr -d ' ') clips -> $OUT"
du -sh "$OUT"
