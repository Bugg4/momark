#!/bin/sh
# Runs out/momark as on a computer of 2007: a processor without AVX, and no graphics card. In a container of Docker,
# because the libraries of the system that builds it may be for new processors only, as those of GitHub's Ubuntu are.
# What was built on a newer system than the one of the container does not start there: it is made for GitHub.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
mkdir "$work/momark"
cp -r "${MOMARK:-out/momark}" out/math out/dictionaries .tools/lib/libwgpu_native.so examples/lighthouse.md examples/lighthouse "$work/momark"
printf 'wait 100\nshot /work/old.png\n' > "$work/steps"
docker run --rm -v "$work:/work" ubuntu:26.04 sh -euc '
  trap "chmod -R a+rwX /work" EXIT
  export DEBIAN_FRONTEND=noninteractive
  { apt-get update -qq
    apt-get install -y -qq --no-install-recommends qemu-user mesa-vulkan-drivers libvulkan1 fonts-dejavu-core fontconfig \
      libwayland-client0 libwayland-cursor0 libxkbcommon0 libxkbcommon-x11-0 libxcb1 libxcb-randr0 libdbus-1-3 libfreetype6 libharfbuzz0b libfontconfig1
  } > /work/install.txt 2>&1 || { tail -20 /work/install.txt; exit 1; }
  cd /work/momark
  MOMARK_USER_DATA=/work/data MOMARK_DARK=0 timeout 120 qemu-x86_64 -cpu phenom -E LD_LIBRARY_PATH=/work/momark \
    ./momark --headless-daemon --script /work/steps lighthouse.md > /work/said.txt 2>&1 || { cat /work/said.txt; echo "It ended badly"; exit 1; }'
if grep 'ui wgpu error' "$work/said.txt"; then exit 1; fi
# An empty window makes a much smaller picture.
size=$(stat -c %s "$work/old.png")
[ "$size" -gt 200000 ] || { echo "The window is empty: $size bytes" >&2; exit 1; }
[ -z "${1:-}" ] || cp "$work/old.png" "$1"
echo "It runs on an old computer"
