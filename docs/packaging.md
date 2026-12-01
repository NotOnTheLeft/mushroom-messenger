# 蘑菇信使打包与发布

2.0 开发分支使用 Tauri v2 系统 WebView，保留 Node 业务后端以兼容已有 Hooks、用量统计、手机连接和用户数据。应用自带官方 Node 24.17.0，用户无需另装运行时。Windows 使用 WebView2，macOS 使用系统 WKWebView。不再包含 Chromium 或公网隧道程序。

## 原生构建

需要 Node、Python 3、Rust 及 Tauri 对应系统的编译工具。Windows 需要 MSVC 与 Windows SDK；Mac 应用和 DMG 必须在 macOS 上构建。运行时下载按 Node 官方 SHASUMS256 清单校验，校验失败直接中止。

```bash
npm ci
node --test tests/*.test.cjs
npm run tauri -- build --target x86_64-pc-windows-msvc --bundles nsis
# macOS Apple 芯片：aarch64-apple-darwin；Intel：x86_64-apple-darwin
npm run tauri -- build --target aarch64-apple-darwin --bundles app
```

交叉编译时设置 MUSHROOM_NATIVE_TARGET 为同一 Rust target，确保自带 Node 与目标架构一致。build/prepare-native.py 仅重新生成 dist/ 和 src-tauri/resources/，不读取或复制用户数据。

## 自动构建与验收

.github/workflows/native.yml 分别构建 Windows x64、macOS Apple 芯片和 Intel。Windows 提供便携 ZIP 和 NSIS 安装包，Mac 在系统本机签名并验证后生成拖拽式 DMG。文件名包含版本和架构。DMG 内保留首次启动脚本：先拖入 Applications，确认来源后可运行脚本，只验证并处理该应用的隔离标记，不修改系统全局安全设置。macOS 自签名不等于 Apple Developer ID 签名或公证，公开分发仍需开发者证书和公证。

运行 python build/native-smoke.py <可执行程序>，使用独立临时数据目录、空 Codex 目录与随机 Hooks 端口，检查原生桥接、后台启动、洒水、思考动作、合并菜单、收信和预览。不会读写日常来信或修改用户的 Hooks。工作流中 Mac Intel 目标可能经 Rosetta 运行，不能据此宣称 Intel 实机验收。

发布前还需检查鼠标穿透与拖动、原生菜单、文件夹选择、Hooks 安装撤销、同 Wi-Fi 手机连接、声音及休眠恢复。保留旧用户数据目录，收件箱不得自动弹出。发布说明应列出源码提交、目标架构、签名情况及实际验证范围；未通过启动检查的包不能作为稳定版发布。

## 旧版回退构建

build/package.py、build/mac-dmg.py 和首次启动脚本保留为 Electron 回退路径。运行 python tests/packaging.test.py 验证两个 Mac 架构的符号链接、可执行权限、版本和图标。此路径仍包含 Chromium，体积较大，不代表 2.0 原生包的大小。

安装包、运行时缓存、真实日志、连接令牌和用户数据均不提交源码仓库。
