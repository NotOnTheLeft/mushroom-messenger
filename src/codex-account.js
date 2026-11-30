'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const {dayKey}=require('./token-usage');
function executable(file){try{return fs.statSync(file).isFile()&&(!['.cmd','.bat','.ps1'].includes(path.extname(file).toLowerCase()))&&(process.platform!=='win32'||file.toLowerCase().endsWith('.exe'));}catch{return false;}}
function findCodex(configured=''){
 if(configured){if(executable(configured))return configured;throw Error('选择的 Codex 程序不可用，请重新选择可执行文件。');}
 const candidates=[process.env.CODEX_BIN];
 for(const dir of (process.env.PATH||'').split(path.delimiter))candidates.push(path.join(dir,process.platform==='win32'?'codex.exe':'codex'));
 if(process.platform==='win32')for(const dir of new Set((process.env.PATH||'').split(path.delimiter))){
  const scan=(base,depth)=>{if(!depth)return;let entries;try{entries=fs.readdirSync(base,{withFileTypes:true});}catch{return;}for(const entry of entries){const name=path.join(base,entry.name);if(entry.isDirectory())scan(name,depth-1);else if(entry.isFile()&&entry.name==='codex.exe')candidates.push(name);}};
  if(dir)scan(path.join(dir,'node_modules','@openai'),7);
 }
 if(process.platform==='win32'){
  const base=path.join(process.env.ProgramFiles||'C:\\Program Files','WindowsApps');
  try{for(const name of fs.readdirSync(base).filter(n=>n.startsWith('OpenAI.Codex_')).sort().reverse())candidates.push(path.join(base,name,'app','resources','codex.exe'));}catch{}
  candidates.push(path.join(process.env.LOCALAPPDATA||os.homedir(),'Programs','Codex','resources','codex.exe'));
 }else{
  candidates.push('/Applications/Codex.app/Contents/Resources/codex',path.join(os.homedir(),'Applications/Codex.app/Contents/Resources/codex'),'/opt/homebrew/bin/codex','/usr/local/bin/codex');
 }
 const found=candidates.find(f=>f&&executable(f));if(!found)throw Error('未找到 Codex 程序。请安装 Codex 并登录，或选择 Codex 可执行文件。');return found;
}
class CodexRpc{
 constructor(file,{root,timeout=35000,args=['app-server','--stdio'],spawnImpl=spawn}={}){
  this.pending=new Map();this.next=0;this.closed=false;
  const env={...process.env,CODEX_HOME:root||process.env.CODEX_HOME||path.join(os.homedir(),'.codex')};if(process.platform==='darwin')env.PATH=[env.PATH,'/opt/homebrew/bin','/usr/local/bin'].filter(Boolean).join(path.delimiter);
  this.child=spawnImpl(file,args,{shell:false,windowsHide:true,cwd:os.homedir(),env,stdio:['pipe','pipe','ignore']});
  this.lines=createInterface({input:this.child.stdout});
  this.lines.on('line',line=>{let m;try{m=JSON.parse(line);}catch{return;}const entry=this.pending.get(m.id);if(!entry||(!('result'in m)&&!m.error))return;this.pending.delete(m.id);clearTimeout(entry.timer);if(m.error){const e=Error('Codex 接口查询失败');e.code=m.error.code;e.rpcMessage=String(m.error.message||'');entry.reject(e);}else entry.resolve(m.result);});
  this.child.on('error',()=>this.fail(Error('无法启动 Codex，请检查程序路径和运行权限。')));
  this.child.on('exit',()=>{this.closed=true;this.fail(Error('Codex 查询进程已退出。请检查 Codex 是否可正常启动。'));});
  this.child.stdin.on('error',()=>this.fail(Error('Codex 查询连接已关闭。')));this.timeout=timeout;
 }
 fail(error){for(const entry of this.pending.values()){clearTimeout(entry.timer);entry.reject(error);}this.pending.clear();}
 request(method,params){if(this.closed)return Promise.reject(Error('Codex 查询连接已关闭。'));const id=++this.next;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('查询超时，请检查网络后重试。'));},this.timeout);this.pending.set(id,{resolve,reject,timer});this.child.stdin.write(JSON.stringify({id,method,...(params===undefined?{}:{params})})+'\n');});}
 notify(method){if(!this.closed)this.child.stdin.write(JSON.stringify({method})+'\n');}
 close(){this.fail(Error('查询已取消。'));this.lines.close();if(!this.closed){this.child.stdin.end();this.child.kill();}this.closed=true;}
}
function metric(value){return Number.isSafeInteger(value)&&value>=0?value:null;}
function accountLabel(account){const email=typeof account?.email==='string'?account.email:'';const at=email.lastIndexOf('@');return at>0?email.slice(0,Math.min(2,at))+'***'+email.slice(at):'当前 Codex 账号';}
function normalizeAccount(raw,account,{now=Date.now(),timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}={}){
 if(!raw||typeof raw!=='object'||!raw.summary)throw Error('账号接口返回的数据格式不受支持，请更新 Codex 后重试。');
 const map=new Map();let invalid=0;
 if(Array.isArray(raw.dailyUsageBuckets))for(const row of raw.dailyUsageBuckets){const date=row?.startDate,n=metric(row?.tokens);if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||n===null){invalid++;continue;}if(map.has(date)){if(map.get(date).total!==n){map.delete(date);invalid++;}continue;}map.set(date,{date,total:n,models:[]});}
 const days=[...map.values()].sort((a,b)=>b.date.localeCompare(a.date)),todayDate=dayKey(now,timeZone),summary={};
 for(const key of ['lifetimeTokens','peakDailyTokens','longestRunningTurnSec','currentStreakDays','longestStreakDays'])summary[key]=metric(raw.summary[key]);
 return{mode:'account',status:'ready',busy:false,scannedAt:now,todayDate,today:map.get(todayDate)||{date:todayDate,total:null,models:[]},days,summary,dailyAvailable:Array.isArray(raw.dailyUsageBuckets),invalid,timeZone:'服务端日期',matchTimeZone:timeZone,account:{label:accountLabel(account),plan:typeof account?.planType==='string'?account.planType:'',workspace:typeof account?.workspaceName==='string'?account.workspaceName:''}};
}
async function readAccountUsage(settings,{onClient,timeout}={}){
 const binary=findCodex(settings.binary),rpc=new CodexRpc(binary,{root:settings.root,timeout});onClient?.(rpc);
 try{
  await rpc.request('initialize',{clientInfo:{name:'mushroom_messenger',title:'蘑菇信使',version:require('./package.json').version},capabilities:{experimentalApi:true,requestAttestation:false}});rpc.notify('initialized');
  const auth=await rpc.request('account/read',{refreshToken:false});
  if(!auth?.account)throw Error('尚未检测到 Codex 登录账号。请先在 Codex 中登录 ChatGPT 账号，再刷新。');
  if(auth.account.type!=='chatgpt')throw Error('当前 Codex 使用 API Key 或其他登录方式。账号统计需要 ChatGPT 账号登录；当前设备统计仍可使用。');
  const raw=await rpc.request('account/usage/read');
  const after=await rpc.request('account/read',{refreshToken:false});
  if(JSON.stringify(auth.account)!==JSON.stringify(after?.account))throw Error('查询期间账号发生切换，请刷新后重试。');
  return{...normalizeAccount(raw,auth.account),binary};
 }catch(e){
  if(e.code===-32601)throw Error('此版本 Codex 不支持账号用量接口，请更新 Codex 或选择较新的 Codex 程序。');
  if(e.rpcMessage){if(/401|unauthori|authenticat|login|logged.in/i.test(e.rpcMessage))throw Error('Codex 登录已失效或无法查询，请在 Codex 中重新登录后重试。');if(/403|forbidden|permission/i.test(e.rpcMessage))throw Error('当前账号暂时没有查询该用量接口的权限。');throw Error('账号用量接口暂时不可用，请稍后刷新。');}
  throw e;
 }finally{rpc.close();onClient?.(null);}
}
module.exports={findCodex,CodexRpc,normalizeAccount,readAccountUsage,metric};
