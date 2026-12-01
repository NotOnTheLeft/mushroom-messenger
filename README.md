# 蘑菇信使

为 Claude Code 和 Codex 送信的桌面伙伴，使用 Electron。当前版本从 `src/package.json` 读取。

## 功能

- 桌宠展示工作、等待确认、本轮回复结束和异常状态，支持待机动作、声音与语音提醒。
- 收件箱保留摘要，可自动已读、打开项目和复制继续会话命令。
- Claude Code Hooks 通过本机回环 HTTP 连接，安装时备份并保留已有配置。
- Codex 用量支持切换“当前设备 · 日志”和“账号统计 · 所有设备”，保存上次选择。

本机用量读取 Codex 会话与归档日志，去重后按天汇总，可能包含切换账号前的记录。账号用量通过本机 Codex app-server 的 `account/usage/read` 查询，复用 Codex 登录状态；需要支持该接口的 Codex 和 ChatGPT 账号登录，无需 Admin API Key。服务端未提供的数据展示为 `—`，不与本机日志混合，也不代表费用账单。

## v1.5.3 洒水入口修复

透明桌宠增加原生鼠标位置检测，恢复 Windows 鼠标穿透状态不同步造成的点击失效；不会改变桌宠拖动或主动打开收件箱的规则。收件箱“拿起小水壶”改为返回操作结果，忙碌、未读信或专注阻止互动时会显示原因。版本保留 Mac 首次启动和 DMG 构建修复。喝水叶片、叶伞与盆栽采用统一的自然叶片绘制，增加不规则叶缘、明暗、细叶脉、纸面纹理与水珠，纹理缓存后复用。

原生回归检查需使用未打包的 Electron 运行 `electron tests/native-garden.cjs`，测试独立临时数据目录，结果写入 `build/native-garden-result.json`，不使用日常账号或来信数据。

## 互动花园

闲时点击桌宠脚边的水滴，移动水壶到帽子上方按住鼠标洒水。短洒后松开触发叶子接水喝一口，连续洒水撑叶伞、长小花。浇够约 4 秒后松开会出现彩虹；点击彩虹可以滑下来，再挥手感谢。持续洒水会自动出现彩虹。双击桌宠或点 × 结束；有任务和新提醒立即收起互动。

收件箱的“互动花园”可开启同 Wi-Fi 手机控制，使用临时六位码配对。HTTP 可点击洒水，倾斜使用 HTTPS、姿态权限及首次校准；需按照手机页说明安装并信任该电脑单独生成的本地 CA 证书。普通点击无需证书。关闭服务或刷新配对会撤销旧连接；手机断线或进入后台会停止洒水。

手机服务默认关闭，HTTP/HTTPS 默认端口 18778/18779，与 Claude Hooks 的回环服务隔离。仅接收洒水控制，不暴露来信、项目或用量；本地 CA 私钥仅存在用户数据目录，不纳入源码或发布包。使用者应只在信任该电脑时安装证书，可随时在手机设置移除。实际 iOS/Android 传感器、证书信任及 Mac 桌面效果仍需真机验证；已覆盖浏览器模拟和 Windows 页面联动测试。

`src/garden-motion.js` 管理状态与姿态换算，`garden-art.js` 绘制效果，`garden-server.js` 提供配对与控制，`garden-tls.js` 使用 Node 内置加密接口生成本地 TLS 证书。

水壶由 `src/watering-can.js` 统一绘制：奶油色珐琅壶身、鼠尾草绿提手、木质握柄、细长花洒壶嘴与蘑菇徽章。电脑和手机复用同一造型及壶嘴坐标。

洒水效果使用细水束、弧线加速雨滴、碰撞小水花、帽沿/叶伞挂水、滑落水珠和地面涟漪。停水后自然收尾，新任务到来立即清空。手机端复用同一绘制模块，粒子数量有上限，避免长时间洒水不断增加开销。

动画衔接包含水壶入场与平滑跟随、随流量缓缓倾斜、叶伞渐开渐收、接水入口停留、小花生长和彩虹逐段展开。彩虹绘制完成后才能滑行，起跳、滑行和落地采用缓动；结束时柔和淡出，来任务时仍立即退出。手机端放平停水后保留互动视图，点停止或双击再显示控制，避免临界角度让页面反复跳动。

## 隐私、通知与工作提醒

“隐私中心”支持是否保存以后来信的摘要、常见密钥遮盖、项目名称代号、历史保留期，以及清除摘要、来信/会话或专注历史。启用自动保留期和手动清理均会先请求确认；默认保留全部历史。隐藏项目不擦除用于打开项目的原始路径；常见密钥遮盖并不是完整 DLP，旧摘要原文可能仍保存在磁盘。

同项目来信可分组展示，等待确认可优先；安静时段支持跨午夜，静默来信音效与系统通知，仍保留收件箱和桌宠提示。可允许授权和异常打破静默。主动互动和手动试听由相应声音控制。

连接设置中可将信使命令 Hooks 写入 `$CODEX_HOME/hooks.json`，备份并保留已有 Hooks，不修改 `config.toml` 或账号凭据。写入后，必须在 Codex CLI `/hooks` 或桌面 Settings → Hooks 审核并信任；不支持 Hooks 的版本需要升级。仅对本机启用并获信任的会话接收 SessionStart、UserPromptSubmit、PreToolUse、PermissionRequest、Stop、Interrupt、SessionEnd，不能据此监控所有设备。桥接程序仅输出空 JSON，不批准、拒绝或改变 Codex 工具请求。Claude 的原有 HTTP Hooks 保持独立。

## 专注、成长和预览

“陪伴与成长”提供专注/休息计时、暂停/继续和本机历史；真实任务状态优先于陪伴动作。收信、完成专注、浇出彩虹和触摸可积累小叶子，使用本机虚拟叶子解锁帽饰、围巾、邮包和盆栽，不包含真实付款。

