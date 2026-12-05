#!/bin/bash
set -e
export ANDROID_SDK_ROOT=/home/z/my-project/tools/android-sdk
export ANDROID_HOME=$ANDROID_SDK_ROOT
export JAVA_HOME=/home/z/my-project/tools/jdk-17.0.21.1+2
cd /home/z/my-project/mobile-app
/home/z/my-project/tools/flutter/bin/flutter config --no-analytics
/home/z/my-project/tools/flutter/bin/flutter pub get
/home/z/my-project/tools/flutter/bin/flutter build apk --release
echo "BUILD_DONE"
ls -la build/app/outputs/flutter-apk/app-release.apk
