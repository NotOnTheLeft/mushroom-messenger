#!/usr/bin/env python3
"""Prepare system-WebView frontend and a verified, self-contained Node runtime."""
import argparse,hashlib,json,os,pathlib,platform,re,shutil,tarfile,urllib.request,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
NODE_VERSION='24.17.0'
TARGETS={'x86_64-pc-windows-msvc':('win-x64','zip'),'aarch64-apple-darwin':('darwin-arm64','tar.gz'),'x86_64-apple-darwin':('darwin-x64','tar.gz')}

def fetch(url,destination):
    with urllib.request.urlopen(url,timeout=120) as response,open(destination,'wb') as output:
        shutil.copyfileobj(response,output)

def prepare(target=None):
    target=target or os.environ.get('MUSHROOM_NATIVE_TARGET') or ('x86_64-pc-windows-msvc' if platform.system()=='Windows' else 'aarch64-apple-darwin' if platform.machine()=='arm64' else 'x86_64-apple-darwin')
    system,extension=TARGETS[target]
    cache=ROOT/'build/node-cache';cache.mkdir(parents=True,exist_ok=True)
    name=f'node-v{NODE_VERSION}-{system}.{extension}'
    archive=cache/name
    sums=cache/f'node-v{NODE_VERSION}-SHASUMS256.txt'
    if not sums.exists():fetch(f'https://nodejs.org/dist/v{NODE_VERSION}/SHASUMS256.txt',sums)
    hashes={line.split()[1].lstrip('*'):line.split()[0] for line in sums.read_text('utf8').splitlines() if len(line.split())==2}
    if not archive.exists():fetch(f'https://nodejs.org/dist/v{NODE_VERSION}/{name}',archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest()!=hashes.get(name):raise RuntimeError('Official Node runtime checksum mismatch')
    dist=ROOT/'dist';resources=ROOT/'src-tauri/resources'
    for folder in (dist,resources):
        if folder.is_symlink() or folder.resolve() not in ((ROOT/'dist').resolve(),(ROOT/'src-tauri/resources').resolve()):raise RuntimeError('Invalid generated output path')
        if folder.exists():shutil.rmtree(folder)
        folder.mkdir(parents=True)
    service=resources/'service';service.mkdir()
    for p in (ROOT/'src').iterdir():
        if p.is_file() and (p.suffix in ('.js','.cjs','.json') or p.name in ('garden-phone.html','garden-phone.css')):shutil.copy2(p,service/p.name)
    scripts=set()
    for page in ('pet.html','inbox.html'):
        text=(ROOT/'src'/page).read_text('utf8')
        scripts.update(re.findall(r'<script src="([^"]+)"',text))
        text=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>','',text)
        text=text.replace('</head>','<script src="native-bridge.js"></script></head>')
        (dist/page).write_text(text,'utf8')
    scripts.add('native-bridge.js')
    for p in (ROOT/'src').iterdir():
        if p.is_file() and (p.name in scripts or p.suffix in ('.css','.webp','.wav')):shutil.copy2(p,dist/p.name)
    prefix=f'node-v{NODE_VERSION}-{system}'
    node_name='mushroom-node.exe' if system.startswith('win') else 'mushroom-node'
    if extension=='zip':
        with zipfile.ZipFile(archive) as z:
            (resources/node_name).write_bytes(z.read(prefix+'/node.exe'))
            (resources/'LICENSE-Node.txt').write_bytes(z.read(prefix+'/LICENSE'))
    else:
        with tarfile.open(archive,'r:gz') as z:
            (resources/node_name).write_bytes(z.extractfile(prefix+'/bin/node').read())
            (resources/'LICENSE-Node.txt').write_bytes(z.extractfile(prefix+'/LICENSE').read())
        (resources/node_name).chmod(0o755)
    manifest={'version':json.loads((ROOT/'src/package.json').read_text('utf8'))['version'],'nodeVersion':NODE_VERSION,'nodeArchiveSHA256':hashes[name],'target':target,'webview':'system','bundledChromium':False,'externalTunnel':False}
    (resources/'runtime-manifest.json').write_text(json.dumps(manifest,indent=2),'utf8')
    print(json.dumps(manifest),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--target',choices=TARGETS);args=parser.parse_args();prepare(args.target)
