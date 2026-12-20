#!/usr/bin/env bash
# Adds the microphone permissions to the generated Android project.
set -euo pipefail
M=android/app/src/main/AndroidManifest.xml
for perm in RECORD_AUDIO MODIFY_AUDIO_SETTINGS; do
  if ! grep -q "android.permission.$perm" "$M"; then
    sed -i "s#</manifest>#    <uses-permission android:name=\"android.permission.$perm\" />\n</manifest>#" "$M"
  fi
done
grep -n "uses-permission" "$M"
