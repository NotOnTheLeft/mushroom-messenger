import pathlib,zipfile,shutil,plistlib,copy,json,os,tarfile
ROOT=pathlib.Path(__file__).resolve().parents[1];SRC=ROOT/'src';OUT=ROOT/'release';OUT.mkdir(exist_ok=True)
CACHE=pathlib.Path(os.environ['MUSHROOM_ELECTRON_CACHE']) if os.environ.get('MUSHROOM_ELECTRON_CACHE') else ROOT/'build'/'cache'
VERSION='45.5.0';APP='蘑菇信使'
APP_VERSION=json.loads((SRC/'package.json').read_text(encoding='utf-8'))['version']
MAC_APP_DIR='应用文件'
MAC_ICON='mushroom.icns'
MAC_START=f'''蘑菇信使 {APP_VERSION} · macOS 内测版

1. 完整解压 ZIP，保留整个文件夹。
2. 打开终端，输入 bash 和一个空格。
3. 把同目录的「首次启动.command」拖入终端，按回车。

应用本体位于「应用文件」内。脚本处理本机签名、校验并启动；不要直接双击 ZIP 中的应用。
启动失败时查看同目录「首次启动日志.txt」。内测版尚未通过 Apple 公证。
如使用 DMG，拖入 Applications 后启动；遇到系统拦截时按安装说明处理。
'''
README=f'''蘑菇信使 {APP_VERSION} · Claude Code / Codex 桌面伙伴

Windows：完整解压后双击「蘑菇信使.exe」。不要只移动 exe。
macOS：DMG 拖入 Applications 后打开；ZIP 完整解压后按「00-从这里开始.txt」用 bash 运行首次启动.command。
脚本只处理同目录 .app 的下载隔离标记并本机签名，保留 Electron JIT 所需权限，无需管理员密码。
处理完成后会自动打开。若仍失败，提供同目录「首次启动日志.txt」以便排查。
请保留完整解压目录，应用和 mac-entitlements.plist 位于「应用文件」内；移动后需在新位置重新处理。
Mac 为未公证内测版，最低 macOS 13。本版尚需 Mac 实机复验；v1.3.3 维护版的结果不替代本版验收。

外链互动：互动花园 → 生成互动外链 → 复制完整链接发给朋友。无需同一 Wi-Fi。
链接 30 分钟后失效，关闭外链、撤销手机连接或退出程序时立即失效。
请保持电脑联网并运行信使。临时外链通过 Cloudflare 转发，仅支持洒水和滑彩虹。
手机 HTTPS 不用安装证书，倾斜仍需浏览器传感器授权。

1.5.0 新功能：
隐私中心：保存摘要开关、常见密钥遮盖、项目代号显示、历史保留期、清理已有摘要/来信/专注历史。
关闭摘要仅影响新来信；旧摘要原文可能仍在磁盘。隐藏项目仅影响显示，原始路径仍用于打开项目。
清理与启用保留期均会先确认；升级默认保留全部历史，不擅自删除已有记录。
通知整理：按项目分组、等待确认优先、跨午夜安静时段，可选择让授权与异常打破静音。
Codex 提醒：连接设置 → 写入 Codex 连接配置，再在 Codex 的 /hooks 或 Settings → Hooks 审核并信任。
需要支持官方 Hooks 的 Codex。仅转发已启用 Hooks 的本机会话，不自动批准工具，不改变原安全策略。
专注陪伴：1–120 分钟专注，暂停/继续，结束伸懒腰和休息提醒；自动保留本机专注记录。
小叶子与成长：真实收信、完成专注、洒水和摸摸可积累，解锁待机装扮及盆栽。没有付款功能。
常驻小花园：照料后留下成长，逐渐发芽开花，闲时会照料；可关闭显示。
触摸互动：单击帽子眯眼回应，点邮包整理信；拖动仍移动桌宠，点身体打开收件箱。有真实提醒优先收信。
动作预览室：独立播放动作、完整洒水流程、试穿、试听、调整大小与待机频率，不计奖励或触发真实任务。
用户数据目录新增 companion.json（专注、成长与装扮），不要分享整个用户数据目录。

互动花园：
桌宠闲下来时，点脚边水滴，移动水壶到帽子上方按住鼠标洒水。
短洒后松开会用叶子接水喝一口，连续洒水会撑叶伞，脚边长小花。
浇够约 4 秒后松开出现彩虹；点彩虹看蘑菇滑下来，再挥手感谢。
持续洒水也会自动出现彩虹；双击桌宠或点 × 可结束。有任务或新提醒会立即退出互动。
可在收件箱 → 互动花园开启手机连接。手机与电脑在同一 Wi-Fi，输入临时配对码。
普通 HTTP 地址可点击洒水；倾斜需要受信任的 HTTPS，按手机页面说明安装该电脑的本地证书。
开启倾斜后先保持舒适姿势自动校准，倾斜开始洒水，放平停止；安卓和 iPhone 都提供按钮备用。
手机倾斜经过浏览器模拟测试，尚未进行手机真机测试；实际权限和证书入口依系统而异。
手机连接默认关闭，只开放互动控制，不开放来信和账号数据；可随时关闭、刷新配对码撤销旧连接。
声音遵循提醒音设置，叶伞和感谢配音遵循语音提醒设置。

Codex 用量：
打开收件箱 → Codex 用量，在「当前设备 · 日志」与「账号统计 · 所有设备」间选择，记住上次选择。
当前设备：只读本机 .codex/sessions 与 archived_sessions，显示今日、按天历史及模型明细。
它合计本机保留日志，可能包含切换账号前的记录；不保证旧日志的账号归属。
重复记录去重，缓存输入和推理分项不重复相加；缺失历史不猜测分摊。
账号统计：通过本机 Codex app-server 的 account/usage/read 查询当前 ChatGPT 登录账号。
显示服务端返回的累计 token、单日最高、连续活跃天数与每日历史，不混入本机日志。
需要安装支持该接口的 Codex 并登录 ChatGPT；无需 Admin API Key。可自动寻找程序，也可手动选择。
默认复用所选 Codex 数据目录的登录身份，不复制或显示登录凭据。账号邮箱只作脱敏展示。
账号接口每 5 分钟自动刷新，也可以手动刷新；切换账号后请刷新并确认展示的账号。
每日数据可能延迟、为空或不完整，未提供的值显示 —；接口没有返回输入、输出、缓存或模型拆分。
日期沿用服务端返回值，分日时区未提供；今日用本机日期匹配，不擅自转换每日汇总。
账号查询失败会显示原因，不会把本机日志冒充云端数据。
两种统计均不代表费用账单；数据目录和本机分日时区可以调整。

接入 Claude Code：
打开收件箱 → 连接设置 → 接入 Claude Code。
先备份 ~/.claude/settings.json，再添加信使 Hooks，保留其他所有设置。
如果 Claude 正在运行，发下一条消息即可尝试；未生效时重启该 CLI 会话。
移除连接也在设置页，只移除信使自己的 Hooks，不影响其他设置。
用户配置里原有的 env、插件、权限等不发送到桌宠，也不出现在收件箱。

状态：
发消息 → 蘑菇坐下写信。
本轮回复结束 → 蘑菇送来一封信，有柔和提示音。
等待确认或回答 → 蘑菇举问号牌。
异常停止 → 蘑菇抱红信封。
没有在工作，但还有未读 → 蘑菇抱着信等你。
本轮回复结束并不保证测试通过或任务成功，后台仍在工作会单独说明。

新增五组专用分镜待机动作：盖邮戳、整理邮包、坐着晃脚、折纸飞机、偷偷吃饼干。
每组使用不同的手脚与道具姿态，随机播放，首个待机动作优先从新动作中选择。
保留摇摆、张望、小跳、舒展、点头与抱信小憩。
鼠标靠近会轻轻回应；动作之间有安静间隔，任务或消息到来立即切回对应状态。
设置页或右键菜单可关闭「待机小动作」。待机动作不会发声或打开收件箱。

启动、重复启动或收到通知时均不会自动弹出收件箱，不抢焦点。
只有单击蘑菇、选择托盘菜单或点击系统通知时才打开收件箱。
按住拖动和长按不打开收件箱，右键打开菜单。
默认自动收好消息：收件箱在前台，来信可见约 1 秒自动已读；屏幕外与后台来信不自动清除。
继续同一个 Claude 会话发消息、或确认后执行工具，会自动收好该会话上一条提醒。
已读来信仍保留历史，不会删除。设置里可关闭「自动收好消息」，恢复手动已读。
可查看摘要、打开项目、复制继续会话命令。
Windows 复制的继续命令适用于 PowerShell；macOS 命令适用于终端。
声音、语音、系统通知、大小均可调整。系统免打扰可能隐藏系统通知，桌宠与未读收件箱仍会保留提醒。
使用低延迟本机 HTTP 直连，不再为每条提醒启动 PowerShell 或 Electron 子进程。
请保持信使运行；关闭信使时不会收到新提醒。

任务通知只监听本机回环地址 127.0.0.1。公网互动仅在主动生成外链时启用 Cloudflare 临时隧道。
直连访问令牌保存在本机用户目录，重启保持有效。
数据只保存在本机用户目录；最多保留 200 封来信与 80 个会话。
桌宠未运行期间的消息不补发；需要保持桌宠运行才能接收新消息。
形象通过内置 imagegen 生成，素材与提示词见源代码 ARTWORK.md。
程序使用 Electron，保留第三方许可证。
'''
def add(z,name,data,mode=0o100644):
 i=zipfile.ZipInfo(name);i.create_system=3;i.external_attr=mode<<16;i.compress_type=zipfile.ZIP_DEFLATED;z.writestr(i,data)
