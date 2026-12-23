#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK/build-tools/35.0.0"
PLATFORM_JAR="$SDK/platforms/android-35/android.jar"
KOTLIN_LIB="/usr/share/gradle-8.8/lib"
KOTLIN_STDLIB="$KOTLIN_LIB/kotlin-stdlib-1.9.22.jar"

BUILD_DIR="$PROJECT_DIR/build_offline"
DIST_DIR="$PROJECT_DIR/dist"
PACKS_DIR="$PROJECT_DIR/app/src/main/assets/www/packs"

if [ ! -d "$PACKS_DIR/audio" ] || [ ! -d "$PACKS_DIR/downtown" ]; then
  echo "==> 0. Compiling and running C++17 High-Res PBR & WAV Asset Baker..."
  g++ -O3 -std=c++17 -pthread "$PROJECT_DIR/tools/bake_assets.cpp" -o "$PROJECT_DIR/tools/bake_assets"
  "$PROJECT_DIR/tools/bake_assets" "$PACKS_DIR"
fi

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/res_compiled" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$DIST_DIR"

echo "==> 1. Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile \
  --dir "$PROJECT_DIR/app/src/main/res" \
  -o "$BUILD_DIR/res_compiled/resources.zip"

echo "==> 2. Linking resources, manifest, and >530MB streamed assets (-0 uncompressed png/wav)..."
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/app-unsigned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$PROJECT_DIR/app/src/main/AndroidManifest.xml" \
  -A "$PROJECT_DIR/app/src/main/assets" \
  -0 .png -0 .wav -0 .ogg \
  --java "$BUILD_DIR/gen" \
  --auto-add-overlay \
  "$BUILD_DIR/res_compiled/resources.zip"

echo "==> 3. Compiling generated R.java..."
javac -source 17 -target 17 \
  -cp "$PLATFORM_JAR" \
  -d "$BUILD_DIR/classes" \
  $(find "$BUILD_DIR/gen" -name "*.java")

echo "==> 4. Compiling Kotlin MainActivity.kt..."
java -Xmx1024m -cp "$KOTLIN_LIB/*" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -jvm-target 17 \
  -no-stdlib \
  -classpath "$PLATFORM_JAR:$KOTLIN_STDLIB:$BUILD_DIR/classes" \
  -d "$BUILD_DIR/classes" \
  "$PROJECT_DIR/app/src/main/java/com/rockport/mostwanted/MainActivity.kt"

echo "==> 5. Converting bytecode + Kotlin stdlib to DEX with d8..."
jar cf "$BUILD_DIR/app-classes.jar" -C "$BUILD_DIR/classes" .
"$BUILD_TOOLS/d8" \
  --min-api 24 \
  --lib "$PLATFORM_JAR" \
  --output "$BUILD_DIR/dex" \
  "$BUILD_DIR/app-classes.jar" \
  "$KOTLIN_STDLIB"

echo "==> 6. Packaging classes.dex into APK..."
cp "$BUILD_DIR/app-unsigned.apk" "$BUILD_DIR/app-with-dex.apk"
(cd "$BUILD_DIR/dex" && zip -q -u "$BUILD_DIR/app-with-dex.apk" classes*.dex)

echo "==> 7. Running zipalign..."
"$BUILD_TOOLS/zipalign" -f -p 4 \
  "$BUILD_DIR/app-with-dex.apk" \
  "$BUILD_DIR/app-aligned.apk"

KEYSTORE="$PROJECT_DIR/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  echo "==> 8. Generating signing keystore..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass android \
    -keypass android \
    -alias androiddebugkey \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Rockport Debug,O=MostWanted,C=US"
fi

OUT_APK="$DIST_DIR/MostWantedRockport-v2.0.apk"
echo "==> 9. Signing >530MB APK with apksigner..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias androiddebugkey \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "$OUT_APK" \
  "$BUILD_DIR/app-aligned.apk"

echo "==> 10. Verifying APK signature and metadata..."
"$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK"
BADGING="$("$BUILD_TOOLS/aapt2" dump badging "$OUT_APK")"
printf '%s\n' "$BADGING" | head -n 14
ls -lh "$OUT_APK"
echo "APK_V2_BUILD_SUCCESS: $OUT_APK"
