#!/bin/bash
set -euo pipefail

BASE_DIR="$(cd -- "$(dirname -- "$0")" && pwd -P)"
APP_DIR="$BASE_DIR/应用文件"
if [ ! -d "$APP_DIR" ]; then APP_DIR="$BASE_DIR"; fi
APP_PATH="$APP_DIR/蘑菇信使.app"
ENTITLEMENTS="$APP_DIR/mac-entitlements.plist"
LOG_PATH="$BASE_DIR/首次启动日志.txt"

failed() {
  trap - ERR
  printf '\n启动处理失败。请把「首次启动日志.txt」发给开发者排查。\n'
  printf '请保留完整解压目录，并放在当前用户可写的位置。\n'
  if [ -t 0 ]; then read -r -p '按回车结束…' _answer || true; fi
  exit 1
}
trap failed ERR

if [ -L "$APP_DIR" ] || [ -L "$APP_PATH" ] || [ -L "$ENTITLEMENTS" ] ||
    [ ! -f "$APP_PATH/Contents/MacOS/Electron" ] || [ ! -f "$ENTITLEMENTS" ]; then
  printf '缺少应用或签名配置。请完整解压压缩包，不要只移动此脚本。\n'
  exit 1
fi

exec > >(/usr/bin/tee "$LOG_PATH") 2>&1
printf '蘑菇信使 · Mac 本机首次启动\n'
printf '此测试包尚未通过 Apple 公证。\n'
printf '仅对同目录的蘑菇信使.app处理下载隔离标记并重新签名，无需管理员权限。\n\n'
/usr/bin/sw_vers
/usr/bin/uname -m

# These attributes can prevent local signing or opening after a download/copy.
# Limit all changes to this app bundle; keep system Gatekeeper settings intact.
for attr in com.apple.quarantine com.apple.FinderInfo com.apple.ResourceFork; do
  /usr/bin/xattr -dr "$attr" "$APP_PATH" 2>/dev/null || true
done

sign_item() {
  /usr/bin/codesign --force --sign - --timestamp=none --entitlements "$ENTITLEMENTS" "$1"
}

# Sign loose Mach-O files before their containing bundles. Signing a framework's
# main executable also seals its helpers, which may still be unsigned on Intel.
while IFS= read -r -d '' item; do
  if [[ "$item" =~ /([^/]+)\.framework/Versions/[^/]+/([^/]+)$ ]] &&
      [[ "${BASH_REMATCH[1]}" == "${BASH_REMATCH[2]}" ]]; then
    continue
  fi
  if /usr/bin/file -b "$item" | /usr/bin/grep -q 'Mach-O'; then
    sign_item "$item"
  fi
done < <(/usr/bin/find "$APP_PATH/Contents/Frameworks" -depth -type f \( -name '*.dylib' -o -perm -111 \) -print0)

while IFS= read -r -d '' item; do
  sign_item "$item"
done < <(/usr/bin/find "$APP_PATH/Contents/Frameworks" -depth -type d \( -name '*.app' -o -name '*.framework' \) -print0)

if [[ -f "$APP_PATH/Contents/Resources/garden-tools/cloudflared" ]]; then
  sign_item "$APP_PATH/Contents/Resources/garden-tools/cloudflared"
fi

sign_item "$APP_PATH"
/usr/bin/codesign --verify --deep --strict --verbose=2 "$APP_PATH"
if [ "${1:-}" = '--sign-only' ]; then
  printf '\n本机签名检查通过。\n'
  exit 0
fi
printf '\n本机签名检查通过，正在打开蘑菇信使。\n'
/usr/bin/open -a "$APP_PATH" "$@"
