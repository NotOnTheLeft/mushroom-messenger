# 蘑菇信使打包与发布

本流程适用于 `main` 分支。应用版本来自 `src/package.json`，Electron 版本由 `build/package.py` 固定。主分支自 v1.5.2 合入 v1.3.3 维护分支的 Mac 首次启动和图标修复，同时保留当前的 Codex、成长、外链互动等功能，以及 cloudflared 的独立签名与许可证。

## 准备运行时

使用 Python 3，在仓库根目录运行命令。将以下官方运行时放进 `build/cache/`，或用 `MUSHROOM_ELECTRON_CACHE` 指向已有缓存。构建不依赖开发者电脑上的其他项目。

| 目标 | Electron 45.5.0 | cloudflared |
| --- | --- | --- |
| Windows x64 | `electron-v45.5.0-win32-x64.zip` | `cloudflared-windows-amd64.exe` |
| macOS Apple 芯片 | `electron-v45.5.0-darwin-arm64.zip` | `cloudflared-darwin-arm64.tgz` |
| macOS Intel | `electron-v45.5.0-darwin-x64.zip` | `cloudflared-darwin-amd64.tgz` |

使用 Electron 官方 `SHASUMS256.txt` 校验下载内容，保留 cloudflared 的版本、来源和校验记录。两个 Mac 目标的源包必须分别匹配架构。cloudflared 位于包内 `Contents/Resources/garden-tools`，许可证随包保留。

## 生成 ZIP

```bash
# 仅构建两个 macOS ZIP；不需要 Windows 缓存。
python3 build/package.py mac

# 全平台构建；需要全部缓存。
python3 build/package.py

# 只准备 Windows 应用目录。
python3 build/package.py win
```

| 产物 | 平台 |
| --- | --- |
| `MushroomMessenger-v<版本>-macOS-arm64.zip` | Apple 芯片 |
| `MushroomMessenger-v<版本>-macOS-x64.zip` | Intel |
| `蘑菇信使-v<版本>-Windows-x64.zip` | Windows |

Mac ZIP 的入口是 `00-从这里开始.txt` 和 `首次启动.command`，应用与签名配置位于 `应用文件/`，避免用户跳过首次签名直接打开应用。首次使用时完整解压，在终端输入 `bash` 加空格，拖入 `首次启动.command` 后回车。脚本处理该应用的隔离标记，按内部组件、Framework、外链助手、外层应用的顺序本机签名并严格校验，再启动。失败信息保存在解压目录的 `首次启动日志.txt`。

启动脚本兼容旧版平铺目录。`bash 首次启动.command --sign-only` 只签名和校验，不启动，供 DMG 构建使用。包内保留运行时的 Framework 符号链接与可执行权限。

## 生成拖拽式 DMG

以下步骤必须在 macOS 上执行，需要系统自带的 `ditto`、`codesign`、`file`、`hdiutil`。Windows 只能生成 ZIP，不能完成本机签名或 DMG 验收。

```bash
python3 build/package.py mac
python3 build/mac-dmg.py

# 可选：只生成一个目标的 DMG。
python3 build/mac-dmg.py --arch arm64
```

脚本使用对应版本的 ZIP；缺少时调用打包器生成。修改源代码后应先重新生成 ZIP。它在 `build/macos-dmg-<版本>-<架构>-*` 独立暂存目录中解包、调用 `--sign-only`、严格校验，复制应用后再次校验，再生成并验证 DMG。签名启动日志保存在暂存目录。已有同名 DMG 会报错，先保留或改名旧产物再重新构建。

输出位于 `release/dmg/`，包括两个 `MushroomMessenger-v<版本>-macOS-<架构>.dmg` 与 `MushroomMessenger-v<版本>-macOS-DMG-SHA256.txt`。DMG 中有蘑菇图标的应用、`Applications` 快捷链接、安装说明和第三方许可。内测用户拖入 Applications 后打开；首次若提示无法验证，确认来源后到系统设置的“隐私与安全性”选择“仍要打开”。

## 验收与发布

1. 运行 `node --test tests/*.test.cjs` 和 `python3 tests/packaging.test.py`。后者覆盖两种架构的目录、图标、版本、Framework 符号链接、可执行权限及外链助手是否保留。
2. 在 Mac 上检查 `file "应用文件/蘑菇信使.app/Contents/MacOS/Electron"`，确认是目标 `arm64` 或 `x86_64`。分别测试 ZIP 首次签名、DMG 挂载与拖拷后启动、桌宠、收件箱、模拟收信和互动外链。
3. 记录测试环境，明确 Apple 芯片原生、Intel 实机或 Rosetta。v1.3.3 的 M2/Rosetta 验证不代表包含新增功能的 v1.5.2 已通过实机验收。
4. 在 `release/dmg/` 使用 `shasum -a 256 -c MushroomMessenger-v<版本>-macOS-DMG-SHA256.txt` 验证校验清单。只发布通过验收的安装包和校验清单，发布说明写明版本、对应源码提交、芯片、签名及实测范围。

内测包使用本机签名，并非 Apple 公证。正式分发应使用 Developer ID Application 签名并完成 Apple 公证，然后用重新下载的安装包验证流程。[Apple 分发文档](https://developer.apple.com/developer-id/)
