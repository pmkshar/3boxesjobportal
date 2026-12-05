#!/bin/bash
# Install Android SDK components needed for the Flutter release build.
set -e
TOOLS=/home/z/my-project/tools
SDK=$TOOLS/android-sdk
mkdir -p "$SDK/cmdline-tools"
cd "$TOOLS/downloads"
unzip -q -o cmdtools.zip -d "$SDK/cmdline-tools"
# Flatten: cmdline-tools/bin -> cmdline-tools/latest/bin
if [ -d "$SDK/cmdline-tools/cmdline-tools" ]; then
  rm -rf "$SDK/cmdline-tools/latest"
  mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest"
fi
export ANDROID_HOME="$SDK"
export ANDROID_SDK_ROOT="$SDK"
SDKM="$SDK/cmdline-tools/latest/bin/sdkmanager"
yes | "$SDKM" --sdk_root="$SDK" --licenses > /dev/null 2>&1 || true
yes | "$SDKM" --sdk_root="$SDK" "platform-tools" "platforms;android-35" "build-tools;35.0.0" > "$TOOLS/downloads/sdk_install.log" 2>&1
echo "ANDROID_SDK_INSTALL_DONE" > "$TOOLS/downloads/sdk_install.status"
