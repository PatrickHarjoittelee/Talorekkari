#!/usr/bin/env bash
# Customises the generated Android project: microphone permissions, launcher icon and splash colour.
set -euo pipefail
M=android/app/src/main/AndroidManifest.xml
RES=android/app/src/main/res

for perm in RECORD_AUDIO MODIFY_AUDIO_SETTINGS; do
  if ! grep -q "android.permission.$perm" "$M"; then
    sed -i "s#</manifest>#    <uses-permission android:name=\"android.permission.$perm\" />\n</manifest>#" "$M"
  fi
done
grep -n "uses-permission" "$M"

# Launcher icon (adaptive + legacy), icon background colour and a plain dark splash background.
rm -rf "$RES"/drawable-land-* "$RES"/drawable-port-*
cp -r icons/res/. "$RES/"
echo "Icons and splash copied."
