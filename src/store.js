'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {redactSecrets,publicRecord}=require('./privacy');
const titleFor={done:'本轮回复结束',waiting:'需要你确认',error:'本轮发生异常',background:'已回复，后台仍在工作',interrupted:'本轮已中断'};
const projectName=cwd=>path.posix.basename(String(cwd||'').replace(/\\/g,'/'))||'未命名项目';
class Postbox{
 constructor(file,now=()=>Date.now()){this.file=file;this.now=now;this.data={sessions:{},letters:[],preferences:{sound:true,voice:false,notifications:true,autoRead:true,idleMotion:true,scale:1,saveSummaries:true,redactSecrets:true,hideProjects:false,retentionDays:0,groupLetters:false,waitingPriority:true,quietEnabled:false,quietStart:'23:00',quietEnd:'08:00',urgentBypass:false}};try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));if(saved.sessions&&Array.isArray(saved.letters))this.data={...this.data,...saved,preferences:{...this.data.preferences,...saved.preferences}};}catch{}this.version=0;if(this.prune())this.save();}
 save(){if(!this.file)return;fs.mkdirSync(path.dirname(this.file),{recursive:true});const tmp=this.file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(this.data),{mode:0o600});fs.renameSync(tmp,this.file);}
 receive(input){if(!input||typeof input!=='object')throw Error('Invalid event');const event=String(input.hook_event_name||'');let id=String(input.session_id||'').slice(0,160);if(!id)throw Error('Missing session');
  const source=input.source==='codex'?'codex':'claude',nativeId=id;if(source==='codex')id='codex:'+id;
  const now=this.now(),cwd=String(input.cwd||'').slice(0,4096);let s=this.data.sessions[id]||{id,project:projectName(cwd),cwd,round:0,status:'idle',lastSeen:now,demo:!!input.demo,source,nativeSessionId:nativeId};s.source=source;s.nativeSessionId=nativeId;s.lastSeen=now;if(cwd){s.cwd=cwd;s.project=projectName(cwd);}this.data.sessions[id]=s;let kind=null,body='',title='';
  if(event==='SessionStart'){if(!s.round)s.status='idle';}
  else if(event==='UserPromptSubmit'){delete s.waitingTool;if(this.data.preferences.autoRead)this.data.letters.filter(n=>n.sessionId===id).forEach(n=>n.read=true);s.round++;s.roundEnded=false;s.status='working';}
  else if(event==='PreToolUse'){if(s.roundEnded)return null;if(input.tool_name==='AskUserQuestion'){s.waitingTool={name:'AskUserQuestion',id:String(input.tool_use_id||'').slice(0,160)};s.status='waiting';kind='waiting';body=(source==='codex'?'Codex':'Claude')+' 有一个问题，需要你回到终端回答。';}else{delete s.waitingTool;if(this.data.preferences.autoRead)this.data.letters.filter(n=>n.sessionId===id&&n.round===s.round&&n.kind==='waiting').forEach(n=>n.read=true);s.status='working';}}
  else if(['PostToolUse','PostToolUseFailure'].includes(event)){if(s.roundEnded)return null;const interrupted=event==='PostToolUseFailure'&&input.is_interrupt===true,w=s.waitingTool;if(!interrupted&&s.status==='waiting'&&w&&((w.id&&input.tool_use_id&&w.id!==input.tool_use_id)||(w.name&&input.tool_name&&w.name!==input.tool_name)))return null;delete s.waitingTool;if(this.data.preferences.autoRead)this.data.letters.filter(n=>n.sessionId===id&&n.round===s.round&&n.kind==='waiting').forEach(n=>n.read=true);s.status=interrupted?'idle':'working';if(interrupted)s.roundEnded=true;}
  else if(event==='PermissionRequest'){if(s.roundEnded)return null;s.status='waiting';kind='waiting';body='Codex 正在等待授权，请回到 Codex 审核。';}
  else if(event==='Interrupt'){s.roundEnded=true;s.status='idle';kind='interrupted';body='Codex 本轮已被中断，请回到会话查看。';}
  else if(event==='Notification'){
   const type=input.notification_type||'';
   if(!s.roundEnded&&['permission_prompt','elicitation_dialog','elicitation_url_dialog','agent_needs_input'].includes(type)){s.status='waiting';kind='waiting';body=String(input.message||'Claude 正在等待你的确认。');}
   else if(type==='idle_prompt'){if(!this.data.letters.some(n=>n.sessionId===id&&n.round===s.round&&['done','background'].includes(n.kind))){kind='done';s.status='idle';body='Claude 正在等待下一条消息。';}}
  }else if(event==='Stop'){
   const background=Array.isArray(input.background_tasks)&&input.background_tasks.some(t=>!['completed','cancelled','failed','done'].includes(t.status));kind=background?'background':'done';s.roundEnded=!background;s.status=background?'working':'idle';body=String(input.last_assistant_message||'本轮回复已经结束，可以回终端查看结果。');
  }else if(event==='StopFailure'){kind='error';s.roundEnded=true;s.status='error';body=String(input.error||input.message||input.last_assistant_message||'Claude 本轮因异常停止，请回终端查看详情。');}
  else if(event==='SessionEnd'){s.status='ended';s.roundEnded=true;}
  else return null;
  let notification=null;
  if(kind){title=titleFor[kind];const signature=[id,s.round,kind].join(':');const existing=this.data.letters.find(n=>n.signature===signature);let normalized=body.replace(/\x1b\[[0-9;]*[A-Za-z]/g,'').slice(0,2500);if(!this.data.preferences.saveSummaries)normalized='';else if(this.data.preferences.redactSecrets)normalized=redactSecrets(normalized);
   if(existing){const changed=existing.body!==normalized;existing.body=normalized;existing.updatedAt=now;if(changed&&now-existing.createdAt>3000){existing.read=false;notification=existing;}}
   else{notification={id:crypto.randomUUID(),signature,sessionId:id,nativeSessionId:nativeId,source,round:s.round,kind,title,body:normalized,cwd:s.cwd,project:s.project,createdAt:now,updatedAt:now,read:false,demo:s.demo};this.data.letters.unshift(notification);}
  }
  this.data.letters=this.data.letters.slice(0,200);const all=Object.values(this.data.sessions).sort((a,b)=>b.lastSeen-a.lastSeen);this.data.sessions=Object.fromEntries(all.slice(0,80).map(s=>[s.id,s]));this.prune();this.version++;this.save();return notification;
 }
 mark(id){const n=this.data.letters.find(n=>n.id===id);if(n){n.read=true;this.version++;this.save();}}
 markVisible(ids){if(!this.data.preferences.autoRead)return 0;const wanted=new Set(ids);let count=0;for(const n of this.data.letters)if(!n.read&&wanted.has(n.id)){n.read=true;count++;}if(count){this.version++;this.save();}return count;}
 markSelected(ids){if(!Array.isArray(ids)||ids.length>200||ids.some(id=>typeof id!=='string'))throw Error('Invalid letter selection');const selected=new Set(ids);let count=0;for(const n of this.data.letters)if(!n.read&&selected.has(n.id)){n.read=true;count++;}if(count){this.version++;this.save();}return count;}
 markAll(){this.data.letters.forEach(n=>n.read=true);this.version++;this.save();}
 preferences(p){for(const k of ['sound','voice','notifications','autoRead','idleMotion','saveSummaries','redactSecrets','hideProjects','groupLetters','waitingPriority','quietEnabled','urgentBypass'])if(typeof p[k]==='boolean')this.data.preferences[k]=p[k];if([.8,1,1.2,1.4].includes(p.scale))this.data.preferences.scale=p.scale;if([0,7,30,90].includes(p.retentionDays))this.data.preferences.retentionDays=p.retentionDays;for(const key of ['quietStart','quietEnd'])if(/^([01]\d|2[0-3]):[0-5]\d$/.test(p[key]||''))this.data.preferences[key]=p[key];this.prune();this.version++;this.save();}
 prune(){const days=this.data.preferences.retentionDays;if(!days)return false;const cutoff=this.now()-days*86400000,before=this.data.letters.length,sessionsBefore=Object.keys(this.data.sessions).length;this.data.letters=this.data.letters.filter(n=>n.createdAt>=cutoff);for(const [id,s]of Object.entries(this.data.sessions))if(s.lastSeen<cutoff&&!['working','waiting'].includes(s.status))delete this.data.sessions[id];return before!==this.data.letters.length||sessionsBefore!==Object.keys(this.data.sessions).length;}
 clearSummaries(){for(const n of this.data.letters)n.body='';this.save();}
 clearMail(){this.data.letters=[];this.data.sessions={};this.save();}
 publicNote(note){return publicRecord(note,this.data.preferences);}
 snapshot(){const sessions=Object.values(this.data.sessions),unread=this.data.letters.filter(n=>!n.read);let pose='idle';if(sessions.some(s=>s.status==='waiting'))pose='waiting';else if(unread.some(n=>n.kind==='error'))pose='error';else if(sessions.some(s=>s.status==='working'))pose='working';else if(unread.length)pose='holding';let letters=this.data.letters.map(n=>this.publicNote(n));if(this.data.preferences.waitingPriority)letters=letters.sort((a,b)=>Number(b.kind==='waiting'&&!b.read)-Number(a.kind==='waiting'&&!a.read));return{...this.data,letters,sessions:sessions.map(s=>publicRecord(s,this.data.preferences)),unread:unread.length,working:sessions.filter(s=>s.status==='working').length,waiting:sessions.filter(s=>s.status==='waiting').length,pose,version:this.version};}
}
module.exports={Postbox,projectName};
