'use strict';
const fs=require('node:fs'),path=require('node:path'),base=require('./hooks');
const MARKER='mushroom-messenger-codex-v1',EVENTS=['SessionStart','UserPromptSubmit','PreToolUse','PermissionRequest','Stop','Interrupt','SessionEnd'];
const ours=h=>h&&typeof h.command==='string'&&h.command.includes(MARKER);
function read(file){try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}catch(e){if(e.code==='ENOENT')return{};throw Error('Codex hooks.json 不是有效 JSON，原文件已保留。');}}
function clean(config){const out=JSON.parse(JSON.stringify(config));if(out.hooks)for(const event of Object.keys(out.hooks)){if(!Array.isArray(out.hooks[event]))continue;out.hooks[event]=out.hooks[event].map(group=>({...group,hooks:Array.isArray(group.hooks)?group.hooks.filter(h=>!ours(h)):group.hooks})).filter(group=>!Array.isArray(group.hooks)||group.hooks.length);if(!out.hooks[event].length)delete out.hooks[event];}if(out.hooks&&!Object.keys(out.hooks).length)delete out.hooks;return out;}
function write(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});let backup='';if(fs.existsSync(file)){backup=file+'.mushroom-backup-'+Date.now();fs.copyFileSync(file,backup);fs.chmodSync(backup,fs.statSync(file).mode&0o777);}const tmp=file+'.mushroom.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{mode:0o600});fs.renameSync(tmp,file);return backup;}
function status(file){const c=read(file),events=Object.entries(c.hooks||{}).filter(([,groups])=>Array.isArray(groups)&&groups.some(g=>Array.isArray(g.hooks)&&g.hooks.some(ours))).map(([event])=>event);return{file,events,installed:EVENTS.every(e=>events.includes(e)),trustRequired:true};}
function install(file,options){const c=clean(read(file));c.hooks=c.hooks||{};const command=base.makeCommand({...options,nativeSource:'codex',waitOutput:true}).replace(base.MARKER,MARKER);for(const event of EVENTS){c.hooks[event]=c.hooks[event]||[];c.hooks[event].push({hooks:[{type:'command',command,async:!['SessionEnd','Stop','PermissionRequest','UserPromptSubmit'].includes(event),timeout:3}]});}return{...statusObject(file),backup:write(file,c)};}
function statusObject(file){return{file,installed:true,events:EVENTS,trustRequired:true};}
function uninstall(file){return{installed:false,backup:write(file,clean(read(file)))};}
module.exports={MARKER,EVENTS,status,install,uninstall};
