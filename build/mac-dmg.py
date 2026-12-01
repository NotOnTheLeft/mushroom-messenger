#!/usr/bin/env python3
"""Build locally signed test DMGs on macOS; never change system Gatekeeper settings."""
import argparse
import hashlib
import json
import pathlib
import plistlib
import runpy
import subprocess
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = '蘑菇信使'


def run(*args):
    subprocess.run([str(a) for a in args], check=True)


def build(arch, version, output):
    name = f'MushroomMessenger-v{version}-macOS-{arch}'
    archive = ROOT / 'release' / (name + '.zip')
    if not archive.is_file():
        package = runpy.run_path(str(ROOT / 'build/package.py'))
        package['mac']('darwin-' + arch)
    with zipfile.ZipFile(archive) as package:
        info = plistlib.loads(package.read(f'应用文件/{APP}.app/Contents/Info.plist'))
        if info['CFBundleShortVersionString'] != version:
            raise RuntimeError('ZIP version does not match the source version')
    stage = pathlib.Path(tempfile.mkdtemp(prefix=f'macos-dmg-{version}-{arch}-', dir=ROOT / 'build'))
    unpacked, image = stage / 'unpacked', stage / 'image'
    unpacked.mkdir()
    image.mkdir()
    run('/usr/bin/ditto', '-x', '-k', archive, unpacked)
    run('/bin/bash', unpacked / '首次启动.command', '--sign-only')
    app = unpacked / '应用文件' / (APP + '.app')
    run('/usr/bin/file', app / 'Contents/MacOS/Electron')
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', app)
    run('/usr/bin/ditto', '--norsrc', app, image / app.name)
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', image / app.name)
    (image / 'Applications').symlink_to('/Applications', target_is_directory=True)
    licenses = image / '第三方许可'
    licenses.mkdir()
    for filename in ('LICENSE', 'LICENSES.chromium.html'):
        (licenses / filename).write_bytes((unpacked / filename).read_bytes())
    (licenses / 'LICENSE-cloudflared.txt').write_bytes(
        (app / 'Contents/Resources/garden-tools/LICENSE-cloudflared.txt').read_bytes())
    (image / '安装说明.txt').write_text(
        f'{APP} {version} · macOS 内测版\n\n'
        '1. 将「蘑菇信使」拖到旁边的「Applications」。\n'
        '2. 在「应用程序」中打开「蘑菇信使」。\n'
        '3. 首次若提示无法验证，确认来源后在「系统设置 → 隐私与安全性」选择「仍要打开」。\n\n'
        '内测版使用本机签名，尚未通过 Apple 公证。\n'
        '请保持应用完整，适用芯片见 DMG 文件名；arm64 为 Apple 芯片，x64 为 Intel。\n', encoding='utf-8-sig')
    temporary_image = stage / (name + '.dmg')
    run('/usr/bin/hdiutil', 'create', '-volname', APP, '-srcfolder', image,
        '-fs', 'HFS+', '-format', 'UDZO', '-imagekey', 'zlib-level=6', temporary_image)
    run('/usr/bin/hdiutil', 'verify', temporary_image)
    destination = output / temporary_image.name
    if destination.exists():
        raise FileExistsError('Keep or rename the previous DMG before rebuilding: ' + str(destination))
    temporary_image.rename(destination)
    print('DMG verified: ' + str(destination), flush=True)
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--arch', action='append', choices=('arm64', 'x64'))
    args = parser.parse_args()
    if sys.platform != 'darwin':
        parser.error('DMG signing and creation require macOS with ditto, codesign and hdiutil.')
    version = json.loads((ROOT / 'src/package.json').read_text('utf8'))['version']
    output = ROOT / 'release/dmg'
    output.mkdir(parents=True, exist_ok=True)
    paths = [build(arch, version, output) for arch in dict.fromkeys(args.arch or ['arm64', 'x64'])]
    checksum = output / f'MushroomMessenger-v{version}-macOS-DMG-SHA256.txt'
    checksum.write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest() + '  ' + p.name + '\n' for p in sorted(output.glob(f'MushroomMessenger-v{version}-macOS-*.dmg'))), encoding='utf8')
    print('Checksums: ' + str(checksum), flush=True)


if __name__ == '__main__':
    main()
