(()=>{'use strict';if(!window.messenger.companionFocus)return;const $=id=>document.getElementById(id);let lastScale=null,current=null,initialized=false,itemKey='';
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const say=(id,text)=>$(id).textContent=text;
 async function run(fn,target='companionStatus'){try{const r=await fn();say(target,r?.canceled?'已取消。':'已更新。');if(r?.letters&&window.render)window.render(r);return r;}catch(e){say(target,e.message);}}
 let clockTimer,historyKey='';
 function clock(){
  clearTimeout(clockTimer);
  const f=current?.companion?.focus;
  if(!f||document.hidden||$('companionView').hidden)return;
  const ticking=['running','break'].includes(f.phase);
  const ms=f.phase==='idle'?Number($('focusMinutes').value)*60000:
   ticking&&f.endAt?Math.max(0,f.endAt-Date.now()):f.remaining;
  const seconds=Math.ceil(ms/1000);
  say('focusClock',Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
  if(ticking&&ms>0)clockTimer=setTimeout(clock,(ms%1000||1000)+10);
 }
 document.addEventListener('visibilitychange',clock);
 $('focusMinutes').addEventListener('input',clock);
 function render(s){if(!s)return;current=s;const p=s.preferences||{},c=s.companion;
  for(const id of ['saveSummaries','redactSecrets','hideProjects','groupLetters','waitingPriority','quietEnabled','urgentBypass'])$(id).checked=p[id]===true;
  for(const id of ['quietStart','quietEnd','retentionDays'])if(document.activeElement!==$(id))$(id).value=String(p[id]??(id==='retentionDays'?0:id==='quietStart'?'23:00':'08:00'));
  say('privacyOverview','本机有 '+(s.letterCount??s.letters.length)+' 封来信、'+(s.working+s.waiting)+' 个进行中的任务。数据目录：'+(s.privacy?.dataDirectory||'本机用户数据目录')+'。手机服务'+(s.privacy?.phoneEnabled?'已开启':'已关闭')+'，'+(s.privacy?.phoneConnected?'有已配对手机':'当前无已配对手机')+'。消息与用量缓存为本机明文文件，请勿复制整个目录给他人。');
  const hooks=s.codexHooks||{};say('codexHookState',hooks.installed?'配置已写入':'尚未配置');say('codexHookPath',hooks.file||'使用 Codex 数据目录中的 hooks.json');say('codexHookEvents','已配置事件：'+(hooks.events?.join('、')||'无'));$('codexUninstall').disabled=!hooks.installed;
  if(!c)return;
  if(p.scale&&p.scale!==lastScale){
   lastScale=p.scale;$('studioScale').value=String(p.scale);
   $('studioCanvas').style.width=260*p.scale+'px';$('studioCanvas').style.height=300*p.scale+'px'
  }
  const f=c.focus;if(!initialized){$('focusMinutes').value=f.minutes;$('breakMinutes').value=f.breakMinutes;initialized=true;}
  clock();
  say('focusStatus',({idle:'准备好就开始。',running:'蘑菇正在陪你专注。真实任务提醒仍会优先展示。',paused:'已经暂停，想继续时再回来。',complete:'这一轮完成啦，伸个懒腰，喝口水吧。',break:'休息一下，不急着开始下一轮。'})[f.phase]);
  $('focusStart').disabled=['running','paused','break'].includes(f.phase);$('focusPause').disabled=f.phase!=='running';$('focusResume').disabled=f.phase!=='paused';$('focusBreak').disabled=f.phase!=='complete';$('focusStop').disabled=f.phase==='idle';say('focusToday','今天已完成 '+c.todayMinutes+' 分钟专注 · 累计 '+c.history.length+' 轮');
  const history=c.history.slice(0,10),nextKey=JSON.stringify(history);
  if(nextKey!==historyKey){
   historyKey=nextKey;
   $('focusHistory').replaceChildren(...history.map(h=>el('p',h.date+' · '+h.minutes+' 分钟')));
  }
  say('leafBalance',c.leaves+' 颗');
  const work=c.town?.mode===0;
  $('plantPanel').hidden=!work;
  document.querySelector('[data-touch="care"]').hidden=!work||!c.preferences.persistentGarden;
  say('touchHint',s.pose!=='idle'||f.phase==='running'?'信使正在忙，空闲后再互动。':work?'工作模式下可显示独立盆栽。':'当前显示五格农场。切到工作模式可管理原有盆栽。');
  const enabled=p.idleMotion!==false;
  $('studioIdle').checked=enabled;
  $('actionFrequency').disabled=!enabled;
  say('idleHint',!enabled?'已关闭，动作只在预览室播放。':s.pose!=='idle'||f.phase==='running'?'忙碌结束后自动恢复。':'信使空闲时会自动做小动作。');
  $('persistentGarden').checked=c.preferences.persistentGarden;if(document.activeElement!==$('actionFrequency'))$('actionFrequency').value=c.preferences.actionFrequency;
  const plantName=c.plantItems.find(item=>item.id===c.plant)?.name||'盆栽';
  const stage=c.growth,remaining=[1,4,9,16][stage]-c.water;
  const stageLabel=['种子','发芽',c.plant==='mushroom'?'小蘑菇和野花':'初开','花开成簇','盛放'][stage];
  say('plantGrowth',plantName+' · '+stageLabel+' · 已照料 '+c.waterings+' 次'+(stage<4?'，再浇出 '+remaining+' 次彩虹进入下一阶段':''));

  for(const b of document.querySelectorAll('[data-touch]'))b.disabled=s.pose!=='idle'||f.phase==='running';
  const key=JSON.stringify([c.leaves,c.plants,c.plant]);if(key!==itemKey){itemKey=key;for(const [target,items,owned,selected]of [['plantChoices',c.plantItems,c.plants,c.plant]]){$(target).replaceChildren();for(const item of items){const card=el('div');card.className='item-card'+(selected===item.id?' selected':'');const title=el('strong',item.name),note=el('small',owned.includes(item.id)?'已解锁':item.cost+' 颗孢子'),button=el('button',selected===item.id?'已种下':owned.includes(item.id)?'种下它':'解锁并种下');button.disabled=selected===item.id||!owned.includes(item.id)&&c.leaves<item.cost;button.onclick=()=>run(()=>window.messenger.companionBuy(item.id));card.append(title,note,button);$(target).append(card);}}}
 }
 for(const [id,action]of [['focusStart','start'],['focusPause','pause'],['focusResume','resume'],['focusBreak','break'],['focusStop','stop']])$(id).onclick=()=>run(()=>window.messenger.companionFocus(action,{minutes:Number($('focusMinutes').value),breakMinutes:Number($('breakMinutes').value)}));
 for(const id of ['saveSummaries','redactSecrets','hideProjects','groupLetters','waitingPriority','quietEnabled','urgentBypass'])$(id).onchange=e=>run(()=>window.messenger.preferences({[id]:e.target.checked}),'privacyStatus');
 for(const id of ['quietStart','quietEnd','retentionDays'])$(id).onchange=e=>run(()=>window.messenger.preferences({[id]:id==='retentionDays'?Number(e.target.value):e.target.value}),'privacyStatus');
 for(const b of document.querySelectorAll('[data-privacy]'))b.onclick=async()=>{const result=await run(()=>window.messenger.privacyAction(b.dataset.privacy),'privacyStatus');if(result?.ok&&typeof showStorage==='function')showStorage();if(result?.ok&&b.dataset.privacy==='revokePhone'){say('privacyStatus','手机连接已关闭，旧连接已失效。');window.GardenUI?.refresh();}};
 for(const b of document.querySelectorAll('[data-touch]'))b.onclick=()=>window.messenger.companionAction(b.dataset.touch);
 $('studioIdle').onchange=e=>run(()=>window.messenger.preferences({idleMotion:e.target.checked}),'studioStatus');
 $('persistentGarden').onchange=e=>run(()=>window.messenger.companionOptions({persistentGarden:e.target.checked}));$('actionFrequency').onchange=e=>run(()=>window.messenger.companionOptions({actionFrequency:e.target.value}),'studioStatus');
 $('codexInstall').onclick=async()=>{$('codexInstall').disabled=true;try{const r=await window.messenger.codexInstall();say('codexHookMessage','配置已写入'+(r.backup?'并备份原文件':'')+'。请在 Codex 的 /hooks 或 Settings → Hooks 审核并信任，再发送下一条消息。');}catch(e){say('codexHookMessage',e.message);}finally{$('codexInstall').disabled=false;}};
 $('codexUninstall').onclick=()=>run(()=>window.messenger.codexUninstall(),'codexHookMessage');
 window.CompanionUI={render,clock,current:()=>current};window.messenger.snapshot().then(render);
})();
