"""Windows shortcut migration, isolated from the real Start Menu and toast history."""
from pathlib import Path
import base64,json,os,subprocess,sys,tempfile
root=Path(__file__).resolve().parents[1]
exe=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix='mushroom-notification-') as temp:
    folder=Path(temp);profile=folder/'profile';profile.mkdir()
    env=dict(os.environ,APPDATA=str(folder/'appdata'),MUSHROOM_PROFILE=str(profile),MUSHROOM_CURRENT_EXE=str(exe),MUSHROOM_ENTRY_TEST='1')
    script=(root/'src-tauri/notification-entry.ps1').read_text('utf8')
    def run(text):
        encoded=base64.b64encode(text.encode('utf-16le')).decode()
        p=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-EncodedCommand',encoded],env=env,capture_output=True,timeout=30)
        assert p.returncode==0,p.stderr.decode('utf8','replace')
        return p.stdout.decode('utf8','replace').strip()
    def result():return json.loads((profile/'windows-notification-entry.json').read_text('utf-8-sig'))
    run(script);assert result()['registered'] is True;assert result()['toastActivator'].lower()=='9c17aeee-cf2a-4f74-b293-71f2b46c6ae8'
    run(script);assert result()['migrated'] is False,result()
    run("$d=Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs';Move-Item -LiteralPath (Join-Path $d '蘑菇信使.lnk') -Destination (Join-Path $d 'Electron.lnk')")
    run(script);assert result()['registered'] and result()['migrated']
    directory=folder/'appdata/Microsoft/Windows/Start Menu/Programs'
    assert not (directory/'Electron.lnk').exists()
    assert (directory/'蘑菇信使.lnk').is_file()
    print(json.dumps({'freshRegistration':True,'idempotent':True,'legacyMigration':True,'isolatedStartMenu':True}))
