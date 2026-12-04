'use strict';
// A hook must never block Claude Code or write to its stdout/stderr.
const fs=require('node:fs'),http=require('node:http');let input='';
const isCodex=process.argv.includes('--codex');function finish(){if(isCodex)process.stdout.write('{}\n');process.exit(0);}
const timer=setTimeout(()=>finish(),1800);timer.unref();
process.on('uncaughtException',()=>finish());process.on('unhandledRejection',()=>finish());
process.stdin.setEncoding('utf8');process.stdin.on('data',s=>{input+=s;if(input.length>1048576)finish();});
process.stdin.on('end',()=>{try{const raw=JSON.parse(input),connection=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));if(!Number.isInteger(connection.port)||connection.port<1024||connection.port>65535)finish();const allowed=['hook_event_name','turn_id','session_id','cwd','notification_type','message','title','tool_name','tool_use_id','is_interrupt','last_assistant_message','error','background_tasks'];const body=Object.fromEntries(allowed.filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]]));body.source=isCodex?'codex':'claude';const json=JSON.stringify(body);const req=http.request({hostname:'127.0.0.1',port:connection.port,path:'/hook',method:'POST',headers:{'Authorization':'Bearer '+connection.token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(json)},timeout:900},res=>{res.resume();res.on('end',()=>finish());});req.on('timeout',()=>{req.destroy();finish();});req.on('error',()=>finish());req.end(json);}catch{finish();}});
