 'use strict';
const fs=require('node:fs'),path=require('node:path'),{createInterface}=require('node:readline'),Module=require('node:module');
const {createHost}=require('./native-electron.cjs');
const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
const profile=process.env.MUSHROOM_PROFILE;if(!profile){send({type:'fatal',error:'缺少本机数据目录。'});process.exit(1);}
let display;try{display=JSON.parse(process.env.MUSHROOM_DISPLAY||'null');}catch{}
const host=createHost(send,{profile,display}),load=Module._load;Module._load=function(name,parent,isMain){return name==='electron'?host.electron:load.apply(this,arguments);};
process.on('uncaughtException',e=>{send({type:'fatal',error:e.message});host.close();setTimeout(()=>process.exit(1),50);});
process.on('unhandledRejection',e=>{send({type:'fatal',error:String(e?.message||e)});host.close();setTimeout(()=>process.exit(1),50);});
const input=createInterface({input:process.stdin,crlfDelay:Infinity});input.on('line',line=>{if(line.length>2*1024*1024)return;try{host.receive(JSON.parse(line));}catch{}});input.on('close',()=>{host.close();setTimeout(()=>process.exit(0),100);});
require('./main.js');
