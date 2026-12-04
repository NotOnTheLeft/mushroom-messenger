'use strict';
const fs=require('node:fs'),path=require('node:path');
const MARKER='mushroom-messenger-hook-v1';
const EVENTS=['SessionStart','UserPromptSubmit','PreToolUse','PostToolUse','PostToolUseFailure','Notification','Stop','StopFailure','SessionEnd'];
function read(file){try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}catch(e){if(e.code==='ENOENT')return{};throw Error('Claude Code 配置不是有效 JSON，已保留原文件，请先修复配置。');}}
function ours(h){return h&&((typeof h.command==='string'&&h.command.includes(MARKER))||(h.type==='http'&&h.headers&&h.headers['X-Mushroom-Messenger']===MARKER));}
function remove(settings){const next=JSON.parse(JSON.stringify(settings));if(next.hooks)for(const event of Object.keys(next.hooks)){if(!Array.isArray(next.hooks[event]))continue;next.hooks[event]=next.hooks[event].map(group=>({...group,hooks:Array.isArray(group.hooks)?group.hooks.filter(h=>!ours(h)):group.hooks})).filter(group=>!Array.isArray(group.hooks)||group.hooks.length);if(!next.hooks[event].length)delete next.hooks[event];}if(next.hooks&&!Object.keys(next.hooks).length)delete next.hooks;return next;}
function write(file,settings){fs.mkdirSync(path.dirname(file),{recursive:true});let backup='';if(fs.existsSync(file)){backup=file+'.mushroom-backup-'+Date.now();fs.copyFileSync(file,backup);fs.chmodSync(backup,fs.statSync(file).mode&0o777);}const tmp=file+'.mushroom.tmp';fs.writeFileSync(tmp,JSON.stringify(settings,null,2)+'\n',{mode:0o600});fs.renameSync(tmp,file);return backup;}
function makeCommand({platform,exe,bridge,connection,waitOutput=false,nativeExe,nativeSource='claude'}){
 if(nativeExe){
  if(!['claude','codex'].includes(nativeSource))throw Error('不支持的事件来源');
  if(platform==='win32'){
   const quote=s=>"'"+s.replace(/['\u2018\u2019\u201a\u201b]/g,c=>c+c)+"'";
   const script="$ErrorActionPreference='SilentlyContinue';$ProgressPreference='SilentlyContinue';[Console]::InputEncoding=New-Object System.Text.UTF8Encoding;$OutputEncoding=New-Object System.Text.UTF8Encoding;$inputJson=[Console]::In.ReadToEnd();$inputJson | & "+quote(nativeExe)+' --hook --source '+nativeSource+' --connection '+quote(connection)+(waitOutput?' | Out-String -Stream':'')+';exit 0';
   return 'powershell.exe -NoProfile -NonInteractive -EncodedCommand '+Buffer.from(script,'utf16le').toString('base64')+' # '+MARKER;
  }
  const quote=s=>"'"+s.replace(/'/g,"'\\''")+"'";
  return quote(nativeExe)+' --hook --source '+nativeSource+' --connection '+quote(connection)+' --marker '+MARKER;
 }
 if(platform==='win32'){
  const quote=s=>"'"+s.replace(/'/g,"''")+"'";
  const script="$ErrorActionPreference='SilentlyContinue';$ProgressPreference='SilentlyContinue';[Console]::InputEncoding=New-Object System.Text.UTF8Encoding;$OutputEncoding=New-Object System.Text.UTF8Encoding;$inputJson=[Console]::In.ReadToEnd();$env:ELECTRON_RUN_AS_NODE='1';$inputJson | & "+quote(exe)+' '+quote(bridge)+' '+quote(connection)+(waitOutput?' | Out-String -Stream':'')+';exit 0';
  return 'powershell.exe -NoProfile -NonInteractive -EncodedCommand '+Buffer.from(script,'utf16le').toString('base64')+' # '+MARKER;
 }
 const quote=s=>"'"+s.replace(/'/g,"'\\''")+"'";
 return 'ELECTRON_RUN_AS_NODE=1 '+quote(exe)+' '+quote(bridge)+' '+quote(connection)+' # '+MARKER;
}
function install(file,options){const next=remove(read(file));next.hooks=next.hooks||{};const command=options.direct?null:makeCommand(options);for(const event of EVENTS){next.hooks[event]=next.hooks[event]||[];next.hooks[event].push({matcher:event==='Notification'?'permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input|idle_prompt':['PreToolUse','PostToolUse','PostToolUseFailure'].includes(event)?'.*':'',hooks:[options.direct?{type:'http',url:'http://127.0.0.1:'+options.direct.port+'/hook',headers:{Authorization:'Bearer '+options.direct.token,'X-Mushroom-Messenger':MARKER},timeout:1}:{type:'command',command,async:!['UserPromptSubmit','Stop','StopFailure','SessionEnd'].includes(event),timeout:4}]});}const backup=write(file,next);return{installed:true,backup,events:EVENTS};}
function uninstall(file){const next=remove(read(file));const backup=write(file,next);return{installed:false,backup};}
function status(file){const config=read(file);const events=Object.entries(config.hooks||{}).filter(([,groups])=>Array.isArray(groups)&&groups.some(g=>Array.isArray(g.hooks)&&g.hooks.some(ours))).map(([event])=>event);return{installed:EVENTS.every(e=>events.includes(e)),events,file,mode:Object.values(config.hooks||{}).some(groups=>Array.isArray(groups)&&groups.some(g=>Array.isArray(g.hooks)&&g.hooks.some(h=>ours(h)&&h.type==='http')))?'direct':'bridge'};}
module.exports={MARKER,EVENTS,install,uninstall,status,makeCommand,remove};
