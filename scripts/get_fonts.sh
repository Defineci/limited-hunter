#!/bin/sh
# Manrope (SIL Open Font License), taken from its npm package so that no binary has to be committed by hand.
set -e
out="$(cd "$(dirname "$0")/.." && pwd)/extension/fonts"
tmp="$(mktemp -d)"
cd "$tmp"
npm pack --silent @fontsource-variable/manrope@5.2.8 >/dev/null
tar -xzf ./*.tgz
mkdir -p "$out"
for s in latin latin-ext cyrillic; do
  cp "package/files/manrope-$s-wght-normal.woff2" "$out/manrope-$s.woff2"
done
cp package/LICENSE "$out/OFL.txt"
rm -rf "$tmp"
