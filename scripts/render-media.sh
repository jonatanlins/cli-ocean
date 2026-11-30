#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

CAST_FILE="/tmp/cli-ocean-demo.cast"
RAW_GIF="/tmp/agg-raw.gif"

cleanup() {
  rm -f "$CAST_FILE" "$RAW_GIF"
}
trap cleanup EXIT

if command -v agg >/dev/null 2>&1; then
  AGG_CMD=(agg)
else
  AGG_CMD=(nix run nixpkgs#asciinema-agg --)
fi

echo "1/4 Generating 24 FPS asciinema stream..."
node scripts/record-demo.mjs "$CAST_FILE"

echo "2/4 Rendering TrueColor frames with agg..."
"${AGG_CMD[@]}" \
  --text-font-family "JetBrainsMono Nerd Font,DejaVu Sans Mono" \
  --font-size 14 \
  --line-height 1.0 \
  --theme github-dark \
  --fps-cap 24 \
  --last-frame-duration 0.1 \
  "$CAST_FILE" "$RAW_GIF"

echo "3/4 Encoding assets/demo.mp4 (H.264, 24 FPS)..."
ffmpeg -y -i "$RAW_GIF" \
  -movflags +faststart \
  -pix_fmt yuv420p \
  -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" \
  -c:v libx264 -crf 18 \
  assets/demo.mp4

echo "4/4 Encoding optimized assets/demo.gif (800px, 12 FPS)..."
ffmpeg -y -i assets/demo.mp4 \
  -vf "fps=12,scale=800:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=160:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=2" \
  assets/demo.gif

if [[ "${1:-}" == "--social" ]]; then
  echo "Generating assets/social-preview.png (1280x640)..."
  if command -v vhs >/dev/null 2>&1; then
    vhs scripts/social-preview.tape
  else
    nix run nixpkgs#vhs -- scripts/social-preview.tape
  fi
fi

echo "Done:"
ls -lh assets/
