# 蘑菇信使打包与发布

2.1 使用 Tauri v2 系统 WebView 与 Rust 后台。发行包不含 Node、Chromium 或公网隧道程序，用户无需安装 Node。Windows 使用 WebView2，macOS 使用系统 WKWebView。

## 原生构建

需要 Node、Python 3、Rust 及 Tauri 对应系统的编译工具。Windows 需要 MSVC 与 Windows SDK；Mac 应用和 DMG 必须在 macOS 上构建。Node 仅用于开发工具和对照测试，不会复制进发行包。

```bash
npm ci
node --test tests/*.test.cjs
npm run tauri -- build --target x86_64-pc-windows-msvc --bundles nsis
# macOS Apple 芯片：aarch64-apple-darwin；Intel：x86_64-apple-darwin
npm run tauri -- build --target aarch64-apple-darwin --bundles app
```

交叉编译时设置 MUSHROOM_NATIVE_TARGET 为同一 Rust target。build/prepare-native.py 生成 dist/ 和运行时清单，并清理当前目标的旧资源/旧 Mac app 暂存目录，防止缓存残留 Node；只处理仓库内已知生成目录，不读取用户数据。

## 自动构建与验收

从 2.1.1 起，Mac 发行包使用固定自签名证书，固定身份的公开指纹位于 build/mac-signing-identity.json。build/mac-sign.py 从 GitHub Actions 的 MUSHROOM_SIGNING_P12_BASE64 和 MUSHROOM_SIGNING_PASSWORD 两个 Secrets 读取凭据，使用固定版本、校验 SHA-256 的 rcodesign 直接读取加密证书，校验指纹后签名，再验证模拟升级仍满足同一签名身份。缺失凭据或指纹不符时发布失败，不静默退回临时签名。临时签名工具、私钥及密码文件在结束时清理，构建产物只包含公开签名报告。

2.1.1 验证：提交 `7dc6f506028725a3fec4b9969f8f258ba8e96ca3` 的三平台构建均通过。两种 Mac 架构的应用均通过固定证书指纹、严格签名、模拟版本更新后的同一身份校验，以及签名后的原生启动和功能集成检查，再生成并验证 DMG。native-signing-result.json 记录公开指纹与升级检查结果。此检查不代替实际设备的系统权限迁移验收。

维护者应保管同一份证书与密码，后续版本继续复用；私钥不得纳入源码、运行时资源或构建产物。固定自签名用于保持更新身份，不等同于 Apple Developer ID 或公证，首次安装仍可能被系统拦截。从旧临时签名版迁移时，系统权限可能需要重新授予一次。自行 fork 发布需配置自己的代码签名证书，并同步公开指纹和首次启动脚本中的身份约束。

.github/workflows/native.yml 分别构建 Windows x64、macOS Apple 芯片和 Intel。Windows 提供便携 ZIP 和 NSIS 安装包，Mac 在系统本机签名并验证后生成拖拽式 DMG。文件名包含版本和架构。DMG 内保留首次启动脚本：先拖入 Applications，确认来源后可运行脚本，只验证并处理该应用的隔离标记，不修改系统全局安全设置。macOS 自签名不等于 Apple Developer ID 签名或公证，公开分发仍需开发者证书和公证。

运行 python build/native-smoke.py <可执行程序>，使用独立临时数据目录、空 Codex 目录与随机 Hooks 端口，检查原生桥接、后台启动、洒水、思考动作、合并菜单、收信和预览。不会读写日常来信或修改用户的 Hooks。工作流中 Mac Intel 目标可能经 Rosetta 运行，不能据此宣称 Intel 实机验收。

发布前还需检查鼠标穿透与拖动、原生菜单、文件夹选择、Hooks 安装撤销、同 Wi-Fi 手机连接、声音及休眠恢复。保留旧用户数据目录，收件箱不得自动弹出。发布说明应列出源码提交、目标架构、签名情况及实际验证范围；未通过启动检查的包不能作为稳定版发布。

## Rust 兼容性测试

2.1.2 构建提交 `6902cfe63aacfa2cadddd1228005469634418831` 的三平台构建、55 项原有测试和 11 项编译后集成测试通过。新增的手机位置消息包含配对鉴权与坐标范围校验。浏览器联动检查覆盖链接片段自动配对及清除、手机拖动、电脑位置同步、默认顶部居中、倾斜模拟及任务抢占；音效检查覆盖 7 个音频资源解码、洒水循环、提醒抢占和停止播放。Windows 成品另通过本机原生启动检查。真实手机传感器、首次证书安装和主观音色体验仍需实机确认。

2026-12-01 验证：提交 `b6cbc15aef8b968359d43aabfe21d3b23fc36f67` 的 Windows x64、macOS Apple 芯片与 Intel 构建均通过 55 项原有测试、11 项编译后集成测试、桌宠与收件箱原生启动检查；Mac DMG 已通过签名校验和磁盘映像校验。Windows 成品另外通过本机启动、8 项集成复验、实际登录账号的用量查询和设备日志扫描。测试不包含真实手机传感器、人工音效验收或 Intel Mac 实机。

2.1.0 成品大小：Windows 安装包约 5.9 MiB、便携包约 6.6 MiB、Mac Apple 芯片 DMG 约 8.3 MiB、Intel DMG 约 8.6 MiB。Windows 便携包仅含可执行文件和运行时清单；前端资源及后台均编译进程序。

设置 MUSHROOM_SERVICE_EXE 为编译后的桌面程序路径，运行 `node --test tests/rust-core.integration.cjs tests/native-service.test.cjs`。在 CI 编译独立的 `tests/fixtures/codex-rpc.rs` 并设置 MUSHROOM_FAKE_CODEX 后，还会运行 `tests/rust-account.integration.cjs`，覆盖账号未登录、不支持接口、缺失指标、切换账号和取消查询。测试使用独立临时数据与模拟账号，不请求真实账号，不修改日常 Hooks。

开发回退可设置 MUSHROOM_BACKEND=node、MUSHROOM_NODE_BIN 为本机 Node 路径、MUSHROOM_NODE_SERVICE 为源码中的 src/native-service.cjs 路径。该模式不用于发行包，旧后台和旧安装包可继续作为行为对照。

## 旧版回退构建

build/package.py、build/mac-dmg.py 和首次启动脚本保留为 Electron 回退路径。运行 python tests/packaging.test.py 验证两个 Mac 架构的符号链接、可执行权限、版本和图标。此路径仍包含 Chromium，体积较大，不代表 2.1 原生包的大小。

安装包、运行时缓存、真实日志、连接令牌和用户数据均不提交源码仓库。
