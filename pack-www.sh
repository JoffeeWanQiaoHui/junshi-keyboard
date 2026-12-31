#!/usr/bin/env bash
# 从 ../junshi-app 同步网页版资源到 App/www（主 App「完整功能」页内嵌）
set -e
cd "$(dirname "$0")"
SRC=../junshi-app
rm -rf App/www
mkdir -p App/www
cp "$SRC/index.html" "$SRC/manifest.webmanifest" "$SRC/sw.js" App/www/
cp -r "$SRC/css" "$SRC/js" "$SRC/icons" App/www/
echo "www 已更新："
du -sh App/www
