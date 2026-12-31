#!/bin/sh
# Takes again from the libraries what MoMark has from them: icons, hyphenation, old symbol fonts.
# macros, the fonts and the sizes that ours must have too.
#   tools/update.sh          with the versions of tools/package.json
#   tools/update.sh latest   with the newest, then `./build.sh check` says if something is different
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = latest ]; then pnpm update --latest; else pnpm install --frozen-lockfile; fi
node generate.mjs
git status --short -- .. | cat
