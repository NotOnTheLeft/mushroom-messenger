"""Free generated macOS build scratch after bundling, preserving the signed app."""
import argparse,pathlib,shutil,json
ROOT=pathlib.Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--target',required=True,choices=['aarch64-apple-darwin','x86_64-apple-darwin']);args=parser.parse_args()
target=ROOT/'src-tauri/target'
app=target/args.target/'release/bundle/macos/蘑菇信使.app'
if not app.is_dir():raise SystemExit('Bundled app must exist before scratch cleanup')
before=shutil.disk_usage(ROOT).free
paths=[ROOT/'build/node-cache',ROOT/'src-tauri/resources',target/'release/build',target/'release/incremental',target/args.target/'release/build',target/args.target/'release/incremental']
for other in ('aarch64-apple-darwin','x86_64-apple-darwin'):
    if other!=args.target:paths.append(target/other)
for path in paths:
    if not path.exists():continue
    if path.is_symlink() or not path.resolve().is_relative_to(ROOT.resolve()) or path.resolve()==ROOT.resolve():
        raise SystemExit('Unsafe generated scratch path')
    if app.resolve().is_relative_to(path.resolve()):raise SystemExit('Refusing to remove bundled app')
    shutil.rmtree(path)
print(json.dumps({'freedBytes':shutil.disk_usage(ROOT).free-before,'freeBytes':shutil.disk_usage(ROOT).free,'appPreserved':app.is_dir()}))
