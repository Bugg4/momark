#!/bin/sh
# Takes again from the libraries what MoMark has from them: icons, hyphenation, and of formulas the signs, the
# macros, the fonts and the sizes that ours must have too; Mermaid whole, that draws the diagrams; and the
# dictionaries of the spell checker.
#   tools/update.sh          with the versions of tools/package.json
#   tools/update.sh latest   with the newest, then `./build.sh check` says if something is different: the rules
#                            of formulas are in src/math, by hand, and may need the same change as in KaTeX
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = latest ]; then pnpm update --latest; else pnpm install --frozen-lockfile; fi
node generate.mjs
node math.mjs
node math-sizes.mjs
node mermaid.mjs
node dictionaries.mjs ${1:-}
git status --short -- .. | cat
