#!/usr/bin/env bash
# Packages this extension into dist/ for easier installation:
#   - dist/op-my-page-extension.zip  -> Chrome/Edge (drag onto chrome://extensions
#     with Developer mode on, or upload to a store's developer dashboard)
#   - dist/op-my-page-extension.xpi  -> Firefox (same contents, .xpi extension;
#     pick this single file in "Load Temporary Add-on" instead of digging for
#     manifest.json - still unsigned, so it's NOT a permanent double-click
#     install, see README "Easy install" section for why)
#
# No network access, no external tools beyond `zip` - safe to run offline.
set -euo pipefail
cd "$(dirname "$0")"

DIST=dist
NAME=op-my-page-extension
rm -rf "$DIST"
mkdir -p "$DIST"

zip -r -q "$DIST/$NAME.zip" \
  manifest.json content report pyodide icons popup \
  -x '*.DS_Store'

cp "$DIST/$NAME.zip" "$DIST/$NAME.xpi"

echo "Built:"
echo "  $DIST/$NAME.zip  (Chrome/Edge)"
echo "  $DIST/$NAME.xpi  (Firefox)"
