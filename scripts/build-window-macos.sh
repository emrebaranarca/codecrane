#!/bin/sh
# Builds the macOS floating window as one program that runs on both Apple
# silicon and Intel Macs.
set -eu

cd "$(dirname "$0")/.."
SRC=native/macos/CodeCraneWindow.swift
PLIST=native/macos/Info.plist
OUT=native/macos/build
mkdir -p "$OUT"

for ARCH in arm64 x86_64; do
  swiftc -O "$SRC" -o "$OUT/codecrane-window-$ARCH" \
    -target "$ARCH-apple-macos12.0" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$PLIST"
done

lipo -create "$OUT/codecrane-window-arm64" "$OUT/codecrane-window-x86_64" -output "$OUT/codecrane-window"
rm "$OUT/codecrane-window-arm64" "$OUT/codecrane-window-x86_64"
# Joining the two halves drops their signatures. Apple silicon will not run an unsigned program.
codesign --force --sign - "$OUT/codecrane-window"
lipo -info "$OUT/codecrane-window"
