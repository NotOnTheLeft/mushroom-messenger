#!/usr/bin/env python3
"""Prepare the system-WebView frontend for the self-contained Rust backend."""
import argparse,json,os,pathlib,platform,re,shutil
ROOT=pathlib.Path(__file__).resolve().parents[1]
TARGETS=('x86_64-pc-windows-msvc','aarch64-apple-darwin','x86_64-apple-darwin')

def prepare(target=None):
    target=target or os.environ.get('MUSHROOM_NATIVE_TARGET') or ('x86_64-pc-windows-msvc' if platform.system()=='Windows' else 'aarch64-apple-darwin' if platform.machine()=='arm64' else 'x86_64-apple-darwin')
    dist=ROOT/'dist';resources=ROOT/'src-tauri/resources'
    for folder in (dist,resources):
        if folder.is_symlink() or folder.resolve() not in ((ROOT/'dist').resolve(),(ROOT/'src-tauri/resources').resolve()):raise RuntimeError('Invalid generated output path')
        if folder.exists():shutil.rmtree(folder)
        folder.mkdir(parents=True)
    if target not in TARGETS:raise RuntimeError('Unsupported target')
    retired=[ROOT/'src-tauri/target'/target/'release/runtime']
    if 'apple-darwin' in target:retired.append(ROOT/'src-tauri/target'/target/'release/bundle/macos/蘑菇信使.app')
    for folder in retired:
        if folder.exists():
            if folder.is_symlink() or not folder.resolve().is_relative_to((ROOT/'src-tauri/target').resolve()):raise RuntimeError('Unsafe generated bundle path')
            shutil.rmtree(folder)
    scripts=set()
    for page in ('pet.html','inbox.html'):
        text=(ROOT/'src'/page).read_text('utf8')
        scripts.update(re.findall(r'<script src="([^"]+)"',text))
        text=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>','',text)
        text=text.replace('</head>','<script src="native-bridge.js"></script></head>')
        (dist/page).write_text(text,'utf8')
    scripts.update(['native-bridge.js','town.png','rare.png','species.png','forest.png','forest-extra.png','forest-plain.png','forest-extra-plain.png','forest-route.png','forest-lift.png','forest-visit.png'])
    for p in (ROOT/'src').iterdir():
        if p.is_file() and not p.name.startswith("voice-") and (p.name in scripts or p.suffix in ('.css','.webp') or (p.suffix=='.wav' and p.name.startswith('nature-'))):shutil.copy2(p,dist/p.name)
    manifest={'version':json.loads((ROOT/'src/package.json').read_text('utf8'))['version'],'target':target,'webview':'system','backend':'rust','bundledNode':False,'bundledChromium':False,'externalTunnel':False}
    (resources/'runtime-manifest.json').write_text(json.dumps(manifest,indent=2),'utf8')
    print(json.dumps(manifest),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--target',choices=TARGETS);args=parser.parse_args();prepare(args.target)

