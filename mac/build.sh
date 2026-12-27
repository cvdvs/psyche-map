#!/bin/bash
# Builds mac/Psyche Map.app. Add --install to also copy it to /Applications.
set -euo pipefail
cd "$(dirname "$0")/.."

ID="io.github.psyche-map"
APP="mac/Psyche Map.app"
DEST="/Applications/Psyche Map.app"
RES="$APP/Contents/Resources/app"
NODE="$(node -p 'process.execPath')"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$RES/scripts"
clang -fobjc-arc -O2 -framework Cocoa -framework WebKit -o "$APP/Contents/MacOS/PsycheMap" mac/main.m
cp mac/Info.plist "$APP/Contents/Info.plist"
cp mac/icon.icns "$APP/Contents/Resources/psyche-map.icns"

# The app's own copy of Node, so it keeps working if the Mac's Node version changes.
cp "$NODE" "$APP/Contents/MacOS/psyche-map-node"

cp scripts/{config,scan,words,add,serve}.mjs "$RES/scripts/"
cp -R public "$RES/public"
cp package.json "$RES/"
# The app reads the same settings as `npm start`, copied in when it's built.
if [ -f psyche-map.config.json ]; then cp psyche-map.config.json "$RES/"; fi

# Only the files the app loads, not the whole of node_modules.
copy() { mkdir -p "$RES/$(dirname "$1")"; cp -R "$1" "$RES/$1"; }
copy node_modules/js-yaml
if [ -d node_modules/argparse ]; then copy node_modules/argparse; fi # js-yaml's one dependency
copy node_modules/d3/dist/d3.min.js
copy node_modules/marked/lib/marked.esm.js
copy node_modules/dompurify/dist/purify.es.mjs
for font in eb-garamond:{400,500,600}-normal eb-garamond:400-italic overpass:{400,600}-normal jost:{400,500,600}-normal; do
  for set in latin latin-ext; do copy "node_modules/@fontsource/${font%:*}/files/${font%:*}-$set-${font#*:}.woff2"; done
done

codesign --force -s - "$APP/Contents/MacOS/psyche-map-node"
codesign --force -s - "$APP"

if [ "${1:-}" != "--install" ]; then
  echo "built: $APP ($(du -sh "$APP" | cut -f1)). Run npm run app -- --install to copy it to /Applications."
  exit
fi
if [ -e "$DEST" ] && [ "$(defaults read "$DEST/Contents/Info" CFBundleIdentifier 2>/dev/null)" != "$ID" ]; then
  echo "There's a different Psyche Map.app in /Applications already, so this one stays in mac/. Move or rename that one first."
  exit 1
fi
rm -rf "$DEST"
ditto "$APP" "$DEST"
echo "installed: $DEST"
