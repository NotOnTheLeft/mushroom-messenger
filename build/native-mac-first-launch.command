#!/bin/bash
set -euo pipefail
# This helper acts only on the installed Mushroom Messenger app.
APP_PATH="${MUSHROOM_INSTALLED_APP:-/Applications/蘑菇信使.app}"
if [[ ! -d "$APP_PATH" ]]; then
  printf '请先把蘑菇信使拖入 Applications，再运行此文件。\n'
  exit 1
fi
IDENTIFIER=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP_PATH/Contents/Info.plist")
if [[ "$IDENTIFIER" != 'local.mushroom.messenger' ]]; then
  printf '应用标识不匹配，已停止。\n'
  exit 1
fi
REQUIREMENT='identifier "local.mushroom.messenger" and certificate leaf = H"d60b6ef2f53410b63f7d638a07a6a7e88b7e041e"'
/usr/bin/codesign --verify --deep --strict --all-architectures -R "=$REQUIREMENT" "$APP_PATH"
if /usr/bin/xattr -p com.apple.quarantine "$APP_PATH" >/dev/null 2>&1; then
  /usr/bin/xattr -r -d com.apple.quarantine "$APP_PATH"
fi
/usr/bin/codesign --verify --deep --strict --all-architectures -R "=$REQUIREMENT" "$APP_PATH"
if [[ "${1:-}" != '--check-only' ]]; then
  /usr/bin/open "$APP_PATH"
fi
printf '蘑菇信使签名检查通过。\n'
