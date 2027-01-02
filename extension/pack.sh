#!/bin/sh
# Builds a zip to load in Chrome. Usage: sh extension/pack.sh <output folder>
set -e
cd "$(dirname "$0")"
out=$(cd "$1" && pwd)/application-autofill.zip
rm -f "$out"
work=$(mktemp -d)
mkdir "$work/application-autofill"
cp -r manifest.json background.js src options icons "$work/application-autofill/"
(cd "$work" && zip -qr "$out" application-autofill)
rm -rf "$work"
echo "$out"
