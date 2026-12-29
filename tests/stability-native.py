"""Exercise the native service with isolated synthetic mail, sessions and logs."""
import datetime
import json
import os
import queue
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path


def run(root, exe):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=str(sock.getsockname()[1])
    env=dict(os.environ,USERPROFILE=root,HOME=root,APPDATA=root,OPENCODE_CONFIG_DIR=root,
             KIMI_CODE_HOME=root,GEMINI_CLI_HOME=root,COPILOT_HOME=root,QWEN_RUNTIME_DIR=root,
             MUSHROOM_PROFILE=root,CODEX_HOME=root,MUSHROOM_PORT=port,MUSHROOM_SETTINGS=root/'claude.json')
    env={key:str(value) for key,value in env.items()}
    at=int(time.time()*1000)
    letters=[dict(id=str(i),sessionId=str(i),signature='seed:'+str(i),source='claude',
                  project='archive' if i==1 else 'test',read=False,title='ok',body='sample',
                  createdAt=at-2000+i,kind='waiting' if i==0 else 'done') for i in range(199,-1,-1)]
    sessions={str(i):dict(id=str(i),status='waiting' if i==0 else 'working' if i<85 else 'ended',
                          source='claude',lastSeen=at-2000+i,round=1) for i in range(130)}
    prefs=dict(retentionDays=0,autoRead=False,desktopTokens=False)
    (root/'postbox.json').write_text(json.dumps(dict(sessions=sessions,letters=letters,preferences=prefs)),encoding='utf8')
    with subprocess.Popen([exe,'--rust-service'],env=env,stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE,text=True,encoding='utf8') as proc:
        messages=queue.Queue()
        def read():
            for line in proc.stdout:
                messages.put(json.loads(line))
        threading.Thread(target=read,daemon=True).start()
        def send(message):
            proc.stdin.write(json.dumps(message)+'\n')
            proc.stdin.flush()
        def next_message(kind):
            while True:
                item=messages.get(timeout=12)
                if item['type']==kind:
                    return item
        def call(channel,*args,window='inbox'):
            send(dict(type='request',mode='invoke',id=1,window=window,channel=channel,args=args))
            reply=next_message('reply')
            assert 'error' not in reply,reply.get('error')
            return reply['value']
        def event(source,name,sid,**kwargs):
            send(dict(type='hook-event',id='e',value=dict(source=source,hook_event_name=name,session_id=sid,**kwargs)))
        def refresh(force=False):
            report=call('usage-refresh',force)
            for _ in range(100):
                if not report.get('busy'):break
                time.sleep(.04)
                report=call('usage-snapshot')
            assert report['status']=='ready' and not report['busy'],report.get('error')
            return report
        try:
            call('inbox',window='pet')
            event('claude','Stop','new')
            state=call('snapshot')
            assert state['letterCount']==state['unread']==201 and len(state['letters'])==40
            assert state['waiting']==1 and state['working']==84
            saved=json.loads((root/'postbox.json').read_bytes())
            assert '0' in saved['sessions'] and len(saved['sessions'])<=117
            mail=[n['id'] for p in range(6) for n in call('mail-page',dict(page=p))['letters']]
            assert mail[0]=='0' and len(set(mail))==201
            assert call('mail-page',dict(term='ARCHIVE'))['total']==1
            call('preferences',dict(hideProjects=True))
            assert call('mail-page',dict(term='archive'))['total']==0
            call('preferences',dict(hideProjects=False))
            call('read-all',dict(revision=call('snapshot')['mailRevision']),window='pet')
            assert call('snapshot')['unread']==0
            print('OK 201 letters, 85 active sessions, paging, private search and bulk read')
            event('claude','UserPromptSubmit','live')
            event('claude','PreToolUse','live',tool_name='AskUserQuestion')
            assert call('snapshot')['waiting']==2
            event('claude','Stop','live')
            final=call('snapshot')
            assert final['waiting']==1 and any(n['kind']=='resolved' for n in final['letters'])
            assert not any(n['sessionId']=='live' and n['kind']=='waiting' for n in final['letters'])
            call('read-all')
            call('opencode-setup','v2')
            event('opencode','OpenCodeReady','ready')
            event('terminal','StopFailure','window-2',tool_name='OpenCode')
            assert call('snapshot')['unread']==1
            event('opencode','Stop','first',terminal_id='a')
            for token in ['a','b']:
                event('terminal','Stop','exit-'+token,tool_name='OpenCode',terminal_id=token)
            assert call('snapshot')['unread']==3
            event('terminal','StopFailure','exit-c',tool_name='OpenCode',terminal_id='a')
            assert call('snapshot')['unread']==4
            for count in [100,120,110,120]:
                event('opencode','UserPromptSubmit','counters')
                event('opencode','Stop','counters',usageVersion=2,usage=dict(input=count,output=0,scope='session'))
            call('snapshot')
            ledger=json.loads((root/'opencode-counters.json').read_bytes())
            assert sum(row['usage']['total_tokens'] for row in ledger['records'])==20
            call('opencode-setup','off')
            print('OK scoped terminal deduplication and OpenCode cumulative high-water mark')
            call('install-hooks')
            project=root/'projects'/'test'
            project.mkdir(parents=True)
            row=dict(type='assistant',sessionId='one',timestamp=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                     message=dict(model='test',usage=dict(input_tokens=90,output_tokens=10)))
            path=project/'log.jsonl'
            def append(start,end):
                with path.open('a',encoding='utf8') as stream:
                    for i in range(start,end):
                        row['requestId']=row['message']['id']=str(i)
                        print(json.dumps(row),file=stream)
            append(0,20)
            call('usage-active',True)
            assert refresh()['all']['total']==2000
            assert refresh()['changedFiles']==0
            append(20,23)
            added=refresh()
            assert added['all']['total']==2300
            assert added['days']==refresh(True)['days']
            append(22,23)
            assert refresh()['all']['total']==2300
            path.unlink()
            append(0,2)
            assert refresh()['all']['total']==200
            call('usage-active',False)
            assert call('storage-info')['cache']['claude']>0
            send(dict(type='request',mode='invoke',id=2,window='inbox',channel='privacy-action',args=['cache/claude']))
            while True:
                msg=messages.get(timeout=6)
                if msg.get('op')=='dialog-confirm':break
            send(dict(type='native-reply',id=msg['id'],value={'response':0}))
            result=next_message('reply')
            assert result.get('value',{}).get('ok'),result
            assert call('storage-info')['cache']['claude']==0
            assert path.exists() and (root/'opencode-counters.json').exists()
            print('OK incremental totals, forced rebuild, truncation and selective cache clearing')
        finally:
            proc.stdin.close()
            proc.wait(timeout=10)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        run(Path(tmp),Path(sys.argv[1] if len(sys.argv)>1 else 'release/Windows-x64/mushroom-messenger.exe').resolve())
