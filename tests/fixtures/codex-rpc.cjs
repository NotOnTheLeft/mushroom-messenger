'use strict';
const rl=require('node:readline').createInterface({input:process.stdin});
rl.on('line',line=>{const m=JSON.parse(line);process.stdout.write(JSON.stringify({method:'account/updated',params:{}})+'\n');if(m.method==='hang')return;setTimeout(()=>process.stdout.write(JSON.stringify(m.method==='unsupported'?{id:m.id,error:{code:-32601,message:'Method not found'}}:{id:m.id,result:{method:m.method}})+'\n'),m.method==='slow'?50:0);});
