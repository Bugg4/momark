#!/bin/sh
# Runs out/momark as on a computer of 2007: a processor without AVX, and no graphics card. For GitHub, but it works
# on any Linux with qemu-user, Mesa's Vulkan driver for the processor, and libraries for every x86-64: not on an
# Ubuntu of the "amd64v3" kind.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
# Not even a few of them: they may come from a library of the system that is in the program.
new=$(objdump -d out/momark --no-show-raw-insn | awk '$2 ~ /^(v[a-z0-9]+|sarx|shlx|shrx|rorx|andn|bzhi|mulx|movbe|popcnt|lzcnt|pshufb|ptest|round[sp][sd])$/ && $2 !~ /^ver[rw]$/ { n[$2]++ } END { for (i in n) printf "%s ", i }')
[ -z "$new" ] || { echo "It has instructions of newer processors: $new" >&2; exit 1; }
printf 'wait 100\nshot %s/old.png\n' "$work" > "$work/steps"
env -u DISPLAY -u WAYLAND_DISPLAY MOMARK_USER_DATA="$work/data" MOMARK_DARK=0 timeout 120 qemu-x86_64 -cpu phenom -E LD_LIBRARY_PATH="$PWD/.tools/lib" \
  out/momark --headless-daemon --script "$work/steps" "$PWD/examples/lighthouse.md" > "$work/said.txt" 2>&1 || { cat "$work/said.txt"; echo "It ended badly" >&2; exit 1; }
if grep 'ui wgpu error' "$work/said.txt"; then exit 1; fi
# An empty window makes a much smaller picture.
size=$(stat -c %s "$work/old.png")
[ "$size" -gt 200000 ] || { echo "The window is empty: $size bytes" >&2; exit 1; }
[ -z "${1:-}" ] || cp "$work/old.png" "$1"
echo "It runs on an old computer"
