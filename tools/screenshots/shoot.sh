#!/usr/bin/env bash
# Regenerates the README screenshots in images/ from the real webview code (extension.js + media/),
# with images/icon.svg as the previewed file. Needs Node, Microsoft Edge and ImageMagick.
# Run from the repository root in Git Bash: tools/screenshots/shoot.sh
set -euo pipefail
ROOT="$(pwd -W)"
OUT="$(mktemp -d)"; OUTW="$(cd "$OUT" && pwd -W)"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
cp tools/screenshots/scenarios.json "$OUT/"
node tools/screenshots/make-harness.js "$ROOT" "$OUTW"
for f in "$OUT"/*.html; do
  n="$(basename "$f" .html)"
  "$EDGE" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$OUTW/prof-$n" \
    --force-device-scale-factor=2 --window-size=880,560 --virtual-time-budget=3000 \
    --screenshot="$OUTW/$n.png" "file:///$OUTW/$n.html" >/dev/null 2>&1
  # The Edge launcher can return before the screenshot is written.
  for _ in $(seq 60); do [ -s "$OUT/$n.png" ] && break; sleep 0.5; done
  [ -s "$OUT/$n.png" ] || { echo "No screenshot for $n" >&2; exit 1; }
done
sleep 1
magick montage "$OUT"/{checker,white,dark,custom}.png -resize 50% -tile 2x2 -geometry +6+6 \
  -background "#0d1117" "$OUT/grid.png"
magick "$OUT/grid.png" -resize 1320x -strip images/screenshot-backgrounds.png
magick "$OUT/checker-crosshair.png" -resize 1320x -strip images/screenshot-crosshair.png
magick montage "$OUT"/compare-{side,swipe,onion,diff}.png -resize 50% -tile 2x2 -geometry +6+6 \
  -background "#0d1117" "$OUT/compare-grid.png"
magick "$OUT/compare-grid.png" -resize 1320x -strip images/screenshot-compare.png
magick "$OUT/black-zoom-menu.png" -resize 1320x -strip images/screenshot-zoom.png
rm -rf "$OUT"
echo "Updated images/screenshot-*.png"
