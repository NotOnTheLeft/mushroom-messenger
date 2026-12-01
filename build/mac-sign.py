"""Sign a macOS app with a persistent private identity supplied by CI secrets."""
import argparse, base64, hashlib, json, os, pathlib, plistlib, re, secrets, shutil, ssl, subprocess, tempfile

IDENTIFIER = 'local.mushroom.messenger'

def run(args, env=None):
    result = subprocess.run(args, env=env, capture_output=True, timeout=90)
    if result.returncode:
        # Security commands can echo secret arguments. Never include their output.
        raise RuntimeError(pathlib.Path(args[0]).name + ' failed during signing or verification')
    return result.stdout

def verify(app, requirement):
    run(['/usr/bin/codesign', '--verify', '--deep', '--strict', '--all-architectures', '-R', '=' + requirement, str(app)])

def sign(app, report):
    if os.uname().sysname != 'Darwin':
        raise RuntimeError('Signing requires macOS')
    with (app / 'Contents/Info.plist').open('rb') as f:
        info = plistlib.load(f)
    if info.get('CFBundleIdentifier') != IDENTIFIER:
        raise RuntimeError('Unexpected app identifier')
    encoded = os.environ.get('MUSHROOM_SIGNING_P12_BASE64', '')
    password = os.environ.get('MUSHROOM_SIGNING_PASSWORD', '')
    if not encoded or not password:
        raise RuntimeError('Both fixed signing secrets are required; refusing an ad-hoc release')
    entitlements = pathlib.Path(__file__).with_name('mac-entitlements.plist').resolve()
    with tempfile.TemporaryDirectory(prefix='mushroom-signing-') as folder:
        work = pathlib.Path(folder)
        os.chmod(work, 0o700)
        p12 = work / 'identity.p12'
        p12.write_bytes(base64.b64decode(encoded, validate=True))
        os.chmod(p12, 0o600)
        pem = run(['/usr/bin/openssl', 'pkcs12', '-in', str(p12), '-passin', 'env:MUSHROOM_SIGNING_PASSWORD', '-clcerts', '-nokeys']).decode()
        certificate = re.search(r'-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----', pem, re.S)
        if not certificate:
            raise RuntimeError('Signing certificate missing')
        fingerprint = hashlib.sha1(ssl.PEM_cert_to_DER_cert(certificate.group())).hexdigest()
        identity = json.loads(pathlib.Path(__file__).with_name('mac-signing-identity.json').read_text('utf8'))
        expected = identity['certificateSha1'].lower()
        if not re.fullmatch(r'[a-f0-9]{40}', expected) or fingerprint != expected:
            raise RuntimeError('Certificate does not match the pinned release identity')
        requirement = f'identifier "{IDENTIFIER}" and certificate leaf = H"{fingerprint}"'
        keychain = work / 'release.keychain-db'
        keychain_password = secrets.token_urlsafe(32)
        try:
            run(['/usr/bin/security', 'create-keychain', '-p', keychain_password, str(keychain)])
            run(['/usr/bin/security', 'set-keychain-settings', '-lut', '1800', str(keychain)])
            run(['/usr/bin/security', 'unlock-keychain', '-p', keychain_password, str(keychain)])
            run(['/usr/bin/security', 'import', str(p12), '-k', str(keychain), '-P', password, '-T', '/usr/bin/codesign'])
            run(['/usr/bin/security', 'set-key-partition-list', '-S', 'apple-tool:,apple:,codesign:', '-s', '-k', keychain_password, str(keychain)])
            def apply(target):
                run(['/usr/bin/codesign', '--force', '--sign', fingerprint, '--keychain', str(keychain), '--timestamp=none', '--entitlements', str(entitlements), '--requirements', '=designated => ' + requirement, str(target)])
                verify(target, requirement)
            apply(app)
            # Prove a changed release still satisfies exactly the same identity.
            updated = work / 'upgrade-check.app'
            shutil.copytree(app, updated, symlinks=True)
            metadata = updated / 'Contents/Info.plist'
            changed = dict(info, CFBundleVersion=str(info.get('CFBundleVersion', '1')) + '.1')
            with metadata.open('wb') as f:
                plistlib.dump(changed, f)
            apply(updated)
            extraction = work / 'signer-'
            run(['/usr/bin/codesign', '--display', '--extract-certificates', str(extraction), str(app)])
            actual = hashlib.sha1(pathlib.Path(str(extraction) + '0').read_bytes()).hexdigest()
            if actual != fingerprint:
                raise RuntimeError('The shipped app has a different signing certificate')
            data = {'identifier': IDENTIFIER, 'version': info.get('CFBundleShortVersionString'), 'signing': 'fixed-certificate', 'certificateSha1': fingerprint, 'requirement': requirement, 'upgradeRequirementVerified': True, 'notarized': False}
            report.write_text(json.dumps(data, indent=2), encoding='utf8')
            print(json.dumps(data), flush=True)
        finally:
            subprocess.run(['/usr/bin/security', 'delete-keychain', str(keychain)], capture_output=True, timeout=15)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('app', type=pathlib.Path)
    parser.add_argument('--report', type=pathlib.Path, default=pathlib.Path('native-signing-result.json'))
    args = parser.parse_args()
    sign(args.app.resolve(), args.report.resolve())
