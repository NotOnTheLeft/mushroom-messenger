'use strict';
window.JournalUI=(()=>{
 const api=window.messenger,$=id=>document.getElementById(id);
 const write=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
 const dayStamp=()=>{const d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(x=>String(x).padStart(2,'0')).join('-')};
 const abilities=[[5,'送心心'],[15,'星星舞'],[30,'彩虹信']];
 const labels=['一早，信使把邮包挂在了门口。','翻开今天的邮册，纸上还有松木香。','小镇的钟响了，邮差戴好了帽子。'];
 function story(row,day){
  const line=[labels[Number(day.slice(-2))%labels.length]];
  if(!row)return line[0]+' 今天的第一页，等你来写。';
  if(row.letters)line.push('邮包里收过 '+row.letters+' 封信'+(row.done?'，其中 '+row.done+' 封带回了回复':'')+'。');
  if(row.keys)line.push(row.keys.toLocaleString('zh-CN')+' 下敲键声落在草地上。');
  if(row.harvest)line.push('篮子里装进了 '+row.harvest+' 朵蘑菇。');
  if(row.seen)line.push('图鉴添上了'+Town.names.filter((_,i)=>row.seen&(1<<i)).join('、')+'。');
  if(row.love)line.push('信使在页边画了 '+row.love+' 颗心。');
  return line.join(' ')
 }
 function paragraph(text){
  const p=document.createElement('p');p.textContent=text;return p
 }
 let latest=null,key='',matches=[],generation=0;
 const buttons=abilities.map(([value,title])=>{
  const btn=document.createElement('button');
  btn.textContent=title+' · '+value+' 好感';
  btn.onclick=async()=>{
   try{
    if(!await api.townControl('bond',value))throw Error();
    write('bondHint','已送到桌面，信使空闲时可播放。')
   }catch{write('bondHint','暂时无法播放，请稍后重试。')}
  };
  $('bondActions').append(btn);return btn
 });
 function render(snapshot){
  latest=snapshot;
  const {journal:j={},town:t}=snapshot.companion,w=snapshot.weather||{},now=w.current;
  const day=dayStamp(),signature=JSON.stringify([day,t.stats[2],t.seen,t.love,j,w,snapshot.pose,snapshot.unread,snapshot.meeting,snapshot.autoQuiet,snapshot.companion.focus?.phase,snapshot.preferences?.idleMotion]);
  if(key===signature)return;
  key=signature;
  const days=j.days||[];
  write('journalDay',day.slice(5).replace('-',' / '));
  write('journalStory',story(days.find(d=>d.day===day),day));
  write('journalTotal','累计敲键 '+t.stats[2].toLocaleString('zh-CN')+' 次');
  const milestones=[j.first&&'首次来信 · '+j.first,j.keys&&'敲键突破 '+j.keys.goal.toLocaleString('zh-CN')+' 次 · '+j.keys.day];
  for(const i of [10,11])if(t.seen&(1<<i))milestones.push('点亮'+Town.names[i]+(j['rare'+i]?' · '+j['rare'+i]:''));
  $('journalMilestones').replaceChildren(...milestones.filter(Boolean).map(paragraph));
  const busy=snapshot.meeting||snapshot.autoQuiet||snapshot.pose!=='idle';
  const still=snapshot.preferences?.idleMotion===false;
  buttons.forEach((btn,i)=>{btn.disabled=busy||still||t.love<abilities[i][0]});
  write('bondHint',still?'开启待机小动作后可播放。':busy?'处理完来信，等信使空闲时再来互动。':'轻点信使积攒好感，解锁后可重播动作。');
  $('journalHistory').replaceChildren(...days.filter(d=>d.day!==day).map(d=>paragraph(d.day+'　'+story(d,d.day))));
  $('weatherPanel').hidden=!api.weatherSearch;
  $('weatherOff').hidden=!w.city;
  const blocked=busy||snapshot.companion.focus?.phase==='running';
  $('weatherPlay').disabled=blocked||still;
  const reason=still?'请先开启待机小动作':blocked?'等信使空闲后再预览':'';
  if(reason||$('weatherPlayStatus').dataset.blocked)write('weatherPlayStatus',reason);
  $('weatherPlayStatus').dataset.blocked=reason;
  write('weatherNow',!w.city?'未开启':w.city+' · '+(now?now.label+(now.degrees!=null?' '+now.degrees+'°C':'')+(now.windy?' · 风速 '+now.windKmh+' 公里/时':''):w.failed?'更新失败，沿用手动天气':'更新中…'));
 }
 $('weatherPlay').onclick=async()=>{
  const effect=$('weatherScene').value;
  try{
   if(!await api.townControl('weather-preview',effect))throw Error();
   write('weatherPlayStatus',effect==='storm'&&!(latest.companion.town.mode===2&&latest.companion.town.trip[5])?
    '已建小屋的小镇模式下，信使会跑回家。':'预览不改变城市或进度。')
  }catch{write('weatherPlayStatus','信使暂时走不开，稍后再试。')}
 };
 function clearMatches(){
  matches=[];$('weatherChoice').replaceChildren();$('weatherMatches').hidden=true
 }
 $('weatherName').oninput=()=>{generation++;clearMatches();write('weatherHint','')};
 $('citySearch').onsubmit=async e=>{
  e.preventDefault();
  const ticket=++generation;
  clearMatches();write('weatherHint','正在查找城市…');
  try{
   const cities=await api.weatherSearch($('weatherName').value.trim());
   if(ticket!==generation)return;
   matches=cities;
   cities.forEach((city,i)=>$('weatherChoice').add(new Option(city.name,String(i))));
   $('weatherMatches').hidden=!matches.length;
   write('weatherHint',matches.length?'请选择所在城市。':'没有找到，请尝试其他名称。')
  }catch{if(ticket===generation)write('weatherHint','暂时无法查找，请检查网络或换个城市名。')}
 };
 async function choose(city){
  if(city===undefined)return;
  generation++;
  $('weatherOff').disabled=$('weatherApply').disabled=true;
  try{
   await api.weatherLocation(city);
   clearMatches();$('weatherName').value='';
   write('weatherHint',city?'已选定城市。':'已恢复手动天气。')
  }catch{write('weatherHint','设置没有保存，请稍后重试。')}
  finally{$('weatherOff').disabled=$('weatherApply').disabled=false}
 }
 $('weatherApply').onclick=()=>choose(matches[$('weatherChoice').selectedIndex]);
 $('weatherOff').onclick=()=>choose(null);
 setInterval(()=>{if(latest&&!$('townView').hidden&&key.indexOf(dayStamp())===-1)render(latest)},60000);
 return {render}
})();
