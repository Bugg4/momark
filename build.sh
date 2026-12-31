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
  *) [ -x .tools/bin/wgpu-clang ] || ./setup.sh; export BLOOD_CC="$PWD/.tools/bin/wgpu-clang" ;;
esac
# For any 64-bit processor. Otherwise Blood makes programs for those with AVX2, from 2013 on, and old computers end them
# at the start.
export BLOOD_CPU=generic
tools/ui.sh
mkdir -p out
# The version, for the program to say it.
version=$(sed -n 's/^ *version: "\(.*\)"/\1/p' package.blood)
printf '// Written by build.sh: do not edit.\nnamespace momark\n\npub const VERSION: str = "%s"\n' "$version" > out/version
cmp -s out/version src/generated/version.blood || cp out/version src/generated/version.blood
mkdir -p out/math out/dictionaries
cp assets/math/* out/math/
cp assets/dictionaries/* out/dictionaries/
case "${1:-}" in
  "") blood build -o $program ;;
  dev) blood build --dev -o $program ;;
  check)
    blood build --dev -o $program
    # Side by side; all must be good. The last is as on a computer without a graphics card.
    blood test & parts=$!
    MOMARK_DRAWING=processor node tests/app.mjs & drawn=$!
    good=0
    node tests/app.mjs || good=1
    wait $parts || good=1
    wait $drawn || good=1
    exit $good ;;
  *) echo "What is $1?" >&2; exit 1 ;;
esac
