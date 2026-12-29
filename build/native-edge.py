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

    def preference(**values):
        requests.append(dict(type='request',window='inbox',channel='preferences',mode='invoke',
                             args=[values],id=len(requests)+1))
    def reply(messages, request_id):
        return next(m['value'] for m in messages if m['type']=='reply' and m['id']==request_id)
    saved=pathlib.Path(folder)/'pet-position.json'
    manual=saved.read_bytes()
    for side,x in [(-1,-1470),(1,-500)]:
        requests.clear()
        call('inbox')
        preference(idleMotion=False,autoDock=True)
        requests.append(dict(type='native-state',window='pet',workArea=area))
        requests.append(dict(type='native-state',window='pet',bounds=dict(x=x,y=130,width=350,height=138)))
        call('auto-dock')
        call('town-load')
        requests.append(dict(type='menu',id='menu.autoDock'))
        call('snapshot')
        call('auto-dock')
        messages=run(requests)
        assert reply(messages,5) and reply(messages,6)['edge']==side
        assert not reply(messages,8)['preferences']['autoDock'] and not reply(messages,9)
        positions=[m['args'] for m in messages if m.get('op')=='position']
        assert positions[-2]['x']==(-1536 if side<0 else -350)
        assert abs(positions[-1]['x']-x)<1 and positions[-1]['y']==130
        assert saved.read_bytes()==manual
    requests.clear()
    call('snapshot')
    call('auto-dock')
    call('inbox')
    preference(autoDock=True)
    call('town-panel',True)
    call('auto-dock')
    call('town-panel',False)
    requests.append(dict(type='auto-quiet',enabled=True))
    call('auto-dock')
    requests.append(dict(type='auto-quiet',enabled=False))
    call('auto-dock')
    messages=run(requests)
    assert not reply(messages,1)['preferences']['autoDock']
    assert all(reply(messages,i) is False for i in (2,6,9))
    assert reply(messages,11) and saved.read_bytes()==manual
    requests.clear()
    call('town-load')
    assert reply(run(requests),1)['edge']==0
    print('Automatic positioning, settings/tray persistence, panel, quiet and manual location OK')

    # Switch through the same save path used by first launch and the mode picker.
    def mode(value):
        call('town-save',dict(mode=value,beds=[-1]*5),0,0)
    def check_modes(expected):
        messages=run(requests)
        states=[reply(messages,r['id']) for r in requests if r.get('channel')=='snapshot']
        assert [s['preferences']['autoDock'] for s in states]==expected
        menus=[m['args']['entries'] for m in messages if m.get('op')=='tray-menu']
        last=next(i for group in menus[-1] for i in group.get('submenu',[]) if i.get('id')=='menu.autoDock')
        assert last['checked'] is expected[-1]
        requests.clear()

    profile=pathlib.Path(folder)/'modes'
    profile.mkdir()
    env['MUSHROOM_PROFILE']=str(profile)
    requests.clear()
    call('snapshot')
    for value in (0,1,2,0):
        mode(value)
        call('snapshot')
    check_modes([False,True,False,False,True])
    call('inbox')
    preference(autoDock=False)
    call('snapshot')
    mode(1)
    requests.append(dict(type='menu',id='menu.autoDock'))
    call('snapshot')
    mode(2)
    call('snapshot')
    check_modes([False,True,False])
    for value in (1,0,2):
        mode(value)
        call('snapshot')
    check_modes([True,False,False])
    print('Work-only default, independent settings/tray overrides and mode persistence OK')
    for previous_mode,old,expected_work in [(1,True,True),(1,False,True),(0,False,False)]:
        legacy=dict(sessions={},letters=[],preferences=dict(autoDock=old))
        (profile/'postbox.json').write_text(json.dumps(legacy))
        (profile/'companion.json').write_text(json.dumps(dict(town=dict(mode=previous_mode,beds=[-1]*5))))
        for value in (1,2,0):
            mode(value)
            call('snapshot')
        check_modes([False,False,expected_work])
        call('snapshot')
        check_modes([expected_work])
    print('Legacy global switch migrated once, work-mode opt-out preserved')

    # Independent manual locations survive a visit to another mode and a restart.
    profile=pathlib.Path(folder)/'post-life'
    profile.mkdir()
    env['MUSHROOM_PROFILE']=str(profile)
    area=dict(x=0,y=0,width=1280,height=800)
    env['MUSHROOM_WORK_AREAS']=json.dumps([area])
    requests.clear()
    for value,x in [(0,1),(1,710),(2,1278)]:
        mode(value)
        requests.append(dict(type='native-state',window='pet',workArea=area,cursor=dict(x=500,y=330)))
        call('drag-start',0.5)
        requests.append(dict(type='native-state',window='pet',cursor=dict(x=x,y=415)))
        call('drag-end')
    run(requests)
    slots=json.loads((profile/'pet-position.json').read_bytes())['byMode']
    assert [slots[k]['edge'] for k in ['work','companion','town']]==[-1,0,1],slots
    requests.clear()
    for value in (1,0,2):
        mode(value)
        call('town-load')
    results=run(requests)
    assert [reply(results,r['id'])['edge'] for r in requests if r.get('channel')=='town-load']==[0,-1,1]
    print('Three independent locations persisted across restart and mode changes')

    def send_note(i):
        requests.append(dict(type='hook-event',id=str(i),value=dict(source='codex',session_id='abcdefff-1234-4123-b123-%012d'%i,hook_event_name='Stop',last_assistant_message='sample')))
    requests.clear()
    for count in (0,101):
        call('town-save',dict(mode=0,beds=[0]*5,stats=[int(count>0),0,count,0,0,-1],love=int(count>0)*5,seen=1024 if count else 0),0,0)
    send_note(1)
    send_note(2)
    requests.append(dict(type='auto-quiet',enabled=True))
    send_note(3)
    send_note(4)
    requests.extend([dict(type='auto-quiet',enabled=False)]*2)
    call('snapshot')
    messages=run(requests)
    alerts=[m['value'] for m in messages if m.get('name')=='alert']
    assert len(alerts)==3 and alerts[1]['batched'] and alerts[2]['recapCount']==2,alerts
    snapshot=reply(messages,len(requests))
    assert len(snapshot['mailboxIds'])==4 and 'mailboxDue' not in snapshot
    assert snapshot['pose']=='idle' and snapshot['unread']==4
    journal=snapshot['companion']['journal']
    day=journal['days'][0]
    assert day['letters']==4 and day['done']==4 and day['keys']==101 and day['harvest']==1 and day['love']==5
    assert journal['keys']['goal']==100 and journal['first']==journal['rare10']==day['day']
    assert 'sample' not in json.dumps(journal)
    requests.clear()
    call('open-session',alerts[0]['id'])
    call('open-session','missing')
    call('inbox')
    for level in (5,15):
        requests.append(dict(type='request',window='inbox',channel='town-control',mode='invoke',args=[dict(action='bond',value=level)],id=len(requests)+1))
    messages=run(requests)
    urls=[m['args']['url'] for m in messages if m.get('op')=='open-session']
    assert urls==['codex://threads/abcdefff-1234-4123-b123-000000000001'],urls
    assert reply(messages,4) and not reply(messages,5)
    print('Delivery batching, one fullscreen recap, growth log, session dispatch and affection thresholds OK')

    requests.clear()
    requests.append(dict(type='auto-quiet',enabled=True))
    send_note(5)
    call('read-all')
    send_note(6)
    requests.append(dict(type='auto-quiet',enabled=False))
    messages=run(requests)
    notices=[m['value'] for m in messages if m.get('name')=='alert']
    assert len(notices)==1 and notices[0]['recapCount']==1
    assert notices[0]['sessionId'].endswith('000006')
    print('Already read letters are excluded from the recap')
