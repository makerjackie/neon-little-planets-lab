#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/site-dist"
rm -rf "$OUT"
mkdir -p "$OUT/media"

cp "$ROOT/portal/index.html" "$OUT/index.html"
cp -R "$ROOT/media/." "$OUT/media/"

build_planet() {
  local dir="$1"
  local slug="$2"
  echo "=== Building $dir -> /$slug/ ==="
  (
    cd "$ROOT/planets/$dir"
    if [ ! -d node_modules ]; then
      npm ci --silent
    fi
    npx vite build --base="/$slug/" --outDir="$OUT/$slug"
  )
}

build_planet "waiting-harbor" "harbor"
build_planet "xiaomo-ink-planet" "xiaomo"
build_planet "delivery-planet" "delivery"

echo "SITE_DIST_READY: $OUT"
du -sh "$OUT" "$OUT"/*
