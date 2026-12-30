#!/bin/sh
# The film, from nothing: demo/out/momark.mp4. It needs ../build.sh first, node, ffmpeg, ImageMagick, and a copy
# of the source of Bloodshot after its "scripts/bloodshot setup":  BLOODSHOT=~/bloodshot demo/render.sh
set -eu
cd "$(dirname "$0")"
out="$PWD/out"
[ -x "${BLOODSHOT:?where is the source of Bloodshot?}/scripts/bloodshot" ] || { echo "Not in $BLOODSHOT" >&2; exit 1; }
export WGPU_HOME="${WGPU_HOME:-$PWD/../.tools}"
[ "${1:-}" = "film" ] || { node record.mjs; node film.mjs; }
cd "$BLOODSHOT"
# In parts, side by side: each frame is the same whoever makes it. The sound is added at the end.
total=$(./scripts/bloodshot project validate "$out/film.json" | sed 's/.*"frames":\([0-9]*\).*/\1/')
parts=4 list="" k=0
: > "$out/parts.txt"
while [ $k -lt $parts ]; do
  ./scripts/bloodshot project render "$out/film.json" --engine vulkan --from f$((total * k / parts)) --to f$((total * (k + 1) / parts)) -o "$out/part$k.mp4" > "$out/part$k.log" 2>&1 &
  list="$list $!"; echo "file 'part$k.mp4'" >> "$out/parts.txt"; k=$((k + 1))
done
for p in $list; do wait "$p" || { cat "$out"/part*.log >&2; exit 1; }; done
ffmpeg -v error -y -f concat -i "$out/parts.txt" -i "$out/sound.wav" -map 0:v -map 1:a -c:v copy -af loudnorm=I=-18:TP=-1.5:LRA=11 -ar 48000 -c:a aac -b:a 192k -shortest -movflags +faststart "$out/momark.mp4"
rm "$out"/part*.mp4 "$out"/part*.log "$out/parts.txt"
ls -la "$out/momark.mp4"
