"""Exercise the real ZIP builder against minimal official-runtime-shaped fixtures."""
import json
import pathlib
import plistlib
import runpy
import stat
import tarfile
import tempfile
import unittest
import zipfile
import io

ROOT = pathlib.Path(__file__).resolve().parents[1]


class MacPackaging(unittest.TestCase):
    def test_both_architectures_preserve_framework_links_and_include_current_features(self):
        package = runpy.run_path(str(ROOT / 'build/package.py'))
        with tempfile.TemporaryDirectory(prefix='mushroom-package-') as directory:
            work = pathlib.Path(directory)
            cache, out = work / 'cache', work / 'release'
            cache.mkdir()
            out.mkdir()
            for arch, helper in [('arm64', 'arm64'), ('x64', 'amd64')]:
                with zipfile.ZipFile(cache / f'electron-v45.5.0-darwin-{arch}.zip', 'w') as archive:
                    archive.writestr('LICENSE', 'runtime license')
                    archive.writestr('LICENSES.chromium.html', 'third-party license')
                    archive.writestr('Electron.app/Contents/Info.plist', plistlib.dumps({'CFBundleExecutable': 'Electron'}))
                    executable = zipfile.ZipInfo('Electron.app/Contents/MacOS/Electron')
                    executable.create_system = 3
                    executable.external_attr = 0o100755 << 16
                    archive.writestr(executable, b'mach-o-' + arch.encode())
                    link = zipfile.ZipInfo('Electron.app/Contents/Frameworks/Runtime.framework/Versions/Current')
                    link.create_system = 3
                    link.external_attr = 0o120755 << 16
                    archive.writestr(link, 'A')
                    archive.writestr('Electron.app/Contents/Resources/electron.icns', b'old icon')
                    archive.writestr('Electron.app/Contents/Resources/default_app.asar', b'old app')
                with tarfile.open(cache / f'cloudflared-darwin-{helper}.tgz', 'w:gz') as archive:
                    data = b'helper-' + arch.encode()
                    item = tarfile.TarInfo('cloudflared')
                    item.size = len(data)
                    archive.addfile(item, io.BytesIO(data))
            namespace = package['mac'].__globals__
            namespace.update(CACHE=cache, OUT=out)
            for arch in ('arm64', 'x64'):
                package['mac']('darwin-' + arch)
                with zipfile.ZipFile(out / f'MushroomMessenger-v{package["APP_VERSION"]}-macOS-{arch}.zip') as archive:
                    prefix = '应用文件/蘑菇信使.app/Contents/'
                    info = plistlib.loads(archive.read(prefix + 'Info.plist'))
                    self.assertEqual(info['CFBundleShortVersionString'], json.loads((ROOT / 'src/package.json').read_text('utf8'))['version'])
                    self.assertEqual(info['CFBundleIconFile'], 'mushroom.icns')
                    self.assertEqual(archive.read(prefix + 'Resources/mushroom.icns'), (ROOT / 'build/mushroom.icns').read_bytes())
                    link = archive.getinfo(prefix + 'Frameworks/Runtime.framework/Versions/Current')
                    self.assertTrue(stat.S_ISLNK(link.external_attr >> 16))
                    self.assertEqual(archive.read(link), b'A')
                    self.assertTrue(archive.getinfo(prefix + 'MacOS/Electron').external_attr >> 16 & 0o111)
                    self.assertTrue(archive.getinfo(prefix + 'Resources/garden-tools/cloudflared').external_attr >> 16 & 0o111)
                    self.assertEqual(archive.read(prefix + 'Resources/garden-tools/cloudflared'), b'helper-' + arch.encode())
                    self.assertEqual(archive.read(prefix + 'Resources/app/garden-share.js'), (ROOT / 'src/garden-share.js').read_bytes())
                    self.assertIn('00-从这里开始.txt', archive.namelist())
                    self.assertIn('应用文件/mac-entitlements.plist', archive.namelist())
                    self.assertNotIn(prefix + 'Resources/electron.icns', archive.namelist())
                    self.assertNotIn(prefix + 'Resources/default_app.asar', archive.namelist())
                    script = archive.read('首次启动.command').decode('utf8')
                    self.assertIn('--sign-only', script)
                    self.assertIn('garden-tools/cloudflared', script)
                    self.assertLess(script.index('sign_item "$APP_PATH/Contents/Resources/garden-tools/cloudflared"'), script.index('sign_item "$APP_PATH"'))


if __name__ == '__main__':
    unittest.main()
