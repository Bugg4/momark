#!/bin/sh
# Takes again the pictures of the README, light and dark, with out/momark (./build.sh). It opens no window.
# It needs ImageMagick.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp -r examples/lighthouse.md examples/lighthouse "$work"
mkdir "$work/images"; cp demo/docs/images/lighthouse.png "$work/images"
printf '# The tower\n\n![The lighthouse at dusk](images/lighthouse.png)\n' > "$work/tower.md"
cat > "$work/letter.md" <<'END'
# A letter from the island

The supply boat came this morning, with paper, oil and three sacks of flour. I **recieved** your letter too, and read it twice before lighting the lamp.

Il mare oggi è calmo, ma non so perche il barometro continua a scendere. Un'altra tempesta, forse.
END

# take NAME DOCUMENT CROP: the steps are read from the input
take() {
  cat > "$work/steps"
  for dark in 0 1; do
    [ $dark = 0 ] && name=$1 || name=$1-dark
    # Each time from the beginning: what is drawn on a picture stays.
    rm -rf "$work/data" "$work"/images/*.svg; mkdir "$work/data"; echo '{"language":"en"}' > "$work/data/settings.json"
    { cat "$work/steps"; echo "shot $work/shot.png"; } > "$work/script"
    cp "$work/$2" "$work/kept"
    env -u DISPLAY -u WAYLAND_DISPLAY MOMARK_DARK=$dark MOMARK_USER_DATA="$work/data" out/momark --headless-daemon --script "$work/script" "$work/$2"
    mv "$work/kept" "$work/$2"
    # The sunset has more colours than the others.
    if [ "$1" = pictures ]; then magick "$work/shot.png" -strip -define png:compression-level=9 "docs/$name.png"
    else magick "$work/shot.png" -crop "$3" +repage -strip -colors 255 -define png:compression-level=9 "PNG8:docs/$name.png"; fi
  done
}

take screenshot lighthouse.md 2480x1600+0+0 <<'END'
wait 200
END
take chapters lighthouse.md 2480x1600+0+0 <<'END'
wait 200
go 640
wait 40
END
take commands lighthouse.md 1440x960+510+130 <<'END'
wait 200
key Ctrl+Space
wait 40
type num hea
wait 40
END
take diagrams lighthouse.md 1440x960+560+610 <<'END'
wait 200
click 640 580
wait 60
END
take spelling letter.md 1440x960+560+226 <<'END'
wait 100
right 375 257
END
take pictures tower.md 2480x1600+0+0 <<'END'
wait 200
double 620 450
wait 100
click 125 66
click 343 66
wait 20
drag 235 262 362 322
wait 30
click 159 66
wait 20
drag 600 278 785 410
wait 30
click 229 66
wait 20
click 150 232
wait 30
type The lamp
wait 30
key Escape
wait 30
click 229 66
wait 20
click 800 350
wait 30
type Gulls, not ships
wait 30
key Escape
wait 30
click 1000 700
wait 30
END
