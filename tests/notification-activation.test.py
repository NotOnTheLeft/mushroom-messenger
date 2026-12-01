"""Windows GUI activation: an explicit second launch opens the existing inbox."""
from pathlib import Path
import ctypes,json,os,socket,subprocess,sys,tempfile,time,shutil
from ctypes import wintypes
exe=Path(sys.argv[1]).resolve();folder=Path(tempfile.mkdtemp(prefix='mushroom-activation-'))
profile=folder/'profile';profile.mkdir();(folder/'empty').mkdir()
(profile/'codex-usage-settings.json').write_text(json.dumps({'mode':'device','root':str(folder/'empty')}),'utf8')
(profile/'postbox.json').write_text(json.dumps({'sessions':{},'letters':[],'preferences':{'sound':False,'voice':False,'notifications':False}}),'utf8')
with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
env=dict(os.environ,MUSHROOM_PROFILE=str(profile),MUSHROOM_PORT=str(port),APPDATA=str(folder/'appdata'),MUSHROOM_ENTRY_TEST='1')
callback=ctypes.WINFUNCTYPE(wintypes.BOOL,wintypes.HWND,wintypes.LPARAM)
def inbox(pid):
    found=[]
    @callback
    def visit(hwnd,_):
        owner=wintypes.DWORD();ctypes.windll.user32.GetWindowThreadProcessId(hwnd,ctypes.byref(owner))
        if owner.value==pid and ctypes.windll.user32.IsWindowVisible(hwnd):
            text=ctypes.create_unicode_buffer(512);ctypes.windll.user32.GetWindowTextW(hwnd,text,512)
            if '收件箱' in text.value:found.append(hwnd)
        return True
    ctypes.windll.user32.EnumWindows(visit,0)
    return bool(found)
def until(fn,seconds=20):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        if fn():return
        time.sleep(.1)
    raise AssertionError('Native activation timed out')
def close(p):
    if p.poll() is None:subprocess.run(['taskkill.exe','/PID',str(p.pid),'/T','/F'],capture_output=True,timeout=10)
    p.wait(timeout=10);time.sleep(.6)
p=None
try:
    p=subprocess.Popen([str(exe)],env=env,creationflags=0x08000000)
    connection=profile/'connection.json';until(connection.exists);time.sleep(.7)
    assert not inbox(p.pid),'Normal background startup unexpectedly opened the inbox'
    original=connection.read_bytes()
    second=subprocess.run([str(exe),'--open-inbox'],env=env,capture_output=True,timeout=15,creationflags=0x08000000)
    assert second.returncode==0
    until(lambda:inbox(p.pid));assert connection.read_bytes()==original
    close(p)
    p=subprocess.Popen([str(exe),'--open-inbox'],env=env,creationflags=0x08000000)
    until(lambda:inbox(p.pid))
    print(json.dumps({'backgroundStartupQuiet':True,'secondLaunchUsesExistingInbox':True,'connectionUnchanged':True,'explicitColdLaunchOpensInbox':True}))
finally:
    if p is not None:close(p)
    shutil.rmtree(folder,ignore_errors=True)
