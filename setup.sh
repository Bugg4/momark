#!/bin/sh
# Once, before the first build on Linux: gets the renderer that Blood's windows need, into .tools.
# Blood itself, clang, curl and unzip must be there already.
set -eu
cd "$(dirname "$0")"
version=v29.0.1.1
sum=95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a
[ "$(uname -sm)" = "Linux x86_64" ] || { echo "Only for Linux x86_64." >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL -o "$work/wgpu.zip" "https://github.com/gfx-rs/wgpu-native/releases/download/$version/wgpu-linux-x86_64-release.zip"
echo "$sum  $work/wgpu.zip" | sha256sum -c --quiet
unzip -q "$work/wgpu.zip" -d "$work/wgpu"
mkdir -p .tools/bin .tools/include .tools/lib
cp -r "$work/wgpu/include/webgpu" .tools/include/
cp "$work/wgpu/lib/libwgpu_native.so" .tools/lib/
cat tools/old-graphics.h >> .tools/include/webgpu/wgpu.h
# Blood looks for headers beside its compiler: this one also finds the renderer.
cat > .tools/bin/wgpu-clang <<'W'
#!/bin/sh
# Clang that also finds the renderer in this folder. Made by setup.sh.
prefix="$(dirname "$(dirname "$(readlink -f "$0")")")"
exec clang -DUI_LINUX_HAS_WGPU=1 -I"$prefix/include" -L"$prefix/lib" -Wl,-rpath,'$ORIGIN' -Wl,-rpath,"$prefix/lib" "$@"
W
chmod +x .tools/bin/wgpu-clang
echo "Ready: ./build.sh"