def tunnel_data(target):
 name={'win32-x64':'cloudflared-windows-amd64.exe','darwin-arm64':'cloudflared-darwin-arm64.tgz','darwin-x64':'cloudflared-darwin-amd64.tgz'}[target]
 file=CACHE/name
 if not file.exists():raise FileNotFoundError('Missing official cloudflared asset: '+str(file))
 if target=='win32-x64':return file.read_bytes()
 with tarfile.open(file,'r:gz') as archive:
  member=next(m for m in archive.getmembers() if pathlib.PurePosixPath(m.name).name=='cloudflared' and m.isfile())
  return archive.extractfile(member).read()

def windows():
 root=OUT/'MushroomMessenger-Windows-x64';root.mkdir(exist_ok=True)
 if not (root/(APP+'.exe')).exists():
  with zipfile.ZipFile(CACHE/f'electron-v{VERSION}-win32-x64.zip') as z:z.extractall(root)
  (root/'electron.exe').rename(root/(APP+'.exe'))
 tools=root/'resources'/'garden-tools';tools.mkdir(exist_ok=True);(tools/'cloudflared.exe').write_bytes(tunnel_data('win32-x64'));shutil.copy2(ROOT/'build'/'cloudflared-LICENSE.txt',tools/'LICENSE-cloudflared.txt')
 shutil.copytree(SRC,root/'resources'/'app',dirs_exist_ok=True);(root/'使用说明.txt').write_text(README,encoding='utf-8-sig');return root
