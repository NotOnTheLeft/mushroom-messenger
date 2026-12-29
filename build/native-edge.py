"""Check native edge docking using an isolated service profile."""
import json, os, pathlib, socket, subprocess, sys, tempfile

exe = pathlib.Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as folder:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port = str(sock.getsockname()[1])
    env = dict(os.environ,MUSHROOM_PROFILE=folder,MUSHROOM_PORT=port,MUSHROOM_SETTINGS=str(pathlib.Path(folder)/'claude.json'),CODEX_HOME=folder)
    requests=[]
    def call(channel,*args):
        requests.append(dict(type='request',mode='send',id=len(requests)+1,window='pet',channel=channel,args=args))
    for left in [0,-1536]:
        area=dict(x=left,y=0,width=1536,height=840)
        for x in [28,29,1507,1508,768]:
            requests.append(dict(type='native-state',window='pet',workArea=area,cursor=dict(x=left+700,y=240)))
            call('drag-start',140/760)
            requests.append(dict(type='native-state',window='pet',cursor=dict(x=left+x,y=320)))
            call('drag-end')
            call('drag-end')
    result=subprocess.run([exe,'--rust-service'],env=env,input=''.join(json.dumps(m)+'\n' for m in requests),capture_output=True,text=True,encoding='utf8',timeout=20,check=True)
    sides=[]
    for row in result.stdout.splitlines():
        m=json.loads(row)
        if m.get('op')=='position': position=m['args']
        if m.get('op')=='size': size=m['args']
        if m.get('name')=='pet-edge' and m['value']:
            left=0 if len(sides)<2 else -1536
            sides.append(m['value'])
            assert position['x']==(left if m['value']==-1 else left+1536-size['width']),position
            assert 0<=position['y']<=840-size['height']
    assert sides==[-1,1,-1,1],sides
    print('Edge threshold, normal drops, duplicate release and secondary display OK')

    def run(messages):
        data=''.join(json.dumps(m)+'\n' for m in messages)
        result=subprocess.run([exe,'--rust-service'],env=env,input=data,capture_output=True,text=True,encoding='utf8',timeout=20,check=True)
        return [json.loads(line) for line in result.stdout.splitlines()]
    env['MUSHROOM_WORK_AREAS']=json.dumps([area])
    env['MUSHROOM_DISPLAY']=json.dumps(dict(x=0,y=0,width=1280,height=800))
    for side,x in [(-1,-1535),(1,-1)]:
        requests.clear()
        requests.append(dict(type='native-state',window='pet',workArea=area,cursor=dict(x=-700,y=260)))
        call('drag-start')
        requests.append(dict(type='native-state',window='pet',cursor=dict(x=x,y=180)))
        call('drag-end')
        before=run(requests)
        last=next(m['args'] for m in reversed(before) if m.get('op')=='position')
        requests.clear()
        call('town-load')
        restored=run(requests)
        assert next(m['value'] for m in restored if m['type']=='reply')['edge']==side
        pos=next(m['args'] for m in restored if m.get('op')=='position')
        assert abs(pos['x']-last['x'])<1 and abs(pos['y']-last['y'])<1,(pos,last)
    env.pop('MUSHROOM_WORK_AREAS')
    moved=run(requests)
    pos=next(m['args'] for m in moved if m.get('op')=='position')
    size=next(m['args'] for m in moved if m.get('op')=='size')
    assert pos['x']+size['width']==1280 and 0<=pos['y']<=800-size['height']
    requests.clear()
    call('undock')
    run(requests)
    requests.clear()
    call('town-load')
    assert next(m['value'] for m in run(requests) if m['type']=='reply')['edge']==0
    print('Restart on either edge, disconnected display and undock persistence OK')
