(async()=>{
 const api=window.messenger;if(!api.townLoad)return;
 // Match the courier's canvas and cached artwork to avoid readbacks
 // when switching between idle, delivery and docked poses.
 const root=document.querySelector('#world'),panel=document.querySelector('#panel'),field=document.querySelector('#field'),c=field.getContext('2d',{willReadFrequently:true}),atlas=new Image();
 const speciesAtlas=new Image();speciesAtlas.src='species.png';
 atlas.src='town.png';const scale=()=>{
  root.style.transform='scale('+innerWidth/760+')';
  const res=innerWidth*devicePixelRatio<=760?1:2;
  if(field.width!==760*res){field.width=760*res;field.height=300*res}
  c.setTransform(res,0,0,res,0,0)
 };scale();addEventListener('resize',scale);
 // Reassigning hidden=true also triggers a mutation. Only resize on a real transition.
 let panelWasOpen=!panel.hidden;
 new MutationObserver(()=>{
  const open=!panel.hidden;
  if(open===panelWasOpen)return;
  panelWasOpen=open;
  Eco.wake();
  api.townPanel?.(open);
  // A garden started from the tray can close the overlay in the same turn.
  ignore=!open&&!garden.active;
  api.ignore(ignore);
 }).observe(panel,{attributes:true,attributeFilter:['hidden']});
 const data=await api.townLoad(),game=new Town(data.town,data.legacy),s=game.s,t=s.trip,b=s.beds,N=Town.names;
 game.base=data.leaves;
 Object.assign(s,Forest.select(s));
 let noticeAlert=0,saving=false,again=false,dirty=false,tab=0,lastKey=0,notice=0;
 async function save(){
  if(saving){again=true;return}
  saving=true;dirty=false;const n=game.delta;
  try{const total=await api.townSave(JSON.parse(JSON.stringify(s)),n,data.revision);game.base=total;game.delta-=n}
  catch(e){dirty=true;game.say('保存失败，请稍后重试');console.error(e)}
  finally{saving=false;if(again){again=false;save()}}
 }
 // Do not create a town save until the first choice is confirmed.
 if(!data.town&&!data.test)await chooseFirstMode();
 await save();
 function chooseFirstMode(){
  return new Promise(resolve=>{
   let selected=s.mode;
   const welcome=document.createElement('div');
   welcome.className='welcome';
   welcome.setAttribute('role','dialog');
   welcome.setAttribute('aria-labelledby','welcomeTitle');
   welcome.innerHTML='<h2 id="welcomeTitle">欢迎来到蘑菇小镇</h2><div class="mode-cards"></div><footer><span>以后可在「蘑菇乐园 → 我的小镇」切换</span><button type="button" class="begin"></button></footer>';
   const group=welcome.querySelector('.mode-cards'),start=welcome.querySelector('.begin');
   const cards=Town.modes.map((name,i)=>{
    const card=document.createElement('button');
    card.type='button';
    card.dataset.mode=i;
    card.innerHTML='<span class="scene" aria-hidden="true"><i></i></span><strong>'+name+'模式</strong><small>'+['只显示信使，暂停敲键成长','信使和五格农场，敲键种蘑菇','再添小屋和池塘，敲键种蘑菇'][i]+'</small>';
    card.onclick=()=>select(i);
    group.append(card);return card
   });
   function select(i){
    selected=i;
    cards.forEach((card,j)=>card.setAttribute('aria-pressed',String(i===j)));
    start.textContent='开始'+Town.modes[i]+'模式'
   }
   select(selected);
   window.townMove=()=>true;
   window.townPointer=p=>{
    const next=!p.inside;
    if(ignore!==next){ignore=next;api.ignore(next)}
    return true
   };
   start.onclick=()=>{
    s.mode=selected;
    panel.hidden=true;welcome.remove();
    delete window.townPointer;delete window.townMove;
    ignore=null;resolve()
   };
   panel.replaceChildren(welcome);panel.hidden=false;
   ignore=false;api.ignore(false)
  })
 }
 const quiet=()=>!!(state&&(Date.now()<noticeAlert||state.companion?.focus?.phase==='running')||garden.active||dragging);
 const social=new FarmSocial();
 const meter=new DesktopTokenMeter(api);
 function updateMeter(){
  const place=edgeSide<0?'edge-left':edgeSide>0?'edge-right':s.mode?'farm':'work';
  meter.update(state,place,!panel.hidden||garden.active||dragging||!!(state?.meeting||state?.autoQuiet));
  if(!s.mode&&!edgeSide){
   const top=meter.visible?'-29px':'0px';
   if(canvas.style.top!==top)canvas.style.top=top;
  }
 }
 function layout(){
  Eco.wake();
  if(window.townMode!==s.mode){
   weatherMotion.cancel();workUntil=0;deliverySide=slidingSide=0;stopUnfold();autoEdge.reset(performance.now());
   if(edgeSide)setEdge(0,true);
  }
  social.event=null;window.farmVisit=null;peekBadge=null;
  window.townMode=s.mode;window.townVisible=!!s.mode;window.townHasHouse=!!t[5];
  canvas.style.left=(s.mode===1?10:s.mode===2?265:500)+'px';canvas.style.top=s.mode?'-13px':'0px';
  field.hidden=!s.mode||!!edgeSide;
  if(field.hidden)c.clearRect(0,0,760,300);
  if(edgeSide){
   canvas.style.left=(edgeSide<0?80:420)+'px';
   canvas.style.top='0px';
  }
  updateMeter();
 }
 window.edgeLayout=()=>{
  barHover=mailboxHover=guestHover=false;
  closeMail();
  layout();
 };
 layout();
 api.onGardenControl?.(v=>{if(!panel.hidden&&(v.type==='mode'||v.type==='start'))panel.hidden=true});
 api.onState(v=>{updateMeter();if(!saving&&Number.isFinite(v.companion?.leaves))game.base=v.companion.leaves;
 if(v.pose==='waiting'&&Date.now()<noticeAlert)panel.hidden=true});
 api.onAlert(n=>{noticeAlert=Date.now()+4500;if(!ordinary(n))panel.hidden=true;if(!n.demo&&n.source==='codex'&&n.kind==='done'&&s.lastLetter!==n.id){s.lastLetter=n.id;t[4]++;save()}});
 api.onCompanionCommand?.(v=>{if(v.type==='notice'&&v.action==='stretch'){game.grow(24);save()}});
 let flow=0,streak=0,sporesAt=0,sporeBed=0;
 document.addEventListener('pointerdown',e=>{if(e.target===canvas&&panel.hidden&&gardenAvailable()&&!region(point(e).x,point(e).y)&&Date.now()>notice){s.love++;notice=Date.now()+10000;dirty=true;if([5,15,30].includes(s.love)){save();playBond(s.love)}}},true);
 function keys(n){
  if(s.paused||!s.mode)return;
  const before=game.delta,wasFull=game.full;
  for(let j=0;j<n;j++)game.key();
  if(wasFull&&game.delta>before)fullUntil=Date.now()+580;
  if(quiet())game.fx.length=0;
  const now=Date.now();
  streak=(now-lastKey<950?streak:0)+n;
  if(streak>=8&&now-sporesAt>1800&&!quiet()&&state?.preferences.idleMotion!==false){
   sporesAt=now;sporeBed=(sporeBed+2)%5;streak=0
  }
  lastKey=now;dirty=true;if(game.delta!==before||(!game.full&&!s.growth))save()
 }
 function visitors(enabled){
  s.visitors=enabled;game.leave=0;visitorAt=Date.now()+10000;game.say(enabled?'访客已开启':'访客已关闭')
 }
 api.onTown(v=>{
  if(v?.action==='weather-preview'){
   if(window.farmVisit)layout();
   return previewWeather(v.value)
  }
  if(v?.action==='bond'&&s.love>=v.value)return playBond(v.value);
  if(v==='menu')return open();
  if(typeof v==='number')return keys(v);
  if(v?.action==='wardrobe')return open(5,v.value==='hat');
  if(v?.action==='open'&&Number.isInteger(v.value)&&Town.tabs[v.value])return open(v.value);
  if(v?.action==='mode'&&Number.isInteger(v.value)&&Town.modes[v.value])s.mode=v.value;
  else if(v?.action==='paused'&&typeof v.value==='boolean')s.paused=v.value;
  else if(v?.action==='visitors'&&typeof v.value==='boolean')visitors(v.value);
  else return;
  layout();save();if(!panel.hidden)open(tab)
 });
 setInterval(()=>{
  if(!weatherMotion.scene?.preview&&!window.townQuiet&&!document.hidden&&game.waterFromRain(state?.weather))dirty=true;
  if(s.mode&&garden===waterMotion&&garden.active&&garden.flow>.1&&Date.now()>flow){
   flow=Date.now()+1200;game.grow(8);dirty=true
  }
  if(dirty)save()
 },500);
 let barHover=false,fullUntil=0;
 const hud=()=>s.mode===1?180:0;
 const bedX=i=>FarmSocial.bedX(s.mode,i);
 const tipX=()=>s.mode===1?348:142;
 let mailboxHover=false,previousMail=null,arrival=0;
 const preview=document.getElementById('mailPreview'),part=id=>document.getElementById(id);
 let selectedId=null,displayed=[],reading=false,pressed=null;
 // One inbox, reached via the wooden mailbox or the compact envelope.
 let moreMail=[],mailRevision=-1,loadingPage=false;
 function letters(){
  if(mailRevision!==state?.mailRevision){mailRevision=state?.mailRevision;moreMail=[]}
  const unread=state?.mailboxLetters??MailActions.unread(state);
  if(!unread.length&&state?.pose==='waiting'){
   const task=state.sessions?.find(v=>v.status==='waiting');
   return [{pendingOnly:true,source:task?.source,project:task?.project,title:'等待确认',body:'请回到原会话处理确认请求。'}];
  }
  return moreMail.length?unread.concat(moreMail):unread;
 }
 const mailMode=()=>!!edgeSide||s.mode===1||!!peekBadge;
 let leaveTimer;
 function overEnvelope(x,y){
  return !!(peekBadge&&Math.abs(x-peekBadge.x)<=peekBadge.half+3&&Math.abs(y-peekBadge.y)<=21);
 }

 function closeMail(){
  clearTimeout(leaveTimer);leaveTimer=null;
  preview.hidden=true;selectedId=null;displayed=[];pressed=null;
 }
 function showMail(step=0){
  const mail=letters();
  if(!mail.length||!mailMode()||!panel.hidden||garden.active||dragging){closeMail();return}
  const previous=displayed.indexOf(selectedId);
  let index=mail.findIndex(n=>n.id===selectedId);
  if(index<0)index=Math.min(mail.length-1,Math.max(0,previous));
  index=Math.max(0,Math.min(mail.length-1,index+step));
  const note=mail[index],changed=selectedId!==note.id;
  selectedId=note.id;displayed=mail.map(n=>n.id);
  const set=(id,value)=>{if(part(id).textContent!==value)part(id).textContent=value};
  set('mailProject',AiTools.label(note.source)+(note.project?' · '+note.project:''));
  const date=new Date(note.createdAt);
  set('mailTime',Number.isFinite(+date)?date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'');
  set('mailSubject',note.title||'收到回复');
  set('mailBody',note.body||'这封信没有保存正文摘要。');
  const total=Math.max(mail.length,state?.unread||0);
  set('mailIndex',(index+1)+' / '+total);
  part('mailPrev').disabled=reading||index===0;
  part('mailNext').disabled=reading||loadingPage||index===total-1;
  const resume=part('mailResume');
  resume.hidden=!!note.pendingOnly||!!note.demo||!['codex','opencode','claude'].includes(note.source);
  resume.disabled=reading;
  if(changed)set('mailResume',note.source==='claude'?'复制命令':'回会话');
  resume.onclick=async()=>{
   try{
    if(note.source!=='claude'&&await api.openSession(note.id))return;
   }catch{}
   try{await api.resume(note.id);if(selectedId===note.id)set('mailResume','已复制')}
   catch{if(selectedId===note.id)set('mailResume','不可用')}
  };
  part('mailRead').disabled=part('mailClear').disabled=reading;
  part('mailRead').hidden=part('mailClear').hidden=!!note.pendingOnly;
  preview.dataset.edge=edgeSide<0?'left':edgeSide>0?'right':s.mode===0?'work':s.mode===2?'town':'';
  preview.hidden=false;
  if(changed)part('mailText').scrollTop=0
 }
 part('mailPrev').onclick=()=>showMail(-1);
 part('mailNext').onclick=async()=>{
  const rows=letters(),revision=mailRevision,selected=selectedId;
  if(rows.at(-1)?.id!==selected||!api.mailPage)return showMail(1);
  if(loadingPage||rows.length>=state.unread)return;
  loadingPage=true;
  try{
   const result=await api.mailPage({unread:true,page:Math.floor(rows.length/40)});
   if(result?.revision!==revision||state.mailRevision!==revision||preview.hidden||selectedId!==selected)return;
   moreMail.push(...result.letters);showMail(1);
  }catch{api.inbox('unread')}
  finally{loadingPage=false;if(!preview.hidden)showMail()}
 };
 for(const id of ['mailRead','mailClear']){
  const button=part(id),targets=()=>id==='mailRead'?[selectedId]:displayed.slice();
  button.onpointerdown=()=>{pressed={button,ids:targets(),revision:mailRevision}};
  button.onclick=async()=>{
   if(reading||preview.hidden)return;
   const ids=(pressed?.button===button?pressed.ids:targets()).filter(key=>displayed.includes(key));
   const revision=pressed?.revision??mailRevision;
   const bulk=id==='mailClear'&&api.mailPage&&revision!=null&&(state.unread>ids.length||ids.length>200);
   pressed=null;if(!ids.length)return;
   reading=true;showMail();
   let failed=false;
   try{await api.readAll(bulk?{revision}:ids);state=MailActions.forPet(await api.snapshot())}
   catch{failed=true}
   finally{
    reading=false;
    if(!preview.hidden){showMail();if(failed)part('mailSubject').textContent='未能更新，请重试'}
   }
  }
 }
 preview.oncontextmenu=e=>e.preventDefault();
 function insidePreview(x,y){
  if(preview.hidden)return false;
  const r=preview.getBoundingClientRect();
  return x>=r.left*760/innerWidth-3&&x<=r.right*760/innerWidth+6&&y>=r.top*300/innerHeight-3&&y<=r.bottom*300/innerHeight+4
 }
 const overMailbox=(x,y)=>!edgeSide&&s.mode===1&&x>=253&&x<=352&&y>=127&&y<273;
 const point=e=>({x:e.clientX*760/innerWidth,y:e.clientY*300/innerHeight});
 function onBar(x,y){
  return s.mode&&y>=278&&y<300&&x>=8&&x<=(meter.visible?535:752)
 }
 let guestHover=false;
 function guestVisible(){return s.mode&&s.visitors!==false&&game.leave>Date.now()&&panel.hidden&&!quiet()}
 function guestHit(x,y){return guestVisible()&&Math.abs(x-hud()-tipX())<=128&&y>=65&&y<155}
 function region(x,y){
  if(edgeSide)return false;
  if(overEnvelope(x,y)||overMailbox(x,y)||guestHit(x,y))return true;
  if(onBar(x,y))return true;
  if(!s.mode)return false;
  if(s.mode===2&&((x>508&&x<630&&y>(t[5]?134:155)&&y<285)||(x>=630&&x<754&&y>190&&y<285)))return true;
  x-=hud();return x>=bedX(-.5)&&x<bedX(4.5)&&y>=176&&y<298
 }
 let lookX=null,lookY=0;
 const attention=[0,0,0,0,0];
 function route(x,y,inside){
  const overMeter=meter.point(x,y,inside&&panel.hidden&&!dragging&&!garden.active);
  lookX=inside&&panel.hidden&&!overMeter?x-hud():null;lookY=y;
  const localX=2*(x-parseFloat(canvas.style.left));
  if(!edgeSide&&!slidingSide&&!deliverySide&&state?.preferences.autoDock!==false&&!edgeBlocked()){
   // Use a fixed body region: blinking, bobbing and transparent padding are not passes.
   const over=inside&&Math.abs(localX-260)<145&&y>=65&&y<248;
   autoEdge.pointer(performance.now(),over,x,y);
  }
  PostArt.point(lookX===null?-999:s.mode===1?520-localX:localX,2*(y-parseFloat(canvas.style.top)));
  barHover=!!(!overMeter&&!edgeSide&&inside&&panel.hidden&&onBar(x,y)&&!dragging&&!garden.active);
  const envelope=inside&&overEnvelope(x,y);
  mailboxHover=!overMeter&&inside&&panel.hidden&&!dragging&&!garden.active&&
   (envelope||overMailbox(x,y)||insidePreview(x,y));
  if(mailboxHover){
   clearTimeout(leaveTimer);leaveTimer=null;
   if(preview.hidden&&letters().length)showMail();
  }else if(!preview.hidden){
   // Leave enough time to cross the transparent gap, even on a slow diagonal move.
   const fromEdge=edgeSide<0?x:760-x;
   const crossing=edgeSide?fromEdge<150&&fromEdge>18&&y<250:
    peekBadge&&x<peekBadge.x&&x>peekBadge.x-110&&y<180;
   if(crossing&&inside&&!dragging&&!garden.active){
    if(!leaveTimer)leaveTimer=setTimeout(closeMail,350);
    // Keep pointer delivery enabled until the preview or the timeout wins.
   }else closeMail();
  }
  if(edgeSide){
   const inward=edgeSide<0?x:760-x;
   edgeMotion.point(performance.now(),inside?inward:null,y,!!(overMeter||mailboxHover||leaveTimer||press));
   canvas.style.cursor=envelope?'pointer':'grab';
  }else if(envelope)canvas.style.cursor='pointer';
  guestHover=!edgeSide&&inside&&guestHit(x,y);field.style.cursor=barHover||guestHover||mailboxHover?'pointer':'';
  if(dragging||garden.active)return false;
  if(inside&&(overMeter||mailboxHover||leaveTimer||!panel.hidden||region(x,y))){
   if(ignore!==false){ignore=false;api.ignore(false)}return true
  }return false
 }
 window.townPointer=p=>{const x=p.x/2,y=p.y/2;if(route(x,y,p.inside))return true;p.x=(x-parseFloat(canvas.style.left))*2;p.y=(y-parseFloat(canvas.style.top))*2;return false};
 window.townMove=e=>{const {x,y}=point(e);return route(x,y,true)};
 root.addEventListener('contextmenu',e=>{const p=point(e);if(panel.hidden&&(e.target!==canvas||region(p.x,p.y))){e.preventDefault();e.stopPropagation();open()}},true);
 root.addEventListener('pointerdown',e=>{
  if(!panel.hidden||garden.active||e.button!==0||meter.button.contains(e.target))return;
  const {x,y}=point(e);
  if(overEnvelope(x,y)){
   e.stopPropagation();api.inbox(letters().some(n=>!n.pendingOnly)?'unread':undefined);return
  }
  if(!region(x,y))return;e.stopPropagation();
  const u=x-hud();
  if(overMailbox(x,y)){api.inbox('unread');return}
  if(guestHit(x,y)){if(game.claim())save()}
  else if(onBar(x,y))open();
  else if(x>=630&&s.mode===2){game.fish();save()}
  else if(x>=508&&s.mode===2)open(4);
  else if(u>=bedX(-.5)&&u<bedX(4.5)&&y>=176&&y<273){const i=Math.min(4,Math.max(0,Math.round((u-bedX(0))/(bedX(1)-bedX(0)))));const kind=b[i];game.click(i);
   if(Town.isRare(kind)&&b[i]===-1){const fx=game.fx.at(-1);if(fx?.i===i)fx.rare=kind}
   save()}
  else open()
 },true);
 function open(which=0,hatsFirst=false){
  deliverySide=slidingSide=0;stopUnfold();
  if(edgeSide)setEdge(0,true);
  if(window.farmVisit){window.farmVisit=null;social.event=null;canvas.style.left=(s.mode===1?10:265)+'px'}
  if(garden.active)garden.cancel();
  closeMail();barHover=false;panel.hidden=false;updateMeter();tab=which;ignore=false;api.ignore(false);panel.replaceChildren();
  function el(tag,parent,label){const node=document.createElement(tag);node.textContent=label;parent.append(node);return node}
  function btn(parent,label,fn,ok=true){const node=el('button',parent,label);node.disabled=!ok;node.onclick=fn;return node}
  const head=el('header',panel,'蘑菇小镇'),nav=el('nav',panel,''),box=el('section',panel,'');
  el('span',head,'孢子 '+game.balance+'   ·   好感 '+s.love);
  btn(head,'收起 ×',()=>panel.hidden=true);
  Town.tabs.forEach((name,i)=>btn(nav,name,()=>open(i)).className=i===tab?'active':'');
  const info=x=>el('p',box,x),act=(x,f,ok=true)=>btn(box,x,()=>{panel.hidden=true;f();save();layout()},ok);
  const free=game.free>=0,k=s.level+1;
  if(tab===0){
   info(game.full?'已种满 · 再敲 '+(24-s.bloom%24)+' 次触发花雨，再敲 '+(Town.bloomGoal-s.bloom)+' 次获得 1 颗孢子':'敲键生长 '+s.growth+' / 24 · 点空地浇水，点成熟蘑菇收获');
   if(k<12)act('解锁 '+N[k]+' · '+Town.cost[k]+' 孢子'+(!free?'（需空地）':''),()=>game.buy(),free&&game.balance>=Town.cost[k]);
   act('池塘 · '+(game.bite?'收竿':'抛竿'),()=>game.fish());act('派蘑菇旅行',()=>open(1));
   info('从左到右  '+b.map((v,i)=>v<0?'空地':N[v]+(i===t[0]?'（旅行）':'')).join('  /  '));
   info('右键信使打开工作菜单 · 点草坪下的进度条打开小镇')
  }
  if(tab===1){
   info('旅行 3 分钟，离线也计时。回来后点蘑菇领礼物。');
   if(t[0]>=0)act(N[b[t[0]]]+' · '+(game.left?game.left+' 秒后回家':'领取礼物'),()=>game.collect());
   else b.forEach((v,i)=>{if(v>=0)act((i+1)+' · '+N[v]+' 出发',()=>game.depart(i))});
   info(s.mail);info('到访过  '+(Town.places.filter((_,i)=>t[7]>>i&1).join(' · ')||'还没有出发'))
  }
  if(tab===2){
   info('旅行 '+t[8]+' 次 · 钓到 '+t[9]+' 条鱼 · '+(Town.fishes.filter((_,i)=>s.fishBook>>i&1).join('、')||'还没有新鱼种'));
   act('珊瑚菇种子 × '+t[4],()=>{t[4]--;game.plant(game.free,17)},free&&t[4]>0);
   act(t[10]<0?'暂无伙伴':'安置 '+N[t[10]],()=>{game.plant(game.free,t[10]);t[10]=-1},free&&t[10]>=0);
   info('安置伙伴和播种都需要空地。完成 Codex 来信也能收获种子。');info(s.mail)
  }
  if(tab===3){
   info('成功消耗双亲，失败保留。三朵同种可进化，闪光和旅行中的蘑菇会保留。');
   const ids=b.map((_,i)=>i).filter(i=>b[i]>=0&&i!==t[0]&&!(t[2]>>i&1));
   for(const kind of new Set(ids.map(i=>b[i]))){const a=ids.filter(i=>b[i]===kind);if(a.length>=3&&kind<19)act(N[kind]+' ×3 进化',()=>game.combine(a.slice(0,3)))}
   for(const i of ids)for(const j of ids)if(j>i&&b[i]!==b[j])act((i+1)+N[b[i]]+' × '+(j+1)+N[b[j]],()=>game.combine([i,j]));
   if(box.children.length===1)info('试试草莓伞和薄荷团')
  }
  if(tab===4){
   info('装饰小镇，不影响收获。小屋 '+t[5]+' / 3 · '+(t[6]?'蜜蜂已入住':'扭蛋有机会抽到蜜蜂、布丁菇、种子或装修券'));
   const price=(t[5]+1)*30;if(t[5]<3)act(['建造小屋','花篱笆','星光灯'][t[5]]+' · '+price+' 孢子',()=>{game.delta-=price;t[5]++},game.balance>=price);
   act(t[10]>=0?'先安置背包伙伴':'神秘扭蛋 · 20 孢子',()=>game.egg(),game.balance>=20&&t[10]<0);
   info(state?.weather?.city?'备用天气（城市天气优先）':'天气');['晴天','小雨','飘雪','星夜'].forEach((v,i)=>act(v,()=>s.weather=i))
  }
  if(tab===5){
   box.className='wardrobe';
   const left=el('div',box,''),right=el('div',box,''),prev=el('canvas',left,'');
   prev.width=prev.height=300;prev.style.cssText='width:117px;height:117px;display:block;margin:auto';
   const draft={skin:s.skin,hat:s.hat},tabs=el('div',right,''),list=el('div',right,'');
   const put=btn(left,'穿上',()=>{Object.assign(s,Forest.select({...s,...draft}));save();panel.hidden=true;game.say('换好啦 · '+(s.skin<0?'森林邮差':N[s.skin]))});
   let hats=hatsFirst,showSpecies=-1,previewTimer=0;
   function species(i){
    clearTimeout(previewTimer);showSpecies=i;
    if(i<0)return;
    const draw=()=>{
     if(panel.hidden||!prev.isConnected||showSpecies!==i)return;
     const ctx=prev.getContext('2d');ctx.clearRect(0,0,300,300);
     const loaded=Town.drawSpecies(ctx,speciesAtlas,i,150,289,272,Date.now()/1000,false);
     if(!loaded||Town.isRare(i)||i===8)previewTimer=setTimeout(draw,90)
    };
    draw()
   }
   const hint=el('small',tabs,'点一次看原形 · 再点试穿');
   function update(){
    if(showSpecies>=0)return;
    const ctx=prev.getContext('2d'),pic=Forest.tile(0,draft);ctx.clearRect(0,0,300,300);
    if(pic)ctx.drawImage(pic,0,0,300,300);
    put.textContent=s.skin===draft.skin&&s.hat===draft.hat?'已穿戴':'穿上';
    put.disabled=put.textContent==='已穿戴';
    list.querySelectorAll('button').forEach(button=>button.classList.toggle('active',Number(button.dataset.id)===(hats?draft.hat:draft.skin)));
   }
   function display(){
    species(-1);
    tabs.replaceChildren();list.replaceChildren();
    for(const [name,flag] of [['形象',false],['帽饰',true]])btn(tabs,name,()=>{hats=flag;display()}).className=hats===flag?'active':'';
    tabs.append(hint);
    btn(tabs,'默认',()=>{species(-1);draft.skin=-1;draft.hat=-2;update();Forest.previewReady(draft).then(update)});
    function option(i,name,available){
     const item=btn(list,name,()=>{
      const tried=showSpecies===i;species(-1);update();
      if(!available){
       hint.textContent=N[i]+' · '+Town.hint(i);
       if(!hats){species(i);put.textContent='未解锁';put.disabled=true}
       return
      }
      if(!hats&&i>=0&&!tried){
       species(i);put.disabled=true;put.textContent='农场形象';hint.textContent=N[i]+' · 再点一次试穿信使皮肤';return
      }
      hint.textContent='收集即解锁 · 免费试穿';
      if(hats)draft.hat=i;else draft.skin=i;update();Forest.previewReady(draft).then(update)
     });
     if(!available)item.className='locked';
     item.dataset.id=i;
     if(i>=0&&available)item.prepend(HatArt.icon(i));
     if(i>=0)item.title=available?N[i]+' · 收获 '+Town.reward[i]+' 孢子':N[i]+' · '+Town.hint(i)
    }
    if(hats){option(-2,'随形象',true);option(-1,'蕨叶',true);option(-3,'不戴',true)}
    else option(-1,'森林邮差',true);
    N.forEach((name,i)=>{
     const found=Forest.valid(s,i);
     option(i,found?(t[3]>>i&1?'✦':'')+(hats?Forest.names[i]:name):'锁 · '+name,found)
    });list.scrollTop=0;update()
   }
   display();Forest.previewReady(draft).then(update)
  }
  if(tab===6)['初出茅庐 · 收获','蘑菇富翁 · 收入','肝帝 · 敲键','欧皇 · 连收金冠'].forEach((v,i)=>{const n=s.stats[[0,1,2,4][i]],goal=[100,10000,100000,3][i];info((n>=goal?'★ ':'☆ ')+v+'  '+n+' / '+goal)});
  if(tab===7){
   info('工作模式只显示信使。陪伴模式保留五格农场，小镇模式再加小屋和池塘。');
   Town.modes.forEach((v,i)=>act((s.mode===i?'✓ ':'')+v,()=>s.mode=i));
   act(s.paused?'恢复敲键':'暂停敲键',()=>s.paused=!s.paused);
   act(s.visitors===false?'开启访客':'关闭访客',()=>visitors(!s.visitors));
   info('工作模式暂停敲键。右键信使或托盘，选择「蘑菇小镇」可切回来。');
   info('19:00 至 06:00 出现月牙菇 · 闪光概率 1/1000')
  }
 }
 window.openTown=open;
 if(data.test)window.checkTown=()=>({mode:s.mode,beds:[...b],balance:game.balance,panel:!panel.hidden,transparent:!region(11,12),pulse:s.stats[2]});
 const art=(id,x,y,w,h=w)=>{if(atlas.naturalWidth)c.drawImage(atlas,id%3*512,Math.floor(id/3)*512,512,512,x-w/2,y-h/2,w,h)};
 function dot(x,y,r,col,ry=r){c.fillStyle=col;c.beginPath();c.ellipse(x,y,r,ry,0,0,7);c.fill()}
 function label(text,x,y,size=13,col='#56351f'){c.font='bold '+size+'px "Microsoft YaHei",sans-serif';c.textAlign='center';c.fillStyle=col;c.fillText(text,x,y)}
 function pill(text,x,y,w){const z=Math.min(1.4,Math.max(1,660/innerWidth));c.fillStyle='#fff4d9';c.strokeStyle='#80512e';c.lineWidth=1.7;c.beginPath();c.roundRect(x-w/2,y-4-12*z,w,25*z,14);c.fill();c.stroke();label(text,x,y+2,Math.min(13*z,(w-10)/Math.max(1,text.length*.85)))}
 const turf=document.createElement('canvas');turf.width=1520;turf.height=600;
 function drawGuest(now){
  const ink='#744126',ivory='#fff2cf',green='#557e40',y=109+Math.sin(now/280)*2;
  c.save();c.translate(tipX()-142,y);c.lineWidth=3;c.strokeStyle=ink;
  const oval=(x,y,w,h,col)=>{dot(x,y,w,col,h);c.stroke()};
  const rect=(x,y,w,h,r,col)=>{c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=col;c.fill()};
  rect(20,-27,242,60,28,'#744126');rect(20,-30,242,59,28,guestHover?'#ffecad':'#fffae5');c.stroke();
  rect(96,14,145,6,3,'#ecd5a0');rect(96,14,Math.max(.2,145*(game.leave-now)/20000),6,3,'#e89538');
  label('领 '+Town.gift+' 孢子',169,5,23,guestHover?'#a14322':green);
  oval(51,0,37,37,'#ffcf64');
  if(game.rabbit){
   for(const x of [39,63]){oval(x,-21,9,19,ivory);dot(x,-23,4,'#ef9a83',12)}
   oval(51,5,27,21,ivory);
  }else{
   for(let j=0;j<3;j++)oval(25+j*11,10-4*Math.sin(now/210+j),10,11,j===1?'#88bc53':'#c0d958');
   for(const x of [50,68]){c.beginPath();c.moveTo(x,-10);c.lineTo(x+(x-59)*.45,-23);c.stroke();dot(x+(x-59)*.45,-23,4,ink)}
   oval(59,1,21,20,'#c9e776');
  }
  c.translate(game.rabbit?51:59,game.rabbit?6:2);
  for(const x of [-9,9]){dot(x,-3,3.1,'#603520',4);dot(x-1,-4,1,'white');dot(x*1.55,4,4,'#f59a76',2.6)}
  c.lineWidth=2.4;c.beginPath();c.moveTo(-4,3);c.quadraticCurveTo(0,10,4,3);c.stroke();c.restore()
 }
 if(data.test)window.visitSample=()=>{s.visitors=true;game.visit();game.rabbit=true;return game.balance};
 function drawMailbox(now,night,count){
  const age=now-arrival,t=age/1000,ink='#713b22',active=count>0;
  function box(x,y,w,h,r,color){
   c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();c.strokeStyle=ink;c.lineWidth=3;c.stroke()
  }
  function letter(x,y,angle){
   c.save();c.translate(x,y);c.rotate(angle);
   box(-17,-11,34,22,3,'#fff2c2');c.beginPath();c.moveTo(-15,-9);c.lineTo(0,2);c.lineTo(15,-9);c.lineWidth=2;c.stroke();dot(0,2,4,'#c94d30');c.restore()
  }
  c.save();c.translate(118,262);
  dot(1,0,31,'#7a552e66',6);
  const bounce=active&&t<1.4?Math.abs(Math.sin(t*8))*9*(1-t/1.4):0;
  c.translate(0,-bounce-(mailboxHover?3:0));
  const lit=active||window.collectingMail;
  if(lit||night)PostArt.wash(c,-6,-43,lit?62:42,lit?'#ffbc37c4':'#ffa44760');
  PostArt.post(c,lit);
  if(lit)PostArt.wash(c,-6,-43,35,'#ffcb4677');
  const opening=active&&t<.85?Math.sin(Math.PI*t/.85):0;
  if(opening){
   c.save();c.translate(-7,-32);
   c.fillStyle='#623219';c.beginPath();c.roundRect(-17,-24*opening,34,24*opening,3);c.fill();
   c.scale(1,opening);box(-18,-2,36,12,3,'#d89749');dot(0,5,2.4,'#ffedac');c.restore()
  }
  c.save();c.translate(21,-48);c.rotate(Math.PI*.42*(active?Math.max(0,1-t/.4)**2:1));
  box(-2,-37,5,38,2,'#ffcf82');box(-2,-38,19,13,3,'#ef4935');c.restore();
  dot(21,-48,5,ink);dot(21,-48,3,'#ffe497');
  if(active){
   letter(-9-14*opening,-65+22*Math.max(0,1-t/.35)-18*opening-.9*Math.sin(now/1150),-.12-opening*.17);
   if(t<1.45)for(let j=0;j<5;j++){
    c.save();c.globalAlpha=Math.max(0,1-t/1.45);
    label('✦',Math.cos(j*1.38)*(32+14*t),-67+Math.sin(j*1.38)*32-t*22,20,'#ffe05a');c.restore()
   }
   const value=count>99?'99+':String(count),w=value.length===1?32:value.length===2?40:48;
   box(14-w/2,-110,w,31,16,'#cc472e');label(value,14,-87,20,'#fffbe7')
  }
  c.restore()
 }
 function grass(w){
  const g=turf.getContext('2d',{willReadFrequently:true});g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,760,300);
  let seed=95;const r=()=>((seed=seed*16807%2147483647)/2147483647);
  function spot(x,y,a,h,col){g.fillStyle=col;g.beginPath();g.ellipse(x,y,a,h,0,0,7);g.fill()}
  const layers=turfNight?['#59392c','#495737','#799045']:['#975d32','#728c39','#a7bd54'];
  for(let j=0;j<3;j++)for(let i=19;i<w-13;i+=6){
   spot(i,[278,271,264][j]+Math.sin(i/18)*2+r()*3,14,12+r()*3,layers[j])
  }
  for(let n=0;n<w*6;n++){
   const y=252+r()*37;
   spot(18+r()*(w-36),y,r()*2.8+.3,r()*1.6+.3,y<276?(r()<.5?'#fef69c60':'#43491844'):'#fff2ae45')
  }
  function blades(x,y){
   for(let j=-2;j<3;j++){
    const h=6+r()*10;
    g.fillStyle=turfNight?'#acbd60':j%2?'#bbd05b':'#e1e87a';
    g.beginPath();g.moveTo(x-2,y);g.quadraticCurveTo(x+j*2,y-h*.75,x+j*6,y-h);
    g.quadraticCurveTo(x+j*4,y-h*.3,x+2,y);g.fill();g.strokeStyle='#63752b';g.lineWidth=1;g.stroke()
   }
  }
  for(let x=21;x<w-18;x+=26+r()*20){
   if(mode!==1||x<71||x>253)blades(x,269+r()*7)
  }
  if(mode===1){
   for(const [x,y,r] of [[62,267,12],[86,271,13],[116,267,23],[156,268,22],[189,272,12]]){
    spot(x,y+2,r+1,7,'#654427');spot(x,y,r,7,turfNight?'#908478':'#c19b6a');
    spot(x-1,y-2,r-1,5,turfNight?'#c9c0a6':'#f1d29d');
    spot(x-r*.42,y-4,r*.31,1,'#fff5cfad')
   }
  }
  for(const x of (mode===1?[31,264,349,w-20]:[22,278,w-18])){
   spot(x,272,11,6,'#625631');spot(x,271,10,5,'#c2a474');spot(x-2,269,7,3,'#ead4a6');
   spot(x+11,274,4,3,'#9e845e')
  }
  for(let i=53;i<w-25;i+=50+r()*30){
   if(mode===1&&i>65&&i<256)continue;
   const y=270+r()*4;
   for(let j=0;j<5;j++)spot(i+4*Math.sin(j*1.257),y+4*Math.cos(j*1.257),3.1,3,'#fff6d9');
   spot(i,y,2.6,2.6,'#ed9b2f')
  }
 }
 let turfNight=false;
 const weatherBlend=new WeatherBlend();
 let stroll=0,lastPaint=null,mode=-1,visitorAt=Date.now()+35000,ready=false;
 function render(ms=performance.now()){
  const scene=weatherMotion.scene;
  const sky=WeatherMotion.sky(scene,state?.weather?.current?.kind??s.weather);
  window.townHasHouse=!!t[5];
  window.postNight=game.night||sky===3;
  if(!s.mode||edgeSide)return;
  const now=Date.now(),sec=now/1000,calm=quiet(),night=window.postNight;
  const dt=lastPaint===null?1/30:Math.min(.125,Math.max(0,(ms-lastPaint)/1000));
  lastPaint=ms;
  const allowed=!scene&&!window.postSleeping&&!PostLife.active(performance.now())&&!calm&&!window.townQuiet&&state?.pose==='idle'&&!urgent()&&panel.hidden&&preview.hidden&&!mailboxHover&&!barHover&&!guestVisible()&&!game.bite&&state.preferences.idleMotion!==false&&performance.now()>=alertUntil;
  window.postMotion=allowed;
  const rate=state?.companion?.preferences?.actionFrequency;
  const event=social.sample(now,s,allowed,!idleMotion.kind&&performance.now()-feedback.drop>1100,rate==='quiet'?1.8:rate==='lively'?.65:1);
  const height=i=>s.stats[5]===i?73:Town.isRare(b[i])?55:49;
  if(mode===s.mode&&s.mode===2){
   const strolling=!scene&&!window.postSleeping&&!PostLife.active(performance.now())&&!event?.visit&&performance.now()-feedback.drop>1100&&!calm&&state?.pose==='idle'&&!urgent()&&panel.hidden&&state.preferences.idleMotion!==false;
   const phase=(sec%32)/32;
   const dx=strolling?Math.sin(phase*Math.PI*2)*34:0;
   // Preserve the original walking speed as the refresh rate changes.
   const previous=stroll;
   stroll=strolling?stroll+(dx-stroll)*(1-Math.pow(.94,dt*8)):0;
   const stride=strolling?Math.min(1,Math.abs(stroll-previous)/Math.max(.001,dt)/2):0;
   canvas.style.left=(265+stroll).toFixed(2)+'px';
   canvas.style.top=(-13-stride*3*Math.abs(Math.sin(sec*6))).toFixed(2)+'px';
  }
  if(event?.visit){
   const v=FarmSocial.courier(event,s.mode===1?140:395,height(event.i));
   canvas.style.left=(v.x-130).toFixed(2)+'px';canvas.style.top='-13px';window.farmVisit=v
  }else if(window.farmVisit){
   window.farmVisit=null;canvas.style.left=(s.mode===1?10:265)+'px'
  }
  if(mode!==s.mode||night!==turfNight){mode=s.mode;turfNight=night;grass(760)}
  c.clearRect(0,0,760,300);
  if(!calm&&panel.hidden&&now>visitorAt){
   visitorAt=now+45000+game.roll(46000);
   if(!game.roll(3)){game.rain=now+25000;game.say('流星雨 · 金冠菇概率翻倍')}
   else game.visit(now)
  }
  if(t[0]>=0&&!game.left&&!ready){game.say('旅行结束啦，点小背包收礼物');ready=true}
  if(game.left||t[0]<0)ready=false;
  if(game.bite&&now>game.bite+9000)game.bite=0;
  c.drawImage(turf,0,0,760,300);c.save();c.translate(hud(),0);
  if(night&&!calm&&!window.townQuiet&&sky!==1&&sky!==2){
   c.save();
   for(let j=0;j<(mode===1?6:7);j++){
    const x=(mode===1?109:29)+j*83+14*Math.cos(sec*.54+j),y=159+35*Math.sin(sec*.67+4*j);
    c.globalAlpha=.6+.35*Math.cos(sec*1.45+j*2);
    PostArt.wash(c,x,y,13,'#ffc548b0');dot(x,y,2.1,'#fff4a4');
   }
   c.restore()
  }
  const motion=!calm&&!window.townQuiet&&state?.preferences.idleMotion!==false;
  if(motion){
   const width=mode===2?740:560;
   for(const [kind,opacity] of weatherBlend.layers(game.rain>now?'gold':sky,performance.now())){
    if(kind!==1&&kind!==2&&kind!=='gold')continue;
    c.save();c.globalAlpha*=opacity;
    for(let i=0;i<24;i++){
     const x=(i*137+sec*12)%width,y=92+(i*71+sec*(kind===1?112:26))%166;
     dot(x,y,night||kind==='gold'?1.6:1.1,kind==='gold'?'#ffe19b':kind===1?'#97cceab9':'#fffdf1',kind===1?5:1.8)
    }
    c.restore()
   }
   if(allowed&&sky!==1&&sky!==2&&game.rain<=now)FarmSocial.season(c,now,width,night);
  }
  if(mode===2){
   c.save();if(window.collectingMail||night||scene?.effect==='storm'){c.shadowColor='#ffc54a';c.shadowBlur=28}
   if(t[5])art(1,572,204,151);else{Town.drawSpecies(c,speciesAtlas,1,569,262,56,sec,night);pill('建小屋 30孢子',state?.pose==='working'?589:566,state?.pose==='working'?130:173,125)}c.restore()
   if(t[5]>=2)label('🌼🌿🌼',578,267,17);
   if(t[5]===3)label('✨',590,131+3*Math.sin(sec*3),22);
   art(2,685,232,146);
   if(game.bite&&!calm){
    c.strokeStyle='#7a492e';c.lineWidth=3;c.beginPath();c.moveTo(parseFloat(canvas.style.left)+184,206);c.quadraticCurveTo(555,68,654,123);c.stroke();
    c.strokeStyle='#b29965';c.lineWidth=1.4;c.beginPath();c.moveTo(654,123);c.lineTo(679,217);c.stroke()
   }
   if(game.bite)label(game.bite<=now?'❗':'🔴',679,228+(game.bite<=now?Math.sin(sec*14)*7:0),17);
   if(t[6])label('🐝',540+66*Math.sin(sec),145+8*Math.sin(sec*3),21)
  }
  if(event?.visit)FarmSocial.perch(c,{...window.farmVisit,x:window.farmVisit.x-hud()},event.age);
  game.fx=game.fx.filter(f=>now-f.time<1100);
  for(let i=0;i<5;i++){
   const x=bedX(i),k=b[i],age=now-(game.fx.filter(f=>f.i===i).at(-1)?.time||0);
   const jump=!calm&&age<330?12*Math.sin(Math.PI*age/330):0;
   const lift=jump+(k<0||calm?0:-Math.sin(sec*2.6+i)*1.8);
   const greeting=FarmSocial.bed(event,i);
   if(k>=0&&i!==t[0]){
    dot(x,265,18,'#3e331459',3.3);
    if(night)PostArt.wash(c,x,244,36,'#ffcd5777')
   }
   // Ease each bed separately so the greeting follows the pointer across the row.
   const dx=(window.farmVisit?window.farmVisit.x-hud():lookX)-x;
   const near=allowed&&(window.farmVisit||(lookX!==null&&lookY>150&&lookY<278));
   const target=near?Math.max(0,1-Math.abs(dx)/115):0;
   attention[i]+=(target-attention[i])*(1-Math.exp(-dt*(target>.1?7:4)));
   const gaze=allowed?attention[i]:0;
   const doze=night&&allowed&&!event&&gaze<.08&&now-lastKey>6000&&i!==t[0]&&[1,3,4,14,15,19].includes(k);
   const sleep=doze?Math.max(0,Math.sin(sec*.27+i*2.4))**3:0;
   c.save();c.translate(x,265);
   c.rotate(greeting.lean+Math.max(-1,Math.min(1,dx/42))*.19*gaze+sleep*.1);
   c.scale(1+.035*sleep,1-.09*sleep);
   Town.drawBed(c,speciesAtlas,s,i,0,0,calm?0:sec,night,lift+greeting.jump+5*gaze,calm?2:(now-lastKey)/1000,sleep);
   if(sleep>.25){
    const phase=(sec*.45+i*.35)%1;
    c.globalAlpha=sleep*Math.sin(phase*Math.PI);
    c.strokeStyle='#fff7ca';c.lineWidth=1.5;
    c.beginPath();c.arc(15+5*phase,-height(i)-phase*18,2+phase*4,0,7);c.stroke()
   }
   c.restore();
   if(k>=0&&i===t[0])pill(game.left?Math.floor(game.left/60)+':'+String(game.left%60).padStart(2,'0'):'收信',x,182,51)
  }
  if(allowed&&now-sporesAt<1350){
   c.save();
   for(let j=0;j<4;j++){
    const u=(now-sporesAt-j*100)/1050;
    if(u<=0||u>=1)continue;
    const x=bedX(sporeBed)+Math.sin(j*2+u*3)*19,y=229-u*(44+j*11);
    c.globalAlpha=Math.sin(u*Math.PI);
    PostArt.wash(c,x,y,10,'#ffcc47cc');dot(x,y,3.2,'#e98b21');dot(x-.5,y-.8,2,'#fff1a4')
   }
   c.restore()
  }
  if(event)FarmSocial.heart(c,event,event.visit?height(event.i):Math.max(height(event.i),height(event.i+1)));
  if(!calm)for(const f of game.fx){
    const u=(now-f.time)/1100;
    if(f.rare){
     c.globalAlpha=1;
     if(u<.42){
      c.save();c.globalAlpha=1-u/.42;
      const px=bedX(f.i);
      c.translate(px,265-38*u);c.rotate(-.14*Math.sin(u/.42*Math.PI));
      Town.drawRare(c,f.rare,0,0,55,sec,true);c.restore()
     }
     Town.rareHarvest(c,f.rare,bedX(f.i),u);continue
    }
    c.globalAlpha=1-u;
   for(let j=0;j<f.n;j++){
    const a=f.i*4+j*5+f.time%23,x=bedX(f.i)+Math.sin(a+u*4)*(12+u*30),y=f.n===9?100+u*161+Math.sin(a)*42:212-91*u+38*u*u;
    c.save();c.translate(x,y);c.rotate(a+u*5);dot(0,0,3.4,['#ff99a3','#ffd98d','#fcbea6','#fff4da'][j%4],6);c.restore()
   }
  }
  c.globalAlpha=1;
  c.save();c.translate(-hud(),0);
  const track=meter.visible?505:716,progress=game.full?s.bloom:s.growth;
  const length=track*(game.full&&now<fullUntil?1:progress/(game.full?Town.bloomGoal:24));
  const stripe=(x,y,w,h,r,color)=>{c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
  stripe(19,281,track+6,12,6,'#70472a');
  stripe(22,283,track,7,3.5,'#be8653');
  stripe(22,285,track,5,2.5,'#e5b980');
  if(length>0){
   stripe(22,283,length,7,3.5,game.full?'#fc8995':'#91bf40');
   stripe(23,284,Math.max(1,length-2),3,1.5,game.full?'#ffd1c7':'#ddf780');
   PostArt.wash(c,22+length,286,13,'#ffdd55cc');
   dot(22+length,286,6,'#77421e');dot(22+length,286,4.6,'#ffbf33');dot(21+length,284,2,'#fff9d2')
  }
  for(let j=1;j<6;j++)dot(22+track*j/6,287.5,1.5,'#fff5cfb0');
  c.restore();
  if(mode===1){
   const ids=state?.mailboxIds||[];
   if(previousMail&&ids.some(id=>!previousMail.includes(id)))arrival=now;
   if(!ids.length)arrival=0;
   previousMail=ids;
   drawMailbox(now,night,state?.unread||ids.length)
  }else previousMail=null;
  if(barHover||data.test&&window.previewBar){
   const cx=tipX(),tipY=guestVisible()?39:106;
   pill('',cx,tipY,256);label('孢子 '+game.balance+' · '+(game.full?'花雨 ':'生长 ')+progress+'/'+(game.full?Town.bloomGoal:24),cx+16,tipY+3,game.balance>9999?17:20);
   for(const [dx,dy,r] of [[0,-8,5],[8,2,6],[-5,4,7]]){
    const px=cx-105+dx,py=tipY-3+dy;
    dot(px,py,r+1.5,'#99531e');dot(px,py,r,'#ffb636');dot(px-1.5,py-2,r*.41,'#fff5bc')
   }
  }
  if(mode===1&&preview.hidden&&mailboxHover&&!letters().length){
   pill('邮箱暂无回复',185,135,210)
  }else if(guestVisible())drawGuest(now);
  else if(!barHover&&!window.previewBar&&!calm&&game.until>now&&!game.message.startsWith("满园花雨"))pill(game.message,tipX(),118,267);
  c.restore()
 }
 let previewState;
 function tick(ms){
  updateMeter();
  if(!preview.hidden){
   if(!panel.hidden||!mailMode()||garden.active||dragging||!letters().length)closeMail();
   else if(previewState!==state){previewState=state;showMail()}
  }else if(mailboxHover&&panel.hidden&&mailMode()&&letters().length)showMail();
  if(panel.hidden)render(ms);
  const now=Date.now();
  const active=social.event||mailboxHover||barHover||game.fx.length||now-arrival<1500||
   now-lastKey<1200||now-sporesAt<1350||weatherMotion.scene||garden.active||game.bite||
   (lookX!==null&&lookY>150&&lookY<278);
  Eco.schedule(tick,!s.mode||edgeSide||!panel.hidden?2:active?60:30,true);
 }
 if(data.edge===-1||data.edge===1)setEdge(data.edge);
 tick();

 if(data.test)window.testTown=async()=>{
  const imported=JSON.stringify(s.beds);s.mode=2;t[5]=3;t[6]=1;t[0]=-1;b.splice(0,5,0,1,2,3,6);s.bloom=0;
  const start=game.balance;s.paused=false;keys(Town.bloomGoal);
  fullUntil=0;keys(7);const result={imported,leaves:start,delta:game.balance-start,atlas:atlas.naturalWidth,pose:state?.pose,fx:game.fx.length};
  for(let i=0;i<8;i++)open(i);panel.hidden=true;render();return result
 }
})().catch(console.error);


