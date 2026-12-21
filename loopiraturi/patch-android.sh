#!/usr/bin/env bash
# Customises the generated Android project: microphone and camera permissions, launcher icon and splash colour.
set -euo pipefail
M=android/app/src/main/AndroidManifest.xml
RES=android/app/src/main/res

for perm in RECORD_AUDIO MODIFY_AUDIO_SETTINGS CAMERA; do
  if ! grep -q "android.permission.$perm" "$M"; then
    sed -i "s#</manifest>#    <uses-permission android:name=\"android.permission.$perm\" />\n</manifest>#" "$M"
  fi
done
if ! grep -q "android.hardware.camera" "$M"; then
  sed -i 's#</manifest>#    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>#' "$M"
fi
grep -n "uses-permission\|uses-feature" "$M"

# Launcher icon (adaptive + legacy), icon background colour and a plain dark splash background.
rm -rf "$RES"/drawable-land-* "$RES"/drawable-port-*
cp -r icons/res/. "$RES/"
echo "Icons and splash copied."

# Sign debug builds with the fixed key in signing/, so every build can update the one installed before.
cat >> android/app/build.gradle <<'GRADLE'

android {
    signingConfigs {
        debug {
            storeFile file("$rootDir/../signing/debug.keystore")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }
}
GRADLE
echo "Fixed debug signing configured."
