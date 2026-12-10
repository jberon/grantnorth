#!/usr/bin/env bash
# Removes malformed AI storefront lettering from scene-crop.jpg (492x630).
# In each small sign rectangle, only light letter pixels are replaced with the
# surrounding sign colour, leaving blank signboards. Output: scene-clean.png
set -e; cd "$(dirname "$0")"
cp scene-crop.jpg /tmp/gn-scene.png
# WxH+X+Y : APOTHECARY, CAFE, BOOKSHOP, upper-street signs x3, bus destination
for r in 46x26+70+362 18x10+131+335 30x16+173+309 32x12+210+286 20x12+248+272 14x9+272+259 52x11+355+367; do
  x=$(echo $r | cut -d+ -f2); y=$(echo $r | cut -d+ -f3)
  magick /tmp/gn-scene.png \
    \( /tmp/gn-scene.png -crop "$r" +repage \) \
    \( /tmp/gn-scene.png -crop "$r" +repage -statistic Minimum 5x5 -statistic Median 5x5 \) \
    \( /tmp/gn-scene.png -crop "$r" +repage -colorspace Gray -threshold 52% -morphology Dilate Disk:1 \) \
    -delete 0 -composite \
    /tmp/gn-scene.png +swap -geometry +$x+$y -composite /tmp/gn-scene.png
done
mv /tmp/gn-scene.png scene-clean.png
