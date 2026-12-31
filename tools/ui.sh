#!/bin/sh
# Copies Blood's window library, `ui`, into .tools and adds to it what draws without a graphics card, from drawing/.
# ./build.sh calls it: it does something only for another version of Blood, or when drawing/ has changed. Blood wants
# all of the family from one place, so that `ui.*` and `vt`, which need it, are copied too. And `image`, which would not
# open the photos of phones with more than 67 million pixels, not even to make them smaller while it reads them.
set -eu
cd "$(dirname "$0")/.."
root=$PWD
from="$(blood -V) $(cat tools/ui.sh | cksum)"
if [ "$(cat .tools/ui.from 2>/dev/null || true)" != "$from" ]; then
  work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
  mkdir "$work/src"
  cat > "$work/package.blood" <<'P'
Package { name: "copy", version: "0.0.1", deps: [
  Dep { name: "ui", source: .Blood, allow_ffi: true, allow_callbacks: ["blood_ui_live_relayout_cb"] }
  Dep { name: "vt", source: .Blood }
  Dep { name: "image", source: .Blood }
] }
P
  (cd "$work" && blood pkg update > update.txt 2>&1 && blood pkg fetch > fetch.txt 2>&1) || { cat "$work"/*.txt >&2; exit 1; }
  for name in ui ui.authority ui.doc ui.handoff ui.render_plan ui.tokens vt image; do
    at=$(cd "$work" && blood pkg info $name --json | sed -n 's/.*"cache_path":"\([^"]*\)".*/\1/p' | sed 's/\\\\/\//g')
    [ -d "$at" ] || { echo "No $name in the cache of Blood" >&2; exit 1; }
    rm -rf ".tools/$name"; mkdir -p .tools; cp -r "$at" ".tools/$name"; chmod -R u+w ".tools/$name"
    # Not its tests, and not what only they need. What is not copied comes from Blood as before.
    find ".tools/$name" -name '*_tests.blood' -exec rm {} +
    sed -E -e '/^ *test_deps: \[.*\]$/d' -e '/name: "ui/!s/Dep \{ name: "([a-z_.]+)" \}/Dep { name: "\1", source: .Blood }/' \
      -e 's|"linux/wgpu_linux.c"|"linux/drawing_linux.c"|; s|"win/d3d12_win.c"|"win/drawing_win.c"|' \
      -e 's|c_flags: \["-std=c23", "-I|c_flags: ["-std=c23", "-O2", "-I|; s|c_flags: \["-std=c23", "-DWIN32|c_flags: ["-std=c23", "-O2", "-DWIN32|' \
      ".tools/$name/package.blood" > "$work/changed"
    cp "$work/changed" ".tools/$name/package.blood"
  done
  grep -q drawing_linux.c .tools/ui/package.blood && grep -q drawing_win.c .tools/ui/package.blood || { echo "ui has changed: look at tools/ui.sh" >&2; exit 1; }
  parse=.tools/image/jpeg/parse.blood
  sed 's|let _ = image.pixel_bytes(frame.meta.w, frame.meta.h, caps.max_pixels)?|let _ = image.pixel_bytes(ceil_div(frame.meta.w * scale, 8), ceil_div(frame.meta.h * scale, 8), caps.max_pixels)?|' $parse > "$work/changed"
  grep -q 'frame.meta.w \* scale, 8' "$work/changed" || { echo "image has changed: look at tools/ui.sh" >&2; exit 1; }
  cp "$work/changed" $parse
  echo "$from" > .tools/ui.from
fi
put() { cmp -s "$1" "$2" || cp "$1" "$2"; }
put "$root/drawing/soft.h" .tools/ui/linux/soft.h
put "$root/drawing/soft.h" .tools/ui/win/soft.h
put "$root/drawing/linux.c" .tools/ui/linux/drawing_linux.c
put "$root/drawing/windows.c" .tools/ui/win/drawing_win.c
