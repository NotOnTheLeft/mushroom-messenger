'use strict';const canvas=document.getElementById('canvas'),g=canvas.getContext('2d',{willReadFrequently:true}),sheet=new Image();sheet.src='mushroom-sprites.webp';
let state=null,alert=null,alertUntil=0,ignore=true,dragging=false,press=null;const boot=Date.now(),seen=new Set();let lastRender=0,dragVelocity=0;const feedback=new PetFeedback();const natureAudio=new NatureAudio();const courier=new CourierMotion(),pad=(canvas.width-520)/2;g.translate(pad,0);const lifeMotion=new LifeMotion(),idleMotion=new IdleMotion(),idleArt=new IdleArt(),companionArt=new CompanionArt(),thinkingArt=new ThinkingArt();let companionNotice=null,companionNoticeUntil=0;
const waterMotion=new GardenMotion(gardenSound),waterArt=new GardenArt(waterMotion),coffeeMotion=new CoffeeMotion(gardenSound),coffeeArt=new CoffeeArt(coffeeMotion);waterMotion.mode="water";let garden=waterMotion,gardenArt=waterArt;let wateringPointer=false,lastGardenReport=0;
// Keep the native window inside the monitor. Only the visible pixels of the
// tilted sprite are interactive, using the same hit test as an undocked pet.
const edgeMotion=new EdgeMotion(),weatherMotion=new WeatherMotion();
const autoEdge=new AutoEdge(performance.now());
let slidingSide=0,deliverySide=0,deliveryUntil=0,edgeRequest=false;
let peekBadge=null,workUntil=0,flightId=null,deferredRecap=null;
function ordinary(note){return ['done','background'].includes(note?.kind)}
function urgent(){
 const notes=state?.letters;
 return notes?.find(n=>!n.read&&n.kind==='waiting')||notes?.find(n=>!n.read&&(n.kind==='error'||n.kind==='interrupted'));
}
function retire(ms){
 const p=feedback.pointer,reading=p&&p.y<250&&Math.abs(p.x-260)<250;
 return !!workUntil&&ms>=workUntil&&window.townMode===0&&state.pose!=='waiting'&&!urgent()&&!reading&&!autoEdge.over;
}
function longIdle(ms){
 return !!window.townIdleSince&&ms-window.townIdleSince>=120000&&!press&&!dragging&&!window.townQuiet&&state?.preferences.idleMotion!==false;
}
let edgeSide=0,edgeSince=0,edgeHover=false;
let unfolding=[];
function stopUnfold(){
 for(const animation of unfolding)animation.cancel();
 unfolding=[];
}
function unfoldEdge(temporary=false){
 const side=edgeSide;
 setEdge(0,temporary);
 if(state?.preferences.idleMotion===false||window.townQuiet)return;
 // Animate in town coordinates. The world element already handles display DPI.
 const center=parseFloat(canvas.style.left)+130;
 const dx=(side<0?0:760)-center;
 const duration=250+Math.abs(dx)*.32;
 const pose=(x,y,angle,scale)=>({
  transformOrigin:'50% 90%',
  transform:'translate('+x+'px,'+y+'px) rotate('+angle+'rad) scale('+scale+')'
 });
 unfolding.push(canvas.animate([
  pose(dx+side*39,-19,-side*.64,.86),
  {...pose(dx*.56,-24,-side*.09,.96),offset:.46},
  pose(0,0,0,1)
 ],{duration,easing:'cubic-bezier(.26,.06,.22,1)'}));
 const field=document.getElementById('field');
 if(!field.hidden)unfolding.push(field.animate([{opacity:0},{opacity:1}],{duration,easing:'ease-out'}));
}
function setEdge(side,temporary=false){
 if(side===edgeSide||side&&(!window.edgeLayout||garden.active||dragging))return;
 if(side)weatherMotion.cancel();
 stopUnfold();
 if(!side&&!temporary&&!dragging)window.messenger.undock?.();
 autoEdge.reset(performance.now(),side?0:60000);
 edgeMotion.reset(performance.now());
 peekBadge=null;edgeSide=side;edgeSince=performance.now();edgeHover=false;
 feedback.point(null);idleMotion.cancel?.();
 window.edgeLayout();
 canvas.style.cursor=side?'grab':'';
 if(!dragging){ignore=true;window.messenger.ignore(true)}
 frame(edgeSince,false);
}
function edgeBlocked(){
 return !window.edgeLayout||!state||document.hidden||window.townQuiet||
  dragging||press||garden.active||document.getElementById('tokenMeter')?.classList.contains('expanded')||
  !document.getElementById('panel').hidden||!document.getElementById('mailPreview').hidden;
}
function cancelEdgeVisit(){
 // The native window stays docked while the courier steps out to deliver mail.
 if(!deliverySide&&!slidingSide)return;
 deliverySide=slidingSide=0;
 stopUnfold();
 autoEdge.reset(performance.now(),60000);
 if(!dragging)window.messenger.undock?.();
}
function slideToEdge(side){
 slidingSide=side;
 if(edgeBlocked()){cancelEdgeVisit();return}
 stopUnfold();
 const dx=(side<0?0:760)-(parseFloat(canvas.style.left)+130);
 const pose=(x,y,angle)=>({transform:'translate('+x+'px,'+y+'px) rotate('+angle+'deg)',transformOrigin:'50% 90%'});
 const timing={duration:480,easing:'cubic-bezier(.38,0,.62,1)',fill:'forwards'};
 unfolding.push(canvas.animate([pose(0,0,0),pose(dx*.3,-10,side*5),pose(dx*.68,-3,-side*3),pose(dx,0,0)],timing));
 const field=document.getElementById('field');
 if(!field.hidden)unfolding.push(field.animate([{opacity:1},{opacity:0}],timing));
 return unfolding[0];
}
window.messenger.onEdge?.(value=>{
 if(value?.sliding){slideToEdge(value.sliding);return}
 if(value)workUntil=0;
 if(value===0){
  if(slidingSide||deliverySide)stopUnfold();
  deliverySide=slidingSide=0;
  autoEdge.reset(performance.now(),60000);
 }else if(slidingSide&&edgeBlocked()){
  cancelEdgeVisit();return
 }
 slidingSide=0;
 setEdge(value,true);
});
window.messenger.onActivity?.(()=>{
 if(state?.preferences.autoDock!==false&&!edgeSide&&!deliverySide&&!edgeBlocked())autoEdge.activity(performance.now());
});
window.addEventListener('pointerdown',()=>autoEdge.reset(performance.now(),60000),true);
function edgeDelivery(note,ms){
 if(note.silenced||state?.preferences.autoDock===false||window.townQuiet||document.hidden)return;
 if(deliverySide){
  if(slidingSide){slidingSide=0;stopUnfold()}
  deliveryUntil=ms+1500;return
 }
 if(slidingSide){cancelEdgeVisit();return}
 if(!edgeSide||edgeBlocked())return;
 deliverySide=edgeSide;
 deliveryUntil=ms+1500;
 unfoldEdge(true);
}
function edgeTick(ms){
 if(deferredRecap&&!document.hidden&&!window.townQuiet){const recap=deferredRecap;deferredRecap=null;deliverAlert(recap)}
 if(!window.messenger.autoDock||!state)return;
 const enabled=state.preferences.autoDock!==false;
 if(!enabled||window.townMode!==0||!state.unread)workUntil=0;
 if(weatherMotion.scene?.preview)return;
 const expired=retire(ms);
 const pending=state.pose==='waiting'||!!urgent()||!!workUntil&&!expired;
 if(deliverySide){
  if(!slidingSide&&!edgeBlocked()&&(!enabled&&ms>=companionNoticeUntil||!pending&&ms>=deliveryUntil)){
   const finish=()=>{
    slidingSide=0;
    if(!deliverySide||edgeBlocked()||enabled&&(state.pose==='waiting'||urgent()||workUntil&&!retire(performance.now()))){
     stopUnfold();return
    }
    const side=deliverySide;deliverySide=workUntil=0;
    setEdge(side);
   };
   if(enabled&&state.preferences.idleMotion!==false)slideToEdge(deliverySide).onfinish=finish;
   else finish();
  }
  return;
 }
 if(edgeSide||slidingSide||edgeRequest||window.farmVisit)return;
 if(!enabled||edgeBlocked()||pending||ms<alertUntil||ms<companionNoticeUntil){
  autoEdge.reset(ms,Math.max(0,autoEdge.allowed-ms));return;
 }
 if(!expired&&!autoEdge.reason(ms))return;
 autoEdge.reset(ms,3000);
 edgeRequest=true;
 window.messenger.autoDock().catch(()=>{}).finally(()=>{edgeRequest=false});
}
if(window.messenger.autoDock)setInterval(()=>edgeTick(performance.now()),300);
function drawPeek(ms,dt){
 const animate=state?.preferences.idleMotion!==false&&!window.townQuiet;
 const count=state?.unread||0,waiting=state?.pose==='waiting';
 const working=state?.pose==='working'||state?.working>0;
 const protectedArea=!!press||!document.getElementById('mailPreview').hidden;
 const {wave,swing,step,nap,peek}=edgeMotion.sample(ms,dt,animate,count||waiting||working,protectedArea,edgeHover,longIdle(ms));
 const age=ms-edgeSince;
 const t=animate?ms/1000:0;
 // First tuck the body away, then turn around the hip and let the cap lead.
 const tuck=animate?edgeEase(age/255):1;
 const lean=animate?edgeEase((age-305)/495):1;
 const settle=animate?edgeEase((age-790)/255):1;
 const tucked=tuck-lean;
 const dir=-edgeSide;
 const breathing=Math.sin(t*1.65);
 const angle=.13*tuck+.57*lean-.045*settle+nap*.085+step*.026+
  peek*.055+breathing*.009-wave*.28+swing*.025-edgeMotion.retreat*.0015;
 g.save();
 g.translate(edgeSide<0?-pad:520+pad,502+breathing*2-edgeMotion.rise+nap*26+54*(1-tuck)+tucked*18);
 g.scale(dir,1);
 g.translate(-82*lean-130*tucked-edgeMotion.retreat*.78+wave*92+peek*52,0);
 g.rotate(angle);
 const size=.86+.14*(1-tuck);
 g.scale(size,size*(1-.038*tucked));
 const blink=nap>.4||ms<edgeMotion.hideUntil||animate&&(age>125&&age<285||age>1050&&ms%4300<155);
 if(nap>.05)PostLife.bag(g,nap);
 if(!Forest.draw(g,nap>.65?11:0,{},ms,null,blink ? .5 : 0,{eyeX:edgeMotion.eyeX,eyeY:edgeMotion.eyeY,hat:.026*Math.sin(t*2)})&&sheet.naturalWidth)
  g.drawImage(sheet,0,0,512,512,-220,-440,440,440);
 if(wave)waveLetter(g,wave,swing);
 g.restore();
 const edge=edgeSide<0?-pad:520+pad;
 if(nap>.2){
  g.save();g.textAlign='center';g.lineWidth=6;g.strokeStyle='#ffefca';g.fillStyle='#5a513e';
  for(let i=0;i<3;i++){
   const p=(t*.45+i/3)%1;
   g.globalAlpha=nap*Math.sin(p*Math.PI);g.font='bold '+(30+p*17)+'px Georgia';
   const x=edge+dir*(112+p*55),y=159-p*95;
   g.strokeText('z',x,y);g.fillText('z',x,y)
  }
  g.restore()
 }
 if(count||waiting)drawPeekBadge(dir,count,waiting,t);
 else {
  peekBadge=null;
  if(working){
   const cx=edge+dir*63;
   drawEdgeClock(g,cx,t);
   if(state.working>1){
    g.save();g.translate(cx+dir*48,105);
    g.fillStyle='#fff1cc';g.strokeStyle='#496952';g.lineWidth=4;
    g.beginPath();g.arc(0,0,26,0,Math.PI*2);g.fill();g.stroke();
    g.fillStyle='#385238';g.font='bold 30px sans-serif';g.textAlign='center';
    g.fillText(state.working>99?'99+':String(state.working),0,10,44);g.restore()
   }
  }
 }
}
function drawPeekBadge(dir,count,waiting,t){
 // Keep the glyphs upright on both sides and leave room for the widest count.
 const label=waiting&&!count?'!':count>99?'99+':String(count);
 const width=128+24*(label.length-1);
 // Anchor the envelope to the window, independent of the courier's animation.
 const leftPx=parseFloat(canvas.style.left)||0,topPx=parseFloat(canvas.style.top)||0;
 const x=dir?(dir>0?-pad:520+pad)+dir*(width/2+16):((window.townMode===0?706:488)-leftPx)*2;
 const y=dir?85+Math.sin(t*2)*3:(42-topPx)*2;
 peekBadge={x:x/2+leftPx,y:y/2+topPx,half:width/4};
 g.save();
 g.translate(x,y);
 g.beginPath();g.roundRect(-width/2,-35,width,70,35);
 g.shadowColor='#41231070';g.shadowBlur=10;g.shadowOffsetY=5;
 g.fillStyle=waiting?'#ffca54':'#bc3928';g.fill();
 g.shadowColor='transparent';g.strokeStyle='#fff5d9';g.lineWidth=6;g.stroke();
 const ink=waiting?'#603110':'#fff9eb';
 const left=20-width/2;
 g.fillStyle=ink;g.beginPath();g.roundRect(left,-16,46,32,5);g.fill();
 g.beginPath();g.moveTo(left+1,-11);g.lineTo(left+23,4);g.lineTo(left+45,-11);
 g.strokeStyle=waiting?'#ffca54':'#bc3928';g.lineWidth=4;g.stroke();
 g.textAlign='center';g.font='bold 44px Arial, sans-serif';
 g.fillText(label,32,16,width-88);
 g.restore();
}
function gardenAvailable(){return !!state&&state.pose==='idle'&&state.companion?.focus?.phase!=='running'&&!dragging&&!(alert&&performance.now()<alertUntil);}
function gardenSound(kind){if(kind==='rainbow')window.messenger.companionAction?.('water');if(['end','pour-stop'].includes(kind))natureAudio.water(0);if(kind==='end'){
 // Switching tools cancels the old one and starts the next in the same turn.
 // Do not send a competing click-through request while the new tool is active.
 wateringPointer=false;
 queueMicrotask(()=>{
  if(garden.active)return;
  canvas.style.cursor='';ignore=null;window.messenger.ignore(true);
 });
 return;
}if(!state)return;if(state.preferences.sound&&['drink','rainbow','slide'].includes(kind))natureAudio.play(kind);}
function startGarden(mode=garden.mode){if(!gardenAvailable())return;cancelEdgeVisit();if(edgeSide)setEdge(0);if(mode!==garden.mode){garden.cancel();garden=mode==='coffee'?coffeeMotion:waterMotion;gardenArt=mode==='coffee'?coffeeArt:waterArt;}garden.start(performance.now());idleMotion.cancel?.();ignore=false;canvas.style.cursor='none';window.messenger.ignore(false);}
window.messenger.onGardenControl?.(command=>{if(command.type==='stop'){garden.cancel();return;}if(command.type==='slide'){garden.slide?.(performance.now());return;}if(!gardenAvailable())return;if(command.type==='mode'||command.type==='start'){startGarden(command.mode==='coffee'?'coffee':'water');if(typeof command.receiveEffect==='boolean')coffeeMotion.receiveEffect=command.receiveEffect;return;}if(command.mode&&command.mode!==garden.mode)return;if(command.type==='position'){if(!Number.isFinite(command.x)||!Number.isFinite(command.y))return;startGarden();garden.inputSource='phone';garden.remotePosition={x:command.x,y:command.y};return;}if(command.type==='flow'){if(command.rate>0)startGarden();garden.water(command.rate,performance.now(),'phone');}});
function sound(note){if(state?.preferences.sound&&!note.silenced)natureAudio.notify(note.kind)}
window.messenger.onState(s=>{
 const acknowledged=state?.unread>0&&s.unread===0&&s.pose==='idle'&&s.preferences.idleMotion!==false;
 state=MailActions.forPet(s);
 if(acknowledged&&!garden.active&&!dragging)idleMotion.begin('nod',performance.now());if(!s.preferences.sound)natureAudio.stopAll();if(s.pose!=='idle')garden.cancel();if(alert&&s.letters.some(n=>n.id===alert.id&&n.read)){alert=null;alertUntil=0;}});window.messenger.snapshot().then(s=>state=MailActions.forPet(s));function deliverAlert(n){
 if(n.quiet||n.silenced&&!n.batched)return;
 if(alert&&n.sessionId&&alert.sessionId===n.sessionId&&n.round===alert.round&&
    ordinary(alert)&&ordinary(n)&&performance.now()<alertUntil){
  alert={...n,group:(alert.group||1)+1};return
 }
 const ms=performance.now();
 const batch=ordinary(n)&&!n.recapCount&&ordinary(alert)&&!alert.silenced&&ms<alertUntil;
 const priority=urgent();
 if(ordinary(n)&&!n.recapCount&&((priority&&priority.id!==n.id)||state?.pose==='waiting'))return;
 // Ordinary mail is already in the mailbox. Never interrupt a game or open a docked pet for it.
 if(ordinary(n)&&(garden.active||edgeSide||slidingSide||!document.getElementById('panel').hidden)){
  if(!batch&&!n.silenced){
   if(edgeSide)edgeMotion.arrive(ms);
   if(!n.batched||n.recapCount)sound(n);
  }
  return
 }
 garden.cancel();PostLife.stop();weatherMotion.cancel();
 if(!batch){
  flightId=n.id;
  edgeDelivery(n,ms);
  if(!n.batched||n.recapCount)sound(n);
 }
 workUntil=ordinary(n)&&window.townMode===0&&state?.preferences.autoDock!==false?ms+8000:0;
 alert={...n,group:batch?(alert.group||1)+1:1};
 alertUntil=ms+(ordinary(n)?8000:6000);

}
window.messenger.onAlert(n=>{
 if(n.recapCount&&(window.townQuiet||document.hidden)){deferredRecap=n;return}
 if(!n.recapCount&&seen.has(n.id))return;
 seen.add(n.id);if(seen.size>512)seen.delete(seen.values().next().value);
 deliverAlert(n);
});
function previewWeather(effect){
 if(!gardenAvailable()||urgent()||window.townQuiet||state.preferences.idleMotion===false||edgeBlocked())return;
 const ms=performance.now();
 if(slidingSide)return;
 if(edgeSide){deliverySide=edgeSide;deliveryUntil=ms+1600;unfoldEdge(true)}
 PostLife.stop();companionNoticeUntil=0;
 weatherMotion.preview(effect,ms)
}
function playBond(level){
 if(![5,15,30].includes(level)||!gardenAvailable()||window.townQuiet||urgent()||dragging)return;
 const ms=performance.now();
 if(edgeSide&&!edgeBlocked()){deliverySide=edgeSide;deliveryUntil=ms+4050;unfoldEdge(true)}
 idleMotion.cancel?.();
 companionNotice=PostLife.play(level,ms,state?.preferences.idleMotion!==false);
 companionNoticeUntil=ms+3650;
}
window.messenger.onCompanionCommand?.(command=>{if(command.type==='notice'){if(state?.pose==='idle'&&!garden.active)idleMotion.begin(command.action==='stretch'?'stretch':'nod',performance.now());companionNotice=command.message;companionNoticeUntil=performance.now()+8000;sound({kind:'focus',silenced:command.silenced});return;}if(command.type==='action'&&gardenAvailable()){const kind={pat:'pat',bag:'sortmail',cookie:'cookie',care:'care'}[command.kind];if(kind){idleMotion.begin(kind,performance.now());companionNotice={pat:'摸摸帽子，今天也要开心呀',bag:'信件都放整齐啦',cookie:'吃一口饼干，再继续加油',care:'我也来照顾一下小花'}[command.kind];companionNoticeUntil=performance.now()+2600;}}});
function frame(ms,schedule=true){const renderDt=Math.min(.05,Math.max(0,(ms-(lastRender||ms-16))/1000));lastRender=ms;dragVelocity*=Math.exp(-renderDt/.16);g.clearRect(-pad,0,canvas.width,600);if(edgeSide){
  drawPeek(ms,renderDt);
  if(schedule)Eco.schedule(frame,edgeMotion.fast||ms-edgeSince<1050?60:30);
  return;
 }
 let pose=state?.pose||'idle';const focused=pose==='idle'&&state?.companion?.focus?.phase==='running';if(focused)pose='working';
 const activeNote=alert&&ms<alertUntil?alert:null;
 if(activeNote)pose=state?.pose==='waiting'||activeNote.kind==='waiting'?'waiting':['error','interrupted'].includes(activeNote.kind)?'error':'delivered';
 const mode=window.townMode??1;
 window.postSleeping=pose==='idle'&&!garden.active&&longIdle(ms)&&ms>=companionNoticeUntil;
 const bond=pose==='idle'&&!dragging&&!garden.active&&PostLife.active(ms);
 const visit=!window.postSleeping&&!bond&&pose==='idle'&&!dragging&&!garden.active&&window.farmVisit;
 const weatherAllowed=!!state&&pose==='idle'&&!window.postSleeping&&!bond&&!visit&&!slidingSide&&
  !urgent()&&!edgeBlocked()&&state.preferences.idleMotion!==false&&ms>=companionNoticeUntil&&ms-feedback.drop>1100;
 const scene=weatherMotion.sample(ms,state?.weather,weatherAllowed,!idleMotion.kind,state?.companion?.preferences?.actionFrequency);
 const trip=courier.sample(ms,pose,mode,activeNote?flightId:null,focused&&!activeNote);
 if(visit)Object.assign(trip,{sprite:visit.sprite,size:visit.size,y:(visit.y-277)*2,flip:visit.flip,angle:visit.angle});
 window.collectingMail=trip.stage==='collect';

 garden.update(ms,pose==='idle'&&!dragging);natureAudio.water(state?.preferences.sound&&garden.active?garden.flow:0);if(garden.active)gardenArt.back(g,ms);const motion=idleMotion.update(ms,!scene&&!window.postSleeping&&!bond&&!visit&&pose==='idle'&&!dragging&&!garden.active&&state?.preferences.idleMotion!==false,{grass:mode===1&&window.townVisible&&!window.townQuiet,frequency:state?.companion?.preferences?.actionFrequency,care:!window.townVisible&&state?.companion?.preferences?.persistentGarden});
 if(window.postSleeping)Object.assign(motion,{kind:'nap',sleep:1,progress:ms/4600%1,rotation:-.095+.015*Math.sin(ms/900),y:5+2*Math.sin(ms/900)});
 if(bond)PostLife.pose(motion,ms);
 if(scene)WeatherMotion.pose(scene,motion,trip,mode===2&&window.townHasHouse);
 const life=lifeMotion.sample(ms,pose==='idle'&&!dragging&&!garden.active&&!['nap','think','rest'].includes(motion.kind));


 const reaction=feedback.sample(ms,{
  enabled:!garden.active,allowLift:pose==='idle',
  lifted:dragging&&!!press?.moved,velocity:dragVelocity,
  look:pose==='idle'&&!dragging&&!garden.active&&state?.preferences.idleMotion!==false&&['idle','sway','look','nod'].includes(motion.kind),
  tilt:motion.rotation+trip.angle,altitude:Math.max(0,-motion.y-trip.y)
 });
 const index=reaction.sprite??(motion.kind==='rest'?(motion.sleep>.75?11:17):trip.sprite);
 const shadow=dragging&&press?.moved?1:Math.max(0,1-(ms-feedback.drop)/360);
 if(!garden.active&&!dragging&&!visit){
  WeatherArt.sky(g,scene);
  WeatherArt.ground(g,scene);
  const altitude=Math.min(1,trip.lift/30);
  g.save();g.globalAlpha=(1-(trip.shelter||0))*(1-.38*altitude);
  g.translate(260+trip.x,570+(scene?Math.min(0,trip.y+trip.lift):0));
  g.scale(trip.size*(1-.16*altitude),.11);
  PostArt.wash(g,0,0,148,window.postNight?'#729de88a':'#522f2085');g.restore()
 }
 if(shadow>0)landingShadow(g,260+trip.x,580+trip.y-19*trip.size,trip.size,shadow);
 if(ms-lastGardenReport>(garden.active?250:1000)){lastGardenReport=ms;window.messenger.gardenState?.({...garden.snapshot(ms),mode:garden.mode,available:pose==='idle'&&!dragging});}
 if(garden.active&&sheet.complete&&sheet.naturalWidth)gardenArt.actor(g,sheet,idleArt,ms);
 else if(sheet.complete&&sheet.naturalWidth){g.save();g.translate(260+trip.x+motion.x,580+trip.y+motion.y-reaction.lift);
  g.rotate(motion.rotation+reaction.lean+trip.angle);
  g.scale(reaction.sx*motion.sx*life.sx*trip.size*(trip.flip?-1:1),reaction.sy*motion.sy*life.sy*trip.size*trip.squash);
  const sky=!visit&&!dragging&&pose==='idle'&&!bond&&index===0&&['idle','look','sway','nod'].includes(motion.kind)?
   WeatherMotion.sky(scene,state?.weather?.current?.kind):null;
  if(trip.shelter)g.globalAlpha*=1-trip.shelter;
  if(window.postSleeping)PostLife.bag(g,1);
  PostLife.behind(g,scene?.effect==='rainbow'?null:sky,state?.preferences.idleMotion===false?0:ms);
  reaction.winter=sky===2;
  const bask=sky===0&&!scene&&state.preferences.idleMotion!==false&&ms%14600<1750;
  const squint=scene&&(scene.effect==='storm'&&scene.u<.42||scene.effect==='wind'&&scene.u>.18&&scene.u<.61||
   scene.effect==='snow'&&scene.u>.46&&scene.u<.72||scene.effect==='heat'&&scene.u>.55&&scene.u<.86);
  if(!Forest.draw(g,index,motion,ms,null,(bask||squint)?.5:life.blink,reaction)){
  const extra=idleArt.has(motion.kind)&&idleArt.ready?motion.assetBlend:0;
  if(motion.restBlend<1){g.globalAlpha=(1-motion.restBlend)*(1-extra);if(motion.kind==='think')thinkingArt.draw(g,sheet,motion.thoughtBlend,ms);else g.drawImage(sheet,index<6?index%3*512:0,index<6?Math.floor(index/3)*512:0,512,512,-220,-440,440,440);}
  if(motion.restBlend>0){g.globalAlpha=motion.restBlend;g.drawImage(sheet,1024,512,512,512,-220,-440,440,440);}
  if(extra===0&&motion.restBlend<.1){companionArt.face(g,motion.kind==='pat'?'pat':life.blink?'blink':motion.kind,motion.kind==='pat'?motion.progress:life.blink||motion.progress);}
  if(extra>0)idleArt.draw(g,motion.kind,motion.progress,extra);}
  PostLife.front(g,sky,state?.preferences.idleMotion===false?0:ms,bond);
  if(sky===2&&state.preferences.idleMotion!==false)WeatherArt.snow(g,weatherMotion.snow(ms),scene);
  if(scene?.effect==='heat')WeatherArt.heat(g,scene);
  courierDetail(g,trip);g.restore();courierFlight(g,trip,mode,1);
 }
 if(!garden.active){if(!window.townVisible)companionArt.plant(g,ms,state?.companion,motion.kind==='care');companionArt.reaction(g,motion.kind,motion.progress,ms);}
 if(motion.sparkle>.1){g.save();g.globalAlpha=motion.sparkle*.7;g.fillStyle='#ccad63';g.font='28px serif';g.fillText('✧',75,220);g.fillText('✧',410,170);g.restore();}
 if(motion.sleep>.1){g.save();g.fillStyle='#8c9b86';for(let i=0;i<3;i++){const a=(ms/1700+i*.25)%1;g.globalAlpha=motion.sleep*(1-a)*.8;g.font=(19+i*5)+'px Georgia,serif';g.fillText('z',370+i*20,205-a*58-i*12);}g.restore();}
 if(garden.active)gardenArt.front(g,ms);g.save();
 if(window.townMode===1){g.translate(520,0);g.scale(-1,1)}
 waterArt.controls(g,!window.postSleeping&&!visit&&pose==='idle'&&!dragging&&!coffeeMotion.active);
 coffeeArt.controls(g,!window.postSleeping&&!visit&&pose==='idle'&&!dragging);
 g.restore();
 if(motion.kind==='think'){SpeechBubble.thought(g,{text:motion.thought,opacity:motion.thoughtBlend,ms});}else if(companionNotice&&ms<companionNoticeUntil&&pose==='idle'&&!garden.active){SpeechBubble.draw(g,{text:companionNotice});}else if(focused&&!activeNote){const left=Math.max(0,Math.ceil((state.companion.focus.endAt-Date.now())/1000));SpeechBubble.draw(g,{label:'一起专注',text:Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' · 陪你专注'});}else if(pose==='working'){
  g.save();g.translate(trip.x*.7,-64);SpeechBubble.draw(g,{text:state.working>1?state.working+' 个任务进行中':trip.text});g.restore()
 }

 const count=state?.unread||0,waiting=state?.pose==='waiting';
 if(mode!==1&&!dragging&&!garden.active&&!visit&&(count||waiting))drawPeekBadge(0,count,waiting,ms/1000);
 else peekBadge=null;
 if(schedule){
  const moving=trip.stage==='depart'||trip.stage==='walk'||trip.stage==='unpack'||
   trip.stage==='collect'||trip.stage==='return'||trip.stage==='present'||trip.tap!=null||
   (trip.stage==='error'&&trip.t<3000)||(trip.t<340&&(trip.x||trip.y));
  const active=moving||scene||bond||visit||reaction.active||dragging||garden.active||life.blink||
   (motion.kind!=='idle'&&motion.kind!=='nap');
  Eco.schedule(frame,active?60:30)
 }
}
requestAnimationFrame(frame);
function hitPoint(x,y){return x>=-pad&&y>=0&&x<520+pad&&y<600&&g.getImageData(Math.floor(x+pad),Math.floor(y),1,1).data[3]>12;}
function hit(e){const p=coords(e);return hitPoint(p.x,p.y);}
// Native cursor tracking also works when Windows stops forwarding mousemove through the transparent window.
window.messenger.onPointer?.(p=>{if(window.townPointer&&window.townPointer(p)){feedback.point(null);return}if(press)return;feedback.point(p);if(garden.active){if(p.inside)if(garden.inputSource!=='phone')gardenArt.pointer={x:p.x,y:p.y};return;}const next=!p.inside||!hitPoint(p.x,p.y);if(edgeSide)edgeHover=!next;if(next!==ignore){ignore=next;window.messenger.ignore(ignore)}});
function coords(e){const b=canvas.getBoundingClientRect();return{x:(e.clientX-b.left)*canvas.width/b.width-pad,y:(e.clientY-b.top)*600/b.height};}
window.addEventListener('mousemove',e=>{if(window.townMove?.(e)){feedback.point(null);return}if(press)return;const p=coords(e);feedback.point(p);canvas.style.cursor=edgeSide?'grab':garden.active?'none':'';if(garden.active){if(garden.inputSource!=='phone')gardenArt.pointer=p;return;}const next=!hit(e);if(edgeSide)edgeHover=!next;if(next!==ignore){ignore=next;window.messenger.ignore(next);if(!next&&state?.pose==='idle'&&state.preferences.idleMotion!==false){idleMotion.hover(performance.now(),p.x<260?-1:1);}}});
window.addEventListener('mouseleave',()=>{edgeHover=false;feedback.point(null);if(wateringPointer){wateringPointer=false;garden.water(0,performance.now());}if(!press&&!garden.active){ignore=true;window.messenger.ignore(true);}});
canvas.oncontextmenu=e=>{e.preventDefault();garden.cancel();if(hit(e))window.messenger.menu();};
canvas.ondblclick=e=>{if(garden.active){e.preventDefault();garden.cancel();}};
canvas.onpointerdown=e=>{if(e.button!==0)return;const p=coords(e);const cx=window.townMode===1?520-p.x:p.x;const control=edgeSide||window.farmVisit?null:coffeeArt.controlAt(cx,p.y)||gardenArt.controlAt(cx,p.y);if(control==='stop'){garden.cancel();return;}if(['water','coffee'].includes(control)&&gardenAvailable()){if(garden.active&&garden.mode===control)garden.cancel();else startGarden(control);return;}if(garden.active){if(garden.mode==='coffee'){if(coffeeArt.containsPot(p.x,p.y)){wateringPointer=true;canvas.setPointerCapture(e.pointerId);garden.water(1,performance.now());return;}gardenArt.pointer=p;garden.water(garden.pointerRate>0?0:1,performance.now());return;}if(control==='rainbow'){garden.slide(performance.now());return;}gardenArt.pointer=p;wateringPointer=true;canvas.setPointerCapture(e.pointerId);garden.water(p.y<440&&p.y>90&&p.x>55&&p.x<475?1:0,performance.now());return;}if(press||!e.isPrimary||!hit(e))return;e.preventDefault();feedback.point(null);dragVelocity=0;press={id:e.pointerId,x:e.screenX,y:e.screenY,time:performance.now(),lastTime:performance.now(),lastX:e.screenX,moved:false};canvas.setPointerCapture(e.pointerId);};
function end(e){if(wateringPointer){wateringPointer=false;garden.water(0,performance.now());return;}if(!press||(e?.pointerId!=null&&e.pointerId!==press.id))return;if(dragging)window.messenger.dragEnd();dragging=false;if(e&&press&&!press.moved&&performance.now()-press.time<600&&Math.hypot(e.screenX-press.x,e.screenY-press.y)<5){if(edgeSide){press=null;unfoldEdge();return;}const p=coords(e);const touch=gardenAvailable()?(p.y>150&&p.y<320&&p.x>95&&p.x<420?'pat':p.y>400&&p.y<530&&p.x>120&&p.x<245?'bag':null):null;if(touch&&window.messenger.companionAction)window.messenger.companionAction(touch);else window.messenger.inbox();}press=null;}
canvas.addEventListener('pointermove',e=>{if(wateringPointer){const p=coords(e);gardenArt.pointer=p;garden.water(garden.mode==='coffee'||p.y<440&&p.y>90&&p.x>55&&p.x<475?1:0,performance.now());return;}if(press&&e.pointerId===press.id){if(!(e.buttons&1)){end();return}const now=performance.now();dragVelocity=(e.screenX-press.lastX)/Math.max(.008,(now-press.lastTime)/1000);press.lastX=e.screenX;press.lastTime=now;if(!dragging&&Math.hypot(e.screenX-press.x,e.screenY-press.y)>=5){
 workUntil=0;stopUnfold();press.moved=true;dragging=true;
 cancelEdgeVisit();
 const anchor=edgeSide?(window.townMode===1?140:window.townMode===2?395:630)/760:null;
 if(edgeSide)setEdge(0);
 window.messenger.dragStart(anchor)
}}});
canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',()=>end());canvas.addEventListener('lostpointercapture',()=>end());window.addEventListener('resize',()=>{end();if(!garden.active)ignore=null;else{ignore=false;window.messenger.ignore(false)}});window.addEventListener('blur',()=>end());

window.addEventListener('messenger-drag-end',e=>{if(!dragging||!press)return;if(e.detail?.moved)press.moved=true;end({screenX:press.x,screenY:press.y,clientX:e.detail?.clientX||0,clientY:e.detail?.clientY||0});});

window.addEventListener('pagehide',()=>{natureAudio.stopAll(true);});

