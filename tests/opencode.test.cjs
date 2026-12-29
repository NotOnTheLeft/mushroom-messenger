const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src-tauri/src/core/opencode.mjs'),'utf8');
async function harness(){
 const out=[];
 const mod=await import('data:text/javascript;base64,'+Buffer.from(source.replace('__CONNECTION__','"test"').replace('__ENTRY__','createReceiver')).toString('base64'));
 const receive=mod.default('/demo',v=>out.push(v));
 const emit=(type,data={},id='s1')=>receive({type,properties:{sessionID:id,...data}});
 return {out,emit,receive};
}
test('opencode v1: concurrent sessions, permissions, questions, errors, duplicate idle',async()=>{
 const {out,emit}=await harness();
 await emit('session.status',{status:{type:'busy'}});
 await emit('session.status',{status:{type:'busy'}},'s2');
 await emit('permission.asked',{id:'p1',patterns:['private']});
 await emit('question.asked',{id:'p2',questions:['secret']});
 await emit('permission.replied',{requestID:'p1'});
 assert.equal(out.at(-1).hook_event_name,'Notification');
 await emit('question.rejected',{requestID:'p2'});
 assert.equal(out.at(-1).hook_event_name,'PreToolUse');
 await emit('session.error',{error:{message:'secret'}},'s2');
 await emit('session.idle',{},'s2');
 await emit('message.updated',{info:{role:'assistant',id:'m',tokens:{input:13,output:6}}});
 await emit('message.part.updated',{part:{type:'text',messageID:'m',text:'reply'}});
 await emit('session.status',{status:{type:'idle'}});
 await emit('session.idle');
 assert.deepEqual(out.map(v=>v.hook_event_name),['OpenCodeReady','UserPromptSubmit','UserPromptSubmit','Notification','Notification','PreToolUse','StopFailure','Stop']);
 assert.equal(out.at(-1).last_assistant_message,'reply');
 assert.equal(out.at(-1).usage.input,13);
 assert.doesNotMatch(JSON.stringify(out),/private|secret/);
});
test('opencode v2: location, form, resume, usage, interruption',async()=>{
 const {out,receive}=await harness();
 const send=(type,data={},directory='/demo')=>receive({type,location:{directory},data:{sessionID:'s',...data}});
 await send('session.execution.started',{},'/elsewhere');
 await send('session.execution.started');
 await send('form.created',{form:{id:'f',sessionID:'s'}});
 await send('form.cancelled',{id:'f'});
 await send('session.text.ended',{text:'ok'});
 await send('session.usage.updated',{tokens:{input:20,output:4}});
 await send('session.execution.succeeded');
 await send('session.idle');
 assert.equal(out.at(-1).usage.scope,'session');
 await send('session.execution.started');
 await send('session.execution.interrupted');
 await send('session.status',{status:{type:'idle'}});
 assert.deepEqual(out.map(v=>v.hook_event_name),['OpenCodeReady','UserPromptSubmit','Notification','PreToolUse','Stop','UserPromptSubmit','Interrupt']);
});
test('opencode settings show installation and most recent event separately',async()=>{
 const js=fs.readFileSync(require.resolve('../src/inbox.js'),'utf8');
 const html=fs.readFileSync(require.resolve('../src/inbox.html'),'utf8');
 const nodes={};for(const [,id] of html.matchAll(/id="(oc\w+)"/g))nodes[id]={dataset:{},value:'v1'};
 const ctx={window:{messenger:{opencodeSetup:async version=>({installed:version!=='off',version:version==='off'?'':version})}},$:id=>nodes[id]};
 vm.runInNewContext(js.slice(js.indexOf('function renderOpenCode(')),ctx);
 await nodes.ocInstall.onclick();
 assert.equal(nodes.ocState.textContent,'等待首次连接');
 ctx.renderOpenCode({installed:true,version:'v1',last:Date.now()});
 assert.equal(nodes.ocState.textContent,'已收到事件');
 await nodes.ocRemove.onclick();
 assert.equal(nodes.ocState.textContent,'尚未配置');
});

test('a session snapshot and repeated message updates are never added together',async()=>{
 const {out,emit}=await harness();
 await emit('session.status',{status:{type:'busy'}});
 for(const input of [8,20])await emit('message.updated',{info:{role:'assistant',id:'m',tokens:{input,output:4}}});
 await emit('session.usage.updated',{tokens:{input:100,output:20}});
 await emit('session.idle');
 assert.deepEqual(out.at(-1).usage,{input:20,output:4,scope:'round'});
 assert.deepEqual(out.at(-1).cumulative,{input:100,output:20});
});
