#!/usr/bin/env bash
# Rebuild GrantNorth brand rasters into ../public/brand. See README.md for prerequisites.
set -e; cd "$(dirname "$0")"; B=../public/brand
./fix-signage.sh                                   # scene-crop.jpg -> scene-clean.png (lettering removed)
magick scene-clean.png -quality 88 /tmp/gn-scene.jpg
base64 -w0 /tmp/gn-scene.jpg > /tmp/gn-scene.b64
perl -pe 'BEGIN{local $/; open F,"/tmp/gn-scene.b64"; $d=<F>} s|__SCENE__|data:image/jpeg;base64,$d|' social.svg > /tmp/gn-social.svg
magick -density 96 /tmp/gn-social.svg -resize 1200x630! -background '#102540' -flatten -type TrueColor PNG24:$B/grantnorth-social-v1.png
magick -background none -density 384 $B/grantnorth-icon-v1.svg -resize 32x32 PNG32:$B/grantnorth-icon-32-v1.png
magick -background '#102540' -density 1024 apple-touch.svg -resize 180x180 -flatten PNG24:$B/grantnorth-apple-touch-v1.png
cp $B/grantnorth-icon-v1.svg ../public/favicon.svg   # legacy favicon alias
rm -f scene-clean.png
