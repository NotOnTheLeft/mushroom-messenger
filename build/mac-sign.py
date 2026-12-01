"""Sign a macOS app with a persistent private identity supplied by CI secrets."""
import argparse, base64, hashlib, json, os, pathlib, plistlib, re, shutil, ssl, subprocess, tarfile, tempfile

IDENTIFIER = 'local.mushroom.messenger'
SIGNER_VERSION = '0.29.0'
SIGNER_URL = f'https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/{SIGNER_VERSION}/apple-codesign-{SIGNER_VERSION}-macos-universal.tar.gz'
SIGNER_SHA256 = 'd98372d5524226ccf9dc0eda03d4e4f5826182dabb2fc3f2bd303ed9113a748d'

def run(args, env=None):
    result = subprocess.run(args, env=env, capture_output=True, timeout=90)
    if result.returncode:
        # Passwords are passed by file/environment, never as command arguments.
        detail = result.stderr.decode('utf8', 'replace')[-2500:]
        raise RuntimeError(pathlib.Path(args[0]).name + ' failed during signing or verification: ' + detail)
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
        password_file = work / 'password'
        password_file.write_text(password, encoding='utf8')
        os.chmod(password_file, 0o600)
        archive = work / 'signer.tar.gz'
        run(['/usr/bin/curl', '--fail', '--silent', '--show-error', '--location', '--retry', '2', '--max-time', '75', '--output', str(archive), SIGNER_URL])
        if hashlib.sha256(archive.read_bytes()).hexdigest() != SIGNER_SHA256:
            raise RuntimeError('Signing tool checksum mismatch')
        # Extract only the verified executable, never arbitrary archive paths.
        signer = work / 'rcodesign'
        with tarfile.open(archive) as tar:
            members = [m for m in tar.getmembers() if pathlib.PurePosixPath(m.name).name == 'rcodesign' and m.isfile()]
            if len(members) != 1:
                raise RuntimeError('Unexpected signing tool archive')
            signer.write_bytes(tar.extractfile(members[0]).read())
        os.chmod(signer, 0o700)
        rules = work / 'requirement.csreq'
        run(['/usr/bin/csreq', '-r', '=' + requirement, '-b', str(rules)])
        def apply(target):
            signed = work / 'signed.app'
            run([str(signer), 'sign', '--p12-file', str(p12), '--p12-password-file', str(password_file), '--code-requirements-file', str(rules), '--entitlements-xml-path', str(entitlements), '--timestamp-url', 'none', str(target), str(signed)])
            verify(signed, requirement)
            # Replace only the explicitly supplied app after its signature passes.
            if target.is_symlink() or target.suffix != '.app':
                raise RuntimeError('Unexpected signing target')
            shutil.rmtree(target)
            shutil.move(str(signed), str(target))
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
        run(['/usr/bin/codesign', '--display', '--extract-certificates=' + str(extraction), str(app)])
        actual = hashlib.sha1(pathlib.Path(str(extraction) + '0').read_bytes()).hexdigest()
        if actual != fingerprint:
            raise RuntimeError('The shipped app has a different signing certificate')
        data = {'identifier': IDENTIFIER, 'version': info.get('CFBundleShortVersionString'), 'signing': 'fixed-certificate', 'certificateSha1': fingerprint, 'requirement': requirement, 'upgradeRequirementVerified': True, 'notarized': False}
        report.write_text(json.dumps(data, indent=2), encoding='utf8')
        print(json.dumps(data), flush=True)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('app', type=pathlib.Path)
    parser.add_argument('--report', type=pathlib.Path, default=pathlib.Path('native-signing-result.json'))
    args = parser.parse_args()
    sign(args.app.resolve(), args.report.resolve())