def mac(target):
 arch=target.split('-',1)[1];out=OUT/f'MushroomMessenger-v{APP_VERSION}-macOS-{arch}.zip'
 app_prefix=f'{MAC_APP_DIR}/{APP}.app/'
 with zipfile.ZipFile(CACHE/f'electron-v{VERSION}-{target}.zip') as original,zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for item in original.infolist():
   if not item.filename.startswith('Electron.app/'):
    if item.filename in ['LICENSE','LICENSES.chromium.html']:add(z,item.filename,original.read(item))
    continue
   if item.filename.endswith('Resources/default_app.asar') or item.filename=='Electron.app/Contents/Resources/electron.icns':continue
   info=copy.copy(item);info.filename=item.filename.replace('Electron.app/',app_prefix,1);data=original.read(item)
   if item.filename=='Electron.app/Contents/Info.plist':
    p=plistlib.loads(data);p.update(CFBundleDisplayName=APP,CFBundleName='MushroomMessenger',CFBundleIdentifier='local.mushroom.messenger',CFBundleShortVersionString=APP_VERSION,CFBundleVersion=APP_VERSION,CFBundleIconFile=MAC_ICON,LSUIElement=True);p.pop('ElectronAsarIntegrity',None)
    for key in list(p):
     if key.startswith('NS') and key.endswith('UsageDescription'):p.pop(key)
    data=plistlib.dumps(p)
   z.writestr(info,data)
  add(z,app_prefix+'Contents/Resources/garden-tools/cloudflared',tunnel_data(target),0o100755)
  add(z,app_prefix+'Contents/Resources/garden-tools/LICENSE-cloudflared.txt',(ROOT/'build'/'cloudflared-LICENSE.txt').read_bytes())
  add(z,app_prefix+'Contents/Resources/'+MAC_ICON,(ROOT/'build'/MAC_ICON).read_bytes())
  prefix=app_prefix+'Contents/Resources/app/'
  for f in SRC.rglob('*'):
   if f.is_file():add(z,prefix+f.relative_to(SRC).as_posix(),f.read_bytes())
  add(z,'00-从这里开始.txt',MAC_START.encode('utf-8-sig'))
  add(z,'使用说明.txt',README.encode('utf-8-sig'));add(z,'首次启动.command',(ROOT/'build'/'mac-first-launch.command').read_bytes(),0o100755)
  add(z,f'{MAC_APP_DIR}/mac-entitlements.plist',(ROOT/'build'/'mac-entitlements.plist').read_bytes())
 print('Packaged '+str(out),flush=True)
if __name__=='__main__':
 import sys
 if sys.argv[1:]==['mac']:
  for target in ['darwin-arm64','darwin-x64']:mac(target)
  sys.exit(0)
 if sys.argv[1:] not in ([],['win']):raise SystemExit('Usage: python build/package.py [mac|win]')
 root=windows()
 if 'win' in sys.argv:print(root,flush=True)
 else:
  for target in ['darwin-arm64','darwin-x64']:mac(target)
  with zipfile.ZipFile(OUT/f'{APP}-v{APP_VERSION}-Windows-x64.zip','w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
   for f in root.rglob('*'):
    if f.is_file():z.write(f,APP+'-Windows/'+f.relative_to(root).as_posix())
  print('Windows archive complete',flush=True)
