#!/bin/sh
# ./build.sh          the program, fast to run      -> out/momark
# ./build.sh dev      the same, fast to build
# ./build.sh check    all tests: of the parts, then of the running program (which opens no window)
set -eu
cd "$(dirname "$0")"
program=out/momark
case "$(uname -s)" in
  # In Git Bash, with LLVM and the C++ tools of Visual Studio. Windows has its own renderer.
  MINGW* | MSYS*) program=out/momark.exe ;;
  *) { [ -x .tools/bin/wgpu-clang ] && grep -q MOMARK_OLD_GRAPHICS_H .tools/include/webgpu/wgpu.h; } || ./setup.sh; export BLOOD_CC="$PWD/.tools/bin/wgpu-clang" ;;
esac
# For any 64-bit processor. Otherwise Blood makes programs for those with AVX2, from 2013 on, and old computers end them
# at the start.
export BLOOD_CPU=generic
mkdir -p out/math out/dictionaries
cp assets/math/* out/math/
cp assets/dictionaries/* out/dictionaries/
case "${1:-}" in
  "") blood build -o $program ;;
  dev) blood build --dev -o $program ;;
  check)
    blood build --dev -o $program
    # Side by side; both must be good.
    blood test & parts=$!
    good=0
    node tests/app.mjs || good=1
    wait $parts || good=1
    exit $good ;;
  *) echo "What is $1?" >&2; exit 1 ;;
esac
