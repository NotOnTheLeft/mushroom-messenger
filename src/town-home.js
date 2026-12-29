'use strict';
window.TownHome=(()=>{
 const api=window.messenger, $=id=>document.getElementById(id);
 const show=(id,value)=>{const node=$(id);if(node.textContent!==value)node.textContent=value};
 const modes=[],links=[],beds=[];
 if(api.townTransfer){
  $('townTools').hidden=false;
  const actions=document.querySelectorAll('[data-transfer]');
  for(const button of actions)button.onclick=async()=>{
   actions.forEach(b=>b.disabled=true);show('transferResult','正在处理…');
   try{
    const r=await api.townTransfer(button.dataset.transfer);
    show('transferResult',r.canceled?'已取消':r.path?'已导出到 '+r.path:r.backup?'已导入，原进度已备份到 '+r.backup:'已打开备份目录')
   }catch(e){show('transferResult',e.message||String(e))}
   finally{actions.forEach(b=>b.disabled=false)}
  };
  $('meetingMode').onchange=async e=>{
   try{await api.meetingMode(e.target.checked)}catch{e.target.checked=!e.target.checked;show('meetingInfo','切换失败，请重试。')}
  }
 }
 let pending=null,lastBeds='',lastState=null;
 function button(parent,title,action,value){
  const node=document.createElement('button');
  node.type='button';node.textContent=title;node.disabled=true;
  node.onclick=()=>send(action,value);
  $(parent).append(node);return node
 }
 Town.modes.forEach((name,i)=>modes.push(button('townModes',name,'mode',i)));
 const quick=[
  button('townQuick','图鉴换肤','wardrobe','skin'),button('townQuick','帽饰','wardrobe','hat'),
  button('townQuick','装修','open',4),button('townQuick','成长成就','open',6)
 ];
 Town.tabs.forEach((name,i)=>{if(![4,5,6,7].includes(i))links[i]=button('townLinks',name,'open',i)});
 for(let i=0;i<5;i++){
  const cell=document.createElement('div'),art=document.createElement('canvas'),label=document.createElement('span');
  art.width=208;art.height=192;art.setAttribute('aria-hidden','true');
  art.getContext('2d').scale(2,2);
  cell.append(art,label);$('farmBeds').append(cell);beds.push({cell,art,label})
 }
 $('countKeys').onchange=e=>send('paused',!e.target.checked);
 $('showGuests').onchange=e=>send('visitors',e.target.checked);
 function finish(message){
  clearTimeout(pending?.timer);pending=null;show('townSync',message);render(lastState)
 }
 async function send(action,value){
  if(pending)return;
  const request={action,value};
  pending=request;show('townSync','正在同步…');render(lastState);
  request.timer=setTimeout(()=>finish('未收到桌面回应，请重试'),4500);
  try{
   const ok=await api.townControl(action,value);
   if(request!==pending)return;
   if(!ok)finish('暂时无法连接桌面小镇');
   else if(action==='wardrobe')finish('已在桌面打开'+(value==='hat'?'帽饰':'图鉴换肤'));
   else if(action==='open')finish('已发送到桌面 · '+Town.tabs[value])
  }catch{if(pending===request)finish('暂时无法连接桌面小镇')}
 }
 const atlas=new Image();
 atlas.onload=()=>{lastBeds='';refreshBeds()};
 function refreshBeds(){
  const t=lastState?.companion?.town;
  if(t?.mode&&!document.hidden&&!$('townView').hidden)paintBeds(t)
 }
 function paintBeds(t){
  if(!t.mode)return;
  if(!atlas.src)atlas.src='species.png';
  const now=Date.now(),hour=new Date(now).getHours(),night=(lastState?.weather?.current?.kind??t.weather)===3||hour>=19||hour<6;
  const sec=now/1000,animated=t.beds.some(k=>k===8||Town.isRare(k));
  const key=JSON.stringify([t.beds,t.trip[0],t.trip[2],t.stats[5],night]);
  const changed=lastBeds!==key;
  lastBeds=key;
  beds.forEach(({cell,art,label},i)=>{
   const k=t.beds[i];
   if(!changed&&k!==8&&!Town.isRare(k))return;
   const ctx=art.getContext('2d');ctx.clearRect(0,0,104,96);
   Town.drawBed(ctx,atlas,t,i,52,85,sec,night);
   if(!changed)return;
   const shiny=!!(t.trip[2]>>i&1),giant=t.stats[5]===i,away=t.trip[0]===i;
   label.textContent=k<0?'空地':(shiny?'✦':'')+Town.names[k];
   cell.title=k<0?'点桌面空地浇水':Town.names[k]+(giant?' · 巨大':'')+(shiny?' · 闪光':'')+
    (away?' · 旅行中':' · 收获 '+Town.harvest(k,giant,shiny)+' 孢子');
   cell.setAttribute('aria-label',cell.title)
  });
  clearTimeout(paintBeds.timer);
  if(animated)paintBeds.timer=setTimeout(refreshBeds,125)
 }
 document.addEventListener('visibilitychange',refreshBeds);
 function render(snapshot){
  if(!snapshot)return;
  lastState=snapshot;
  const c=snapshot.companion,t=c?.town;
  if(!t?.beds||!t.trip)return;
  if(pending&&pending.action!=='open'&&t[pending.action]===pending.value)return finish('已同步到桌面');
  if($('townView').hidden)return;
  window.JournalUI?.render(snapshot);
  if(api.townTransfer){
   $('meetingMode').checked=!!snapshot.meeting;
   show('meetingInfo',snapshot.meeting?'会议勿扰已开启，来信照常保存。可从托盘关闭。':snapshot.autoQuiet?'已自动隐藏并静音，退出全屏或切离会议窗口后恢复。':snapshot.platform==='win32'?'全屏或识别到前台会议窗口时自动隐藏并静音。切换窗口仍要保持勿扰时，请手动开启。':'开启后保留来信，关闭后恢复原有声音设置。');
   show('backupDay',snapshot.backupDay?'每日备份已保存 · '+snapshot.backupDay+' · 保留最近 7 天的备份':'今日尚未完成自动备份')
  }
  $('farmDetails').hidden=t.mode===0;
  show('farmTitle',t.mode===0?'工作模式':'我的农场');
  const full=!t.beds.includes(-1),progress=(full?t.bloom:t.growth)||0;
  const seen=Town.names.filter((_,i)=>Forest.valid(t,i)).length;
  show('sporeCount',c.leaves+' 颗孢子');
  show('farmSummary','图鉴 '+seen+' / '+Town.names.length+'　·　好感 '+t.love+'　·　'+(snapshot.weather?.current?.label||['晴天','小雨','飘雪','星夜'][t.weather]));
  paintBeds(t);
  $('farmProgress').max=full?Town.bloomGoal:24;$('farmProgress').value=progress;$('farmProgress').classList.toggle('bloom',full);
  show('farmCount',progress+' / '+(full?Town.bloomGoal:24));
  show('farmNext',(!t.mode||t.paused?'敲键已暂停 · ':'')+(full?'再敲 '+(Town.bloomGoal-progress)+' 次获得 1 颗孢子':'下一朵蘑菇生长中'));
  show('townLook',(Town.names[t.skin]||'森林邮差')+' · '+(Forest.names[t.hat]||({'-1':'蕨叶','-3':'不戴帽饰'})[t.hat]||'帽饰随形象'));
  show('modeHint',['只显示信使，暂停敲键成长。可在「专注与陪伴」管理盆栽。','显示信使和五格农场，隐藏小屋与池塘。','显示五格农场、小屋和池塘。'][t.mode]);
  modes.forEach((b,i)=>{b.setAttribute('aria-pressed',String(t.mode===i));b.disabled=!!pending||t.mode===i});
  quick.forEach(b=>b.disabled=!!pending);
  links.forEach((b,i)=>{b.disabled=!!pending;b.textContent=Town.tabs[i]+(i===1&&t.trip[0]>=0?(t.trip[1]<=62135596800+Date.now()/1000?' · 领取':' · 在途'):'')});
  $('countKeys').checked=!!t.mode&&!t.paused;$('showGuests').checked=!!t.mode&&!!t.visitors;
  $('countKeys').disabled=$('showGuests').disabled=!t.mode||!!pending;
 }
 return {render}
})();
