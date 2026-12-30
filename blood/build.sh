#!/bin/sh
# ./build.sh          the program, fast to run      -> out/momark
# ./build.sh dev      the same, fast to build
# ./build.sh check    all tests: of the parts, then of the running program (which opens no window)
set -eu
cd "$(dirname "$0")"
[ -x .tools/bin/wgpu-clang ] || ./setup.sh
export BLOOD_CC="$PWD/.tools/bin/wgpu-clang"
mkdir -p out
case "${1:-}" in
  "") blood build -o out/momark ;;
  dev) blood build --dev -o out/momark ;;
  check) blood build --dev -o out/momark; blood test; node tests/app.mjs ;;
  *) echo "What is $1?" >&2; exit 1 ;;
esac
