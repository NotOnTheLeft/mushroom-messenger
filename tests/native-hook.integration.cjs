// Run against an actual compiled application, without initializing its desktop UI.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process');
const exe=process.env.MUSHROOM_HOOK_EXE;
test('compiled native hook forwards only allowed fields, stays bounded and always returns empty Codex output',{skip:!exe,timeout:20000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mushroom-原生's-")),connection=path.join(dir,'connection.json'),received=[];
 const server=http.createServer((req,res)=>{let data='';req.on('data',v=>data+=v);req.on('end',()=>{received.push({authorization:req.headers.authorization,data:JSON.parse(data)});res.writeHead(200);res.end('{}');});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));fs.writeFileSync(connection,JSON.stringify({port:server.address().port,token:'fixture-token-only'}));
 const run=(args,input,program=exe)=>new Promise((resolve,reject)=>{const started=performance.now(),p=spawn(program,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',v=>out+=v);p.stderr.on('data',v=>err+=v);p.stdin.on('error',()=>{});p.on('error',reject);p.on('exit',code=>resolve({code,out,err,ms:performance.now()-started}));p.stdin.end(input);});
 try{
  const input=JSON.stringify({hook_event_name:'PermissionRequest',session_id:'native-fixture',message:'需要确认，蘑菇送信',decision:'allow',api_key:'fixture-secret',source:'forged'});
  const a=await run(['--hook','--source','codex','--connection',connection],input);
  assert.equal(a.code,0);assert.equal(a.out.trim(),'{}');assert.equal(a.err,'');assert.equal(received.length,1);
  assert.deepEqual(received[0],{authorization:'Bearer fixture-token-only',data:{hook_event_name:'PermissionRequest',session_id:'native-fixture',message:'需要确认，蘑菇送信',source:'codex'}});
  const bad=await run(['--hook','--source','codex','--connection',connection],'{bad');assert.equal(bad.code,0);assert.equal(bad.out.trim(),'{}');assert.equal(received.length,1);
  const missing=await run(['--hook','--source','codex','--connection',path.join(dir,'missing.json')],input);assert.equal(missing.out.trim(),'{}');assert.ok(missing.ms<3000);
  const large=await run(['--hook','--source','codex','--connection',connection],' '.repeat(1048578));assert.equal(large.out.trim(),'{}');assert.equal(received.length,1);
  const command=require('../src/hooks').makeCommand({platform:process.platform,nativeExe:exe,nativeSource:'codex',connection,waitOutput:true});
  if(process.platform==='win32'){
   const encoded=command.match(/-EncodedCommand ([A-Za-z0-9+/=]+)/)[1];const wrapped=await run(['-NoProfile','-NonInteractive','-EncodedCommand',encoded],input,'powershell.exe');assert.equal(wrapped.code,0);assert.equal(wrapped.out.trim(),'{}');
  }else{
   const wrapped=await run(['-c',command],input,'/bin/sh');assert.equal(wrapped.code,0);assert.equal(wrapped.out.trim(),'{}');
  }
  assert.equal(received.length,2);assert.equal(received[1].data.message,'需要确认，蘑菇送信');
  const cancelled=await run(['--hook','--source','claude','--connection',connection],JSON.stringify({hook_event_name:'PostToolUseFailure',session_id:'native-fixture',tool_name:'AskUserQuestion',is_interrupt:true,tool_input:{private:'not-forwarded'}}));assert.equal(cancelled.out,'');assert.equal(received.at(-1).data.is_interrupt,true);assert.equal(received.at(-1).data.tool_input,undefined);
  console.log(JSON.stringify({nativeHookMs:Math.round(a.ms),forwarded:received.length,toolApprovalReturned:false}));
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
});
