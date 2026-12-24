#!/bin/bash
# Build the 1200x630 Open Graph preview card for zavrel.vercel.app
# Style: soft pink greeting card with floating hearts and sparkles.
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cd "$WORK"

SERIF=/usr/share/fonts/liberation/LiberationSerif-Regular.ttf
SERIF_I=/usr/share/fonts/liberation/LiberationSerif-Italic.ttf
SYM=/usr/share/fonts/noto/NotoSansSymbols2-Regular.ttf

# 1. Soft diagonal pink gradient
magick -size 1200x630 -define gradient:angle=120 \
  gradient:'#fff7fa-#ffd6e5' bg.png

# 2. Warm white glow behind the centre
magick -size 1200x630 radial-gradient:'#ffffffd0-#ffffff00' glow.png
magick bg.png glow.png -gravity Center -geometry +0-40 -composite bg.png

# 3. Scattered hearts + sparkles (low opacity, behind text)
magick -size 1200x630 xc:none -font $SYM -gravity NorthWest \
  -fill '#e78aab70' -pointsize 62 -annotate +100+130 "♡" \
  -pointsize 54 -annotate +1035+430 "♡" \
  -fill '#dd7a9d60' -pointsize 44 -annotate +95+445 "♥" \
  -pointsize 52 -annotate +1055+125 "♥" \
  -fill '#e78aab4d' -pointsize 34 -annotate +175+85 "♥" \
  -pointsize 36 -annotate +985+530 "♥" \
  -fill '#f0a8c299' -pointsize 46 -annotate +145+525 "♡" \
  -pointsize 40 -annotate +1090+290 "♡" \
  -fill '#ffffffcc' -pointsize 40 -annotate +245+115 "✦" \
  -pointsize 30 -annotate +955+105 "✦" \
  -pointsize 34 -annotate +215+415 "✧" \
  -pointsize 26 -annotate +1005+415 "✦" \
  -fill '#ffffff99' -pointsize 30 -annotate +300+515 "✦" \
  -pointsize 28 -annotate +860+175 "✧" \
  decor.png
magick bg.png decor.png -composite bg.png

# 4. Ornamental double frame
magick bg.png \
  -fill none -stroke '#e78aab' -strokewidth 3 \
  -draw "roundrectangle 30,30 1170,600 22,22" \
  -stroke '#f5c2d4' -strokewidth 1.5 \
  -draw "roundrectangle 46,46 1154,584 14,14" \
  bg.png

# 5. Text: shadow copy (offset, soft) + main text, one layer each
render_text() { # $1 = color, $2 = dx, $3 = dy, $4 = outfile
  magick -size 1200x630 xc:none -font $SYM -kerning 0 \
    -fill "$1" -gravity NorthWest -geometry +${2}+${3} -pointsize 46 -annotate +581+78 "♥" \
    -gravity North -geometry +${2}+${3} \
    -font $SERIF_I -kerning 3 -pointsize 102 -annotate +0+150 "For Nati" \
    -font $SERIF -kerning 0 -pointsize 33 -annotate +0+285 "A few little things, just for you." \
    -font $SERIF_I -pointsize 26 -annotate +0+495 "With love, fabi" \
    "$4"
}
render_text '#8e3a5c33' 3 5 text_shadow.png
render_text '#8e3a5c' 0 0 text.png

magick bg.png text_shadow.png -composite bg.png
magick bg.png text.png -composite bg.png

# 6. Heart after the signature (Liberation has no U+2661)
magick -size 40x40 xc:none -font $SYM -pointsize 24 -fill '#c07a95' \
  -gravity West -annotate +0+0 "♡" sig_heart.png
magick bg.png sig_heart.png -gravity NorthWest -geometry +687+499 -composite bg.png

# 7. Divider: line - sparkle - line under the subtitle
magick bg.png \
  -stroke '#e78aab' -strokewidth 2 -fill none \
  -draw "line 430,370 565,370" \
  -draw "line 635,370 770,370" \
  bg.png
magick -size 44x44 xc:none -font $SYM -pointsize 34 -fill '#e78aab' \
  -gravity Center -annotate +0+0 "✦" spark.png
magick bg.png spark.png -gravity NorthWest -geometry +578+348 -composite bg.png

# 8. Gentle vignette
magick -size 1200x630 radial-gradient:'#00000000-#8e3a5c1f' vig.png
magick bg.png vig.png -composite bg.png

OUT="${OUT:-$SCRIPT_DIR/og.png}"
magick bg.png -depth 8 -strip -define png:compression-level=9 -quality 92 "$OUT"
magick identify "$OUT"
