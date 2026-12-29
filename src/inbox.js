'use strict';const $=id=>document.getElementById(id);let state=null,view='letters',playgroundTab='town',unreadOnly=false,toastTimer,lettersHash='',sessionsHash='',lastNavigation=null,pendingNavigation=null;
function node(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2200);}
function button(text,action){const el=node('button',text);el.onclick=action;return el;}
function date(ms){return new Date(ms).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});}
function empty(title,body,action){const wrap=node('div',undefined,'empty');wrap.append(node('div',undefined,'art'),node('h2',title),node('p',body));if(action)wrap.append(button('去连接设置',()=>switchView('settings')));return wrap;}
const mailOpen=new Set();
function mailText(n){
 const text=n.body||'未保存摘要，请回到会话查看。',body=node('div',undefined,'body');
 function inline(parent,source){
  const re=/\*\*([^*\n]+)\*\*|`([^`\n]+)`|!?\[([^\]\n]+)\]\(([^)\n]+)\)/g;
  let offset=0;
  for(const m of source.matchAll(re)){
   parent.append(source.slice(offset,m.index));
   if(m[1])parent.append(node('strong',m[1]));
   else if(m[2])parent.append(node('code',m[2]));
   else{const name=node('span',m[3],'reference');name.title=m[4];parent.append(name)}
   offset=m.index+m[0].length
  }
  parent.append(source.slice(offset))
 }
 const lines=text.split(/\r?\n/),split=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(t=>t.trim());
 for(let i=0;i<lines.length;i++){
  if(lines[i].includes('|')&&lines[i+1]?.includes('|')&&split(lines[i+1]).every(x=>/^:?-{2,}:?$/.test(x))){
   const table=node('table'),first=i;
   while(i<lines.length&&lines[i].includes('|')){
    if(i!==first+1){
     const row=node('tr');
     for(const value of split(lines[i])){const td=node(i===first?'th':'td');inline(td,value);row.append(td)}
     table.append(row)
    }i++
   }
   body.append(table);i--;continue
  }
  inline(body,lines[i].replace(/^#{1,6}\s+/,'').replace(/^[-*]\s+/,'• '));
  if(i<lines.length-1)body.append('\n')
 }
 const box=node('div');box.append(body);
 if(lines.length>3||text.length>90||body.querySelector('table')||body.querySelector('.reference')){
  const toggle=button('',()=>{if(mailOpen.has(n.id))mailOpen.delete(n.id);else mailOpen.add(n.id);sync()});
  toggle.className='expand-mail';
  function sync(){const expanded=mailOpen.has(n.id);body.classList.toggle('short',!expanded);
  for(const ref of body.querySelectorAll('.reference')){
   ref.dataset.label??=ref.textContent;ref.textContent=ref.dataset.label+(expanded?'（'+ref.title+'）':'')
  }toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'收起 ↑':'展开全文 ↓'}
  sync();box.append(toggle)
 }
 return box
}
const symbols={letters:'M3 5h18v14H3z M3 6l9 7 9-7',working:'M12 3a9 9 0 1 0 .1 0 M12 7v5l4 2',tokens:'M4 3v17h17 M8 15v-4 M13 15V5 M18 15V8',playground:'M3 13a9 9 0 0 1 18 0H3z M9 13l-1 6q4 3 8 0l-1-6 M9 9h.1 M14 7h.1',privacy:'M12 3l8 3v6q-1 6-8 9-7-3-8-9V6z M9 12l2 2 4-4',settings:'M3 7h4m4 0h10M3 17h10m4 0h4 M7 5h4v4H7z M13 15h4v4h-4z'};
for(const link of document.querySelectorAll('.nav [data-view]')){
 const span=link.querySelector('span'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 path.setAttribute('d',symbols[link.dataset.view]);svg.append(path);span.replaceChildren(svg,span.textContent.slice(1).trim())
}

let mailPage=0,mailRequest=0,searchTimer;
const search=$('mailSearch');
search.oninput=()=>{
 clearTimeout(searchTimer);mailRequest++;mailPage=0;
 searchTimer=setTimeout(renderLetters,180);
};
$('mailBack').onclick=()=>{mailPage=Math.max(0,mailPage-1);renderLetters()};
$('mailForward').onclick=()=>{mailPage++;renderLetters()};
$('groupMail').onclick=()=>window.messenger.preferences({groupLetters:!state.preferences.groupLetters});
async function renderLetters(){
 if(!state||view!=='letters')return;
 const request=++mailRequest,term=search.value.trim(),unread=unreadOnly;
 const grouped=!!state.preferences.groupLetters;
 $('groupMail').setAttribute('aria-pressed',String(grouped));
 let result;
 if(window.messenger.mailPage && state.mailRevision!=null){
  try{result=await window.messenger.mailPage({term,unread,page:mailPage})}
  catch{if(request===mailRequest)toast('暂时无法读取来信，请重试');return}
  if(request!==mailRequest||view!=='letters'||search.value.trim()!==term)return;
 }
 if(!result?.letters){
  const rows=state.letters.filter(n=>(!unread||!n.read)&&[n.project,n.body,n.title,n.source].some(v=>String(v||'').toLowerCase().includes(term.toLowerCase())));
  if(state.preferences.waitingPriority){
   const priority=n=>!n.read&&['waiting','error'].includes(n.kind);
   rows.sort((a,b)=>Number(priority(b))-Number(priority(a)));
  }
  mailPage=Math.min(mailPage,Math.max(0,Math.ceil(rows.length/40)-1));
  result={letters:rows.slice(mailPage*40,mailPage*40+40),size:40,total:rows.length,page:mailPage};
 }
 mailPage=result.page;
 const pages=Math.ceil(result.total/result.size);
 $('mailPager').hidden=pages<2;
 $('mailBack').disabled=!mailPage;
 $('mailForward').disabled=mailPage>=pages-1;
 $('mailPageInfo').textContent=(mailPage+1)+' / '+pages+' 页 · '+result.total+' 封';
 paintLetters(result.letters,term);
}
function paintLetters(items,term){const container=$('letters'),opened=new Map([...container.querySelectorAll('details[data-mail-group]')].map(e=>[e.dataset.mailGroup,e.open]));container.replaceChildren();const groups=new Map();if(!items.length&&term){container.append(empty('没找到相关来信','换个项目名、工具名或正文关键词试试。',false));return}
 if(!items.length){container.append(empty(unreadOnly?'每封信都收好了。':'信还在路上，先去忙你的。',state.hooks.installed?'Claude 有新消息时，信使会把它送到这里。':'接入 Codex、Claude Code、OpenCode 或终端后，信使会送来任务提醒。',!state.hooks.installed));return;}
 for(const n of items){let target=container;if(state.preferences.groupLetters){const key=n.cwd||n.project;if(!groups.has(key)){const details=node('details',undefined,'mail-group');details.dataset.mailGroup=key;details.open=opened.has(key)?opened.get(key):!!term||items.some(x=>(x.cwd||x.project)===key&&!x.read);const siblings=items.filter(x=>(x.cwd||x.project)===key);details.append(node('summary',n.project+' · '+siblings.length+' 封 · '+siblings.filter(x=>!x.read).length+' 未读'));const body=node('div',undefined,'mail-group-body');details.append(body);container.append(details);groups.set(key,body);}target=groups.get(key);}const card=node('article',undefined,'letter'+(!n.read?' unread':'')+(['waiting','error'].includes(n.kind)&&!n.read&&state.preferences.waitingPriority?' urgent':''));card.dataset.letterId=n.id;const top=node('div',undefined,'letter-top'),project=node('div',undefined,'project');if(!n.read)project.append(node('i',undefined,'dot'));project.append(node('span',n.project),node('span',AiTools.label(n.source),'badge'));if(n.demo)project.append(node('span','演示','badge'));top.append(project,node('time',date(n.createdAt)));const title=node('div',undefined,'letter-title');title.append(node('span',n.title),node('span',n.read?'已读':n.kind==='waiting'?'等你回应':n.kind==='error'?'请查看终端':'未读','badge '+n.kind));const footer=node('div',undefined,'letter-footer');if(!n.read&&(!state.preferences.autoRead||term))footer.append(button('标为已读',()=>window.messenger.read(n.id)));if(!n.demo&&n.source!=="terminal"){if(['codex','opencode'].includes(n.source))footer.append(button('返回会话',async()=>{try{if(await window.messenger.openSession(n.id))return}catch{}toast('未能打开会话，请用「复制继续命令」在终端恢复。')}));if(['claude','codex','opencode'].includes(n.source))footer.append(button('复制继续命令',async()=>{await window.messenger.resume(n.id);toast('已复制，可粘贴到终端继续此会话');}));if(n.cwd)footer.append(button('打开项目',()=>window.messenger.folder(n.id)));}if(n.source==='opencode'&&n.usage)footer.append(node('small',(n.usage.session?'会话':'本轮')+' Token · 输入 '+n.usage.input+' / 输出 '+n.usage.output));footer.append(node('small',(n.nativeSessionId||n.sessionId).slice(0,8)));card.append(top,title,mailText(n),footer);target.append(card);}}
function updateElapsed(){
 if(view!=='working'||document.hidden)return;
 for(const el of $('sessions').querySelectorAll('[data-started]')){
  const sec=Math.max(0,Math.floor((Date.now()-Number(el.dataset.started))/1000));
  el.textContent='已用时 '+(sec>=3600?Math.floor(sec/3600)+' 小时 ':'')+(sec>=60?Math.floor(sec/60)%60+' 分 ':'')+(sec%60)+' 秒';
 }
}
function renderSessions(){
 const list=$('sessions');list.replaceChildren();
 const active=state.sessions.filter(s=>['working','waiting'].includes(s.status))
  .sort((a,b)=>Number(b.status==='waiting')-Number(a.status==='waiting')||b.lastSeen-a.lastSeen);
 if(!active.length){list.append(empty('暂时没有赶路中的信。','任务结束后，可以在收件箱查看结果。',false));return}
 for(const task of active){
  const row=node('article',undefined,'session-row'),waiting=task.status==='waiting';
  const top=node('div',undefined,'letter-top');
  top.append(node('h2',task.project),node('span',waiting?'等待你确认':'正在工作','badge '+task.status));
  const meta=node('p',AiTools.label(task.source)+' · '+(task.nativeSessionId||task.id).slice(0,8));
  if(task.roundStartedAt){
   const time=node('span');time.dataset.started=task.roundStartedAt;meta.append(' · ',time)
  }
  meta.append(' · 最后活动 '+date(task.lastSeen));
  row.append(top,meta);list.append(row);
 }
 updateElapsed();
}
setInterval(updateElapsed,1000);
function dataSize(bytes){
 return bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':bytes>=1024?(bytes/1024).toFixed(1)+' KB':bytes+' B'
}
async function showStorage(){
 if(!window.messenger.storageInfo)return;
 try{
  const data=await window.messenger.storageInfo();
  if(!data?.cache)return;
  $('storageCard').hidden=false;
  const total=Object.values(data.cache).reduce((a,b)=>a+b,0);
  $('storageSummary').textContent='消息与计数 '+dataSize(data.mail+data.counters)+' · 用量缓存 '+dataSize(total);
  $('cacheActions').replaceChildren(...Object.entries(data.cache).filter(([,size])=>size>0).map(([id,size])=>
   button('清理 '+AiTools.label(id)+' · '+dataSize(size),async()=>{
    try{if((await window.messenger.privacyAction('cache/'+id))?.ok){toast('缓存已清理');await showStorage()}}
    catch(e){toast(String(e))}
   })));
 }catch{toast('无法查看本机占用')}
}
if(window.messenger.copyDiagnostics){
 $('copyDiagnostics').hidden=$('diagnosticHint').hidden=false;
 $('copyDiagnostics').onclick=async()=>{
  try{await window.messenger.copyDiagnostics();toast('已复制诊断信息，未包含路径和消息')}
  catch{toast('复制失败，请重试')}
 }
}
let connectionKey='';
function sortConnections(s){
 const select=$('extraTool'),selected=select.value,options=[...select.options];
 const rank=id=>AiTools.bound(s,id)||s.toolLast?.[id]?0:s.detectedTools?.[id]?1:2;
 const ids=['codex','claude','opencode',...options.map(o=>o.value)];
 const key=JSON.stringify(ids.sort().map(id=>[id,rank(id)]));
 if(key===connectionKey)return;
 const initial=!connectionKey;connectionKey=key;
 for(const option of options.sort((a,b)=>rank(a.value)-rank(b.value))){
  option.dataset.title??=option.textContent;
  option.textContent=option.dataset.title+[' · 已接入',' · 已检测到',''][rank(option.value)];
  select.append(option);
 }
 select.value=initial?select.options[0].value:selected;
 const cards=[['codex',$('codexInstall')],['claude',$('install')],['opencode',$('ocCard')],['extra',$('extraConnections')]];
 const score=id=>id==='extra'?Math.min(...options.map(o=>rank(o.value))):rank(id);
 const anchor=$('terminalCard');
 for(const [id,el] of cards.sort(([a],[b])=>score(a)-score(b))){
  const card=el.closest('article');
  if(card.parentElement!==anchor.parentElement)continue;
  const h=card.querySelector('h2');
  h.dataset.title??=h.textContent;
  h.textContent=h.dataset.title+(score(id)===1?' · 已检测到':'');
  anchor.before(card)
 }
}
function render(s){
 const recovery=$('recoveryNotice');
 recovery.hidden=!s.recovery?.length;
 if(!recovery.hidden)recovery.textContent=s.recovery.join(' ');
 sortConnections(s);renderExtraTools(s);renderOpenCode(s.opencodeHooks);if(s.navigation?.id&&s.navigation.id!==lastNavigation){pendingNavigation=s.navigation;if(document.readyState!=='loading')queueMicrotask(applyNavigation);}window.CompanionUI?.render(s);window.TownHome?.render(s);const autoChanged=state?.preferences.autoRead!==s.preferences.autoRead,layoutChanged=state?.preferences.groupLetters!==s.preferences.groupLetters||state?.preferences.waitingPriority!==s.preferences.waitingPriority;state=s;$('navUnread').textContent=s.unread;$('navWorking').textContent=s.working+s.waiting;$('workingCount').textContent=s.working;$('waitingCount').textContent=s.waiting;$('unreadCount').textContent=s.unread;$('readAll').disabled=s.unread===0;$('version').textContent='本地桌面伙伴 · v'+s.version;
  $('autoDockMode').textContent=(['工作','陪伴','小镇'][s.companion?.town?.mode]||'陪伴')+'模式';
  $('aboutVersion').textContent=s.version||'—';
  if(view==='privacy'&&s.mailRevision!==lettersHash)showStorage();
  $('aboutBuild').textContent=s.buildId||'—';
  $('aboutExecutable').textContent=s.executablePath||'—';$('hookState').textContent=s.hooks.installed?(s.hooks.mode==='direct'?'已接入 · 低延迟直连':'已接入'):'尚未接入';$('install').textContent=s.hooks.installed?'更新连接配置':'接入 Claude Code';$('uninstall').disabled=!s.hooks.installed;$('configPath').textContent=s.hooks.file;$('hookEvents').textContent='已接事件：'+(s.hooks.events.join('、')||'无');for(const k of ['sound','notifications','autoRead','idleMotion','autoDock','desktopTokens'])$(k).checked=s.preferences[k];$('notifications').closest('label').hidden=s.systemNotificationsAvailable===false;$('scale').value=String(s.preferences.scale);$('mute').textContent=s.preferences.sound?'♬ 提醒音已开启':'♩ 提醒音已静音';const lh=s.mailRevision??JSON.stringify(s.letters),sh=JSON.stringify(s.sessions);if(lh!==lettersHash||autoChanged||layoutChanged){lettersHash=lh;renderLetters();}if(sh!==sessionsHash){sessionsHash=sh;renderSessions();}}
function switchView(next){window.scrollTo(0,0);if(next==='playground')next=playgroundTab;const inPlayground=['town','garden','companion','studio'].includes(next);if(inPlayground)playgroundTab=next;$('playgroundView').hidden=!inPlayground;view=next;if(next==='letters')renderLetters();if(next==='working')updateElapsed();if(next==='privacy')showStorage();if(next==='garden')window.GardenUI?.refresh();for(const name of ['town','companion','privacy','studio'])$(name+'View').hidden=next!==name;if(window.Studio){if(next==='studio')Studio.open();else Studio.close();}$('gardenView').hidden=next!=='garden';if(next==='town')window.TownHome?.render(state);$('lettersView').hidden=next!=='letters';$('workingView').hidden=next!=='working';$('settingsView').hidden=next!=='settings';$('tokensView').hidden=next!=='tokens';window.UsageUI?.visibility();window.CompanionUI?.clock?.();$('readAll').hidden=next!=='letters';$('subtitle').hidden=next==='tokens';$('stats').hidden=!['letters','working'].includes(next);$('heading').textContent=inPlayground?'蘑菇乐园':({letters:'你的收件箱',working:'信使正在赶路',settings:'让信准确送达',tokens:'AI 用量',garden:'给你一点晴天',companion:'一起认真，也一起休息',privacy:'让陪伴更安心',studio:'蘑菇的动作预览室'})[next];$('subtitle').textContent=({letters:'消息留在这里，读过再收好。',working:'只显示真实事件，不猜测任务完成百分比。',settings:'一次连接，以后交给蘑菇信使。',tokens:'查看 Token 消耗和每日趋势。',town:'看看农场的收成，给信使换身装扮。',garden:'给蘑菇一点小雨，它会还你一道彩虹。',companion:'安排专注时间，查看孢子奖励和陪伴记录。',privacy:'控制保存哪些内容、何时提醒，以及谁能连接。',studio:'看看它会怎么回应你。'})[next];document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view==='playground'?inPlayground:b.dataset.view===next;b.classList.toggle('active',active);if(b.getAttribute('role')==='tab'){b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;}});}
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{switchView(b.dataset.view);};
document.querySelector('.playground-tabs').onkeydown=e=>{const tabs=[...document.querySelectorAll('.playground-tabs [role=tab]')],current=tabs.indexOf(document.activeElement);if(current<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?tabs.length-1:(current+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length;switchView(tabs[index].dataset.view);tabs[index].focus();};
$('readAll').onclick=()=>window.messenger.readAll();$('filterAll').onclick=()=>{mailPage=0;unreadOnly=false;$('filterAll').classList.add('selected');$('filterUnread').classList.remove('selected');renderLetters();};$('filterUnread').onclick=()=>{mailPage=0;unreadOnly=true;$('filterUnread').classList.add('selected');$('filterAll').classList.remove('selected');renderLetters();};
$('mute').onclick=()=>window.messenger.preferences({sound:!state.preferences.sound});for(const k of ['sound','notifications','autoRead','idleMotion','autoDock','desktopTokens'])$(k).onchange=e=>window.messenger.preferences({[k]:e.target.checked});$('scale').onchange=e=>window.messenger.preferences({scale:Number(e.target.value)});
$('install').onclick=async()=>{$('install').disabled=true;try{const result=await window.messenger.install();$('hookMessage').textContent='已接入。发送下一条 Claude 消息后开始收信。'+(result.backup?'原配置已自动备份。':'');toast('蘑菇信使已接入 Claude Code');}catch(e){$('hookMessage').textContent=e.message;}finally{$('install').disabled=false;}};
$('uninstall').onclick=async()=>{try{await window.messenger.uninstall();$('hookMessage').textContent='已移除信使 Hooks，其他设置与 Hooks 已保留。';}catch(e){$('hookMessage').textContent=e.message;}};
for(const b of document.querySelectorAll('[data-demo]'))b.onclick=async()=>{await window.messenger.demo(b.dataset.demo);switchView('letters');};
window.messenger.onState(render);window.messenger.snapshot().then(render);

const visibleSince=new Map(),pendingRead=new Set();
setInterval(()=>{
 if(!state||search.value.trim()||!state.preferences.autoRead||view!=='letters'||document.hidden||!document.hasFocus()){visibleSince.clear();return;}
 if(state.preferences.groupLetters&&!document.querySelector('#letters .mail-group[open]')){visibleSince.clear();return}
 const now=performance.now(),visible=new Set(),ready=[];
 for(const card of document.querySelectorAll('.letter.unread')){
  if(card.closest('details.mail-group:not([open])'))continue;
  const id=card.dataset.letterId,b=card.getBoundingClientRect();
  const h=Math.max(0,Math.min(innerHeight,b.bottom)-Math.max(0,b.top));
  const w=Math.max(0,Math.min(innerWidth,b.right)-Math.max(0,b.left));
  if(b.width>0&&b.height>0&&h*w>=b.width*Math.min(b.height,innerHeight)*.6){visible.add(id);if(!visibleSince.has(id))visibleSince.set(id,now);if(now-visibleSince.get(id)>=1000&&!pendingRead.has(id))ready.push(id);}
 }
 for(const id of visibleSince.keys())if(!visible.has(id))visibleSince.delete(id);
 if(ready.length){ready.forEach(id=>pendingRead.add(id));window.messenger.readVisible(ready).finally(()=>{for(const id of ready){pendingRead.delete(id);visibleSince.delete(id);}});}
},200);

function applyNavigation(){const n=pendingNavigation;if(!n||n.id===lastNavigation)return;pendingNavigation=null;lastNavigation=n.id;if(n.view==='unread'){search.value='';switchView('letters');$('filterUnread').click();return}switchView(n.view);}
document.addEventListener('DOMContentLoaded',applyNavigation);

if (window.messenger?.terminalSetup) {
  $('terminalCard').hidden = false;
  $('terminalShell').value = /Win/i.test(navigator.platform) ? 'powershell' : 'zsh';
  const clearSetup = () => { $('terminalStatus').textContent = ''; };
  $('terminalShell').onchange = $('terminalMode').onchange = clearSetup;
  $('terminalCopy').onclick = async () => {
    try {
      const cmd = await window.messenger.terminalSetup({shell:$('terminalShell').value,mode:$('terminalMode').value});
      $('terminalStatus').textContent = '已复制，请在目标终端粘贴运行 '+cmd;
    } catch (error) { $('terminalStatus').textContent = '生成失败，'+String(error); }
  };
}

function renderExtraTools(s){
 if(!window.messenger.integrationSetup||!s?.toolHooks)return;
 $('extraConnections').hidden=false;
 const tool=$('extraTool').value,info=s.toolHooks[tool],copy=['aider','kiro','cline'].includes(tool);
 const connected=info?.installed,at=s.toolLast?.[tool];
 $('extraSummary').textContent=({
  gemini:'逐轮收信、授权提醒。读取本机聊天记录里的 Token、缓存与思考用量。',
  qwen:'逐轮收信、授权与错误提醒。读取本机记录里的模型用量。',
  copilot:'收取开始、结束与异常事件。仅统计本机有逐请求用量的记录，不叠加退出时的累计值。',
  cursor:'用户级钩子接收提交和结束事件。没有本机用量数据时不显示 Token。',
  kimi:'接收轮次开始和结束事件，读取本机 wire.jsonl 中的用量。新旧版本支持的事件不同。',
  aider:'复制后粘贴到终端启动 Aider，本次运行结束后自动停用。支持每轮完成提醒。',
  kiro:'把复制的命令填入 Kiro 的 Agent Stop 事件，动作选 Shell Command。删除该动作即可停用。',
  cline:'可单独开启本机任务用量。完成提醒命令仅适用于支持自定义任务结束命令的版本。'
 })[tool];
 $('extraInstall').hidden=$('extraPaths').hidden=!info;
 $('extraInstall').textContent=tool==='cline'?'开启用量':connected?'重新接入':'接入';
 $('extraRemove').hidden=!connected;
 $('extraCopy').hidden=!copy;
 $('extraCopy').textContent=tool==='aider'?'复制启动命令':'复制完成提醒命令';
 $('extraPath').textContent=info?.file||'';
 $('extraState').textContent=!info?'':!connected?'尚未接入':tool==='cline'?'已开启本机统计':at?'已收到事件 · '+new Date(at).toLocaleString():'已配置，等待首次事件';
}
if(window.messenger?.integrationSetup){
 const select=$('extraTool');
 select.onchange=()=>{$('extraMessage').textContent='';renderExtraTools(state)};
 async function setup(enabled){
  const tool=select.value;
  const controls=[select,$('extraCopy'),$('extraInstall'),$('extraRemove')];
  controls.forEach(el=>el.disabled=true);
  try{
   if(enabled===null){await window.messenger.toolNotify(tool);$('extraMessage').textContent='命令已复制。';return}
   const status=await window.messenger.integrationSetup({tool,enabled});
   renderExtraTools({...state,toolHooks:{...state.toolHooks,[tool]:status}});
   $('extraMessage').textContent=enabled&&!status.installed?'配置已写入，请检查该工具是否禁用了钩子。':
    (tool==='cline'?'本机统计设置已更新。':'配置已更新，请重启对应的工具。');
  }catch(e){$('extraMessage').textContent=String(e)}
  finally{controls.forEach(el=>el.disabled=false)}
 }
 $('extraCopy').onclick=()=>setup(null);
 $('extraInstall').onclick=()=>setup(true);
 $('extraRemove').onclick=()=>setup(false);
}
function renderOpenCode(info) {
  if (!info || !window.messenger.opencodeSetup) return;
  $('ocCard').hidden=false;
  $('ocState').textContent=info.legacy?'插件待更新':!info.installed?'尚未配置':info.last?'已收到事件':'等待首次连接';
  $('ocDirectory').textContent=info.directory;
  $('ocLast').textContent=info.last?'最近一次事件 '+new Date(info.last).toLocaleString():'本次启动后尚未收到事件';
  if ($('ocVersion').dataset.installed!==info.version) {
    $('ocVersion').dataset.installed=info.version;
    if(info.version) $('ocVersion').value=info.version;
  }
  $('ocRemove').disabled=!info.installed;
  $('ocInstall').textContent=info.legacy?'更新旧版插件':info.installed?'应用所选版本':'安装本地插件';
}
if (window.messenger?.opencodeSetup) {
  async function connectOpenCode(version) {
    $('ocInstall').disabled=$('ocRemove').disabled=true;
    $('ocMessage').textContent='正在更新插件…';
    try {
      renderOpenCode(await window.messenger.opencodeSetup(version));
      $('ocMessage').textContent=version==='off'?'已移除。请重启 OpenCode。':'插件已写入。请重启 OpenCode，再发一条消息。';
    } catch(error) {
      $('ocMessage').textContent='未能更新插件。'+String(error);
      $('ocRemove').disabled=!$('ocVersion').dataset.installed;
    } finally { $('ocInstall').disabled=false; }
  }
  $('ocInstall').onclick=()=>connectOpenCode($('ocVersion').value);
  $('ocRemove').onclick=()=>connectOpenCode('off');
}

if(window.messenger.connectionCheck){
 $('diagnostics').hidden=false;
 const check=$('checkConnection'),result=$('checkResult');
 check.onclick=async()=>{
  check.disabled=true;
  result.textContent='正在检查本机配置…';
  try{
   const d=await window.messenger.connectionCheck();
   result.replaceChildren();
   const report=(name,info,warn=false)=>{
    const row=document.createElement('p');
    if(warn)row.className='attention';
    const label=document.createElement('strong');
    label.textContent=name;
    row.append(label,info);
    result.append(row);
   };
   report('信使服务',d.connection?'本机服务已响应，连接文件一致':'连接文件不一致，请退出其他实例并重启信使',!d.connection);
   report('Codex 程序',d.cli?'已找到程序路径，未检查登录状态':'未找到，请在用量页的数据设置中选择 Codex 程序',!d.cli);
   report('Codex 日志',d.logs?'可访问日志目录':'未找到可读日志目录，请检查 Codex 数据目录',!d.logs);
   for(const [name,hooks] of [['Codex 提醒',d.codex],['Claude Code',d.claude]]){
    const partial=!hooks.installed&&hooks.events?.length>0;
    report(name,hooks.error?'无法读取配置，请检查文件格式与权限':
     partial?'配置不完整，请重新接入':!hooks.installed?'尚未配置，按需接入':
     hooks.trustRequired?'配置完整，请在 Codex 中确认已信任':'配置完整',!!hooks.error||partial);
   }
   for(const [id,h] of Object.entries(d.extras||{})){
    if(h.installed)report(AiTools.label(id),id==='cline'?'已开启本机用量':state?.toolLast?.[id]?'已收到事件':'配置完整，等待首次事件');
   }
   report('OpenCode',d.opencode.installed?'已找到插件 '+d.opencode.version+'，安装后请重启 OpenCode':'未安装插件，按需接入');
  }catch{result.textContent='检查失败，请重启蘑菇信使后重试。'}
  finally{check.disabled=false}
 };
}
