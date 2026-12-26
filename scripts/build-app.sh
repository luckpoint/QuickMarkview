#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

swift build -c release

BUILD_DIR=$(swift build -c release --show-bin-path)
APP="$ROOT/dist/QuickMarkview.app"
RESOURCE_DIR="$BUILD_DIR/QuickMarkview_QuickMarkview.bundle"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/bin"
cp "$BUILD_DIR/QuickMarkview" "$APP/Contents/MacOS/QuickMarkview"
cp -R "$RESOURCE_DIR" "$APP/Contents/Resources/"
cp "$ROOT/scripts/qmv" "$APP/Contents/Resources/bin/qmv"
cp "$ROOT/scripts/Info.plist" "$APP/Contents/Info.plist"
cp "$ROOT/img/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"

# Bind the executable and bundled resources so Launch Services accepts the app.
codesign --force --sign - "$APP"

echo "Built $APP"