常驻盆栽保留照料与成长；可切换植物或关闭显示。闲时点帽子会眯眼回应，点邮包整理信件，还可喂饼干；拖动保留移动桌宠，点身体仍打开收件箱。长时间待机会偶尔抱叶打盹，也会照料盆栽。

“动作预览”在独立画布播放所有姿态、待机动作和完整洒水流程，并支持试穿、试听和预览大小。预览不操作模型、不产生来信或奖励，离开页面停止绘制；真实桌宠仍优先响应工作。待机频率可选择安静、正常、活泼。

`companion.json` 将专注日期、成长、装扮和奖励去重摘要保存在本机用户数据目录。与 postbox.json、用量缓存、连接令牌及手机证书私钥一样，不应随源码或发布包分享。此版本没有自动删除现有数据或主动安装/信任 Codex Hooks。

## 目录

- `src/`：桌宠、收件箱、通知、日志统计和账号查询源码，以及运行所需图片与音效。
- `tests/`：单元测试、页面验证和本机集成检查脚本。
- `build/package.py`：Windows x64、macOS arm64 和 macOS x64 打包脚本。
- `build/mac-first-launch.command`、`build/mac-entitlements.plist`：Mac 测试包首次启动处理。

发布包、Electron 缓存、测试用户配置、用量缓存、截图和本机验证结果不纳入源码仓库。

## 开发运行与验证

使用 Node.js 24 和 Electron 45.5.0，可在项目根目录运行：

```sh
npx --package=electron@45.5.0 electron src
node --test tests/*.test.cjs
```

开发环境启动也会显示桌宠；通过桌宠或托盘打开收件箱，连接设置中可接入或移除 Claude Code Hooks。

部分页面及实机验证脚本依赖原开发机器上的 Playwright、Edge、路径或测试数据，换机器后需要先配置这些依赖和样本。`tests/usage-live.cjs` 会实际查询当前已登录 Codex 账号的用量，不会启动模型任务；请手动按需运行。

## 打包

主分支的依赖、打包命令和验收步骤见 [蘑菇信使打包与发布](docs/packaging.md)。

需要 Python 3，以及以下 Electron 45.5.0 官方发布压缩包：

```text
electron-v45.5.0-win32-x64.zip
electron-v45.5.0-darwin-arm64.zip
electron-v45.5.0-darwin-x64.zip
```

将它们放入 `build/cache/`，或用环境变量 `MUSHROOM_ELECTRON_CACHE` 指定已有缓存目录。未设置环境变量时，默认使用项目内的 `build/cache/`。

```sh
python build/package.py
```

输出到 `release/`，文件名自动包含版本号与架构。`python build/package.py mac` 仅生成两个 Mac ZIP，`python build/package.py win` 仅准备 Windows 应用目录。在 macOS 上运行 `python3 build/mac-dmg.py` 生成经过本机签名的拖拽式 DMG。

## Mac 分发状态

主分支 v1.5.2 已合入 v1.3.3 维护分支的首次启动、签名和蘑菇图标修复，保留当前所有功能。Mac ZIP 中应用放入 `应用文件/`，解压后先阅读 `00-从这里开始.txt`，在终端输入 `bash` 加空格并拖入 `首次启动.command` 运行。脚本兼容旧平铺目录；失败时查看解压目录的 `首次启动日志.txt`。

DMG 必须在 macOS 上构建：脚本先签名并校验内部组件、外链助手和应用，再生成拖入 Applications 的镜像与校验清单。内测包尚未通过 Apple 公证；本版仍需 Mac 实机复验，维护版的 M2/Rosetta 测试结果不替代本版验收。完整步骤见 [打包与发布](docs/packaging.md)。

素材生成说明见 `src/ARTWORK.md`。Electron 发布包保留其第三方许可证。

## 外链互动

互动花园 → 生成互动外链 → 复制完整链接。朋友打开即可连接，可跨网络洒水、倾斜洒水和滑彩虹。无需自行准备服务器或域名。

采用 Cloudflare Quick Tunnel，临时 HTTPS 域名会改变，服务可用性取决于网络；电脑与信使需持续运行。链接有效期 30 分钟，可主动关闭；不会自动启动或恢复公网分享。手机倾斜仍需浏览器授权，无需安装本地证书。

公网隧道只连接独立的回环互动端口，接口仅提供花园状态与控制，不提供来信、项目、账号、用量或文件。链接中的随机邀请凭证通过 URL fragment 传递，网页读取后移除；请只把完整链接发给想邀请的人。关闭外链、隐私中心撤销连接、到期或退出均撤销邀请与会话。网络断开会停止洒水。

打包需在 Electron 缓存目录准备官方 cloudflared-windows-amd64.exe、cloudflared-darwin-arm64.tgz、cloudflared-darwin-amd64.tgz；二进制进入发行包的 resources/garden-tools，不提交源码仓库。

## 运行浏览器检查

浏览器检查使用 Playwright。可在本机安装 `playwright`，或通过 `PLAYWRIGHT_MODULE_PATH` 指定已有模块路径。Windows 默认使用 Edge，其他系统默认使用 Playwright Chromium，可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定浏览器可执行文件。

运行 `node --test tests/*.test.cjs` 检查逻辑；运行 `node tests/garden-share-ui.cjs` 检查外链页面。测试中的 example.com 邮箱、项目与会话均为构造数据。

`tests/live.cjs` 仅用于独立测试实例：需显式设置 `MUSHROOM_TEST_SETTINGS` 指向临时 Hooks 配置，以及 `MUSHROOM_TEST_CDP` 指向该实例的调试端点；不要连接日常使用的实例。
