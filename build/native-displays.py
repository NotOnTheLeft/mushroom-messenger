"""Exercise native service sizing, panel transitions and profile persistence without touching live data."""
import json, os, pathlib, socket, subprocess, sys, tempfile

exe = pathlib.Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as folder:
    profile = pathlib.Path(folder)
    town = dict(beds=[3,9,6,8,2], mode=2, seen=1023, skin=3, hat=6, visitors=False)
    (profile/'companion.json').write_text(json.dumps(dict(town=town,leaves=295)),encoding='utf8')
    (profile/'codex-usage-settings.json').write_text(json.dumps(dict(root=folder,mode='device')),encoding='utf8')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port = str(sock.getsockname()[1])
    env = dict(os.environ,HOME=folder,USERPROFILE=folder,CODEX_HOME=folder,OPENCODE_CONFIG_DIR=folder,
               MUSHROOM_PROFILE=folder,MUSHROOM_PORT=port,MUSHROOM_SETTINGS=str(profile/'claude.json'))
    requests = []
    def call(channel,*args):
        requests.append(dict(type='request',mode='invoke',id=len(requests)+1,window='pet',channel=channel,args=args))
    call('town-load')
    call('town-save',town,0)
    screens = [(1366,728,1),(1920,1040,1.25),(2560,1392,1),(3840,2080,2),(1280,720,1.5),(1440,850,1),(1080,1870,1)]
    for i,(width,height,dpi) in enumerate(screens):
        w,h=width/dpi,height/dpi
        requests.append(dict(type='native-state',window='pet',workArea=dict(x=-w if i%2 else 0,y=0,width=w,height=h)))
        call('town-panel',True)
        call('town-panel',False)
    call('town-load')
    result=subprocess.run([exe,'--rust-service'],env=env,input=''.join(json.dumps(m)+'\n' for m in requests),capture_output=True,text=True,encoding='utf8',timeout=18,check=True)
    messages=[json.loads(line) for line in result.stdout.splitlines()]
    replies=[m for m in messages if m['type']=='reply']
    assert len(replies)==len(requests)-len(screens) and not any('error' in r for r in replies)
    for m in (replies[0],replies[-1]):
        assert m['value']['town']==town and m['value']['leaves']==295
    # The startup restore emits both a size and a position before the ready marker.
    ready=next(i for i,m in enumerate(messages) if m.get('type')=='ready')
    changes=messages[ready+1:]
    sizes=[m['args'] for m in changes if m.get('op')=='size']
    positions=[m['args'] for m in changes if m.get('op')=='position']
    assert len(sizes)==len(positions)==3*len(screens)
    for i,(width,height,dpi) in enumerate(screens):
        w,h=width/dpi,height/dpi
        for j in range(i*3,i*3+3):
            x=positions[j]['x']+(w if i%2 else 0)
            y=positions[j]['y']
            sw,sh=sizes[j]['width'],sizes[j]['height']
            assert x>=-0.01 and y>=0 and x+sw<=w+.01 and y+sh<=h+.01
            assert abs(sh-sw*300/760)<=.5
            assert sw==min(760,int(w-16)) if j%3==1 else sw<=w*.27
        print(width,height,dpi,sizes[j])

    # Remove a negative-origin display without restarting the app.
    primary=dict(x=0,y=0,width=1280,height=720)
    left=dict(x=-1536,y=-60,width=1536,height=840)
    requests=[dict(type='display-change',areas=[primary,left],primary=primary),
              dict(type='native-state',window='pet',workArea=left,bounds=dict(x=-802,y=129,width=350,height=138)),
              dict(type='display-change',areas=[primary],primary=primary)]
    run=subprocess.run([exe,'--rust-service'],env=env,input=''.join(json.dumps(m)+'\n' for m in requests),
                       capture_output=True,text=True,encoding='utf8',timeout=18,check=True)
    events=[json.loads(line) for line in run.stdout.splitlines()]
    drops=[v['args'] for v in events if v.get('op')=='position']
    last=next(v['args'] for v in reversed(events) if v.get('op')=='size')
    assert drops[-2]['x']<0 and 0<=drops[-1]['x']<=primary['width']-last['width']
    assert 0<=drops[-1]['y']<=primary['height']-last['height']
    print('Live display disconnect and recovery OK')
