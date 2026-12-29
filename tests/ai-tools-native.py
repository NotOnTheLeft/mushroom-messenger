"""Run against a local native binary, with synthetic profiles and no real AI accounts."""
import datetime
import json
import os
from pathlib import Path
import queue
import socket
import subprocess
import sys
import tempfile
import threading
import time

exe = Path(sys.argv[1] if len(sys.argv)>1 else 'release/Windows-x64/mushroom-messenger.exe').resolve()

def run(root):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=str(sock.getsockname()[1])
    profile=root/'town'
    profile.mkdir()
    env=dict(os.environ,HOME=str(root),USERPROFILE=str(root),MUSHROOM_PROFILE=str(profile),
             MUSHROOM_PORT=port,MUSHROOM_SETTINGS=str(root/'.claude/settings.json'),
             CODEX_HOME=str(root/'.codex'),OPENCODE_CONFIG_DIR=str(root/'opencode'),
             GEMINI_CLI_HOME=str(root),QWEN_RUNTIME_DIR=str(root/'.qwen'),
             COPILOT_HOME=str(root/'.copilot'),KIMI_CODE_HOME=str(root/'.kimi-code'))
    epoch=datetime.datetime.now(datetime.timezone.utc)
    stamp=epoch.isoformat()
    def fixture(name,*rows):
        path=root/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(''.join(json.dumps(row)+'\n' for row in rows),encoding='utf8')
    message=dict(type='assistant',timestamp=stamp,sessionId='s',requestId='r',
                 message=dict(id='a',model='claude-sonnet-4-6',usage=dict(input_tokens=40,
                 cache_creation_input_tokens=10,cache_read_input_tokens=40,output_tokens=10)))
    fixture('.claude/projects/demo/one.jsonl',message,message)
    fixture('.gemini/settings.json',{'other':'keep','hooks':{'AfterAgent':[{'hooks':[{'type':'command','command':'other'}]}]}})
    fixture('.gemini/tmp/demo/chats/session-1.jsonl',dict(sessionId='s'),dict(type='gemini',id='m',
            timestamp=stamp,model='gemini-4-carbon',tokens=dict(input=60,output=20,cached=30,thoughts=20,total=100)))
    fixture('.gemini/tmp/demo/chats/session-2.json',dict(sessionId='s2',messages=[
            dict(type='gemini',id='m2',timestamp=stamp,tokens=dict(input=10,output=10,total=20))]))
    fixture('.qwen/projects/demo/chats/s.jsonl',dict(type='assistant',uuid='x',sessionId='s',timestamp=stamp,
            usageMetadata=dict(promptTokenCount=30,candidatesTokenCount=10,totalTokenCount=40)))
    fixture('.copilot/session-state/s/events.jsonl',dict(type='assistant.usage',timestamp=stamp,id='ev',
            data=dict(inputTokens=40,outputTokens=10)),dict(type='session.shutdown',timestamp=stamp,data=dict(totalTokens=50)))
    fixture('.kimi-code/sessions/g/s/agents/main/wire.jsonl',dict(timestamp=epoch.timestamp(),
            message=dict(type='StatusUpdate',payload=dict(token_usage=dict(input_other=10,input_cache_read=10,output=10)))))
    fixture('.cline/data/tasks/one/ui_messages.json',[dict(ts=int(epoch.timestamp()*1000),say='api_req_started',
            text=json.dumps(dict(tokensIn=10,tokensOut=10,cacheReads=5,cacheWrites=5)))])
    with subprocess.Popen([exe,'--rust-service'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                          text=True,encoding='utf8') as proc:
        replies=queue.Queue()
        def read():
            for line in proc.stdout:
                v=json.loads(line)
                if v.get('type')=='reply':replies.put(v)
        threading.Thread(target=read,daemon=True).start()
        def send(data):
            proc.stdin.write(json.dumps(data)+'\n')
            proc.stdin.flush()
        def call(channel,*args,window='inbox'):
            send(dict(type='request',mode='invoke',id=1,window=window,channel=channel,args=args))
            item=replies.get(timeout=10)
            assert 'error' not in item,(channel,item.get('error'))
            return item['value']
        def get():
            return call('snapshot',window='pet')
        def await_amount(wanted):
            for _ in range(37):
                today=get().get('desktopUsage') or {}
                if today.get('total')==wanted:return today
                time.sleep(.25)
            raise AssertionError((wanted,today))
        def hook(tool,event):
            raw=json.dumps(dict(session_id='s',sessionId='s',conversation_id='s',cwd=str(root),
                     status='completed',prompt='private-test-prompt',prompt_response='demo')).encode()
            result=subprocess.run([exe,'--hook','--source',tool,'--event',event,'--connection',profile/'connection.json'],
                    env=env,input=raw,capture_output=True,timeout=7,check=True)
            assert result.stdout.strip() in [b'',b'{}']
        def event(kind,**data):
            send(dict(type='hook-event',id='test',value=dict(session_id='same',source='opencode',hook_event_name=kind,**data)))
        try:
            call('inbox',window='pet')
            assert not get().get('desktopUsage')
            assert call('install-hooks')['installed']
            assert call('opencode-setup','v2')['installed']
            active=['gemini','copilot','cursor','kimi','qwen','cline']
            for tool in active:
                info=call('integration-setup',dict(tool=tool,enabled=True))
                assert info['installed'],(tool,info)
            for tool,start,end in [('gemini','BeforeAgent','AfterAgent'),('copilot','userPromptSubmitted','agentStop'),
                                   ('cursor','beforeSubmitPrompt','stop'),('kimi','TurnStarted','Stop'),('qwen','UserPromptSubmit','Stop')]:
                hook(tool,start)
                if tool=='qwen':
                    hook(tool,'PermissionRequest')
                    assert get()['waiting']==1
                hook(tool,end)
                assert any(n['source']==tool and n['kind']=='done' for n in get()['letters']),tool
            assert 'private-test-prompt' not in str(get())
            event('OpenCodeReady')
            for scope,amount in [('session',100),('session',120),('session',110),('session',120),('round',10)]:
                event('UserPromptSubmit')
                for _ in range(2):
                    event('Stop',usageVersion=2,usage=dict(input=amount,output=0,scope=scope))
            today=await_amount(400)
            assert {t['id']:t['total'] for t in today['tools']}==dict(
              claude=100,gemini=120,qwen=40,copilot=50,kimi=30,cline=30,opencode=30)
            assert 'sessions' not in str(today)
            call('usage-active',True)
            for _ in range(50):
                report=call('usage-snapshot')
                if not report['busy']:break
                time.sleep(.15)
            assert sum(r['today']['total'] for r in [report]+report['otherTools'])==400
            call('usage-active',False)
            call('preferences',dict(desktopTokens=False))
            assert not get().get('desktopUsage')
            call('preferences',dict(desktopTokens=True))
            await_amount(400)
            for tool in active:
                assert not call('integration-setup',dict(tool=tool,enabled=False))['installed']
            assert json.loads((root/'.gemini/settings.json').read_text(encoding='utf8'))=={
                'other':'keep','hooks':{'AfterAgent':[{'hooks':[{'type':'command','command':'other'}]}]}}
            await_amount(130)
            call('opencode-setup','off')
            await_amount(100)
            call('uninstall-hooks')
            assert not get().get('desktopUsage')
            print('OK: isolated tool setup, real hook bridge, daily counters, idempotent OpenCode, filter and unbind')
        finally:
            proc.stdin.close()
            proc.wait(timeout=10)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        run(Path(folder))
